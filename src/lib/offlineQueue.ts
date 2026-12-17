import { openDB, type DBSchema } from 'idb';

export interface QueuedMutation {
  id?: number;
  url: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  createdAt: number;
}

interface EainShinMaDB extends DBSchema {
  apiCache: {
    key: string;
    value: { key: string; data: unknown; updatedAt: number };
  };
  mutationQueue: {
    key: number;
    value: QueuedMutation;
  };
}

const DB_NAME = 'eain-shin-ma-offline';
const DB_VERSION = 1;

async function getDb() {
  return openDB<EainShinMaDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('apiCache')) {
        db.createObjectStore('apiCache', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('mutationQueue')) {
        db.createObjectStore('mutationQueue', {
          keyPath: 'id',
          autoIncrement: true,
        });
      }
    },
  });
}

export async function cacheApiResponse<T>(key: string, data: T): Promise<void> {
  try {
    const db = await getDb();
    await db.put('apiCache', { key, data, updatedAt: Date.now() });
  } catch (err) {
    console.warn('IndexedDB cache write skipped:', err);
  }
}

export async function getCachedApiResponse<T>(key: string): Promise<T | null> {
  try {
    const db = await getDb();
    const record = await db.get('apiCache', key);
    return (record?.data as T) ?? null;
  } catch {
    return null;
  }
}

export async function queueOfflineMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt'>,
): Promise<void> {
  const db = await getDb();
  await db.add('mutationQueue', {
    ...mutation,
    createdAt: Date.now(),
  });
}

export async function getPendingMutationCount(): Promise<number> {
  try {
    const db = await getDb();
    return await db.count('mutationQueue');
  } catch {
    return 0;
  }
}

export async function flushOfflineMutations(
  fetchFn: (url: string, init: RequestInit) => Promise<Response>,
): Promise<number> {
  const db = await getDb();
  const items = await db.getAll('mutationQueue');
  let synced = 0;

  for (const item of items) {
    try {
      const res = await fetchFn(item.url, {
        method: item.method,
        body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        if (item.id !== undefined) {
          await db.delete('mutationQueue', item.id);
        }
        if (res.ok) synced += 1;
      }
    } catch {
      // Stop flushing if network drops again
      break;
    }
  }
  return synced;
}
