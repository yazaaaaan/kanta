// Loaded into the app's service worker (vite.config.ts → workbox.importScripts).
// Shows a notification for each alert the notify function sends, and opens the entry when tapped.
self.addEventListener('push', (event) => {
  let m = { title: 'Kanta', body: 'Something new was added.', url: '/', tag: undefined }
  try {
    m = { ...m, ...event.data.json() }
  } catch {}
  event.waitUntil(
    self.registration.showNotification(m.title, {
      body: m.body,
      tag: m.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: m.url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) return open.focus().then((w) => w && w.navigate(url))
      return self.clients.openWindow(url)
    }),
  )
})
