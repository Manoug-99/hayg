// js/sync.js — Reliable Online/Offline Synchronization Engine
(function () {
    let isSyncing = false;
    let currentState = navigator.onLine ? 'online' : 'offline';
    let retryTimer = null;

    function emitStatus(state, extra = {}) {
        currentState = state;
        window.dispatchEvent(
            new CustomEvent('hayg:sync-status', {
                detail: { state, ...extra }
            })
        );
    }

    function scheduleRetry() {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
            if (navigator.onLine) {
                window.HaygSync.flush();
            }
        }, 30000);
    }

    window.HaygSync = {
        getState() {
            return currentState;
        },

        async flush() {
            if (!navigator.onLine) {
                const count = await window.HaygOfflineDB?.getPendingCount().catch(() => 0);
                emitStatus('offline', { pendingCount: count });
                return { synced: 0, failed: 0, offline: true };
            }

            if (isSyncing) {
                return { synced: 0, failed: 0, busy: true };
            }

            const api = window.HaygAPI;
            const db = window.HaygOfflineDB;
            if (!api || !db) return { synced: 0, failed: 0 };

            const client = api.getClient();
            if (!client) return { synced: 0, failed: 0 };

            isSyncing = true;
            let syncedCount = 0;
            let failedCount = 0;

            try {
                const { data: { session } } = await client.auth.getSession();
                const user = session?.user || null;

                if (!user) {
                    const pendingAll = await db.getPendingCount();
                    emitStatus(navigator.onLine ? 'online' : 'offline', {
                        pendingCount: pendingAll,
                        needsAuth: pendingAll > 0
                    });
                    return { synced: 0, failed: 0, unauthenticated: true };
                }

                const items = await db.getPendingItems(user.id);
                if (!items.length) {
                    emitStatus('online', { pendingCount: 0 });
                    return { synced: 0, failed: 0 };
                }

                emitStatus('syncing', { pendingCount: items.length });

                for (const item of items) {
                    await db.updateQueueItem(item.id, { status: 'syncing' });
                    try {
                        let ok = false;
                        if (item.type === 'score') {
                            const score = Number(item.payload?.score);
                            if (!Number.isInteger(score) || score <= 0 || score > 50000) {
                                // Invalid/tampered local item — drop safely
                                await db.removeQueueItem(item.id);
                                continue;
                            }
                            ok = await api._submitScoreOnline(
                                item.gameName,
                                score,
                                item.payload?.roundId || null,
                                {
                                    silent: true,
                                    playDate: item.payload?.playDate || null,
                                    idempotencyKey: item.idempotencyKey
                                }
                            );
                        } else if (item.type === 'personal_best') {
                            const bestScore = Number(item.payload?.score);
                            const metric = item.payload?.metric || 'score';
                            if (!Number.isInteger(bestScore) || bestScore < 0) {
                                await db.removeQueueItem(item.id);
                                continue;
                            }
                            const res = await api._submitPersonalBestOnline(
                                item.gameName,
                                bestScore,
                                metric
                            );
                            ok = res !== null && res !== false;
                        }

                        if (ok) {
                            await db.removeQueueItem(item.id);
                            syncedCount += 1;
                        } else {
                            throw new Error('Server rejected or failed to confirm sync');
                        }
                    } catch (err) {
                        failedCount += 1;
                        await db.updateQueueItem(item.id, {
                            status: 'failed',
                            attempts: (item.attempts || 0) + 1,
                            lastError: err?.message || 'Sync error'
                        });
                    }
                }

                const remaining = await db.getPendingCount(user.id);

                if (failedCount > 0) {
                    emitStatus('failed', { pendingCount: remaining, syncedCount, failedCount });
                    scheduleRetry();
                } else if (syncedCount > 0) {
                    emitStatus('synced', { pendingCount: remaining, syncedCount });
                    if (typeof window.updateDashboardUI === 'function') {
                        window.updateDashboardUI(true);
                    }
                    if (typeof window.refreshUserProfileUI === 'function') {
                        window.refreshUserProfileUI();
                    }
                    if (typeof window.loadLeaderboard === 'function') {
                        window.loadLeaderboard();
                    }
                    setTimeout(() => {
                        if (navigator.onLine && !isSyncing) {
                            emitStatus('online', { pendingCount: remaining });
                        }
                    }, 3500);
                } else {
                    emitStatus('online', { pendingCount: remaining });
                }

                return { synced: syncedCount, failed: failedCount };
            } catch (err) {
                console.error('Sync flush error:', err);
                const remaining = await db.getPendingCount().catch(() => 0);
                emitStatus('failed', { pendingCount: remaining, error: err?.message });
                scheduleRetry();
                return { synced: syncedCount, failed: failedCount + 1 };
            } finally {
                isSyncing = false;
            }
        }
    };

    window.addEventListener('online', () => {
        window.HaygSync.flush();
    });

    window.addEventListener('offline', async () => {
        const count = await window.HaygOfflineDB?.getPendingCount().catch(() => 0);
        emitStatus('offline', { pendingCount: count });
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event) => {
            if (event.data && event.data.type === 'HAYG_TRIGGER_SYNC') {
                window.HaygSync.flush();
            }
        });
    }

    window.addEventListener('load', () => {
        setTimeout(async () => {
            if (navigator.onLine) {
                window.HaygSync.flush();
            } else {
                const count = await window.HaygOfflineDB?.getPendingCount().catch(() => 0);
                emitStatus('offline', { pendingCount: count });
            }
        }, 1200);
    });
})();
