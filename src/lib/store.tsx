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
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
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
  COLLECTIONS,
  db,
  FIREBASE_PROJECT_ID,
  isFirebaseConfigured,
  logFirestoreError,
  OperationType,
  sanitizeDocumentData,
  testFirestoreConnection,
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

type CollectionKey = 'blocks' | 'catalog' | 'cravings' | 'shopping' | 'expenses';

const COLLECTION_NAMES: Record<CollectionKey, string> = {
  shopping: COLLECTIONS.shopping,
  cravings: COLLECTIONS.cravings,
  expenses: COLLECTIONS.expenses,
  blocks: COLLECTIONS.blocks,
  catalog: COLLECTIONS.catalog,
};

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

type StoredRecord<T> = T & { _sortOrder?: number };

function stripMetaFields<T extends { id: string }>(raw: Record<string, unknown>, docId: string): {
  item: T;
  sortOrder: number | undefined;
} {
  const { _sortOrder, updatedAt: _u, ...rest } = raw;
  const sortOrder = typeof _sortOrder === 'number' ? _sortOrder : undefined;
  return {
    item: { ...rest, id: typeof rest.id === 'string' && rest.id ? rest.id : docId } as T,
    sortOrder,
  };
}

function sortRecords<T extends { id: string }>(
  key: CollectionKey,
  entries: Array<{ item: T; sortOrder: number | undefined }>
): T[] {
  const copy = [...entries];
  if (key === 'blocks') {
    copy.sort((a, b) => (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999));
  } else if (key === 'catalog') {
    copy.sort((a, b) => (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999));
  } else if (key === 'cravings') {
    copy.sort((a, b) => {
      const isoA = (a.item as unknown as CravingItem).createdAtIso || '';
      const isoB = (b.item as unknown as CravingItem).createdAtIso || '';
      if (isoA !== isoB) return isoB.localeCompare(isoA);
      return (b.sortOrder ?? 0) - (a.sortOrder ?? 0);
    });
  } else if (key === 'expenses') {
    copy.sort((a, b) => {
      const dateA = (a.item as unknown as ExpenseTicket).dateIso || '';
      const dateB = (b.item as unknown as ExpenseTicket).dateIso || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return (b.sortOrder ?? 0) - (a.sortOrder ?? 0);
    });
  } else {
    // shopping list: newest / highest sortOrder first
    copy.sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0));
  }
  return copy.map((e) => e.item);
}

function defaultSortOrderForNewItem(key: CollectionKey, fallbackIndex: number): number {
  const now = Date.now();
  if (key === 'blocks') return now + fallbackIndex;
  if (key === 'catalog') return -now - fallbackIndex; // New custom catalog items appear first
  return now + fallbackIndex; // Shopping, cravings, expenses sorted descending
}

