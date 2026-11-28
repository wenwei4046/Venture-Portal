'use client'

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { TextField } from '@/components/ds/Field'
import { useStatusBarHold } from '@/components/pwa/status-bar'
import { assignmentFor, policyOn, shortDay } from '@/lib/attendance/engine'
import { hms } from '@/lib/me/format'
import { camStatus, placeOf, type Place, type Position } from '@/lib/me/today'
import { officeToday } from '@/lib/office-time'
import type { MeData, MeToday } from '@/lib/me/types'
import { useEscape } from '@/components/hrv/overlay'
import { NUM } from './kit'

/**
 * The punch camera (2026-10-17, the handoff's `camOpen`): full screen, the front camera live and mirrored inside an
 * oval guide — no gallery — the server's time to the second, where you stand against the fences, a reason when you
 * are outside one, and the shutter. "Stamping the time…" holds at least 900ms while the punch goes in.
 *
 * Its look since 2026-11-28 is the Lead View phone handoff's camera (`docs/design_handoff_lead_view_phone`, README › 7 —
 * the user: "改去公用", so every app's Me draws it): the round close, the title over the day, the feed in a 28px-round
 * frame darkened outside the oval (a green marker on it, "Face in the oval · hold still" — a guide, no face check), "Live
 * only · no gallery", the card with the server time and a status pill (On time · Late · Early out · Day done, from the
 * schedule — `camStatus`) over the place row, the 76px shutter with its line, and the check while the time is stamped.
 * The status bar holds the camera's colour while it is open. What it does is unchanged.
 */

export interface Shot {
  photo: Blob | null
  pos: Position
  reason: string
  place: Place
}

const W = (a: number) => `rgb(255 255 255 / ${a})`
const PILL: CSSProperties = { position: 'absolute', display: 'flex', alignItems: 'center', background: 'var(--me-cam-pill)', whiteSpace: 'nowrap' }

function Glyph({ d, size, stroke = 2 }: { d: string; size: number; stroke?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d={d} />
    </svg>
  )
}

/** Lucide 0.460's paths, as the handoff's icons.json flattens them. */
const X = 'M18 6 6 18 M6 6l12 12'
const LOCK = 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2Z M7 11V7a5 5 0 0 1 10 0v4'
const PIN = 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0 M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z'
const CHECK = 'M20 6 9 17l-5-5'
const ALERT = 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z M12 9v4 M12 17h.01'

