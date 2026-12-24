// Offline-capable service worker for Selah Charades
// Network-first for HTML/CSS/JS so updates appear immediately; cache-first for deck artwork.
const CACHE_NAME = 'selah-charades-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/i18n.js',
  './js/audio.js',
  './js/decks.js',
  './js/app.js',
  './assets/deck-nativity.jpg',
  './assets/deck-heroes.jpg',
  './assets/deck-miracles.jpg',
  './assets/deck-animals.jpg',
  './assets/deck-objects.jpg',
  './assets/deck-kids.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for immutable deck artwork images
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) =>
        cached || fetch(event.request).then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return res;
        })
      )
    );
    return;
  }

  // Network-first for HTML/CSS/JS/manifest so new deploys update immediately
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
