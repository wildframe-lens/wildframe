self.addEventListener('push', event => {
  let data = {}

  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }

  event.waitUntil(
    self.registration.showNotification(
      '🌿 WildFramed',
      {
        body: data.caption || 'A new photo has been added!',
        tag: 'wildframe-new-photo',
        data: { url: '/#gallery' }
      }
    )
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    })

    const existing = windows.find(
      w => new URL(w.url).origin === self.location.origin
    )

    if (existing) {
      await existing.navigate('/#gallery')
      return existing.focus()
    }

    return self.clients.openWindow('/#gallery')
  })())
})