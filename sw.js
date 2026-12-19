// Service Worker: speichert die App, damit sie auch offline startet.
// Bei Änderungen an den Dateien VERSION erhöhen, sonst sehen Nutzer die alte Version.
const VERSION = 'einkauf-v4';
const FILES = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'js/parse.js', 'js/categories.js', 'js/merge.js',
  'js/config.js', 'js/store-local.js', 'js/store-cloud.js', 'js/ocr.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
// Fremde Adressen, die offline verfügbar sein sollen (Supabase-Bibliothek). Daten-Anfragen an Supabase nie cachen.
const CACHE_HOSTS = ['cdn.jsdelivr.net'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Netzwerk zuerst (damit Updates sofort ankommen), Cache als Rückfall für offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !CACHE_HOSTS.includes(url.hostname)) return;
  e.respondWith(
    fetch(e.request, sameOrigin ? { cache: 'no-cache' } : undefined)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: sameOrigin && url.pathname.endsWith('/') }))
  );
});
