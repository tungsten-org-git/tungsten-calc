// Tungsten Calculator service worker: offline app shell.
const CACHE_VERSION = 'tungsten-calc-v1.0.1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/shell.css',
  './css/components.css',
  './css/styles.css',
  './js/app.js',
  './js/backup.js',
  './js/calc.js',
  './js/charts.js',
  './js/convert.js',
  './js/dates.js',
  './js/graph.js',
  './js/math.js',
  './js/scene3d.js',
  './js/shell.js',
  './js/workspace.js',
  './vendor/decimal.mjs',
  './icons/favicon.svg',
  './icons/icon.svg',
  './js/metrics.js',
  './js/install.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
