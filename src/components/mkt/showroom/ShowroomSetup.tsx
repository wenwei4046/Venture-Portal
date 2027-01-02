'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { countedOf, logUrl, slugOf, OWN, ownLine, type Counted, type Perf, type Setup, type SetupBrand, type SetupStaff } from '@/lib/showroom-log/admin'
import { officeToday } from '@/lib/office-time'
import { isOther, longDay } from '@/lib/showroom-log/model'
import * as real from '@/lib/showroom-log/admin-actions'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import f from '../frame/frame.module.css'
import { UNSAVED, useSay } from '../frame/Say'
import { useBusy } from '../frame/useBusy'
import Customers from './Customers'
import FormSetup from './FormSetup'
import Goods from './Goods'
import { Add, Do, Item, Switch, type Acts, type Part, type Run } from './parts'
import s from './showroom.module.css'

// Showroom Link (2026-12-30): a brand, its branches, and what each branch is by itself — its link, its form, its products and their
// categories, its salespeople, and who came. A change at one branch is not another's.

const VIEWS = [['form', 'Form', 'list'], ['products', 'Products', 'cube'], ['people', 'Salespeople', 'team'], ['customers', 'Customers', 'walk']] as const
const NEW = 'new'

export default function ShowroomSetup({ setup, acts = real }: { setup: Setup; acts?: Acts }) {
  const { shops } = setup
  // A brand with branches first; one that has none can be given its first.
  const brands = useMemo(() => {
    const rest: SetupBrand[] = shops.some(x => !x.brand) ? [{ id: '', name: 'Other', outlets: [], perf: '' }] : []
    return [...setup.brands, ...rest].sort((a, b) => Number(shops.some(x => (x.brand ?? '') === b.id)) - Number(shops.some(x => (x.brand ?? '') === a.id)))
  }, [setup.brands, shops])
  const [brand, setBrand] = useState(shops[0]?.brand ?? brands[0]?.id ?? '')
  const mine = shops.filter(x => (x.brand ?? '') === brand)
  const [at, setAt] = useState(shops[0]?.id ?? NEW)
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('form')
  const [busy, start] = useBusy()
  const { say, said } = useSay()
  const dirty = useRef(false)
  const keep = useMemo<Part['keep']>(() => ({
    set: on => { dirty.current = on },
    leave: () => { if (dirty.current && !window.confirm('Leave without saving?')) return false; dirty.current = false; return true },
  }), [])
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [])
  const run: Run = (ask, then) => start(async () => {
    try {
      const r = await ask()
      if (r.ok) then?.(r)
      else say(r.reason)
    } catch { say(UNSAVED) }
  })
  const shop = mine.find(x => x.id === at)
  const of = brands.find(x => x.id === brand)
  const part = shop ? { shop, acts, busy, run, say, keep } : null
  return (
    <MvPage title="Showroom Link" over={said}>
      <div className={s.places}>
        <div className={`${f.seg} ${f.words} ${s.shops}`} role="group" aria-label="Brand">
          {brands.map(x => <button key={x.id} type="button" aria-pressed={x.id === brand} onClick={() => { if (x.id === brand || !keep.leave()) return; setBrand(x.id); setAt(shops.find(y => (y.brand ?? '') === x.id)?.id ?? NEW) }}>{x.name}</button>)}
        </div>
        <div className={s.branches} role="group" aria-label="Branch">
          {mine.map(x => <button key={x.id} type="button" className={f.btn} aria-pressed={x.id === at} onClick={() => { if (keep.leave()) setAt(x.id) }}>{x.name}</button>)}
          {brand ? <button type="button" className={`${f.btn} ${f.plus}`} aria-label="New branch" title="New branch" aria-pressed={at === NEW} onClick={() => { if (keep.leave()) setAt(NEW) }}><Icon name="plus" /></button> : null}
        </div>
      </div>
      {part ? (
        <div key={at}>
          <Link {...part} perf={setup.perf} onGone={() => setAt(mine.find(x => x.id !== at)?.id ?? NEW)} />
          <div className={`${f.seg} ${f.words} ${s.shops} ${s.views}`} role="group" aria-label="Set up">
            {VIEWS.map(([k, l, i]) => <button key={k} type="button" aria-label={l} title={l} aria-pressed={view === k} onClick={() => { if (view !== k && keep.leave()) setView(k) }}><Icon name={i} /><span>{l}</span></button>)}
          </div>
          {view === 'form' ? <FormSetup {...part} /> : view === 'products' ? <Goods {...part} /> : view === 'people' ? <People {...part} /> : <Customers {...part} />}
        </div>
      ) : at === NEW && of && of.id ? (
        <NewBranch key={brand} brand={of} perf={setup.perf} busy={busy} onMake={(name, staff, counted) => run<{ id: string }>(() => acts.addLogShop({ brand, name, staff, counted }), r => { keep.set(false); setAt(r.id); say(`${name} is made, with its own link`) })} keep={keep} />
      ) : null}
    </MvPage>
  )
}

