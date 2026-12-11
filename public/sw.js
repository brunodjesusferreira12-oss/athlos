// Navigation and data stay on the browser's normal network path.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('ATHLOS', {
    body: 'Há uma atualização disponível. Abra o ATHLOS para consultar.',
    icon: '/athlos-home.png',
    tag: 'athlos-update',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/area'));
});
