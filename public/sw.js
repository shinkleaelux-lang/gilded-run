// Empire Run service worker: works offline for pass-and-play, shows turn notifications.
const CACHE = 'gilded-run-v34';
const CORE = ['/', '/hosted.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname === '/ws' || u.pathname === '/vapid' || u.pathname.startsWith('/music/')) return;
  e.respondWith(
    fetch(r)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(r, copy));
        return res;
      })
      .catch(() => caches.match(r).then((m) => m || caches.match('/')))
  );
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(
    self.registration.showNotification(d.title || 'Empire Run', {
      body: d.body || "It's your turn.",
      tag: d.tag,
      renotify: true,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: d.url || '/' },
    })
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
      const url = (e.notification.data && e.notification.data.url) || '/';
      for (const w of ws) if ('focus' in w) { w.postMessage({ open: url }); return w.focus(); }
      return self.clients.openWindow((e.notification.data && e.notification.data.url) || '/');
    })
  );
});
