const key = import.meta.env.VITE_VAPID_PUBLIC_KEY
function decodeKey(s) {
  const padding = '='.repeat((4 - s.length % 4) % 4)
  return Uint8Array.from(atob((s + padding).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
}
export async function enablePush() {
  if (!key || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('Notifications are not available on this browser or setup.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notification permission was not granted.')
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(key) })
  const response = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'subscribe', subscription: sub.toJSON() }) })
  if (!response.ok) throw new Error('Could not enable notifications. Please try again.')
}
export async function notifyNewPhoto(photoId, token) {
  const response = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'notify', photoId }) })
  if (!response.ok) throw new Error('Notification could not be sent.')
  return response.json()
}
