import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

interface SwPushEvent extends Event {
  data?: {
    json: () => unknown;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationClickEvent extends Event {
  notification: Notification;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwClient {
  url: string;
  focus: () => Promise<SwClient>;
}

interface SwGlobalScope {
  __WB_MANIFEST?: Array<PrecacheEntry | string>;
  skipWaiting: () => Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: {
    matchAll: (options?: { type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean }) => Promise<SwClient[]>;
    openWindow: (url: string) => Promise<SwClient | null>;
  };
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

declare const self: SwGlobalScope;

clientsClaim();

self.addEventListener('message', (event: { data?: { type?: string }; waitUntil?: (p: Promise<unknown>) => void }) => {
  const type = event?.data?.type;
  if (type === 'SKIP_WAITING') {
    void self.skipWaiting();
    return;
  }
  if (type === 'CLEAR_CACHES' && typeof caches !== 'undefined') {
    const clearPromise = caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => undefined);
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(clearPromise);
    }
  }
});

const manifest = self.__WB_MANIFEST || [];
if (manifest.length > 0) {
  precacheAndRoute(manifest);
  cleanupOutdatedCaches();
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/index.html'), {
      allowlist: [/^\/$/],
    })
  );
}

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

self.addEventListener('push', (event: SwPushEvent) => {
  let payload: {
    title?: string;
    body?: string;
    tag?: string;
    url?: string;
  } = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as typeof payload;
      }
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Agenda Técnica';
  const body = payload.body || 'Você tem atendimentos agendados para hoje.';
  const tag = payload.tag || 'agenda-tecnica-notificacao';
  const url = typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/';

  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: SwNotificationClickEvent) => {
  event.notification.close();
  const notifData = event.notification.data as { url?: string } | undefined;
  const targetUrl = typeof notifData?.url === 'string' && notifData.url.startsWith('/') ? notifData.url : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
