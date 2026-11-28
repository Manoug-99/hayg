// Hayg PWA Service Worker
const SW_VERSION = 'hayg-v1.0.0';
const SHELL_CACHE = `${SW_VERSION}-shell`;
const ASSET_CACHE = `${SW_VERSION}-assets`;
const FONT_CACHE = `${SW_VERSION}-fonts`;

const PRECACHE_URLS = [
  './',
  './index.html',
  './wordle.html',
  './hangman.html',
  './spelling-game.html',
  './spelling-bee.html',
  './typing-game.html',
  './ztype-game.html',
  './faces-game.html',
  './privacy-policy.html',
  './offline.html',
  './manifest.json',
  './css/shared.css',
  './css/pwa.css',
  './css/style.css',
  './css/index.css',
  './css/messaging.css',
  './css/wordle.css',
  './css/hangman.css',
  './css/spelling-game.css',
  './css/spelling-bee.css',
  './css/typing-game.css',
  './css/ztype-game.css',
  './css/faces-game.css',
  './js/offline-db.js',
  './js/sync.js',
  './js/pwa.js',
  './js/api.js',
  './js/app.js',
  './js/index.js',
  './js/custom-dropdown.js',
  './js/content-cycle.js',
  './js/words.js',
  './js/spelling-data.js',
  './js/wordle.js',
  './js/hangman.js',
  './js/spelling-game.js',
  './js/spelling-bee.js',
  './js/typing-game.js',
  './js/ztype-game.js',
  './js/faces-game.js',
  './js/messaging.js',
  './pics/brand/logo.svg',
  './pics/brand/logo.png',
  './pics/brand/icon-180.png',
  './pics/brand/icon-192.png',
  './pics/brand/icon-512.png',
  './pics/brand/icon-maskable-512.png',
  './pics/icons/back.svg',
  './pics/icons/play.svg',
  './pics/icons/sun.png',
  './pics/icons/night.png',
  './pics/icons/door.png',
  './pics/icons/info.png',
  './pics/icons/trophy.png',
  './pics/icons/videogame.png',
  './pics/icons/military-medal.png',
  './pics/icons/spelling-bee-icon.svg',
  './pics/streaks/fire-static.svg',
  './pics/profiles/profile-0-static.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Fault-tolerant precaching so a single missing optional asset doesn't abort SW install
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: 'reload' }));
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch (err) {
            // Ignore individual precache failure; runtime caching will still cover it
          }
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, ASSET_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => !validCaches.has(name))
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'hayg-sync-scores') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'HAYG_TRIGGER_SYNC' });
        });
      })
    );
  }
});

function isNavigationRequest(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

function isSupabaseApi(url) {
  return url.hostname.endsWith('.supabase.co') || url.hostname.endsWith('.supabase.in');
}

function isFontRequest(url) {
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

function isCdnScript(url) {
  return url.hostname === 'cdn.jsdelivr.net';
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offlinePage = await caches.match('./offline.html');
    if (offlinePage) return offlinePage;
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request)
    .then((networkResponse) => {
      if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => null);

  return cached || (await fetchPromise) || new Response('', { status: 504 });
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    return new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Supabase auth/database/RPC API calls in Service Worker
  if (isSupabaseApi(url)) {
    return;
  }

  // HTML page navigations: network-first with cache + offline.html fallback
  if (isNavigationRequest(request)) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Google Fonts: cache-first for font binaries, SWR for CSS
  if (isFontRequest(url)) {
    if (url.hostname === 'fonts.gstatic.com') {
      event.respondWith(cacheFirst(request, FONT_CACHE));
    } else {
      event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
    }
    return;
  }

  // Supabase JS SDK CDN: stale-while-revalidate so window.supabase loads offline
  if (isCdnScript(url)) {
    event.respondWith(staleWhileRevalidate(request, ASSET_CACHE));
    return;
  }

  // Same-origin static assets (CSS, JS, images, SVGs): stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
  }
});
