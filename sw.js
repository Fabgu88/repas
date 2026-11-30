// Permet à l'application de s'ouvrir même sans réseau.
// À chaque mise à jour : augmenter la version ici ET les « ?v= » dans index.html et app.js.
const CACHE = 'repas-v3';
const FICHIERS = ['./', 'index.html', 'style.css?v=3', 'app.js?v=3', 'config.js?v=3', 'manifest.webmanifest',
                  'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Fichiers de l'application : toujours vérifier auprès du serveur d'abord (no-cache),
  // la copie locale ne sert que hors ligne.
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r; })
      .catch(() => caches.match(e.request)));
  // Bibliothèque Firebase (version figée) : cache d'abord
  } else if (url.hostname === 'www.gstatic.com') {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => {
      const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r;
    })));
  }
});
