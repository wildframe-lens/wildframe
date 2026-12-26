import React, { useEffect, useState } from 'react'
import { enablePush } from './pushNotifications'

export default function NotificationPrompt() {
  const [show, setShow] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!('Notification' in window)) return

    if (Notification.permission === 'granted') {
      enablePush().catch(err => {
        console.error('Notification subscription failed:', err.message)
      })
      return
    }

    if (Notification.permission === 'denied') return

    try {
      if (!localStorage.getItem('wildframe-prompt-seen')) {
        setShow(true)
      }
    } catch {}
  }, [])

  function dismiss() {
    try {
      localStorage.setItem('wildframe-prompt-seen', 'yes')
    } catch {}
    setShow(false)
  }

  async function allow() {
    setBusy(true)
    setMessage('')

    try {
      await enablePush()
      dismiss()
    } catch (err) {
      setMessage(err.message || 'Could not enable notifications.')
      if (Notification.permission === 'denied') dismiss()
    } finally {
      setBusy(false)
    }
  }

  if (!show) return null

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 9999,
      background: 'rgba(0,0,0,.75)',
      display: 'grid',
      placeItems: 'center',
      padding: 20
    }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="WildFrame notifications"
        style={{
          background: 'linear-gradient(145deg,#202020,#080808)',
          color: '#ffffff',
          border: '1px solid #D4AF67',
          boxShadow: '0 0 35px rgba(212,175,103,.20)',
          padding: '30px 24px',
          borderRadius: 24,
          maxWidth: 380,
          width: '100%',
          boxSizing: 'border-box',
          textAlign: 'center'
        }}
      >
        <div style={{
          color: '#D4AF67',
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: 2
        }}>
          ✦ WildFrame
        </div>

        <div style={{ fontSize: 44, margin: '20px 0 10px' }}>
          🔔
        </div>

        <h2 style={{
          color: '#ffffff',
          margin: '10px 0',
          fontSize: 28
        }}>
          Stay updated
        </h2>

        <p style={{
          color: '#cccccc',
          fontSize: 16,
          lineHeight: 1.6
        }}>
          Be the first to know when WildFrame uploads a new photograph.
        </p>

        {message && (
          <p role="status" style={{ color: '#ffb4a9' }}>
            {message}
          </p>
        )}

        <button
          type="button"
          onClick={allow}
          disabled={busy}
          style={{
            width: '100%',
            background: 'linear-gradient(135deg,#F5D88E,#C49B45)',
            color: '#17120a',
            border: 0,
            borderRadius: 12,
            padding: '14px 18px',
            fontSize: 16,
            fontWeight: 700,
            cursor: 'pointer',
            marginTop: 12
          }}
        >
          {busy ? 'Please wait...' : 'Enable notifications'}
        </button>

        <button
          type="button"
          onClick={dismiss}
          disabled={busy}
          style={{
            background: 'transparent',
            color: '#aaaaaa',
            border: 0,
            padding: '12px 20px',
            fontSize: 15,
            cursor: 'pointer',
            marginTop: 8
          }}
        >
          Maybe later
        </button>
      </div>
    </div>
  )
}