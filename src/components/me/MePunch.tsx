'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ds/Button'
import { policyOn } from '@/lib/attendance/engine'
import { meAckNotice, mePunch } from '@/lib/me/actions'
import { uploadOwn } from '@/lib/me/read'
import { punchToast } from '@/lib/me/today'
import { officeToday } from '@/lib/office-time'
import type { MeData } from '@/lib/me/types'
import { Camera, type Shot } from './Camera'
import { Dialog } from './kit'
import type { MeHandle } from './useMe'

/**
 * The punch (2026-10-17; one component since 2026-11-28, so Me and any app's own Clock in punch alike — Lead View's
 * Profile card opens it straight over Profile, as its handoff draws the camera): *Before your first punch* once, then
 * the camera; the selfie filed in one's own folder, then `att_punch`; the toast's words handed back. Drawn inside a
 * `[data-me]` frame — its layers are `position: absolute`.
 */

/** *Before your first punch* — read once before the first punch (`first`), and again from Edit profile (`read`). */
export function PunchNotice({ open, data, mode, onClose, onAccept }: {
  open: boolean
  data: MeData | null
  mode: 'first' | 'read'
  onClose: () => void
  onAccept?: () => void
}) {
  const keep = (data ? policyOn(data.workDay, data.policies)?.photoKeepDays : null) || 90
  return (
    <Dialog open={open} onClose={onClose} width={340} title="Before your first punch" description="Read once. You can find this again under Edit profile."
      footer={mode === 'read'
        ? <Button block onClick={onClose}>Close</Button>
        : <Button block onClick={onAccept}>I understand · open camera</Button>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.5 }}>
        <div><strong style={{ fontWeight: 500 }}>What is collected:</strong> a live photo, the server time and your position at the moment you punch. Nothing between punches.</div>
        <div><strong style={{ fontWeight: 500 }}>Why:</strong> attendance and pay.</div>
        <div><strong style={{ fontWeight: 500 }}>Who sees it:</strong> you and HR. Your upline sees times, place and flags, not the photo.</div>
        <div><strong style={{ fontWeight: 500 }}>How long:</strong> photos {keep} days; punch records seven years.</div>
      </div>
    </Dialog>
  )
}

/** The dialog's own fade before the punch is let go of (kit › Dialog, 200ms). */
const NOTICE_OUT_MS = 200

export function MePunch({ me, dir, source, phone, nowSec, onClose, onPunched, onFail }: {
  me: MeHandle
  dir: 'in' | 'out'
  /** A phone (the app) or a computer: a computer's punch is flagged for HR. */
  source: 'app' | 'web'
  phone: boolean
  /** The server's clock, to the second (useClock). */
  nowSec: number
  /** Closed without a punch. */
  onClose: () => void
  /** The punch went in: the toast's words ("IN 08:57 · HQ · on time"). */
  onPunched: (toast: string) => void
  /** Why it did not go in, in words. */
  onFail: (reason: string) => void
}) {
  const { s } = me
  const data = s.data
  const read = !!s.today?.noticeRead || !!data?.noticeRead
  const [leaving, setLeaving] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!data) return null

  const closeNotice = () => {
    setLeaving(true)
    timer.current = setTimeout(onClose, NOTICE_OUT_MS)
  }
  const accept = () => {
    // Read now: every place that punches skips it from here on, before the next read says so.
    if (s.today) me.put({ today: { ...s.today, noticeRead: true } })
    me.put({ data: { ...data, noticeRead: true } })
    void meAckNotice()
  }

  const onShoot = async (shot: Shot): Promise<boolean> => {
    let photoPath: string | null = null
    if (shot.photo) {
      const up = await uploadOwn('punch', shot.photo, 'selfie.jpg')
      if (!up.ok) { onFail(up.reason); return false }
      photoPath = up.path
    }
    const r = await mePunch({
      dir, photoPath, reason: shot.reason, source,
      lat: shot.pos.state === 'here' ? shot.pos.lat : null, lng: shot.pos.state === 'here' ? shot.pos.lng : null,
      accuracy: shot.pos.state === 'here' ? shot.pos.accuracy : null, device: navigator.userAgent.slice(0, 120),
    })
    if (!r.ok) { onFail(r.reason); return false }
    onPunched(punchToast(dir, nowSec, shot.place.short, s.today, officeToday()))
    return true
  }

  return (
    <>
      {read ? <Camera dir={dir} data={data} today={s.today} nowSec={nowSec} phone={phone} computer={source === 'web'} onClose={onClose} onShoot={onShoot} /> : null}
      <PunchNotice open={!read && !leaving} data={data} mode="first" onClose={closeNotice} onAccept={accept} />
    </>
  )
}
