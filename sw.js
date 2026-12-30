const CACHE_NAME = 'multivan-cockpit-v12';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=12',
  './app.js?v=12',
  './manifest.json?v=12',
  './assets/dashboard_multivan_nowheel.png?v=8',
  './assets/steering_wheel.png',
  './assets/hood_overlay.png?v=6',
  './icons/icon-180.png?v=5',
  './icons/icon-192.png?v=5',
  './icons/icon-512.png?v=5'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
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
  const req = event.request;
  if (req.method !== 'GET') return;
  const isCode = /\.(html|css|js|json)(\?|$)/.test(req.url) || req.mode === 'navigate';
  if (isCode) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req))
    );
  } else {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
  }
});
