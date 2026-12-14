/*
 * Service worker de Cursus Honorum : Ludus Insidiarum.
 * Coquille locale mise en cache à l'installation ; page, scripts et styles demandés au réseau d'abord (nouvelle
 * version dès qu'elle existe), le cache ne sert que hors ligne. Pour forcer une mise à jour, changer VERSION.
 */
const VERSION = 'v1.4';
const CACHE = `cursus-honorum-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/intro.js?v=1.4',
  'js/socle.js?v=1.4',
  'js/tactile.js?v=1.4',
  'js/moteur.js?v=1.4',
  'js/niveaux.js?v=1.4',
  'js/ia.js?v=1.4',
  'js/partie.js?v=1.4',
  'js/rendu.js?v=1.4',
  'js/jeu.js?v=1.4',
  'manifest.webmanifest',
  'icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); return res; })
        .catch(() => caches.match('index.html'))
    );
    return;
  }
  // Scripts, styles and images: network first (a new version shows at once), the cache only when offline.
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req))
  );
});
