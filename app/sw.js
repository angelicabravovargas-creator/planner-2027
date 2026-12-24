// Planner 2027 · service worker: guarda la app en el dispositivo para abrirla sin internet.
// Solo almacena los archivos de la aplicación; los registros personales viven en IndexedDB.
const VERSION = 'p2027-v1.0.0';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/planner.css',
  'js/main.js',
  'js/core.js',
  'js/views-agenda.js',
  'js/views-modules.js',
  'js/shifts.js',
  'js/habits.js',
  'js/dates.js',
  'js/db.js',
  'js/ink.js',
  'js/backup.js',
  'js/entities.js',
  'js/links.js',
  'js/charts.js',
  'js/finance.js',
  'js/ics.js',
  'js/lock.js',
  'js/freeitems.js',
  'js/calc.js',
  'js/views-life.js',
  'js/views-growth.js',
  'js/views-tools.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'fonts/cormorant-garamond-latin-400-normal.woff2',
  'fonts/cormorant-garamond-latin-500-normal.woff2',
  'fonts/cormorant-garamond-latin-600-normal.woff2',
  'fonts/cormorant-garamond-latin-400-italic.woff2',
  'fonts/cormorant-garamond-latin-500-italic.woff2',
  'fonts/dm-sans-latin-400-normal.woff2',
  'fonts/dm-sans-latin-500-normal.woff2',
  'fonts/dm-sans-latin-600-normal.woff2',
  'fonts/pinyon-script-latin-400-normal.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// Primero la copia local (rápido y sin conexión); la red solo para lo que no esté guardado.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (req.mode === 'navigate') {
      return (await cache.match('index.html')) || fetch(req);
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      return new Response('', { status: 504, statusText: 'Sin conexión' });
    }
  })());
});
