const CACHE_NAME = 'atgarei-v4';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './links.json',
  './manifest.json',
  './assets/cover.png',
  './assets/signature.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  // Never intercept or cache cross-origin requests (e.g., Google Sheets CSV passes directly to network)
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Network-first for same-origin assets & links.json so updates land immediately
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
