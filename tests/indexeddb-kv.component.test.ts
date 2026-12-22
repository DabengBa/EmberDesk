import { afterEach, describe, expect, test } from 'vitest';
import { createIndexedDbKvStore } from '../app/lib/indexeddb-kv';
import { createIndexedDbDeleteAtomic } from '../app/lib/chat-recovery-drafts';

const createdDbs: string[] = [];

function uniqueDbName(prefix: string): string {
    const name = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    createdDbs.push(name);
    return name;
}

async function deleteDb(name: string): Promise<void> {
    await new Promise<void>(resolve => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
    });
}

afterEach(async () => {
    while (createdDbs.length > 0) {
        const name = createdDbs.pop();
        if (name) {
            await deleteDb(name);
        }
    }
});

describe('createIndexedDbKvStore', () => {
    test('supports getItem, setItem, keys, removeItem and null semantics for missing/undefined values', async () => {
        const dbName = uniqueDbName('kv_basic');
        const store = createIndexedDbKvStore({ name: dbName });

        expect(await store.getItem('missing')).toBeNull();
        expect(await store.keys()).toEqual([]);

        await store.setItem('alpha', { count: 1, nested: ['x'] });
        await store.setItem('undef', undefined);

        expect(await store.getItem('alpha')).toEqual({ count: 1, nested: ['x'] });
        expect(await store.getItem('undef')).toBeNull();
        expect((await store.keys()).sort()).toEqual(['alpha', 'undef']);

        await store.removeItem('alpha');
        expect(await store.getItem('alpha')).toBeNull();
        expect(await store.keys()).toEqual(['undef']);
    });

    test('opens pre-existing high-version localforage-style databases without version downgrade errors', async () => {
        const dbName = uniqueDbName('kv_legacy_v4980');
        await new Promise<void>((resolve, reject) => {
            const req = indexedDB.open(dbName, 4980);
            req.onupgradeneeded = () => {
                req.result.createObjectStore('keyvaluepairs');
            };
            req.onsuccess = () => {
                const db = req.result;
                const tx = db.transaction('keyvaluepairs', 'readwrite');
                tx.objectStore('keyvaluepairs').put({ legacy: true }, 'recovery-v1:u:1');
                tx.oncomplete = () => {
                    db.close();
                    resolve();
                };
                tx.onerror = () => reject(tx.error);
            };
            req.onerror = () => reject(req.error);
        });

        const store = createIndexedDbKvStore({ name: dbName });
        expect(await store.getItem('recovery-v1:u:1')).toEqual({ legacy: true });
        await store.setItem('recovery-v1:u:2', { migrated: true });
        expect((await store.keys()).sort()).toEqual(['recovery-v1:u:1', 'recovery-v1:u:2']);
    });

    test('upgrades an existing database missing the keyvaluepairs object store', async () => {
        const dbName = uniqueDbName('kv_missing_store');
        await new Promise<void>((resolve, reject) => {
            const req = indexedDB.open(dbName, 2);
            req.onupgradeneeded = () => {
                req.result.createObjectStore('other_store');
            };
            req.onsuccess = () => {
                req.result.close();
                resolve();
            };
            req.onerror = () => reject(req.error);
        });

        const store = createIndexedDbKvStore({ name: dbName });
        await store.setItem('k', 'v');
        expect(await store.getItem('k')).toBe('v');
    });

    test('interoperates with createIndexedDbDeleteAtomic on the same database', async () => {
        const dbName = uniqueDbName('kv_atomic');
        const store = createIndexedDbKvStore({ name: dbName });
        const atomic = createIndexedDbDeleteAtomic(dbName, 'keyvaluepairs', () => store.ready());

        const candidate = {
            done: false,
            request: {
                avatar_url: 'alice.png',
                chatfile: 'chat1.jsonl',
                version: 'v1',
                operationId: 'op-1',
            },
        };
        const selected = await atomic.select('delete-v1:u:alice.png:chat1', candidate);
        expect(selected).toEqual(candidate);
        expect(await store.getItem('delete-v1:u:alice.png:chat1')).toEqual(candidate);

        await atomic.confirm('delete-v1:u:alice.png:chat1', 'op-1');
        expect(await store.getItem('delete-v1:u:alice.png:chat1')).toEqual({
            ...candidate,
            done: true,
        });
    });

    test('propagates synchronous IDBObjectStore.put QuotaExceededError cleanly', async () => {
        const dbName = uniqueDbName('kv_quota');
        const store = createIndexedDbKvStore({ name: dbName });
        await store.ready();

        const originalPut = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
            if (String(key).startsWith('delete-v1:')) {
                throw new DOMException('Storage full', 'QuotaExceededError');
            }
            return originalPut.call(this, value, key);
        };
        try {
            await expect(store.setItem('delete-v1:fail', { ok: false })).rejects.toMatchObject({
                name: 'QuotaExceededError',
            });
        } finally {
            IDBObjectStore.prototype.put = originalPut;
        }
    });
});
