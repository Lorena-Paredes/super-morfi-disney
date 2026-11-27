import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  arrayUnion,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  INITIAL_BLOCKS,
  INITIAL_CATALOG,
  INITIAL_CRAVINGS,
  INITIAL_EXPENSES,
  INITIAL_SHOPPING_LIST,
} from '../data/initialData';
import {
  auth,
  db,
  generateHouseholdId,
  generateJoinCode,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  sanitizeModuleItems,
} from './firebase';
import {
  CatalogItem,
  CravingItem,
  ExpenseTicket,
  GroupMember,
  MealMoment,
  ParkDestination,
  PlannedMealItem,
  ShoppingBlock,
  ShoppingListItem,
} from '../types';
import { aggregateBlockItems } from './calculations';
import { inferYieldLabel } from './units';

type ModuleName = 'blocks' | 'catalog' | 'cravings' | 'shopping' | 'expenses';

const STORAGE_KEYS = {
  blocks: 'depto_orlando_blocks_v1',
  blocksSeedV3: 'depto_orlando_blocks_v3_11days',
  catalog: 'depto_orlando_catalog_v1',
  catalogSeedV2: 'depto_orlando_catalog_v2_added',
  cravings: 'depto_orlando_cravings_v1',
  shopping: 'depto_orlando_shopping_v1',
  expenses: 'depto_orlando_expenses_v1',
  member: 'depto_orlando_member_v1',
};

