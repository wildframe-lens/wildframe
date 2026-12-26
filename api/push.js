import { createSign } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

// Only standard browser push providers are accepted; never fetch arbitrary URLs.
function validEndpoint(value) {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (u.hostname === 'fcm.googleapis.com' || u.hostname === 'updates.push.services.mozilla.com' ||
       u.hostname === 'web.push.apple.com' || u.hostname.endsWith('.push.apple.com') ||
       u.hostname.endsWith('.notify.windows.com'))
  } catch { return false }
}
function client() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
}
function vapid(endpoint) {
  const key = JSON.parse(process.env.VAPID_PRIVATE_JWK)
  const { createPrivateKey } = cryptoImports
  const enc = x => Buffer.from(JSON.stringify(x)).toString('base64url')
  const header = enc({ typ: 'JWT', alg: 'ES256' })
  const payload = enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now()/1000)+3600, sub: process.env.VAPID_SUBJECT })
  const signer = createSign('SHA256'); signer.update(`${header}.${payload}`); signer.end()
  const sig = signer.sign({ key: createPrivateKey({ key, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url')
  return `vapid t=${header}.${payload}.${sig}, k=${process.env.VAPID_PUBLIC_KEY}`
}
import * as cryptoImports from 'node:crypto'
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.VAPID_PRIVATE_JWK || !process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_SUBJECT || !process.env.ADMIN_EMAIL) return res.status(503).json({ error: 'Push not configured' })
  try {
    const db = client()
    const { action, subscription } = req.body || {}
    if (action === 'subscribe') {
      if (!validEndpoint(subscription?.endpoint)) return res.status(400).json({ error: 'Unsupported push endpoint' })
      const { error } = await db.from('push_subscriptions').upsert({ endpoint: subscription.endpoint }, { onConflict: 'endpoint' })
      if (error) throw error
      return res.status(200).json({ ok: true })
    }
    if (action === 'unsubscribe') {
      if (!validEndpoint(subscription?.endpoint)) return res.status(400).json({ error: 'Invalid endpoint' })
      const { error } = await db.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
      if (error) throw error
      return res.status(200).json({ ok: true })
    }
    if (action !== 'notify') return res.status(400).json({ error: 'Invalid action' })
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (!token) return res.status(401).json({ error: 'Login required' })
    const { data: { user }, error: authError } = await db.auth.getUser(token)
    if (authError || !user || user.email?.toLowerCase() !== process.env.ADMIN_EMAIL.trim().toLowerCase()) return res.status(403).json({ error: 'Admin required' })
    // Verify the photo exists and belongs to this admin before notifying.
    const { data: photo, error: photoError } = await db.from('photos').select('id,file_path').eq('id', req.body.photoId).maybeSingle()
    if (photoError || !photo || !photo.file_path.startsWith(`${user.id}/`)) return res.status(400).json({ error: 'Photo not found' })
    let sent = 0, failed = 0, offset = 0
    while (true) {
      const { data: rows, error } = await db.from('push_subscriptions').select('endpoint').order('endpoint').range(offset, offset + 99)
      if (error) throw error
      if (!rows?.length) break
      const expired = []
      await Promise.all(rows.map(async ({ endpoint }) => {
        if (!validEndpoint(endpoint)) return
        try {
          // An empty push wakes the service worker; it displays a generic notification.
          const response = await fetch(endpoint, { method: 'POST', redirect: 'error', headers: { Authorization: vapid(endpoint), TTL: '86400', Urgency: 'normal' }, signal: AbortSignal.timeout(10000) })
          if (response.ok) sent++
          else if (response.status === 404 || response.status === 410) expired.push(endpoint)
          else failed++
        } catch { failed++ }
      }))
      // Delete expired rows after paging, so offsets remain stable.
      offset += rows.length
      if (expired.length) await db.from('push_subscriptions').delete().in('endpoint', expired)
      offset -= expired.length
      if (rows.length < 100) break
    }
    return res.status(200).json({ ok: true, sent, failed })
  } catch { return res.status(500).json({ error: 'Push request failed' }) }
}
