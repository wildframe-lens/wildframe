import * as webpush from 'web-push'
import { createClient } from '@supabase/supabase-js'

function validEndpoint(value) {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' &&
      !u.username && !u.password && !u.port &&
      (
        u.hostname === 'fcm.googleapis.com' ||
        u.hostname === 'updates.push.services.mozilla.com' ||
        u.hostname === 'web.push.apple.com' ||
        u.hostname.endsWith('.push.apple.com') ||
        u.hostname.endsWith('.notify.windows.com')
      )
  } catch {
    return false
  }
}

function client() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    }
  )
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed'
    })
  }

  try {
    const db = client()
    const { action, subscription } = req.body || {}

    if (action === 'subscribe') {
      if (
        !validEndpoint(subscription?.endpoint) ||
        !subscription?.keys?.p256dh ||
        !subscription?.keys?.auth
      ) {
        return res.status(400).json({
          error: 'Invalid subscription'
        })
      }

      const { error } = await db
        .from('push_subscriptions')
        .upsert({
          endpoint: subscription.endpoint,
          subscription: subscription
        }, {
          onConflict: 'endpoint'
        })

      if (error) throw error

      return res.status(200).json({ ok: true })
    }

    if (action === 'unsubscribe') {
      if (!validEndpoint(subscription?.endpoint)) {
        return res.status(400).json({
          error: 'Invalid endpoint'
        })
      }

      const { error } = await db
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', subscription.endpoint)

      if (error) throw error

      return res.status(200).json({ ok: true })
    }

    if (action !== 'notify' && action !== 'subscriber_count') {
      return res.status(400).json({
        error: 'Invalid action'
      })
    }

    const token = (req.headers.authorization || '')
      .replace(/^Bearer\s+/i, '')

    if (!token) {
      return res.status(401).json({
        error: 'Login required'
      })
    }

    const {
      data: { user },
      error: authError
    } = await db.auth.getUser(token)

    if (
      authError || !user ||
      user.email?.toLowerCase() !==
      process.env.ADMIN_EMAIL.trim().toLowerCase()
    ) {
      return res.status(403).json({
        error: 'Admin required'
      })
    }

    if (action === 'subscriber_count') {
  const { count, error } = await db
    .from('push_subscriptions')
    .select('*', { count: 'exact', head: true })

  if (error) throw error

  return res.status(200).json({ count: count ?? 0 })
}

    const { data: photo, error: photoError } = await db
      .from('photos')
      .select('id,file_path,caption')
      .eq('id', req.body.photoId)
      .maybeSingle()

    if (
      photoError || !photo ||
      !photo.file_path.startsWith(`${user.id}/`)
    ) {
      return res.status(400).json({
        error: 'Photo not found'
      })
    }

    const privateKey = JSON.parse(
      process.env.VAPID_PRIVATE_JWK
    ).d

    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT,
      process.env.VAPID_PUBLIC_KEY,
      privateKey
    )

    const payload = JSON.stringify({
      caption: photo.caption || 'A moment in nature'
    })

    let sent = 0
    let failed = 0
    let offset = 0
    const expired = []

    while (true) {
      const { data: rows, error } = await db
        .from('push_subscriptions')
        .select('endpoint,subscription')
        .order('endpoint')
        .range(offset, offset + 99)

      if (error) throw error
      if (!rows?.length) break

      await Promise.all(rows.map(async row => {
        if (!validEndpoint(row.endpoint)) return

        if (!row.subscription?.keys) {
          failed++
          return
        }

        try {
          await webpush.sendNotification(
            row.subscription,
            payload,
            { TTL: 86400 }
          )

          sent++
        } catch (error) {
          if (
            error.statusCode === 404 ||
            error.statusCode === 410
          ) {
            expired.push(row.endpoint)
          } else {
            failed++
          }
        }
      }))

      offset += rows.length
      if (rows.length < 100) break
    }

    if (expired.length) {
      await db
        .from('push_subscriptions')
        .delete()
        .in('endpoint', expired)
    }

    return res.status(200).json({
      ok: true,
      sent,
      failed
    })
  } catch {
    return res.status(500).json({
      error: 'Push request failed'
    })
  }
}