// PokerMans service worker: only shows gift alerts. It doesn't cache anything, so
// the game always loads fresh. Alerts carry no content; the message is fixed here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil(self.registration.showNotification('🎁 A gift is waiting!', {
    body: 'Open PokerMans to see what you got.',
    icon: '/icons/icon-192.png',
    badge: '/icons/favicon-64.png',
    tag: 'pokermans-gift',
    renotify: true,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (open) { await open.focus(); return; }
    await self.clients.openWindow('/');
  })());
});
