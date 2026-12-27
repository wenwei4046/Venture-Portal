'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { popUpNeedsTurningOn, pushState, turnPushOff, turnPushOn, type PushState } from '@/components/pwa/push-client'
import { PORTAL_PUSH_APP, removePushFromBrowser, savePushFromBrowser } from '@/components/pwa/portal-push'
import PopUpGuide from '@/components/pwa/PopUpGuide'
import { smallOf } from '@/lib/marketing/buddy/figure'
import type { MktNavRow } from '@/lib/marketing/nav'
import { reportPushTrouble } from '@/lib/push/actions'
import { Face } from '../mkt/frame/Drop'
import { Icon, type IconName } from '../mkt/frame/icons'
import MvPage from '../mkt/frame/Page'
import { useOwn } from './app'
import { useBusy } from '../mkt/frame/useBusy'
import s from './app.module.css'

// More, the app's last tab (note 18): the person with today's punch, the menu's rows a tab is not — a row where its page opens —
// and what a computer has at the menu's foot and in the account.

const most = (n: number) => (n > 99 ? '99+' : String(n))
const hue = (r: MktNavRow) => ({ '--c': `var(--mv-h-${r.hue})` }) as CSSProperties

export default function More() {
  const own = useOwn()
  if (!own) return null
  const at = own.rows.findIndex(r => r.gap)
  const [pages, tools] = at < 0 ? [own.rows, []] : [own.rows.slice(0, at), own.rows.slice(at)]
  const page = (r: MktNavRow) => {
    if (r.subs) return <Group key={r.key} row={r} />
    const n = r.count && own.counts ? own.counts[r.count.key] : 0
    return (
      <Link key={r.key} href={r.href ?? '/marketing'} prefetch={false} className={s.row} style={hue(r)}>
        <Icon name={r.icon} /><span>{r.label}</span>
        {n > 0 && r.count ? <b aria-label={`${n} ${r.count.word}`}>{most(n)}</b> : null}
        <Icon name="right" className={s.way} />
      </Link>
    )
  }
  const line = (icon: IconName, name: string, run: () => void, more?: ReactNode) => (
    <button type="button" className={s.row} onClick={run}><Icon name={icon} /><span>{name}</span>{more}<Icon name="right" className={s.way} /></button>
  )
  const link = (icon: IconName, name: string, href: string) => (
    <Link href={href} prefetch={false} className={s.row}><Icon name={icon} /><span>{name}</span><Icon name="right" className={s.way} /></Link>
  )
  const { today } = own
  const who = (
    <>
      {today?.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- one's own photo, signed as it is read
        <img src={today.photo} alt="" />
      ) : <Face letter={own.me.letter} hue={own.me.hue} />}
      <span><b>{own.me.name}</b><small>{own.me.role}</small></span>
    </>
  )
  return (
    <MvPage title="More">
      <div className={s.more}>
        <section className={s.card} aria-label="Me">
          {own.personal && today ? (
            <button type="button" className={s.who} onClick={() => own.openMe()}>{who}<Icon name="right" className={s.way} /></button>
          ) : <div className={s.who}>{who}</div>}
          {today ? (
            <div className={s.punch}>
              <Icon name="clock" /><span data-late={today.late || undefined}>{today.line}</span>
              {today.punch ? <button type="button" onClick={() => own.openMe(today.punch ?? undefined)}>{today.punch === 'in' ? 'Clock in' : 'Clock out'}</button> : null}
            </div>
          ) : null}
        </section>
        {pages.length ? <nav className={s.card} aria-label="Pages">{pages.map(page)}</nav> : null}
        {tools.length ? <nav className={s.card} aria-label="Managers">{tools.map(page)}</nav> : null}
        <section className={s.card} aria-label="Account">
          <div className={`${s.row} ${s.view}`}><Icon name="swap" />{own.view}</div>
          {line('gear', 'Settings', own.openLook)}
          {own.buddies ? line('paw', 'Working Buddy', own.openBuddies, (
            <i className={s.pets} aria-hidden="true">{own.buddies.map(k => <img key={k} src={smallOf(k)} alt="" width={30} height={30} />)}</i>
          )) : null}
          {own.personal ? line('note', 'Memos', own.openMemos, own.memos ? <b aria-label={`${own.memos} new`}>{most(own.memos)}</b> : null) : null}
          {own.personal ? line('key', 'Change password', () => own.openWindow('password')) : null}
          {own.personal ? line('mail', 'Change email', () => own.openWindow('email')) : null}
          {own.personal ? link('file', 'My documents', '/admin/documents') : null}
          {own.looking ? null : <PhoneNotices />}
          {link('help', 'IT support', '/it-support')}
          <button type="button" className={s.row} onClick={() => own.openWindow('signout')}><Icon name="out" /><span>Sign out</span></button>
        </section>
      </div>
    </MvPage>
  )
}

/** Performance: its pages under it. */
function Group({ row }: { row: MktNavRow }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={s.row} style={hue(row)} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Icon name={row.icon} /><span>{row.label}</span><Icon name="down" className={s.chev} />
      </button>
      <div className={s.subs} data-open={open || undefined} role="group" aria-label={row.label}>
        <div>
          {row.subs?.map(r => (
            <Link key={r.key} href={r.href ?? '/marketing'} prefetch={false} className={`${s.row} ${s.sub}`} style={hue(r)}><Icon name={r.icon} /><span>{r.label}</span><Icon name="right" className={s.way} /></Link>
          ))}
        </div>
      </div>
    </>
  )
}

/** This phone's notifications (components/pwa): the switch the other phone faces have. The phone itself asks, inside the press. */
function PhoneNotices() {
  const [state, setState] = useState<PushState | null>(null)
  const [reason, setReason] = useState('')
  const [guide, setGuide] = useState(false)
  const [busy, start] = useBusy()
  useEffect(() => { void pushState().then(setState).catch(() => setState('unsupported')) }, [])
  if (state === null || state === 'unsupported') return null
  const on = state === 'on'
  const chip = state === 'install' ? 'Add to Home Screen' : state === 'denied' ? 'Blocked' : null
  const press = () => start(async () => {
    const r = on ? await turnPushOff(removePushFromBrowser) : await turnPushOn(PORTAL_PUSH_APP, savePushFromBrowser, reportPushTrouble)
    setState(r.state)
    setReason(r.reason ?? '')
  })
  return (
    <>
      <button type="button" className={s.row} onClick={press} disabled={busy || !!chip} role="switch" aria-checked={on}>
        <Icon name="bell" /><span>Phone notifications</span>{chip ? <small>{chip}</small> : <i className={s.switch} aria-hidden="true" />}
      </button>
      {reason ? <p role="alert" className={s.wrong}>{reason}</p> : null}
      {on && popUpNeedsTurningOn() ? <button type="button" className={s.row} onClick={() => setGuide(true)}><i /><span>Make them pop up</span><Icon name="right" className={s.way} /></button> : null}
      {guide ? createPortal(<PopUpGuide onClose={() => setGuide(false)} />, document.body) : null}
    </>
  )
}
