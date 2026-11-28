// js/pwa.js — Service Worker lifecycle, App Updates, Connection Status UI & Native Install Prompt
(function () {
    const INSTALL_DISMISS_KEY = 'hayg_install_dismissed_at';
    const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

    let deferredInstallPrompt = null;
    let waitingWorker = null;
    let refreshing = false;
    let netPillEl = null;
    let hidePillTimer = null;

    function isStandalone() {
        return window.matchMedia('(display-mode: standalone)').matches ||
            window.navigator.standalone === true;
    }

    function isIOS() {
        return !window.MSStream && /iPad|iPhone|iPod/.test(navigator.userAgent);
    }

    function isHomePage() {
        const path = window.location.pathname;
        return path === '/' || path.endsWith('/index.html') || path.endsWith('index.html');
    }

    function wasInstallDismissedRecently() {
        try {
            const raw = localStorage.getItem(INSTALL_DISMISS_KEY);
            if (!raw) return false;
            const ts = parseInt(raw, 10);
            return Number.isFinite(ts) && (Date.now() - ts) < DISMISS_COOLDOWN_MS;
        } catch {
            return false;
        }
    }

    function markInstallDismissed() {
        try {
            localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
        } catch {
            // Ignore storage errors
        }
    }

    // --- CONNECTION STATUS PILL ---
    function ensureNetPill() {
        if (netPillEl) return netPillEl;
        netPillEl = document.createElement('div');
        netPillEl.className = 'hayg-net-pill';
        netPillEl.setAttribute('role', 'status');
        netPillEl.setAttribute('aria-live', 'polite');
        netPillEl.innerHTML = `
            <span class="hayg-net-dot" aria-hidden="true"></span>
            <span class="hayg-net-text"></span>
            <button type="button" class="hayg-net-retry" hidden>Կրկին փորձել</button>
        `;
        netPillEl.querySelector('.hayg-net-retry').addEventListener('click', () => {
            if (window.HaygSync) {
                window.HaygSync.flush();
            }
        });
        document.body.appendChild(netPillEl);
        return netPillEl;
    }

    function updateNetPill(state, detail = {}) {
        if (!document.body) return;
        const pill = ensureNetPill();
        const textEl = pill.querySelector('.hayg-net-text');
        const retryBtn = pill.querySelector('.hayg-net-retry');

        if (hidePillTimer) {
            clearTimeout(hidePillTimer);
            hidePillTimer = null;
        }

        const pendingCount = Number(detail.pendingCount) || 0;
        pill.dataset.state = state;
        retryBtn.hidden = state !== 'failed';

        if (state === 'offline') {
            textEl.textContent = pendingCount > 0
                ? `Անցանց (${pendingCount} սպասող)`
                : 'Անցանց';
            pill.classList.add('show');
        } else if (state === 'syncing') {
            textEl.textContent = 'Կը համաժամանակեցուի...';
            pill.classList.add('show');
        } else if (state === 'synced') {
            textEl.textContent = 'Համաժամանակեցումը աւարտեցաւ';
            pill.classList.add('show');
            hidePillTimer = setTimeout(() => {
                pill.classList.remove('show');
            }, 3000);
        } else if (state === 'failed') {
            textEl.textContent = 'Համաժամանակեցումը ձախողեցաւ';
            pill.classList.add('show');
        } else {
            pill.classList.remove('show');
        }
    }

    window.addEventListener('hayg:sync-status', (event) => {
        const detail = event.detail || {};
        updateNetPill(detail.state || 'online', detail);
    });

    // --- APP UPDATE BANNER ---
    function showUpdateBanner(worker) {
        waitingWorker = worker;
        if (document.getElementById('hayg-update-banner')) return;

        const banner = document.createElement('div');
        banner.id = 'hayg-update-banner';
        banner.className = 'hayg-pwa-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Յաւելուածի թարմացում');
        banner.innerHTML = `
            <img class="hayg-pwa-banner-icon" src="pics/brand/icon-192.png" alt="" width="44" height="44">
            <div class="hayg-pwa-banner-body">
                <div class="hayg-pwa-banner-title">Նոր տարբերակ հասանելի է</div>
                <div class="hayg-pwa-banner-desc">Թարմացուցէ՛ք Հայկը՝ վերջին բարելաւումները ստանալու համար։</div>
            </div>
            <div class="hayg-pwa-banner-actions">
                <button type="button" class="hayg-pwa-btn-ghost" id="hayg-update-later">Ուշ</button>
                <button type="button" class="hayg-pwa-btn-primary" id="hayg-update-apply">Թարմացնել</button>
            </div>
        `;
        document.body.appendChild(banner);
        requestAnimationFrame(() => banner.classList.add('show'));

        banner.querySelector('#hayg-update-later').addEventListener('click', () => {
            banner.classList.remove('show');
            setTimeout(() => banner.remove(), 250);
        });

        banner.querySelector('#hayg-update-apply').addEventListener('click', () => {
            if (waitingWorker) {
                waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            }
            banner.classList.remove('show');
        });
    }

    // --- CUSTOM INSTALL PROMPT ---
    function showIOSInstallSheet() {
        let modal = document.getElementById('hayg-ios-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'hayg-ios-modal';
            modal.className = 'hayg-ios-modal';
            modal.innerHTML = `
                <div class="hayg-ios-sheet" role="dialog" aria-modal="true" aria-label="Տեղադրել Հայկը iOS-ի վրայ">
                    <div style="display:flex;align-items:center;gap:12px;">
                        <img src="pics/brand/icon-192.png" alt="" width="48" height="48" style="border-radius:12px;">
                        <div>
                            <div class="hayg-pwa-banner-title">Տեղադրել Հայկը</div>
                            <div class="hayg-pwa-banner-desc">Խաղցէ՛ք ամբողջ էկրանով եւ առանց համացանցի</div>
                        </div>
                    </div>
                    <div class="hayg-ios-steps">
                        <div class="hayg-ios-step">
                            <span class="hayg-ios-step-num">1</span>
                            <span>Սեղմեցէ՛ք Safari-ի <strong>Share</strong> (Կիսուիլ) կոճակը ներքեւը։</span>
                        </div>
                        <div class="hayg-ios-step">
                            <span class="hayg-ios-step-num">2</span>
                            <span>Ընտրեցէ՛ք <strong>Add to Home Screen</strong> (Աւելցնել Հիմնական Էկրանին)։</span>
                        </div>
                        <div class="hayg-ios-step">
                            <span class="hayg-ios-step-num">3</span>
                            <span>Սեղմեցէ՛ք <strong>Add</strong>՝ վերը աջ կողմը։</span>
                        </div>
                    </div>
                    <button type="button" class="hayg-pwa-btn-primary" id="hayg-ios-close" style="width:100%;min-height:44px;">Հասկցայ</button>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal || e.target.id === 'hayg-ios-close') {
                    modal.classList.remove('show');
                    markInstallDismissed();
                }
            });
        }
        requestAnimationFrame(() => modal.classList.add('show'));
    }

    function showInstallBanner(mode) {
        if (isStandalone() || wasInstallDismissedRecently() || !isHomePage()) return;
        if (document.getElementById('hayg-install-banner')) return;

        const banner = document.createElement('div');
        banner.id = 'hayg-install-banner';
        banner.className = 'hayg-pwa-banner';
        banner.innerHTML = `
            <img class="hayg-pwa-banner-icon" src="pics/brand/icon-192.png" alt="Հայկ" width="44" height="44">
            <div class="hayg-pwa-banner-body">
                <div class="hayg-pwa-banner-title">Տեղադրել Հայկ յաւելուածը</div>
                <div class="hayg-pwa-banner-desc">Արագ մուտք եւ անցանց խաղեր ձեր հեռախօսէն։</div>
            </div>
            <div class="hayg-pwa-banner-actions">
                <button type="button" class="hayg-pwa-btn-ghost" id="hayg-install-dismiss">Ոչ</button>
                <button type="button" class="hayg-pwa-btn-primary" id="hayg-install-accept">Տեղադրել</button>
            </div>
        `;
        document.body.appendChild(banner);
        requestAnimationFrame(() => banner.classList.add('show'));

        const closeBanner = () => {
            banner.classList.remove('show');
            setTimeout(() => banner.remove(), 250);
        };

        banner.querySelector('#hayg-install-dismiss').addEventListener('click', () => {
            markInstallDismissed();
            closeBanner();
        });

        banner.querySelector('#hayg-install-accept').addEventListener('click', async () => {
            if (mode === 'ios') {
                closeBanner();
                showIOSInstallSheet();
                return;
            }
            if (!deferredInstallPrompt) {
                closeBanner();
                return;
            }
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice.catch(() => null);
            deferredInstallPrompt = null;
            if (!choice || choice.outcome !== 'accepted') {
                markInstallDismissed();
            }
            closeBanner();
        });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        setTimeout(() => showInstallBanner('native'), 2200);
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        const banner = document.getElementById('hayg-install-banner');
        if (banner) banner.remove();
    });

    // --- SERVICE WORKER REGISTRATION & UPDATE DETECTION ---
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            window.location.reload();
        });

        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then((reg) => {
                    if (reg.waiting) {
                        showUpdateBanner(reg.waiting);
                    }
                    reg.addEventListener('updatefound', () => {
                        const newWorker = reg.installing;
                        if (!newWorker) return;
                        newWorker.addEventListener('statechange', () => {
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                                showUpdateBanner(newWorker);
                            }
                        });
                    });
                })
                .catch((err) => console.error('Service Worker registration failed:', err));
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.body.classList.add('hayg-pwa-ready');

        if (!navigator.onLine) {
            updateNetPill('offline', {});
        }

        if (isIOS() && !isStandalone() && isHomePage()) {
            setTimeout(() => showInstallBanner('ios'), 2800);
        }
    });
})();
