// js/offline-db.js — IndexedDB storage for offline cache and synchronization queue
(function () {
    const DB_NAME = 'hayg_pwa_db';
    const DB_VERSION = 1;
    const STORE_QUEUE = 'sync_queue';
    const STORE_CACHE = 'local_cache';

    let dbPromise = null;

    function openDB() {
        if (dbPromise) return dbPromise;
        if (!('indexedDB' in window)) {
            return Promise.reject(new Error('IndexedDB is not supported'));
        }
        dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_QUEUE)) {
                    const queueStore = db.createObjectStore(STORE_QUEUE, {
                        keyPath: 'id',
                        autoIncrement: true
                    });
                    queueStore.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
                    queueStore.createIndex('status', 'status', { unique: false });
                    queueStore.createIndex('userId', 'userId', { unique: false });
                }
                if (!db.objectStoreNames.contains(STORE_CACHE)) {
                    db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return dbPromise;
    }

    function generateIdempotencyKey() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return `hayg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }

    async function withStore(storeName, mode, fn) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, mode);
            const store = tx.objectStore(storeName);
            let result;
            try {
                result = fn(store);
            } catch (err) {
                reject(err);
                return;
            }
            tx.oncomplete = () => {
                if (result && typeof result.result !== 'undefined') {
                    resolve(result.result);
                } else {
                    resolve(result);
                }
            };
            tx.onerror = () => reject(tx.error);
        });
    }

    window.HaygOfflineDB = {
        async enqueue(item) {
            const record = {
                idempotencyKey: item.idempotencyKey || generateIdempotencyKey(),
                type: item.type,
                userId: item.userId || null,
                gameName: item.gameName,
                payload: item.payload || {},
                createdAt: item.createdAt || Date.now(),
                status: 'pending',
                attempts: 0,
                lastError: null
            };

            const id = await withStore(STORE_QUEUE, 'readwrite', (store) => store.add(record));

            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                navigator.serviceWorker.ready
                    .then((reg) => reg.sync.register('hayg-sync-scores'))
                    .catch(() => {});
            }

            window.dispatchEvent(new CustomEvent('hayg:queue-changed'));
            return { ...record, id };
        },

        async getPendingItems(userId = null) {
            const items = await withStore(STORE_QUEUE, 'readonly', (store) => store.getAll());
            return (items || [])
                .filter((item) => item.status === 'pending' || item.status === 'failed')
                .filter((item) => !userId || item.userId === userId)
                .sort((a, b) => a.createdAt - b.createdAt);
        },

        async getPendingCount(userId = null) {
            try {
                const items = await this.getPendingItems(userId);
                return items.length;
            } catch {
                return 0;
            }
        },

        async getPendingScoreSummary(userId = null) {
            try {
                const items = await this.getPendingItems(userId);
                const summary = { total: 0, byGame: {}, count: items.length };
                for (const item of items) {
                    if (item.type === 'score') {
                        const pts = Number(item.payload?.score) || 0;
                        summary.total += pts;
                        summary.byGame[item.gameName] = (summary.byGame[item.gameName] || 0) + pts;
                    }
                }
                return summary;
            } catch {
                return { total: 0, byGame: {}, count: 0 };
            }
        },

        async updateQueueItem(id, patch) {
            const db = await openDB();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_QUEUE, 'readwrite');
                const store = tx.objectStore(STORE_QUEUE);
                const getReq = store.get(id);
                getReq.onsuccess = () => {
                    const existing = getReq.result;
                    if (!existing) {
                        resolve(null);
                        return;
                    }
                    const updated = { ...existing, ...patch };
                    store.put(updated);
                };
                tx.oncomplete = () => {
                    window.dispatchEvent(new CustomEvent('hayg:queue-changed'));
                    resolve(true);
                };
                tx.onerror = () => reject(tx.error);
            });
        },

        async removeQueueItem(id) {
            await withStore(STORE_QUEUE, 'readwrite', (store) => store.delete(id));
            window.dispatchEvent(new CustomEvent('hayg:queue-changed'));
        },

        async setCache(key, data) {
            try {
                await withStore(STORE_CACHE, 'readwrite', (store) =>
                    store.put({ key, data, updatedAt: Date.now() })
                );
            } catch (err) {
                console.warn('OfflineDB setCache failed:', err);
            }
        },

        async getCache(key) {
            try {
                const record = await withStore(STORE_CACHE, 'readonly', (store) => store.get(key));
                return record || null;
            } catch {
                return null;
            }
        }
    };
})();
