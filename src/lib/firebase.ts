import { getApp, getApps, initializeApp } from 'firebase/app';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

const firebaseConfig = {
  apiKey: 'AIzaSyCLCCxdKx7kHhjsY3ZxqvU5OwH3HFk_RqY',
  authDomain: 'outlets-lore.firebaseapp.com',
  projectId: 'outlets-lore',
  storageBucket: 'outlets-lore.firebasestorage.app',
  messagingSenderId: '49933237',
  appId: '1:49933237:web:2906560cd83ad3e54e47fc',
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export const COLLECTIONS = {
  shopping: 'super_morfi_items',
  cravings: 'super_morfi_antojos',
  expenses: 'super_morfi_gastos',
  blocks: 'super_morfi_bloques',
  catalog: 'super_morfi_catalogo',
  meta: 'super_morfi_meta',
} as const;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

const app = isFirebaseConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const db = app ? getFirestore(app) : null;

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (!db) return false;
  try {
    await getDocFromServer(doc(db, COLLECTIONS.meta, 'connection_check'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.warn('Firestore offline: usando respaldo local en localStorage.');
      return false;
    }
    // Non-offline errors (e.g. doc doesn't exist or rules on test path) still mean network reached Firebase
    return !msg.includes('permission-denied') && !msg.includes('PERMISSION_DENIED');
  }
}

/**
 * Recursively removes undefined values because Firestore rejects undefined fields.
 */
export function sanitizeDocumentData<T>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T;
}
