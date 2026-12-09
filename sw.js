/* App Angel's offline helper. It only keeps App Angel's own files (the public code), never his data: that's
   locked and lives in the app's own storage. Always the network first, so a new build shows right away;
   the kept copy only when there's no signal. Calls to GitHub never touch it. */
'use strict';
const CACHE = 'app-angel-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && res.type === 'basic') { const c = res.clone(); const key = u.pathname.endsWith('/') || u.pathname.endsWith('index.html') ? 'index' : u.pathname; caches.open(CACHE).then((k) => k.put(key, c)); }
    return res;
  }, () => caches.open(CACHE).then((k) => k.match(u.pathname.endsWith('/') || u.pathname.endsWith('index.html') ? 'index' : u.pathname)).then((hit) => hit || Response.error())));
});
