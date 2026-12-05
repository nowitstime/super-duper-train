/**
 * Supply Tally Offline-First Service Worker
 * Uses relative paths so it works identically at `/` and GitHub Pages `/<repo>/`.
 */

const CACHE_NAME = 'supply-tally-v4';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icons/favicon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512.svg',
  './styles/tokens.css',
  './styles/base.css',
  './styles/layout.css',
  './styles/components.css',
  './src/main.js',
  './src/config/defaults.js',
  './src/core/math.js',
  './src/core/formula.js',
  './src/core/state.js',
  './src/services/audio.js',
  './src/services/config.js',
  './src/services/catalog.js',
  './src/services/webhook.js',
  './src/ui/dom.js',
  './src/ui/gestures.js',
  './src/ui/toast.js',
  './src/ui/cardView.js',
  './src/ui/stepSheet.js',
  './src/ui/reviewOverlay.js',
  './src/ui/modals.js',
  './src/ui/settingsModal.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // For navigations (including ?api=... setup links), try network first with offline shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Stale-while-revalidate for same-origin app assets: answer instantly from cache,
  // but always refresh the cached copy in the background so a deploy reaches phones
  // on the next launch even if CACHE_NAME wasn't bumped (and JS never lags the HTML
  // by more than one launch).
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached || caches.match('./index.html'));

      if (cached) {
        event.waitUntil(network.catch(() => {}));
        return cached;
      }
      return network;
    }),
  );
});
