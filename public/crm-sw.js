/**
 * Homeward (Amberly CRM) — Service Worker (`public/crm-sw.js`)
 * Provides offline shell resilience for `/crm.html` and Vite `/assets/*` bundles,
 * plus Web Push notification hooks for future daily digest/reminder delivery.
 */

const CACHE_NAME = 'homeward-crm-v3';
const PRECACHE_URLS = [
  '/crm.html',
  '/crm-manifest.webmanifest',
  '/crm-favicon-32.png',
  '/crm-apple-touch-180.png',
  '/crm-brand-mark.png',
  '/crm-icon-192.png',
  '/crm-icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Network-first with cache fallback for `/crm` navigation and same-origin static assets
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isCrmRoute =
    url.pathname === '/crm' ||
    url.pathname === '/crm.html' ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/crm-');

  if (!isCrmRoute) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached || (request.mode === 'navigate' ? caches.match('/crm.html') : undefined)),
      ),
  );
});

// Future-ready Web Push listener for daily follow-up and key-date digests
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Amberly CRM 👋',
    body: 'You have client follow-ups waiting on your Today porch!',
    url: '/crm.html?tab=today',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/crm-icon-192.png',
      badge: '/crm-icon-192.png',
      data: { url: payload.url || '/crm.html' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/crm.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes('/crm') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    }),
  );
});
