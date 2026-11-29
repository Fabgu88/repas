// Permet à l'application de s'ouvrir même sans réseau.
// Changez le numéro de version à chaque mise à jour des fichiers.
const CACHE = 'repas-v1';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest',
                  'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Fichiers de l'application : réseau d'abord, cache si hors ligne
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request)
      .then(r => { const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r; })
      .catch(() => caches.match(e.request)));
  // Bibliothèque Firebase (version figée) : cache d'abord
  } else if (url.hostname === 'www.gstatic.com') {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => {
      const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r;
    })));
  }
});