function initialSeedSortOrder(key: CollectionKey, index: number, total: number): number {
  if (key === 'blocks' || key === 'catalog') return index;
  return total - index;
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
  isCloudSynced: boolean;
  syncBusy: boolean;
  syncError: string | null;
  firebaseProjectId: string;
  retryCloudSync: () => Promise<void>;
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

  // Firebase direct real-time sync state
  const [isCloudSynced, setIsCloudSynced] = useState<boolean>(false);
  const [syncBusy, setSyncBusy] = useState<boolean>(isFirebaseConfigured);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncAttempt, setSyncAttempt] = useState<number>(0);

  // Cache _sortOrder per collection item id so single-doc edits preserve order without touching neighbors
  const sortOrderMapRef = useRef<Record<CollectionKey, Map<string, number>>>({
    blocks: new Map(),
    catalog: new Map(),
    cravings: new Map(),
    shopping: new Map(),
    expenses: new Map(),
  });

  // Latest local refs for initial cloud seeding if Firestore collections are empty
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

  // Monitor browser online/offline state for accurate indicator in Walmart aisles
  useEffect(() => {
    const handleOffline = () => {
      setIsCloudSynced(false);
      setSyncError('Sin conexión a internet. Tus cambios se guardan localmente y se sincronizarán al volver la señal.');
    };
    const handleOnline = () => {
      setSyncError(null);
      setSyncAttempt((n) => n + 1);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Item-level differential sync to Firestore so concurrent edits on different phones never overwrite each other
  const syncCollectionDiff = useCallback(
    async <T extends { id: string }>(
      key: CollectionKey,
      prevItems: T[],
      nextItems: T[]
    ) => {
      if (!db) return;
      const colName = COLLECTION_NAMES[key];
      const orderMap = sortOrderMapRef.current[key];

      const prevById = new Map(prevItems.map((item) => [item.id, item]));
      const nextById = new Map(nextItems.map((item) => [item.id, item]));

      const toUpsert: Array<{ item: T; sortOrder: number }> = [];
      const toDelete: string[] = [];

      nextItems.forEach((item, idx) => {
        const existing = prevById.get(item.id);
        if (!existing) {
          const order = orderMap.get(item.id) ?? defaultSortOrderForNewItem(key, idx);
          orderMap.set(item.id, order);
          toUpsert.push({ item, sortOrder: order });
        } else if (JSON.stringify(existing) !== JSON.stringify(item)) {
          const order = orderMap.get(item.id) ?? defaultSortOrderForNewItem(key, idx);
          orderMap.set(item.id, order);
          toUpsert.push({ item, sortOrder: order });
        }
      });

      prevItems.forEach((item) => {
        if (!nextById.has(item.id)) {
          toDelete.push(item.id);
          orderMap.delete(item.id);
        }
      });

      if (toUpsert.length === 0 && toDelete.length === 0) return;

      try {
        const totalOps = toUpsert.length + toDelete.length;
        if (totalOps === 1) {
          if (toUpsert.length === 1) {
            const { item, sortOrder } = toUpsert[0];
            const payload = sanitizeDocumentData({
              ...item,
              _sortOrder: sortOrder,
            });
            await setDoc(doc(db, colName, item.id), {
              ...payload,
              updatedAt: serverTimestamp(),
            });
          } else {
            await deleteDoc(doc(db, colName, toDelete[0]));
          }
        } else {
          // Chunk into batches of 400 (well under Firestore's 500-write batch limit)
          const ops: Array<
            | { type: 'set'; item: T; sortOrder: number }
            | { type: 'delete'; id: string }
          > = [
            ...toUpsert.map((u) => ({ type: 'set' as const, item: u.item, sortOrder: u.sortOrder })),
            ...toDelete.map((id) => ({ type: 'delete' as const, id })),
          ];

          for (let i = 0; i < ops.length; i += 400) {
            const chunk = ops.slice(i, i + 400);
            const batch = writeBatch(db);
            for (const op of chunk) {
              if (op.type === 'set') {
                const payload = sanitizeDocumentData({
                  ...op.item,
                  _sortOrder: op.sortOrder,
                });
                batch.set(doc(db, colName, op.item.id), {
                  ...payload,
                  updatedAt: serverTimestamp(),
                });
              } else {
                batch.delete(doc(db, colName, op.id));
              }
            }
            await batch.commit();
          }
        }
        setIsCloudSynced(true);
        setSyncError(null);
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, colName);
        setIsCloudSynced(false);
        setSyncError(
          'No se pudo guardar en Firebase ahora (respaldo local activo en este dispositivo).'
        );
      }
    },
    []
  );

  // Connect directly to outlets-lore Firestore collections on mount + seed initial data once if empty
  useEffect(() => {
    const firestore = db;
    if (!firestore) {
      setSyncBusy(false);
      setIsCloudSynced(false);
      return;
    }

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const startSync = async () => {
      setSyncBusy(true);
      setSyncError(null);

      try {
        // 1. Seed initial collections once if this Firebase project doesn't have super_morfi_* data yet
        const metaRef = doc(firestore, COLLECTIONS.meta, 'seed_state');
        const metaSnap = await getDoc(metaRef);

        if (!metaSnap.exists() && !cancelled) {
          const current = latestDataRef.current;
          const seeds: Array<{ key: CollectionKey; items: Array<{ id: string }> }> = [
            { key: 'blocks', items: current.blocks },
            { key: 'catalog', items: current.catalog },
            { key: 'shopping', items: current.shoppingList },
            { key: 'cravings', items: current.cravings },
            { key: 'expenses', items: current.expenses },
          ];

          const batch = writeBatch(firestore);
          for (const seed of seeds) {
            const colName = COLLECTION_NAMES[seed.key];
            const existingSnap = await getDocs(collection(firestore, colName));
            if (existingSnap.empty) {
              const total = seed.items.length;
              seed.items.forEach((item, idx) => {
                const order = initialSeedSortOrder(seed.key, idx, total);
                sortOrderMapRef.current[seed.key].set(item.id, order);
                const payload = sanitizeDocumentData({
                  ...item,
                  _sortOrder: order,
                });
                batch.set(doc(firestore, colName, item.id), {
                  ...payload,
                  updatedAt: serverTimestamp(),
                });
              });
            }
          }
          batch.set(metaRef, {
            seeded: true,
            version: 1,
            app: 'super_morfi_disney',
            seededAt: serverTimestamp(),
          });
          await batch.commit();
        }

        if (cancelled) return;

        // 2. Attach real-time listeners to all 5 app-specific collections
        const attachListener = <T extends { id: string }>(
          key: CollectionKey,
          setter: React.Dispatch<React.SetStateAction<T[]>>
        ) => {
          const colName = COLLECTION_NAMES[key];
          const unsub = onSnapshot(
            collection(firestore, colName),
            (snap) => {
              const orderMap = sortOrderMapRef.current[key];
              const entries = snap.docs.map((d) => {
                const parsed = stripMetaFields<T>(
                  d.data() as Record<string, unknown>,
                  d.id
                );
                if (typeof parsed.sortOrder === 'number') {
                  orderMap.set(parsed.item.id, parsed.sortOrder);
                }
                return parsed;
              });

              const sorted = sortRecords<T>(key, entries);

              // Preserve upgrade if cloud still had untouched legacy 2-block schedule
              if (
                key === 'blocks' &&
                isLegacyTwoBlockSchedule(sorted as unknown as ShoppingBlock[])
              ) {
                setter(INITIAL_BLOCKS as unknown as T[]);
                void syncCollectionDiff(
                  'blocks',
                  sorted as unknown as ShoppingBlock[],
                  INITIAL_BLOCKS
                );
              } else {
                setter(sorted);
              }

              setIsCloudSynced(navigator.onLine);
              setSyncBusy(false);
              setSyncError(null);
            },
            (err) => {
              logFirestoreError(err, OperationType.LIST, colName);
              setIsCloudSynced(false);
              setSyncBusy(false);
              setSyncError(
                'Sin sincronización en vivo con Firebase. Tus datos siguen guardados localmente.'
              );
            }
          );
          unsubs.push(unsub);
        };

        attachListener<ShoppingBlock>('blocks', setBlocks);
        attachListener<CatalogItem>('catalog', setCatalog);
        attachListener<ShoppingListItem>('shopping', setShoppingList);
        attachListener<CravingItem>('cravings', setCravings);
        attachListener<ExpenseTicket>('expenses', setExpenses);
      } catch (err) {
        if (!cancelled) {
          logFirestoreError(err, OperationType.GET, COLLECTIONS.meta);
          setIsCloudSynced(false);
          setSyncBusy(false);
          setSyncError(
            'Modo sin conexión: usando respaldo local (localStorage). Tocá "Reintentar" cuando vuelva internet.'
          );
        }
      }
    };

    void startSync();

    return () => {
      cancelled = true;
      for (const unsub of unsubs) unsub();
    };
  }, [syncAttempt, syncCollectionDiff]);

  const retryCloudSync = useCallback(async () => {
    setSyncBusy(true);
    setSyncError(null);
    const ok = await testFirestoreConnection();
    if (!ok) {
      setSyncBusy(false);
      setIsCloudSynced(false);
      setSyncError(
        'Todavía sin acceso a Firestore. Revisá la conexión a internet o las reglas del proyecto.'
      );
      return;
    }
    setSyncAttempt((n) => n + 1);
    showToast('Sincronización en tiempo real reconectada');
  }, [showToast]);

  // Keep activeBlockId valid if blocks change from cloud
  useEffect(() => {
    if (blocks.length > 0 && !blocks.some((b) => b.id === activeBlockId)) {
      setActiveBlockId(blocks[0].id);
    }
  }, [blocks, activeBlockId]);

  const setActiveMember = useCallback(
    (member: GroupMember) => {
      setActiveMemberState(member);
      showToast(`Perfil activo: ${member}`);
    },
    [showToast]
  );

  // ======================== MUTATION HELPERS ========================
  const commitBlocks = useCallback(
    (updater: (prev: ShoppingBlock[]) => ShoppingBlock[]) => {
      setBlocks((prev) => {
        const next = updater(prev);
        void syncCollectionDiff('blocks', prev, next);
        return next;
      });
    },
    [syncCollectionDiff]
  );

  const commitCatalog = useCallback(
    (updater: (prev: CatalogItem[]) => CatalogItem[]) => {
      setCatalog((prev) => {
        const next = updater(prev);
        void syncCollectionDiff('catalog', prev, next);
        return next;
      });
    },
    [syncCollectionDiff]
  );

  const commitShopping = useCallback(
    (updater: (prev: ShoppingListItem[]) => ShoppingListItem[]) => {
      setShoppingList((prev) => {
        const next = updater(prev);
        void syncCollectionDiff('shopping', prev, next);
        return next;
      });
    },
    [syncCollectionDiff]
  );

  const commitCravings = useCallback(
    (updater: (prev: CravingItem[]) => CravingItem[]) => {
      setCravings((prev) => {
        const next = updater(prev);
        void syncCollectionDiff('cravings', prev, next);
        return next;
      });
    },
    [syncCollectionDiff]
  );

  const commitExpenses = useCallback(
    (updater: (prev: ExpenseTicket[]) => ExpenseTicket[]) => {
      setExpenses((prev) => {
        const next = updater(prev);
        void syncCollectionDiff('expenses', prev, next);
        return next;
      });
    },
    [syncCollectionDiff]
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
                    unitNote: c.unitNote,
                    yieldLabel: inferYieldLabel(c),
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
    // Reset sort order maps for clean deterministic ordering
    (['blocks', 'catalog', 'shopping', 'cravings', 'expenses'] as CollectionKey[]).forEach(
      (k) => sortOrderMapRef.current[k].clear()
    );
    INITIAL_BLOCKS.forEach((b, i) => sortOrderMapRef.current.blocks.set(b.id, i));
    INITIAL_CATALOG.forEach((c, i) => sortOrderMapRef.current.catalog.set(c.id, i));
    INITIAL_SHOPPING_LIST.forEach((s, i) =>
      sortOrderMapRef.current.shopping.set(s.id, INITIAL_SHOPPING_LIST.length - i)
    );
    INITIAL_CRAVINGS.forEach((c, i) =>
      sortOrderMapRef.current.cravings.set(c.id, INITIAL_CRAVINGS.length - i)
    );
    INITIAL_EXPENSES.forEach((e, i) =>
      sortOrderMapRef.current.expenses.set(e.id, INITIAL_EXPENSES.length - i)
    );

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
      isCloudSynced,
      syncBusy,
      syncError,
      firebaseProjectId: FIREBASE_PROJECT_ID,
      retryCloudSync,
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
      isCloudSynced,
      syncBusy,
      syncError,
      retryCloudSync,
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
