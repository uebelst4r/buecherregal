// Service Worker: App offline verfügbar machen
const VERSION = 'regal-v2';
const RUNTIME = 'regal-runtime-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'platform.js', 'app.js', 'fonts/fonts.css', 'manifest.webmanifest',
  'fonts/cormorant-garamond-latin-ext-wght-italic.woff2',
  'fonts/cormorant-garamond-latin-ext-wght-normal.woff2',
  'fonts/cormorant-garamond-latin-wght-italic.woff2',
  'fonts/cormorant-garamond-latin-wght-normal.woff2',
  'fonts/fraunces-latin-ext-opsz-normal.woff2',
  'fonts/fraunces-latin-opsz-normal.woff2',
  'fonts/josefin-sans-latin-ext-wght-normal.woff2',
  'fonts/josefin-sans-latin-wght-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== RUNTIME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // App-Dateien: erst Netz (für Updates), sonst Cache
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
    return;
  }
  // Cover: Cache zuerst
  if (url.hostname === 'covers.openlibrary.org') {
    e.respondWith(caches.open(RUNTIME).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
  }
});