/** A branch by its name, and who sells there: its link is made with it. */
function NewBranch({ brand, perf, busy, onMake, keep }: { brand: SetupBrand; perf: Perf; busy: boolean; onMake: (name: string, staff: string[], counted: Counted) => void; keep: Part['keep'] }) {
  const [name, setName] = useState('')
  const [who, setWho] = useState('')
  const [counted, setCounted] = useState<Counted>({ brand: brand.perf, to: brand.perf ? OWN : '' })
  const change = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); keep.set(true) }
  return (
    <form className={`${f.sheet} ${s.box} ${s.made}`} aria-label="New branch" onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) onMake(name.trim(), who.split(/[\n,]/).map(x => x.trim()).filter(Boolean), counted) }}>
      <header><h2>New {brand.name} branch</h2></header>
      <label className={s.mark}><Icon name="store" /><input className={s.input} aria-label="Branch name" value={name} maxLength={60} list="showroom-outlets" onChange={change(setName)} placeholder="Branch name" /></label>
      <datalist id="showroom-outlets">{brand.outlets.map(o => <option key={o} value={o} />)}</datalist>
      <label className={s.mark}><Icon name="team" /><textarea className={s.input} aria-label="Salespeople" rows={4} value={who} onChange={change(setWho)} placeholder="Salespeople, one name a line" /></label>
      <CountedIn shop={null} name={name.trim() || 'This branch'} perf={perf} now={counted} busy={busy} onPick={setCounted} />
      <button type="submit" className={`${f.btn} ${f.dark}`} disabled={busy || !name.trim()}>Create</button>
    </form>
  )
}