function isLegacyTwoBlockSchedule(items: ShoppingBlock[]): boolean {
  return (
    items.length === 2 &&
    items[0]?.id === 'block-1' &&
    items[0]?.name === 'Compra 1: Días 1 a 4' &&
    items[1]?.id === 'block-2' &&
    items[1]?.name === 'Compra 2: Días 5 a 8'
  );
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

export interface HouseholdInfo {
  id: string;
  name: string;
  joinCode: string;
  ownerId: string;
  memberCount: number;
}

interface AppContextValue {
  // Data
  blocks: ShoppingBlock[];
  catalog: CatalogItem[];
  cravings: CravingItem[];
  shoppingList: ShoppingListItem[];
  expenses: ExpenseTicket[];

  // Active UI context
  activeMember: GroupMember;
  setActiveMember: (member: GroupMember) => void;
  activeBlockId: string;
  setActiveBlockId: (id: string) => void;

  // Toast feedback
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Block / Planner actions
  addBlock: (name: string, subtitle: string, dayCount: number) => void;
  deleteBlock: (blockId: string) => void;
  updateDayPark: (blockId: string, dayId: string, park: ParkDestination) => void;
  addMealToDay: (
    blockId: string,
    dayId: string,
    moment: MealMoment,
    item: Omit<PlannedMealItem, 'id'>
  ) => void;
  removeMealFromDay: (
    blockId: string,
    dayId: string,
    moment: MealMoment,
    mealId: string
  ) => void;
  updateMealQty: (
    blockId: string,
    dayId: string,
    moment: MealMoment,
    mealId: string,
    delta: number
  ) => void;
  pushBlockToShoppingList: (blockId: string) => number;
  applyParkComboToDay: (blockId: string, dayId: string, park: ParkDestination) => void;

  // Catalog actions
  addCatalogItem: (item: Omit<CatalogItem, 'id'>) => void;
  updateCatalogItem: (item: CatalogItem) => void;
  updateCatalogPricing: (
    id: string,
    patch: { priceUsd: number; isRollback: boolean; rollbackPriceUsd?: number }
  ) => void;
  deleteCatalogItem: (id: string) => void;

  // Shopping List actions
  addCatalogToShoppingList: (item: CatalogItem, blockId?: string, qty?: number, note?: string) => void;
  addQuickShoppingItem: (item: Omit<ShoppingListItem, 'id'>) => void;
  toggleShoppingItem: (id: string) => void;
  updateShoppingItemQty: (id: string, delta: number) => void;
  updateShoppingItemPricing: (
    id: string,
    patch: { priceUsd: number; isRollback: boolean; rollbackPriceUsd?: number }
  ) => void;
  deleteShoppingItem: (id: string) => void;
  clearCheckedShoppingItems: (blockFilter: string) => void;

  // Cravings actions
  addCraving: (item: Omit<CravingItem, 'id' | 'votes' | 'movedToList' | 'createdAtIso'>) => void;
  toggleCravingVote: (id: string) => void;
  moveCravingToShoppingList: (id: string, blockId?: string) => void;
  deleteCraving: (id: string) => void;

  // Expenses actions
  addExpense: (expense: Omit<ExpenseTicket, 'id'>) => void;
  deleteExpense: (id: string) => void;

  // Sync / Firebase state
  user: User | null;
  authReady: boolean;
  isCloudSynced: boolean;
  syncBusy: boolean;
  syncError: string | null;
  household: HouseholdInfo | null;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  joinHouseholdByCode: (rawCode: string) => Promise<boolean>;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [blocks, setBlocks] = useState<ShoppingBlock[]>(() => {
    const saved = readLocal(STORAGE_KEYS.blocks, INITIAL_BLOCKS);
    const alreadyMigratedV3 = readLocal<boolean>(STORAGE_KEYS.blocksSeedV3, false);
    if (!alreadyMigratedV3) {
      writeLocal(STORAGE_KEYS.blocksSeedV3, true);
      if (isLegacyTwoBlockSchedule(saved)) {
        writeLocal(STORAGE_KEYS.blocks, INITIAL_BLOCKS);
        return INITIAL_BLOCKS;
      }
    }
    return saved;
  });
  const [catalog, setCatalog] = useState<CatalogItem[]>(() => {
    const saved = readLocal(STORAGE_KEYS.catalog, INITIAL_CATALOG);
    const alreadyMergedV2 = readLocal<boolean>(STORAGE_KEYS.catalogSeedV2, false);
    if (!alreadyMergedV2) {
      const existingIds = new Set(saved.map((c) => c.id));
      const newItems = INITIAL_CATALOG.filter(
        (c) =>
          (c.id === 'cat-chilled-rotisserie' || c.id === 'cat-water-40') &&
          !existingIds.has(c.id)
      );
      writeLocal(STORAGE_KEYS.catalogSeedV2, true);
      if (newItems.length > 0) {
        return [...newItems, ...saved];
      }
    }
    return saved;
  });
  const [cravings, setCravings] = useState<CravingItem[]>(() =>
    readLocal(STORAGE_KEYS.cravings, INITIAL_CRAVINGS)
  );
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>(() =>
    readLocal(STORAGE_KEYS.shopping, INITIAL_SHOPPING_LIST)
  );
  const [expenses, setExpenses] = useState<ExpenseTicket[]>(() =>
    readLocal(STORAGE_KEYS.expenses, INITIAL_EXPENSES)
  );

  const [activeMember, setActiveMemberState] = useState<GroupMember>(() =>
    readLocal<GroupMember>(STORAGE_KEYS.member, 'Lorena')
  );
  const [activeBlockId, setActiveBlockId] = useState<string>(() => {
    const saved = readLocal(STORAGE_KEYS.blocks, INITIAL_BLOCKS);
    return saved[0]?.id ?? 'block-1';
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Firebase Auth & Household state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isFirebaseConfigured);
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [syncBusy, setSyncBusy] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Track which module docs already exist in Firestore so we choose updateDoc vs setDoc safely
  const existingModulesRef = useRef<Record<ModuleName, boolean>>({
    blocks: false,
    catalog: false,
    cravings: false,
    shopping: false,
    expenses: false,
  });

  // Latest local refs for initial cloud seeding
  const latestDataRef = useRef({ blocks, catalog, cravings, shoppingList, expenses });
  latestDataRef.current = { blocks, catalog, cravings, shoppingList, expenses };

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  // LocalStorage persistence (always active as offline/instant backup)
  useEffect(() => writeLocal(STORAGE_KEYS.blocks, blocks), [blocks]);
  useEffect(() => writeLocal(STORAGE_KEYS.catalog, catalog), [catalog]);
  useEffect(() => writeLocal(STORAGE_KEYS.cravings, cravings), [cravings]);
  useEffect(() => writeLocal(STORAGE_KEYS.shopping, shoppingList), [shoppingList]);
  useEffect(() => writeLocal(STORAGE_KEYS.expenses, expenses), [expenses]);
  useEffect(() => writeLocal(STORAGE_KEYS.member, activeMember), [activeMember]);

  // Write helper to Firestore module document
  const persistModuleToCloud = useCallback(
    async <T,>(moduleName: ModuleName, nextItems: T[]) => {
      if (!db || !user || !household) return;
      const docPath = `households/${household.id}/modules/${moduleName}`;
      const ref = doc(db, 'households', household.id, 'modules', moduleName);
      const sanitized = sanitizeModuleItems(nextItems);

      try {
        if (existingModulesRef.current[moduleName]) {
          await updateDoc(ref, {
            items: sanitized,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            moduleType: moduleName,
            householdId: household.id,
            items: sanitized,
            updatedBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingModulesRef.current[moduleName] = true;
        }
      } catch (err) {
        setSyncError('No se pudo guardar en la nube. Tus cambios siguen guardados localmente.');
        handleFirestoreError(err, OperationType.WRITE, docPath);
      }
    },
    [household, user]
  );

  // Create a brand new household + seed current local data into Firestore
  const bootstrapHousehold = useCallback(
    async (currentUser: User, preferredMember: GroupMember): Promise<string> => {
      if (!db) throw new Error('Firestore not initialized');
      const householdId = generateHouseholdId();
      const joinCode = generateJoinCode();

      // Step 1: Atomic batch creating household + joinCode (validates existsAfter/getAfter in rules)
      const batch1 = writeBatch(db);
      const householdRef = doc(db, 'households', householdId);
      const joinCodeRef = doc(db, 'joinCodes', joinCode);

      batch1.set(householdRef, {
        name: 'Depto Orlando - Celebration Suites',
        ownerId: currentUser.uid,
        joinCode,
        memberUids: [currentUser.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch1.set(joinCodeRef, {
        householdId,
        ownerId: currentUser.uid,
        createdAt: serverTimestamp(),
      });

      try {
        await batch1.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `households/${householdId}`);
      }

      // Step 2: Create member record + seed all 5 module docs (Master Gate get() now succeeds!)
      const batch2 = writeBatch(db);
      const memberRef = doc(db, 'households', householdId, 'members', currentUser.uid);
      batch2.set(memberRef, {
        uid: currentUser.uid,
        householdId,
        groupMember: preferredMember,
        role: 'owner',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const current = latestDataRef.current;
      const modulePayloads: Array<[ModuleName, unknown[]]> = [
        ['blocks', current.blocks],
        ['catalog', current.catalog],
        ['cravings', current.cravings],
        ['shopping', current.shoppingList],
        ['expenses', current.expenses],
      ];

      for (const [mod, items] of modulePayloads) {
        batch2.set(doc(db, 'households', householdId, 'modules', mod), {
          moduleType: mod,
          householdId,
          items: sanitizeModuleItems(items),
          updatedBy: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch2.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `households/${householdId}/modules`);
      }

      return householdId;
    },
    []
  );

  // Listen to Firebase Auth state and connect user profile + household
  useEffect(() => {
    const firestore = db;
    if (!auth || !firestore) {
      setAuthReady(true);
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      setSyncError(null);

      if (!firebaseUser) {
        setHousehold(null);
        return;
      }

      setSyncBusy(true);
      const userPath = `users/${firebaseUser.uid}`;
      try {
        const userRef = doc(firestore, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userRef);

        let targetHouseholdId: string | undefined;
        let preferredMember: GroupMember = activeMember;

        if (userSnap.exists()) {
          const data = userSnap.data();
          if (data.groupMember) {
            preferredMember = data.groupMember as GroupMember;
            setActiveMemberState(preferredMember);
          }
          if (typeof data.activeHouseholdId === 'string' && data.activeHouseholdId.length > 0) {
            targetHouseholdId = data.activeHouseholdId;
          }
        } else {
          await setDoc(userRef, {
            uid: firebaseUser.uid,
            groupMember: preferredMember,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Verify existing household still exists and user is member
        if (targetHouseholdId) {
          try {
            const hSnap = await getDoc(doc(firestore, 'households', targetHouseholdId));
            if (!hSnap.exists()) {
              targetHouseholdId = undefined;
            }
          } catch {
            targetHouseholdId = undefined;
          }
        }

        if (!targetHouseholdId) {
          targetHouseholdId = await bootstrapHousehold(firebaseUser, preferredMember);
          await updateDoc(userRef, {
            activeHouseholdId: targetHouseholdId,
            updatedAt: serverTimestamp(),
          });
        }

        setHousehold({
          id: targetHouseholdId,
          name: 'Depto Orlando - Celebration Suites',
          joinCode: '',
          ownerId: firebaseUser.uid,
          memberCount: 1,
        });
      } catch (err) {
        setSyncError('No se pudo sincronizar la cuenta con Firebase.');
        console.error('Household bootstrap error:', err);
        try {
          handleFirestoreError(err, OperationType.GET, userPath);
        } catch {
          // Keep app usable in local mode instead of crashing during auth boot
        }
      } finally {
        setSyncBusy(false);
      }
    });

    return () => unsubAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real-time Firestore updates for household + 5 modules
  useEffect(() => {
    const firestore = db;
    if (!firestore || !user || !household?.id) return;
    const hId = household.id;

    const unsubs: Array<() => void> = [];

    // 1. Household metadata listener
    const householdPath = `households/${hId}`;
    unsubs.push(
      onSnapshot(
        doc(firestore, 'households', hId),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setHousehold((prev) => ({
              id: hId,
              name: typeof data.name === 'string' ? data.name : prev?.name || 'Depto Orlando',
              joinCode: typeof data.joinCode === 'string' ? data.joinCode : prev?.joinCode || '',
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : prev?.ownerId || '',
              memberCount: Array.isArray(data.memberUids) ? data.memberUids.length : 1,
            }));
          }
        },
        (err) => {
          setSyncError('Error escuchando datos del grupo.');
          handleFirestoreError(err, OperationType.GET, householdPath);
        }
      )
    );

    // 2. Five module document listeners
    const subscribeModule = <T,>(
      mod: ModuleName,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const modPath = `households/${hId}/modules/${mod}`;
      const unsub = onSnapshot(
        doc(firestore, 'households', hId, 'modules', mod),
        (snap) => {
          if (snap.exists()) {
            existingModulesRef.current[mod] = true;
            const data = snap.data();
            if (Array.isArray(data.items)) {
              setter(data.items as T[]);
            }
          } else {
            existingModulesRef.current[mod] = false;
          }
        },
        (err) => {
          setSyncError(`Error sincronizando módulo ${mod}.`);
          handleFirestoreError(err, OperationType.GET, modPath);
        }
      );
      unsubs.push(unsub);
    };

    // Special handling for blocks: upgrade untouched legacy 2-block cloud doc to the 3-block 11-day schedule once
    const blocksPath = `households/${hId}/modules/blocks`;
    unsubs.push(
      onSnapshot(
        doc(firestore, 'households', hId, 'modules', 'blocks'),
        (snap) => {
          if (snap.exists()) {
            existingModulesRef.current.blocks = true;
            const data = snap.data();
            if (Array.isArray(data.items)) {
              const cloudBlocks = data.items as ShoppingBlock[];
              if (isLegacyTwoBlockSchedule(cloudBlocks)) {
                setBlocks(INITIAL_BLOCKS);
                void updateDoc(doc(firestore, 'households', hId, 'modules', 'blocks'), {
                  items: sanitizeModuleItems(INITIAL_BLOCKS),
                  updatedBy: user.uid,
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              } else {
                setBlocks(cloudBlocks);
              }
            }
          } else {
            existingModulesRef.current.blocks = false;
          }
        },
        (err) => {
          setSyncError('Error sincronizando módulo blocks.');
          handleFirestoreError(err, OperationType.GET, blocksPath);
        }
      )
    );
    subscribeModule<CatalogItem>('catalog', setCatalog);
    subscribeModule<CravingItem>('cravings', setCravings);
    subscribeModule<ShoppingListItem>('shopping', setShoppingList);
    subscribeModule<ExpenseTicket>('expenses', setExpenses);

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [household?.id, user]);

  // Keep activeBlockId valid if blocks change from cloud
  useEffect(() => {
    if (blocks.length > 0 && !blocks.some((b) => b.id === activeBlockId)) {
      setActiveBlockId(blocks[0].id);
    }
  }, [blocks, activeBlockId]);

  const setActiveMember = useCallback(
    (member: GroupMember) => {
      setActiveMemberState(member);
      if (db && user) {
        updateDoc(doc(db, 'users', user.uid), {
          groupMember: member,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        if (household?.id) {
          updateDoc(doc(db, 'households', household.id, 'members', user.uid), {
            groupMember: member,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      showToast(`Perfil activo: ${member}`);
    },
    [household?.id, showToast, user]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!auth) {
      setSyncError('Firebase no está configurado en este entorno.');
      return;
    }
    setSyncBusy(true);
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Sesión iniciada y sincronizada en tiempo real');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al iniciar sesión';
      if (!message.includes('popup-closed-by-user')) {
        setSyncError('No se pudo iniciar sesión con Google. Probá de nuevo.');
      }
    } finally {
      setSyncBusy(false);
    }
  }, [showToast]);

  const signOutGoogle = useCallback(async () => {
    if (!auth) return;
    await signOut(auth);
    setHousehold(null);
    showToast('Sesión cerrada (respaldo local activo)');
  }, [showToast]);

  const joinHouseholdByCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      if (!db || !user) {
        setSyncError('Primero iniciá sesión con Google para unirte al grupo.');
        return false;
      }
      const code = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9-]{6,20}$/.test(code)) {
        setSyncError('Código inválido. Revisá letras y guiones (ej: ORL-XXXX-XXXX).');
        return false;
      }

      setSyncBusy(true);
      setSyncError(null);
      const firestore = db;
      try {
        const codeSnap = await getDoc(doc(firestore, 'joinCodes', code));
        if (!codeSnap.exists()) {
          setSyncError('No encontramos un depto con ese código. Verificalo con quien creó el grupo.');
          return false;
        }
        const targetHouseholdId = codeSnap.data().householdId as string;

        // Try adding current user to household memberUids (if not already a member)
        let alreadyMember = false;
        try {
          const existingSnap = await getDoc(doc(firestore, 'households', targetHouseholdId));
          if (existingSnap.exists()) {
            alreadyMember = true;
          }
        } catch {
          alreadyMember = false;
        }

        if (!alreadyMember) {
          await updateDoc(doc(firestore, 'households', targetHouseholdId), {
            memberUids: arrayUnion(user.uid),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(firestore, 'households', targetHouseholdId, 'members', user.uid), {
            uid: user.uid,
            householdId: targetHouseholdId,
            groupMember: activeMember,
            role: 'member',
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await updateDoc(doc(firestore, 'users', user.uid), {
          activeHouseholdId: targetHouseholdId,
          updatedAt: serverTimestamp(),
        });

        setHousehold({
          id: targetHouseholdId,
          name: 'Depto Orlando - Celebration Suites',
          joinCode: code,
          ownerId: '',
          memberCount: 2,
        });
        showToast('Te uniste al depto compartido en tiempo real');
        return true;
      } catch (err) {
        setSyncError('No pudimos unirte con ese código. Revisá que el grupo tenga lugar disponible.');
        console.error(err);
        return false;
      } finally {
        setSyncBusy(false);
      }
    },
    [activeMember, showToast, user]
  );

  // ======================== MUTATION HELPERS ========================
  const commitBlocks = useCallback(
    (updater: (prev: ShoppingBlock[]) => ShoppingBlock[]) => {
      setBlocks((prev) => {
        const next = updater(prev);
        void persistModuleToCloud('blocks', next);
        return next;
      });
    },
    [persistModuleToCloud]
  );

  const commitCatalog = useCallback(
    (updater: (prev: CatalogItem[]) => CatalogItem[]) => {
      setCatalog((prev) => {
        const next = updater(prev);
        void persistModuleToCloud('catalog', next);
        return next;
      });
    },
    [persistModuleToCloud]
  );

  const commitShopping = useCallback(
    (updater: (prev: ShoppingListItem[]) => ShoppingListItem[]) => {
      setShoppingList((prev) => {
        const next = updater(prev);
        void persistModuleToCloud('shopping', next);
        return next;
      });
    },
    [persistModuleToCloud]
  );

  const commitCravings = useCallback(
    (updater: (prev: CravingItem[]) => CravingItem[]) => {
      setCravings((prev) => {
        const next = updater(prev);
        void persistModuleToCloud('cravings', next);
        return next;
      });
    },
    [persistModuleToCloud]
  );

  const commitExpenses = useCallback(
    (updater: (prev: ExpenseTicket[]) => ExpenseTicket[]) => {
      setExpenses((prev) => {
        const next = updater(prev);
        void persistModuleToCloud('expenses', next);
        return next;
      });
    },
    [persistModuleToCloud]
  );

  // ======================== PLANNER ACTIONS ========================
  const addBlock = useCallback(
    (name: string, subtitle: string, dayCount: number) => {
      const clampedDays = Math.max(1, Math.min(10, dayCount));
      const newId = `block-${Date.now().toString(36)}`;
      const existingDaysCount = blocks.reduce((acc, b) => acc + b.days.length, 0);
      const days = Array.from({ length: clampedDays }, (_, idx) => ({
        id: `${newId}-d${idx + 1}`,
        label: `Día ${existingDaysCount + idx + 1}`,
        park: 'Disney' as ParkDestination,
        breakfast: [],
        parkSnacks: [],
        dinner: [],
      }));
      const newBlock: ShoppingBlock = {
        id: newId,
        name: name.trim(),
        subtitle: subtitle.trim() || 'Bloque planificado para 4 personas',
        days,
      };
      commitBlocks((prev) => [...prev, newBlock]);
      setActiveBlockId(newId);
      showToast(`Bloque "${newBlock.name}" creado`);
    },
    [blocks, commitBlocks, showToast]
  );

  const deleteBlock = useCallback(
    (blockId: string) => {
      commitBlocks((prev) => {
        if (prev.length <= 1) return prev;
        return prev.filter((b) => b.id !== blockId);
      });
      showToast('Bloque eliminado');
    },
    [commitBlocks, showToast]
  );

  const updateDayPark = useCallback(
    (blockId: string, dayId: string, park: ParkDestination) => {
      commitBlocks((prev) =>
        prev.map((block) =>
          block.id !== blockId
            ? block
            : {
                ...block,
                days: block.days.map((d) => (d.id === dayId ? { ...d, park } : d)),
              }
        )
      );
    },
    [commitBlocks]
  );

  const addMealToDay = useCallback(
    (
      blockId: string,
      dayId: string,
      moment: MealMoment,
      item: Omit<PlannedMealItem, 'id'>
    ) => {
      const mealId = `pm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      commitBlocks((prev) =>
        prev.map((block) => {
          if (block.id !== blockId) return block;
          return {
            ...block,
            days: block.days.map((day) => {
              if (day.id !== dayId) return day;
              const existing = day[moment].find(
                (m) =>
                  (item.catalogItemId && m.catalogItemId === item.catalogItemId) ||
                  m.nameEs === item.nameEs
              );
              if (existing) {
                return {
                  ...day,
                  [moment]: day[moment].map((m) =>
                    m.id === existing.id ? { ...m, qty: m.qty + item.qty } : m
                  ),
                };
              }
              return {
                ...day,
                [moment]: [...day[moment], { ...item, id: mealId }],
              };
            }),
          };
        })
      );
      showToast(`Agregado: ${item.nameEs}`);
    },
    [commitBlocks, showToast]
  );

  const removeMealFromDay = useCallback(
    (blockId: string, dayId: string, moment: MealMoment, mealId: string) => {
      commitBlocks((prev) =>
        prev.map((block) =>
          block.id !== blockId
            ? block
            : {
                ...block,
                days: block.days.map((day) =>
                  day.id !== dayId
                    ? day
                    : {
                        ...day,
                        [moment]: day[moment].filter((m) => m.id !== mealId),
                      }
                ),
              }
        )
      );
    },
    [commitBlocks]
  );

  const updateMealQty = useCallback(
    (blockId: string, dayId: string, moment: MealMoment, mealId: string, delta: number) => {
      commitBlocks((prev) =>
        prev.map((block) =>
          block.id !== blockId
            ? block
            : {
                ...block,
                days: block.days.map((day) =>
                  day.id !== dayId
                    ? day
                    : {
                        ...day,
                        [moment]: day[moment]
                          .map((m) =>
                            m.id === mealId ? { ...m, qty: m.qty + delta } : m
                          )
                          .filter((m) => m.qty > 0),
                      }
                ),
              }
        )
      );
    },
    [commitBlocks]
  );

  const applyParkComboToDay = useCallback(
    (blockId: string, dayId: string, park: ParkDestination) => {
      const targetIds =
        park === 'Universal'
          ? ['cat-granola-bars', 'cat-trail-mix', 'cat-fruit-snacks', 'cat-water-24']
          : ['cat-whole-fruit', 'cat-grapes', 'cat-granola-bars', 'cat-water-24'];

      const itemsToAdd = targetIds
        .map((id) => catalog.find((c) => c.id === id))
        .filter((c): c is CatalogItem => Boolean(c));

      commitBlocks((prev) =>
        prev.map((block) => {
          if (block.id !== blockId) return block;
          return {
            ...block,
            days: block.days.map((day) => {
              if (day.id !== dayId) return day;
              const nextSnacks = [...day.parkSnacks];
              for (const c of itemsToAdd) {
                if (!nextSnacks.some((s) => s.catalogItemId === c.id)) {
                  nextSnacks.push({
                    id: `pm-${c.id}-${Math.random().toString(36).slice(2, 6)}`,
                    catalogItemId: c.id,
                    nameEs: c.nameEs,
                    nameEn: c.nameEn,
                    priceUsd: c.priceUsd,
                    qty: 1,
                    sector: c.sector,
                    lorenaSafe: c.lorenaSafe,
                    storage: c.storage,
                    prep: c.prep,
                  });
                }
              }
              return { ...day, parkSnacks: nextSnacks };
            }),
          };
        })
      );
      showToast(`Combo mochila ${park} cargado`);
    },
    [catalog, commitBlocks, showToast]
  );

  const pushBlockToShoppingList = useCallback(
    (blockId: string): number => {
      const block = blocks.find((b) => b.id === blockId);
      if (!block) return 0;
      const { consolidatedItems } = aggregateBlockItems(block, activeMember);
      if (consolidatedItems.length === 0) return 0;

      let addedOrUpdated = 0;
      commitShopping((prev) => {
        const next = [...prev];
        for (const item of consolidatedItems) {
          const matchIdx = next.findIndex(
            (existing) =>
              existing.blockId === blockId &&
              ((item.catalogItemId && existing.catalogItemId === item.catalogItemId) ||
                existing.nameEs.toLowerCase() === item.nameEs.toLowerCase())
          );
          if (matchIdx >= 0) {
            next[matchIdx] = {
              ...next[matchIdx],
              qty: Math.max(next[matchIdx].qty, item.qty),
            };
          } else {
            next.push({
              ...item,
              id: `sl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            });
          }
          addedOrUpdated++;
        }
        return next;
      });
      showToast(`${addedOrUpdated} productos de "${block.name}" enviados al Súper`);
      return addedOrUpdated;
    },
    [activeMember, blocks, commitShopping, showToast]
  );

  // ======================== CATALOG ACTIONS ========================
  const addCatalogItem = useCallback(
    (item: Omit<CatalogItem, 'id'>) => {
      const id = `cat-custom-${Date.now().toString(36)}`;
      commitCatalog((prev) => [{ ...item, id }, ...prev]);
      showToast(`"${item.nameEs}" sumado al catálogo`);
    },
    [commitCatalog, showToast]
  );

  const updateCatalogItem = useCallback(
    (item: CatalogItem) => {
      commitCatalog((prev) => prev.map((c) => (c.id === item.id ? item : c)));
      showToast('Producto actualizado');
    },
    [commitCatalog, showToast]
  );

  const updateCatalogPricing = useCallback(
    (
      id: string,
      patch: { priceUsd: number; isRollback: boolean; rollbackPriceUsd?: number }
    ) => {
      const cleanBase = Math.max(0, Math.round(patch.priceUsd * 100) / 100);
      const cleanPromo =
        patch.isRollback && typeof patch.rollbackPriceUsd === 'number'
          ? Math.max(0, Math.round(patch.rollbackPriceUsd * 100) / 100)
          : undefined;
      commitCatalog((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                priceUsd: cleanBase,
                isRollback: patch.isRollback,
                rollbackPriceUsd: cleanPromo,
              }
            : c
        )
      );
      showToast(
        patch.isRollback && cleanPromo !== undefined
          ? `Oferta Rollback guardada ($${cleanPromo.toFixed(2)} USD)`
          : `Precio actualizado ($${cleanBase.toFixed(2)} USD)`
      );
    },
    [commitCatalog, showToast]
  );

  const deleteCatalogItem = useCallback(
    (id: string) => {
      commitCatalog((prev) => prev.filter((c) => c.id !== id));
      showToast('Producto eliminado del catálogo');
    },
    [commitCatalog, showToast]
  );

  // ======================== SHOPPING LIST ACTIONS ========================
  const addCatalogToShoppingList = useCallback(
    (item: CatalogItem, blockId?: string, qty = 1, note?: string) => {
      const targetBlock = blockId || activeBlockId || 'general';
      commitShopping((prev) => {
        const idx = prev.findIndex(
          (s) => s.blockId === targetBlock && s.catalogItemId === item.id
        );
        if (idx >= 0) {
          return prev.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  qty: s.qty + qty,
                  checked: false,
                  priceUsd: item.priceUsd,
                  isRollback: item.isRollback,
                  rollbackPriceUsd: item.rollbackPriceUsd,
                  unitNote: item.unitNote,
                  yieldLabel: inferYieldLabel(item),
                }
              : s
          );
        }
        return [
          {
            id: `sl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            blockId: targetBlock,
            catalogItemId: item.id,
            nameEs: item.nameEs,
            nameEn: item.nameEn,
            sector: item.sector,
            priceUsd: item.priceUsd,
            isRollback: item.isRollback,
            rollbackPriceUsd: item.rollbackPriceUsd,
            qty,
            checked: false,
            lorenaSafe: item.lorenaSafe,
            storage: item.storage,
            unitNote: item.unitNote,
            yieldLabel: inferYieldLabel(item),
            addedBy: activeMember,
            note,
          },
          ...prev,
        ];
      });
      showToast(`+1 ${item.nameEs} en Lista del Súper`);
    },
    [activeBlockId, activeMember, commitShopping, showToast]
  );

  const addQuickShoppingItem = useCallback(
    (item: Omit<ShoppingListItem, 'id'>) => {
      const id = `sl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      commitShopping((prev) => [{ ...item, id }, ...prev]);
      showToast(`"${item.nameEs}" agregado a la lista`);
    },
    [commitShopping, showToast]
  );

  const toggleShoppingItem = useCallback(
    (id: string) => {
      commitShopping((prev) =>
        prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
      );
    },
    [commitShopping]
  );

  const updateShoppingItemQty = useCallback(
    (id: string, delta: number) => {
      commitShopping((prev) =>
        prev
          .map((item) => (item.id === id ? { ...item, qty: item.qty + delta } : item))
          .filter((item) => item.qty > 0)
      );
    },
    [commitShopping]
  );

  const updateShoppingItemPricing = useCallback(
    (
      id: string,
      patch: { priceUsd: number; isRollback: boolean; rollbackPriceUsd?: number }
    ) => {
      const cleanBase = Math.max(0, Math.round(patch.priceUsd * 100) / 100);
      const cleanPromo =
        patch.isRollback && typeof patch.rollbackPriceUsd === 'number'
          ? Math.max(0, Math.round(patch.rollbackPriceUsd * 100) / 100)
          : undefined;
      commitShopping((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                priceUsd: cleanBase,
                isRollback: patch.isRollback,
                rollbackPriceUsd: cleanPromo,
              }
            : item
        )
      );
      showToast(
        patch.isRollback && cleanPromo !== undefined
          ? `Rollback aplicado en lista ($${cleanPromo.toFixed(2)} USD)`
          : `Precio actualizado en lista ($${cleanBase.toFixed(2)} USD)`
      );
    },
    [commitShopping, showToast]
  );

  const deleteShoppingItem = useCallback(
    (id: string) => {
      commitShopping((prev) => prev.filter((item) => item.id !== id));
    },
    [commitShopping]
  );

  const clearCheckedShoppingItems = useCallback(
    (blockFilter: string) => {
      commitShopping((prev) =>
        prev.filter((item) => {
          if (blockFilter !== 'all' && item.blockId !== blockFilter) return true;
          return !item.checked;
        })
      );
      showToast('Productos ya comprados limpiados');
    },
    [commitShopping, showToast]
  );

  // ======================== CRAVINGS ACTIONS ========================
  const addCraving = useCallback(
    (item: Omit<CravingItem, 'id' | 'votes' | 'movedToList' | 'createdAtIso'>) => {
      const newCraving: CravingItem = {
        ...item,
        id: `crv-${Date.now().toString(36)}`,
        votes: [item.suggestedBy],
        movedToList: false,
        createdAtIso: new Date().toISOString(),
      };
      commitCravings((prev) => [newCraving, ...prev]);
      showToast(`Antojo de ${item.suggestedBy} anotado`);
    },
    [commitCravings, showToast]
  );

  const toggleCravingVote = useCallback(
    (id: string) => {
      commitCravings((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const hasVoted = c.votes.includes(activeMember);
          return {
            ...c,
            votes: hasVoted
              ? c.votes.filter((m) => m !== activeMember)
              : [...c.votes, activeMember],
          };
        })
      );
    },
    [activeMember, commitCravings]
  );

  const moveCravingToShoppingList = useCallback(
    (id: string, blockId?: string) => {
      const craving = cravings.find((c) => c.id === id);
      if (!craving) return;

      const targetBlock = blockId || activeBlockId || 'general';
      commitShopping((prev) => [
        {
          id: `sl-crv-${Date.now().toString(36)}`,
          blockId: targetBlock,
          nameEs: craving.nameEs,
          nameEn: craving.nameEn || craving.nameEs,
          sector: craving.sector,
          priceUsd: craving.estimatedPriceUsd,
          qty: 1,
          checked: false,
          lorenaSafe: true,
          addedBy: craving.suggestedBy,
          note: `Antojo de ${craving.suggestedBy}${craving.note ? ` · ${craving.note}` : ''}`,
        },
        ...prev,
      ]);

      commitCravings((prev) =>
        prev.map((c) => (c.id === id ? { ...c, movedToList: true } : c))
      );
      showToast(`"${craving.nameEs}" pasado a la Lista del Súper`);
    },
    [activeBlockId, commitCravings, commitShopping, cravings, showToast]
  );

  const deleteCraving = useCallback(
    (id: string) => {
      commitCravings((prev) => prev.filter((c) => c.id !== id));
    },
    [commitCravings]
  );

  // ======================== EXPENSES ACTIONS ========================
  const addExpense = useCallback(
    (expense: Omit<ExpenseTicket, 'id'>) => {
      const id = `exp-${Date.now().toString(36)}`;
      commitExpenses((prev) => [{ ...expense, id }, ...prev]);
      showToast(`Ticket de $${expense.amountUsd.toFixed(2)} USD registrado`);
    },
    [commitExpenses, showToast]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      commitExpenses((prev) => prev.filter((e) => e.id !== id));
      showToast('Ticket eliminado');
    },
    [commitExpenses, showToast]
  );

  const resetDemoData = useCallback(() => {
    commitBlocks(() => INITIAL_BLOCKS);
    commitCatalog(() => INITIAL_CATALOG);
    commitCravings(() => INITIAL_CRAVINGS);
    commitShopping(() => INITIAL_SHOPPING_LIST);
    commitExpenses(() => INITIAL_EXPENSES);
    setActiveBlockId(INITIAL_BLOCKS[0].id);
    showToast('Datos iniciales de Orlando restaurados');
  }, [commitBlocks, commitCatalog, commitCravings, commitExpenses, commitShopping, showToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      blocks,
      catalog,
      cravings,
      shoppingList,
      expenses,
      activeMember,
      setActiveMember,
      activeBlockId,
      setActiveBlockId,
      toastMessage,
      showToast,
      addBlock,
      deleteBlock,
      updateDayPark,
      addMealToDay,
      removeMealFromDay,
      updateMealQty,
      pushBlockToShoppingList,
      applyParkComboToDay,
      addCatalogItem,
      updateCatalogItem,
      updateCatalogPricing,
      deleteCatalogItem,
      addCatalogToShoppingList,
      addQuickShoppingItem,
      toggleShoppingItem,
      updateShoppingItemQty,
      updateShoppingItemPricing,
      deleteShoppingItem,
      clearCheckedShoppingItems,
      addCraving,
      toggleCravingVote,
      moveCravingToShoppingList,
      deleteCraving,
      addExpense,
      deleteExpense,
      user,
      authReady,
      isCloudSynced: Boolean(user && household?.id),
      syncBusy,
      syncError,
      household,
      signInWithGoogle,
      signOutGoogle,
      joinHouseholdByCode,
      resetDemoData,
    }),
    [
      blocks,
      catalog,
      cravings,
      shoppingList,
      expenses,
      activeMember,
      setActiveMember,
      activeBlockId,
      toastMessage,
      showToast,
      addBlock,
      deleteBlock,
      updateDayPark,
      addMealToDay,
      removeMealFromDay,
      updateMealQty,
      pushBlockToShoppingList,
      applyParkComboToDay,
      addCatalogItem,
      updateCatalogItem,
      updateCatalogPricing,
      deleteCatalogItem,
      addCatalogToShoppingList,
      addQuickShoppingItem,
      toggleShoppingItem,
      updateShoppingItemQty,
      updateShoppingItemPricing,
      deleteShoppingItem,
      clearCheckedShoppingItems,
      addCraving,
      toggleCravingVote,
      moveCravingToShoppingList,
      deleteCraving,
      addExpense,
      deleteExpense,
      user,
      authReady,
      syncBusy,
      syncError,
      household,
      signInWithGoogle,
      signOutGoogle,
      joinHouseholdByCode,
      resetDemoData,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppStore must be used within AppProvider');
  }
  return ctx;
}
