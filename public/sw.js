// Service worker: caches the app shell so it opens instantly and works offline
// for viewing. API calls always go to the network.
const CACHE = 'scoreboard-v1';
const SHELL = ['/', '/css/app.css', '/js/app.js', '/js/api.js', '/js/ui.js', '/js/charts.js',
  '/js/views/auth.js', '/js/views/home.js', '/js/views/topics.js', '/js/views/topic.js', '/js/views/learn.js',
  '/js/views/board.js', '/js/views/stats.js', '/js/views/search.js', '/js/views/people.js', '/js/views/settings.js',
  '/js/views/log.js', '/manifest.webmanifest', '/icons/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first (so updates show immediately), cache as fallback.
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});