/** Which showroom of Performance counts what is logged here: its brand, then the branch. */
function CountedIn({ shop, name, perf, now, busy, onPick }: { shop: string | null; name: string; perf: Perf; now: Counted; busy: boolean; onPick: (c: Counted) => void }) {
  const own = ownLine(shop)
  const of = (code: string) => [...(own && code ? [{ id: OWN, name: `${name}, on its own` }] : []), ...perf.branches.filter(b => b.brand === code && !(own && b.id === shop))]
  const l = of(now.brand)
  return (
    <div className={s.counted}>
      <span><Icon name="perf" />Performance</span>
      <select className={s.input} aria-label="Brand in Performance" value={now.brand} disabled={busy} onChange={e => onPick({ brand: e.target.value, to: of(e.target.value)[0]?.id ?? '' })}><option value="">Not counted</option>{perf.brands.filter(b => own || of(b.code).length).map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</select>
      {now.brand ? <select className={s.input} aria-label="Branch in Performance" value={now.to} disabled={busy} onChange={e => onPick({ ...now, to: e.target.value })}>{l.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select> : null}
    </div>
  )
}

const still = () => () => {}

function Link({ shop, perf, acts, busy, run, say, keep, onGone }: Part & { perf: Perf; onGone: () => void }) {
  const [name, setName] = useState<string | null>(null)
  const [slug, setSlug] = useState<string | null>(null)
  const was = countedOf(shop, perf)
  const [to, setTo] = useState<Counted | null>(null)
  const now = to ?? was, moved = now.brand !== was.brand || now.to !== was.to
  const type = (n: string | null) => { setName(n); keep.set(n !== null || slug !== null || moved) }
  const call = (n: string | null) => { setSlug(n); keep.set(n !== null || name !== null || moved) }
  const pick = (c: Counted | null) => { setTo(c); keep.set(name !== null || slug !== null || (!!c && (c.brand !== was.brand || c.to !== was.to))) }
  const place = now.to === OWN ? `a line of its own under ${perf.brands.find(b => b.code === now.brand)?.name}` : `${perf.brands.find(b => b.code === now.brand)?.name} · ${perf.branches.find(b => b.id === now.to)?.name}`
  const connect = () => { if (window.confirm(now.brand ? `Count every visit of ${shop.name} in Performance as ${place}? Those already logged go with it.` : `Take every visit of ${shop.name} out of Performance? They stay here.`)) run(() => acts.connectLogShop(shop.id, now), () => { pick(null); say('Performance is changed') }) }
  const on = shop.log === 'link'
  const later = on && !!shop.from && shop.from > officeToday()
  // The address the browser is on: the portal’s own.
  const origin = useSyncExternalStore(still, () => window.location.origin, () => '')
  const flip = () => {
    const ask = !shop.sheet ? (on ? `The link of ${shop.name} stops working.` : '') : on ? `${shop.name} goes back to its Google Sheet. Its link stops working.` : `${shop.name} logs its visits and sales by its own link from ${shop.from ? longDay(shop.from) : 'today'} on. Its Google Sheet is read for the days before; its ad spend and inquiries still are.`
    if (!ask || window.confirm(ask)) run(() => acts.setLogShop(shop.id, on ? 'sheet' : 'link'))
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(logUrl(window.location.origin, shop.slug)); say('Link copied') } catch { say('It could not be copied') }
  }
  return (
    <section className={`${f.sheet} ${s.box}`} aria-label="Link">
      <header>
        {name === null ? <h2><button type="button" className={s.shop} title="Change the name" aria-label={`Rename ${shop.name}`} onClick={() => type(shop.name)}>{shop.name}<Icon name="pencil" /></button></h2> : (
          <form className={s.rename} aria-label="Rename the branch" onSubmit={e => { e.preventDefault(); const n = name.trim(); if (n === shop.name) type(null); else if (n && !busy) run(() => acts.nameLogShop(shop.id, n), () => { type(null); say('The name is changed') }) }}>
            <input className={s.input} aria-label="Branch name" value={name} maxLength={60} autoFocus onChange={e => type(e.target.value)} />
            <Do type="submit" dark icon="check" label="Save" disabled={busy || !name.trim()} />
            <Do icon="x" label="Cancel" onClick={() => type(null)} />
          </form>
        )}
        <Switch on={on} busy={busy} label={`Link for ${shop.name}`} onFlip={flip} />
      </header>
      <div className={s.link}>
        {on && slug !== null ? (
          <form className={s.rename} aria-label="Change the link" onSubmit={e => {
            e.preventDefault()
            if (slug === shop.slug) call(null)
            else if (slug.length > 1 && !busy && window.confirm(`Change the link of ${shop.name} to ${logUrl(origin, slug)}? Its old one stops working.`)) run(() => acts.nameLogLink(shop.id, slug), () => { call(null); say('The link is changed') })
          }}>
            <span className={s.address}>{logUrl(origin, '').replace(/^https?:\/\//, '')}</span>
            <input className={s.input} aria-label="Link name" value={slug} maxLength={40} autoFocus autoCapitalize="none" spellCheck={false} onChange={e => call(slugOf(e.target.value))} />
            <Do type="submit" dark icon="check" label="Save" disabled={busy || slug.length < 2} />
            <Do icon="x" label="Cancel" onClick={() => call(null)} />
          </form>
        ) : on ? (
          <>
            <Icon name="link" />
            <code>{logUrl(origin, shop.slug).replace(/^https?:\/\//, '')}</code>
            <Do icon="pencil" label="Change the link" disabled={busy} onClick={() => call(shop.slug)} />
            <Do icon="copy" label="Copy the link" onClick={() => void copy()} />
            <a className={f.round} href={logUrl('', shop.slug)} target="_blank" rel="noopener" aria-label="Open the link" title="Open the link"><Icon name="open" /></a>
            {later ? <span className={s.later} title="Its Google Sheet counts until then"><Icon name="flag" />Practice · counted from {longDay(shop.from!)}</span> : null}
          </>
        ) : null}
        {shop.mayDrop ? <Do icon="trash" label={`Delete ${shop.name}`} disabled={busy} onClick={() => { if (window.confirm(`Delete ${shop.name}? Its link and its form go with it.`)) run(() => acts.dropLogShop(shop.id), onGone) }} /> : null}
      </div>
      {on ? (
        <div className={s.counted} role="group" aria-label="Calendar">
          <span><Icon name="cal" />Calendar</span>
          <Switch on={shop.calendar} busy={busy} label="Who is booked, on the link" onFlip={() => run(() => acts.setLogCalendar(shop.id, !shop.calendar, shop.adds), () => say(shop.calendar ? 'The calendar is off the link' : 'Who is booked is on the link now'))} />
          {shop.calendar ? <Switch on={shop.adds} busy={busy} label="Salespeople add bookings" words="Salespeople add bookings" onFlip={() => run(() => acts.setLogCalendar(shop.id, true, !shop.adds), () => say(shop.adds ? 'They add none from now on' : 'They can add bookings now'))} /> : null}
          {shop.calendar && !shop.taking ? <small>Lead View › Calendar takes no bookings for it yet</small> : null}
        </div>
      ) : null}
      <div className={s.counts}>
        <CountedIn shop={shop.id} name={shop.name} perf={perf} now={now} busy={busy} onPick={pick} />
        {moved ? <><Do dark icon="check" label="Save" disabled={busy} onClick={connect} /><Do icon="x" label="Cancel" onClick={() => pick(null)} /></> : null}
      </div>
    </section>
  )
}

function People({ shop, acts, busy, run, say }: Part) {
  const [open, setOpen] = useState<string | null>(null)
  const save = (p: SetupStaff, more: Partial<{ name: string; active: boolean }>) => run(() => acts.saveLogStaff({ id: p.id, branch: shop.id, name: p.name, active: p.active, ...more }), () => setOpen(null))
  return (
    <section className={`${f.sheet} ${s.box} ${s.half}`} aria-label="Salespeople">
      <Add label="New salesperson" busy={busy} onAdd={(name, clear) => run(() => acts.saveLogStaff({ id: null, branch: shop.id, name, active: true }), () => { clear(); say(`${name} is added`) })} />
      <ul className={s.rows}>
        {shop.staff.map(p => (
          <Item key={p.id} name={p.name} off={!p.active} open={open === p.id} busy={busy} fixed={isOther(p.name)} warn={`Delete ${p.name}? The visits they logged stay.`}
            onOpen={on => setOpen(on ? p.id : null)} onSave={name => save(p, { name })} onHide={() => save(p, { active: !p.active })} onDrop={() => run(() => acts.dropLogStaff(shop.id, p.id), () => { setOpen(null); say(`${p.name} is deleted`) })} />
        ))}
      </ul>
    </section>
  )
}
