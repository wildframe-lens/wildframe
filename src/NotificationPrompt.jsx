import React, { useEffect, useState } from 'react'
import { enablePush } from './pushNotifications'

export default function NotificationPrompt() {
  const [show, setShow] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!('Notification' in window)) return
    if (Notification.permission !== 'default') return
    try {
      if (!localStorage.getItem('wildframe-prompt-seen')) setShow(true)
    } catch {}
  }, [])

  function dismiss() {
    try { localStorage.setItem('wildframe-prompt-seen', 'yes') } catch {}
    setShow(false)
  }

  async function allow() {
    setBusy(true)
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
    <div style={{position:'fixed', inset:0, zIndex:9999, background:'rgba(0,0,0,.6)', display:'grid', placeItems:'center', padding:20}}>
      <div role="dialog" aria-modal="true" aria-label="Photo notifications" style={{background:'#18251e', color:'#fff', padding:24, borderRadius:18, maxWidth:360, width:'100%', boxSizing:'border-box'}}>
        <h2 style={{marginTop:0}}>🔔 Photo notifications</h2>
        <p>Would you like to receive a notification whenever WildFrame uploads a new photo?</p>
        {message && <p role="status">{message}</p>}
        <div style={{display:'flex', gap:12, marginTop:20}}>
          <button type="button" onClick={allow} disabled={busy} style={{background:'#b7df9a', color:'#172219', border:0, borderRadius:10, padding:'10px 20px', cursor:'pointer'}}>{busy ? 'Please wait...' : 'Allow'}</button>
          <button type="button" onClick={dismiss} disabled={busy} style={{background:'transparent', color:'#fff', border:'1px solid #aaa', borderRadius:10, padding:'10px 20px', cursor:'pointer'}}>Not now</button>
        </div>
      </div>
    </div>
  )
}
