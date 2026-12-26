/* Lets ONYX open with no signal. Files come from the network when possible, so every update
   you publish reaches people on their next visit; the saved copy is only the fallback. */
const CACHE = 'onyx-shell-v14';
const SCOPE = self.registration.scope;
const SHELL = ['./', 'index.html', 'style.css', 'config.js', 'data.js', 'core.js', 'backend.js', 'charts.js', 'views1.js',
  'views2.js', 'crew.js', 'extra.js', 'social.js', 'leaderboard.js', 'phase3.js', 'photos.js', 'train.js', 'push.js', 'auth.js', 'main.js', 'panther.jpg', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // database calls never touch the cache
  const key = e.request.mode === 'navigate' ? SCOPE : e.request;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((ch) => ch.put(key, c)); }
    return r;
  }).catch(() => caches.match(key).then((m) => m || caches.match(e.request, { ignoreSearch: true }) || Response.error())));
});

/* phone alerts */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'ONYX', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.tag || undefined, data: { url: d.url || SCOPE }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || SCOPE;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(SCOPE));
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
