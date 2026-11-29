// Service worker : l'appli fonctionne hors ligne après la première ouverture.
// Coquille (HTML, CSS, JS, icônes) : cache d'abord. Contenus (content/*.json) : réseau d'abord, cache en secours.
// Les appels de synchronisation (Supabase) ne sont jamais mis en cache.
const VERSION = 'deca-1.0.3';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/config.js', 'js/content.js', 'js/db.js', 'js/engine.js', 'js/fsrs.js', 'js/sync.js', 'js/ui.js',
  'js/views/home.js', 'js/views/item.js', 'js/views/play.js', 'js/views/learn.js', 'js/views/progress.js', 'js/views/admin.js', 'js/views/feed.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'content/index.json', 'content/officiel.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase et liens externes : réseau seulement
  if (url.pathname.includes('/content/')) {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
