self.addEventListener('push', function (event) {
  let payload = {
    title: 'Xhare Notification',
    body: 'You have a new update on Xhare.',
    icon: '/icon.png',
    badge: '/favicon-32x32.png',
    data: { url: '/inbox' },
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch (e) {}

  const convId = payload.data && payload.data.conversationId;
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/icon.png',
      badge: payload.badge || '/favicon-32x32.png',
      tag: convId ? 'conv_' + convId : undefined,
      renotify: Boolean(convId),
      data: payload.data,
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const d = event.notification.data || {};
  const targetUrl =
    d.targetUrl ||
    d.url ||
    (d.conversationId ? '/messages?conv=' + encodeURIComponent(d.conversationId) : '/inbox');
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
