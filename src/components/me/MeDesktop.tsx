'use client'

import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEscape } from '@/components/hrv/overlay'
import { topLabel, todayCard } from '@/lib/me/today'
import { officeToday } from '@/lib/office-time'
import { Avatar } from './kit'
import { MeApp } from './MeApp'
import { useClock, useMe, useOpenedRequest } from './useMe'

/**
 * Me on a computer (2026-10-17 — the user: a button on the top bar that says today, "Not in yet · Clock in", and a
 * 430px panel from the right): the greeting bar's button and the panel, in the HR, Finance and Principal views. A
 * punch from here is a computer's (`web`): HR sees "From a computer". Only for a login a People record names, never
 * while viewing as somebody.
 */
export function MeDesktop({ hostLabel }: { hostLabel: string }) {
  const [open, setOpen] = useState(false)
  const [today, setToday] = useState<MeNow | null>(null)
  return (
    <>
      {today ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Me · ${today.label}`} title="Me — attendance, leave, payslips, profile" style={{
          display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: '0 12px 0 3px', borderRadius: 16, border: '1px solid rgb(var(--hvs-top-border, 229 228 223))',
          background: 'rgb(255 255 255)', color: 'rgb(var(--hvs-top-ink, 43 31 23))', fontFamily: 'inherit', fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 'normal',
        }}>
          <Avatar name={today.name} size={24} tone="dark" photo={today.photo} style={{ borderRadius: '50%', fontSize: 9 }} />
          {today.punch ? <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: today.late ? 'var(--ds-danger)' : 'var(--ds-accent)' }} /> : null}
          <span>{today.label}</span>
        </button>
      ) : null}
      <MePanel hostLabel={hostLabel} open={open} onOpen={setOpen} onToday={setToday} />
    </>
  )
}

/** Today in a word or two, for whatever opens Me. */
export interface MeNow {
  /** "Not in yet · Clock in", "IN 08:57 · Clock out", or "Me" when there is nothing to punch. */
  label: string
  /** A punch is waiting — and one's start has passed without it. */
  punch: boolean
  late: boolean
  name: string
  photo: string | null
}

/**
 * Me's panel without a button of its own (2026-12-26): opened and closed by the view it stands in, which it tells what
 * today says — only when the words change, never at every tick of its clock.
 */
export function MePanel({ hostLabel, open, onOpen, onToday }: { hostLabel: string; open: boolean; onOpen: (open: boolean) => void; onToday: (now: MeNow | null) => void }) {
  const me = useMe(true)
  const [shown, setShown] = useState(false)
  const [mounted, setMounted] = useState(false)
  const nowSec = useClock(me.s.today?.now, me.s.todayAt)
  const card = todayCard(me.s.today, nowSec, officeToday())
  // A tapped notice about one's own request (`?open=me:<id>`, 2026-10-17): the panel opens on it, once.
  const [asked, askedDone] = useOpenedRequest()
  useEffect(() => { if (asked) onOpen(true) }, [asked, onOpen])
  const close = useCallback(() => { onOpen(false); askedDone() }, [onOpen, askedDone])
  useEscape(open, close)
  const label = card ? topLabel(card) : null
  const punch = !!card?.punch
  const late = card?.punch === 'in' && card.chip === 'Late'
  const name = me.s.today?.name ?? me.s.record?.name ?? 'Me'
  const photo = me.s.photo
  useEffect(() => { onToday(label ? { label, punch, late, name, photo } : null) }, [onToday, label, punch, late, name, photo])
  useEffect(() => {
    if (open) {
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(r)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), 340)
    return () => clearTimeout(t)
  }, [open])
  if (!card || !mounted || typeof document === 'undefined') return null
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
      <div onClick={close} style={{ position: 'absolute', inset: 0, background: 'var(--ds-scrim)', opacity: shown ? 1 : 0, transition: 'opacity 250ms ease' }} />
      <div role="dialog" aria-modal="true" aria-label="Me" style={{
        position: 'absolute', top: 0, right: 0, bottom: 0, width: 430, maxWidth: '100%', background: 'rgb(255 255 255)', boxShadow: '-12px 0 32px rgb(43 31 23 / .12)',
        transform: shown ? 'none' : 'translateX(40px)', opacity: shown ? 1 : 0, transition: 'transform 340ms cubic-bezier(.2,.8,.2,1), opacity 340ms cubic-bezier(.2,.8,.2,1)',
      }}>
        <MeApp me={me} mode="panel" hostLabel={hostLabel} onClose={close} source="web" startRequest={asked} />
      </div>
    </div>,
    document.body,
  )
}
