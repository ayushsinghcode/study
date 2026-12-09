// Lightweight Service Worker enabling Android WebAPK / PWA installation
// while keeping all Supabase auth/database requests live over the network.
const CACHE_NAME = 'studyhub-shell-v11';
const SHELL_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './subject.html',
  './lecture.html',
  './announcements.html',
  './admin.html',
  './css/styles.css',
  './css/mobile.css',
  './image.png',
  './manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept cross-origin APIs (Supabase, Google Drive, CDN)
  if (url.origin !== self.location.origin) return;

  // Network-first for app shell so updates deploy immediately
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
