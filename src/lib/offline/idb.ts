/**
 * A very small IndexedDB wrapper (no dependency, nothing newer than IndexedDB 2.0, which every
 * Chrome on Android has had for years). Two stores: the outbox of things not yet sent, and a
 * cache of the last answers the screens need to keep working without a signal.
 *
 * Every function resolves to a safe fallback when IndexedDB is unavailable (private mode, blocked
 * storage), so the app still works online; it just cannot queue.
 */

const DB_NAME = 'tractivity';
const DB_VERSION = 1;
export const OUTBOX = 'outbox';
export const CACHE = 'cache';

let opened: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (opened) return opened;
  opened = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      return resolve(null);
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(CACHE)) db.createObjectStore(CACHE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return opened;
}

function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function idbAll<T>(store: string): Promise<T[]> {
  const db = await open();
  if (!db) return [];
  try {
    return await wrap(db.transaction(store, 'readonly').objectStore(store).getAll());
  } catch {
    return [];
  }
}

export async function idbGet<T>(store: string, key: string): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  try {
    return await wrap(db.transaction(store, 'readonly').objectStore(store).get(key));
  } catch {
    return undefined;
  }
}

/** Returns false when the value could not be stored (so the caller can say so). */
export async function idbPut(store: string, value: unknown): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  try {
    await wrap(db.transaction(store, 'readwrite').objectStore(store).put(value));
    return true;
  } catch {
    return false;
  }
}

export async function idbDelete(store: string, key: string): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    await wrap(db.transaction(store, 'readwrite').objectStore(store).delete(key));
  } catch {
    // nothing to do: the entry is gone or unreachable either way
  }
}

export async function idbClear(store: string): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    await wrap(db.transaction(store, 'readwrite').objectStore(store).clear());
  } catch {
    // ignore
  }
}
