import { toSafeString } from './utils/string.ts';
export interface IndexedDbKvStoreOptions {
    name: string;
    storeName?: string;
}

export interface IndexedDbKvStore {
    readonly name: string;
    readonly storeName: string;
    ready(): Promise<void>;
    getItem<T = unknown>(key: string): Promise<T | null>;
    setItem<T = unknown>(key: string, value: T): Promise<T>;
    removeItem(key: string): Promise<void>;
    keys(): Promise<string[]>;
}

const DEFAULT_STORE_NAME = 'keyvaluepairs';

function openIdb(name: string, storeName: string, version?: number): Promise<IDBDatabase> {
    if (typeof globalThis.indexedDB === 'undefined') {
        return Promise.reject(new Error('IndexedDB is unavailable'));
    }

    return new Promise<IDBDatabase>((resolve, reject) => {
        const request = version === undefined
            ? globalThis.indexedDB.open(name)
            : globalThis.indexedDB.open(name, version);

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(storeName)) {
                db.createObjectStore(storeName);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error(`Failed to open IndexedDB database "${name}"`));
        request.onblocked = () => reject(new Error(`IndexedDB database "${name}" is blocked`));
    });
}

/**
 * Minimal native IndexedDB key-value store compatible with legacy localforage
 * databases (default object store `keyvaluepairs`, out-of-line string keys,
 * `null` returned for missing entries).
 */
export function createIndexedDbKvStore(options: IndexedDbKvStoreOptions): IndexedDbKvStore {
    const name = options.name;
    const storeName = options.storeName ?? DEFAULT_STORE_NAME;
    let dbPromise: Promise<IDBDatabase> | null = null;

    const resetConnection = () => {
        dbPromise = null;
    };

    function getDatabase(): Promise<IDBDatabase> {
        if (!dbPromise) {
            dbPromise = (async () => {
                let db = await openIdb(name, storeName);
                if (!db.objectStoreNames.contains(storeName)) {
                    const nextVersion = db.version + 1;
                    db.close();
                    db = await openIdb(name, storeName, nextVersion);
                }
                db.onversionchange = () => {
                    db.close();
                    resetConnection();
                };
                db.onclose = resetConnection;
                return db;
            })().catch((error: unknown) => {
                resetConnection();
                throw error;
            });
        }
        return dbPromise;
    }

    async function ready(): Promise<void> {
        await getDatabase();
    }

    async function getItem<T = unknown>(key: string): Promise<T | null> {
        const db = await getDatabase();
        return new Promise<T | null>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(key);
            let value: T | null = null;
            request.onsuccess = () => {
                value = request.result === undefined ? null : (request.result as T);
            };
            transaction.oncomplete = () => resolve(value);
            transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB read aborted'));
            transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB read failed'));
        });
    }

    async function setItem<T = unknown>(key: string, value: T): Promise<T> {
        const db = await getDatabase();
        const storedValue = value === undefined ? null : value;
        return new Promise<T>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            let failure: unknown;
            let request: IDBRequest<IDBValidKey> | undefined;
            try {
                request = store.put(storedValue, key);
            } catch (error) {
                failure = error;
                try {
                    transaction.abort();
                } catch {
                    // Ignore abort errors when transaction is already inactive.
                }
                reject(error);
                return;
            }
            transaction.oncomplete = () => resolve(value);
            transaction.onabort = () => reject(failure ?? transaction.error ?? request?.error ?? new Error('IndexedDB write aborted'));
            transaction.onerror = () => reject(failure ?? transaction.error ?? request?.error ?? new Error('IndexedDB write failed'));
        });
    }

    async function removeItem(key: string): Promise<void> {
        const db = await getDatabase();
        return new Promise<void>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(key);
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB delete aborted'));
            transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB delete failed'));
        });
    }

    async function keys(): Promise<string[]> {
        const db = await getDatabase();
        return new Promise<string[]>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.getAllKeys();
            let result: string[] = [];
            request.onsuccess = () => {
                result = request.result.map(entry => toSafeString(entry));
            };
            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB keys read aborted'));
            transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('IndexedDB keys read failed'));
        });
    }

    return {
        name,
        storeName,
        ready,
        getItem,
        setItem,
        removeItem,
        keys,
    };
}