export function Camera({ dir, data, today, nowSec, phone, computer, onClose, onShoot }: {
  dir: 'in' | 'out'
  data: MeData
  today: MeToday | null
  nowSec: number
  phone: boolean
  /** From a computer: HR sees the flag. */
  computer: boolean
  onClose: () => void
  /** Files the punch; resolves true when it went in. */
  onShoot: (s: Shot) => Promise<boolean>
}) {
  const root = useRef<HTMLDivElement | null>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null)
  /** The front camera: asking, live, or refused / missing. */
  const [cam, setCam] = useState<'asking' | 'on' | 'off'>('asking')
  const camOk = cam === 'on'
  const [pos, setPos] = useState<Position>({ state: 'finding' })
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  useEscape(!saving, onClose)

  // The status bar in the camera's own colour while it is open (pwa.md › a screen opened over the page holds the bar).
  const [bar, setBar] = useState<string | null>(null)
  useLayoutEffect(() => {
    const v = root.current ? getComputedStyle(root.current).getPropertyValue('--me-cam').trim() : ''
    setBar(v || null)
  }, [])
  useStatusBarHold(bar)

  useEffect(() => {
    let on = true
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }).then(async st => {
        if (!on) { st.getTracks().forEach(t => t.stop()); return }
        stream.current = st
        const v = video.current
        if (v) { v.srcObject = st; v.muted = true; await v.play().catch(() => {}) }
        if (on) setCam('on')
      }).catch(() => { if (on) setCam('off') })
    } else setCam('off')
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        p => { if (on) setPos({ state: 'here', lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }) },
        () => { if (on) setPos({ state: 'off' }) },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      )
    } else setPos({ state: 'off' })
    return () => { on = false; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null }
  }, [])

  const me = data.me
  const assignment = me ? assignmentFor(me, data.workDay, data.assignments) : null
  const policy = policyOn(data.workDay, data.policies)
  const place = placeOf(pos, data.locations, assignment, policy)
  const status = camStatus(dir, nowSec, today, officeToday())
  const needPhoto = !!policy?.photoRequired
  const wantsReason = place.needReason && !reason.trim()
  const off = saving || wantsReason || place.refused || (needPhoto && !camOk)

  const shoot = async () => {
    if (off) return
    let photo: Blob | null = null
    const v = video.current
    try {
      if (camOk && v && v.videoWidth) {
        const c = document.createElement('canvas')
        const size = 480
        c.width = size; c.height = size
        const g = c.getContext('2d')
        const s = Math.min(v.videoWidth, v.videoHeight)
        if (g) {
          g.translate(size, 0); g.scale(-1, 1)
          g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, size, size)
          photo = await new Promise<Blob | null>(res => c.toBlob(b => res(b), 'image/jpeg', 0.82))
        }
      }
    } catch { photo = null }
    setSaving(true)
    const [ok] = await Promise.all([onShoot({ photo, pos, reason: reason.trim(), place }), new Promise(r => setTimeout(r, 900))])
    if (!ok) setSaving(false)
  }

  const hint = cam === 'on' ? 'Face in the oval · hold still' : cam === 'asking' ? 'Starting the front camera…' : 'Allow camera access to take the selfie'
  const hintDot = cam === 'on' ? 'var(--me-cam-ok)' : cam === 'off' ? 'var(--me-cam-warn)' : W(0.4)
  // The place row's circle and word: green inside, amber outside, grey while it is not known.
  const tint = place.tone === 'ok' ? ['var(--me-cam-ok-bg)', 'var(--me-cam-ok-ink)'] : place.tone === 'flag' ? ['var(--me-cam-warn-bg)', 'var(--me-cam-warn)'] : [W(0.1), W(0.7)]
  return (
    <div ref={root} style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'var(--me-cam)', color: 'rgb(255 255 255)', display: 'flex', flexDirection: 'column', fontFamily: 'var(--ds-font-body)' }}>
      {phone ? <div style={{ height: 'env(safe-area-inset-top, 0px)', flex: 'none' }} /> : null}
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 12, padding: '6px 16px 0' }}>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close"
          style={{ flex: 'none', width: 40, height: 40, borderRadius: '50%', border: 0, padding: 0, display: 'grid', placeItems: 'center', background: W(0.12), color: 'inherit', cursor: 'pointer' }}>
          <Glyph d={X} size={18} />
        </button>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
          <span style={{ fontFamily: 'var(--ds-font-display)', fontSize: 18, fontWeight: 'var(--ds-title-weight)' as CSSProperties['fontWeight'], letterSpacing: '-.01em' }}>{dir === 'out' ? 'Clock out' : 'Clock in'}</span>
          <span style={{ fontSize: 12, color: W(0.6) }}>{shortDay(today?.workDay || data.workDay)}</span>
        </span>
        <span style={{ flex: 'none', width: 40 }} />
      </div>

      <div style={{ position: 'relative', flex: 1, minHeight: 0, margin: '12px 16px 0', borderRadius: 28, overflow: 'hidden', background: 'var(--me-cam-feed)', display: 'grid', placeItems: 'center' }}>
        <video ref={video} playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', opacity: camOk ? 1 : 0 }} />
        <div style={{ position: 'relative', width: 204, height: 264, borderRadius: '50%', border: `2px solid ${W(0.9)}`, boxShadow: '0 0 0 999px var(--me-cam-veil)', boxSizing: 'content-box' }}>
          {camOk ? <span style={{ position: 'absolute', left: '50%', top: -7, width: 44, height: 12, marginLeft: -22, borderRadius: 6, background: 'var(--me-cam-ok)' }} /> : null}
        </div>
        <span style={{ ...PILL, top: 14, left: '50%', transform: 'translateX(-50%)', gap: 6, height: 30, padding: '0 12px', borderRadius: 15, fontSize: 12.5, fontWeight: 500 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: hintDot, flex: 'none' }} />{hint}
        </span>
        <span style={{ ...PILL, right: 12, bottom: 10, gap: 5, height: 24, padding: '0 9px', borderRadius: 12, fontSize: 11, color: W(0.8) }}>
          <Glyph d={LOCK} size={11} />Live only · no gallery
        </span>
      </div>

      <div style={{ flex: 'none', margin: '12px 16px 0', borderRadius: 22, background: W(0.07), border: `1px solid ${W(0.1)}`, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px 12px' }}>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 10.5, fontWeight: 500, letterSpacing: '.1em', textTransform: 'uppercase', color: W(0.55) }}>Server time</span>
            <span style={{ ...NUM, fontSize: 34, lineHeight: 1.05, letterSpacing: '-.01em' }}>{hms(nowSec)}</span>
          </span>
          {status ? (
            <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <span style={{ height: 26, padding: '0 10px', borderRadius: 13, display: 'flex', alignItems: 'center', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap',
                background: status.tone === 'ok' ? 'var(--me-cam-ok-pill)' : 'var(--me-cam-warn-bg)', color: status.tone === 'ok' ? 'var(--me-cam-ok-ink)' : 'var(--me-cam-warn)' }}>{status.word}</span>
              <span style={{ fontSize: 11.5, color: W(0.55), whiteSpace: 'nowrap' }}>{status.line}</span>
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px 14px', borderTop: `1px solid ${W(0.08)}` }}>
          <span style={{ flex: 'none', width: 36, height: 36, borderRadius: '50%', display: 'grid', placeItems: 'center', background: tint[0], color: tint[1] }}>
            <Glyph d={PIN} size={17} />
          </span>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{place.title}</span>
            {/* Inside a fence one line, as drawn; outside, the whole sentence — it says whether the punch can go in. */}
            {place.sub ? <span style={{ fontSize: 12, color: W(0.6), ...(place.tone === 'flag' ? { lineHeight: 1.4 } : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }}>{place.sub}</span> : null}
          </span>
          {place.badge ? (
            <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: place.badge === 'Inside' ? 'var(--me-cam-ok-ink)' : 'var(--me-cam-warn)' }}>
              <Glyph d={place.badge === 'Inside' ? CHECK : ALERT} size={14} stroke={2.4} />{place.badge}
            </span>
          ) : null}
        </div>
        {place.needReason ? (
          <div style={{ padding: '0 16px 14px' }}>
            <TextField value={reason} onChange={setReason} placeholder="Why are you outside? e.g. Client visit, Mid Valley" />
          </div>
        ) : null}
        {computer ? <div style={{ padding: '0 16px 14px', fontSize: 12, color: 'var(--me-cam-warn)' }}>From a computer — HR sees a flag.</div> : null}
      </div>

      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: phone ? '14px 0 calc(30px + var(--safe-bottom))' : '14px 0 30px' }}>
        <button type="button" onClick={shoot} disabled={off} aria-label="Take photo and punch" style={{
          width: 76, height: 76, borderRadius: '50%', border: '4px solid rgb(255 255 255)', background: 'none', padding: 5, cursor: off ? 'default' : 'pointer',
          opacity: off && !saving ? 0.4 : 1, boxSizing: 'content-box', boxShadow: `0 0 0 6px ${W(0.08)}`,
        }}>
          <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', background: 'var(--ds-accent)' }} />
        </button>
        <span style={{ fontSize: 12.5, color: W(0.65) }}>{dir === 'out' ? 'Take a selfie to clock out' : 'Take a selfie to clock in'}</span>
      </div>

      {saving ? (
        <div style={{ position: 'absolute', inset: 0, background: 'var(--me-cam-saving)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <span style={{ width: 56, height: 56, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--me-cam-ok-pill)', color: 'var(--me-cam-ok-ink)' }}>
            <Glyph d={CHECK} size={26} stroke={2.4} />
          </span>
          <span style={{ fontSize: 15, fontWeight: 500 }}>Stamping the time…</span>
        </div>
      ) : null}
    </div>
  )
}
