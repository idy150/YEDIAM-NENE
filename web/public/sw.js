const CACHE = 'yediam-v2';
const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Ne jamais mettre en cache les appels API (réponses dynamiques, propres à chaque compte)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  e.respondWith(
    caches.match(e.request).then(
      (cached) =>
        cached ||
        fetch(e.request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => caches.match('/index.html'))
    )
  );
});

// ---------------------------------------------------------------------------
// Alertes push (Firebase Cloud Messaging). Les messages sont de type « data » :
// c'est ce service worker qui affiche la notification.
// ---------------------------------------------------------------------------
self.addEventListener('push', (e) => {
  let payload = {};
  try {
    payload = e.data ? e.data.json() : {};
  } catch {
    payload = { body: e.data ? e.data.text() : '' };
  }
  const data = payload.data || payload;
  const n = payload.notification || {};
  const title = n.title || data.title || 'YEDIAM NENE — Urgence sang';
  const url = data.url || payload.fcmOptions?.link || '/donneur/urgences';
  const urgent = data.urgency === 'immediate' || data.urgency === 'urgent';

  e.waitUntil(
    self.registration.showNotification(title, {
      body: n.body || data.body || 'Un patient compatible a besoin de vous.',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: data.request_id ? `request-${data.request_id}` : undefined,
      renotify: Boolean(data.request_id),
      requireInteraction: urgent,
      vibrate: urgent ? [300, 120, 300, 120, 300] : [200],
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '/donneur/urgences', self.location.origin);
  // Sécurité : on n'ouvre que des pages de l'application
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/donneur/urgences';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) return win.focus().then((w) => (w || win).navigate(url)).catch(() => self.clients.openWindow(url));
      return self.clients.openWindow(url);
    })
  );
});
