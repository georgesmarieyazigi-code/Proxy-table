/* Proxy Table service worker (__VERSION__): the page itself always comes fresh from the network when online
   (so new versions show up at once) and from the cache when offline; the versioned game code, icons, sounds and
   the relay library come from the cache after the first visit. Nothing else (card images, other sites) is touched. */
const C = 'pt-__VERSION__';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(['./', './manifest.webmanifest'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pt-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); const same = u.origin === location.origin;
  if (r.mode === 'navigate' || (same && /\/(index\.html)?$/.test(u.pathname)) || (same && /topdecks\.json$/.test(u.pathname))){
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); if (res.ok) caches.open(C).then(c => c.put(r, cp)); return res; }).catch(() => caches.match(r).then(m => m || caches.match('./'))));
    return; }
  const cacheFirst = (same && /\/(app\.[0-9a-f]+\.js|assets\/|sounds\/|manifest\.webmanifest)/.test(u.pathname)) || /^https:\/\/unpkg\.com\/mqtt@/.test(r.url);
  if (cacheFirst) e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const cp = res.clone(); if (res.ok || res.type === 'opaque') caches.open(C).then(c => c.put(r, cp)); return res; })));
});
