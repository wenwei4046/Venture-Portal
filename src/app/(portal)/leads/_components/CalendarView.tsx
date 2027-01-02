'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FLASH_LONG, flash } from '@/components/hrv/toast'
import { LeadIcon } from '@/components/layout/lead-icons'
import {
  dayOf, dayWords, figuresOf, holds, hourOf, isLive, isOver, monthOf, rangeOf, rangeWords, seeWords, slotsOn, startAt, stepped, timesOver, weekOf, whenWords,
  type Booking, type CalendarView as View, type Showroom, type Tally,
} from '@/lib/bookings/model'
import { remindedByHand } from '@/lib/bookings/actions'
import { byHand, plainWords, type ReminderKind, type Todo } from '@/lib/bookings/remind'
import { timeLabel } from '@/lib/leads/follow-up'
import { whatsAppLink } from '@/lib/leads/phone'
import BookingCard, { StateChip } from './BookingCard'
import BookingForm, { type Visitor } from './BookingForm'
import ShowroomHours from './ShowroomHours'
import ShowroomReminders from './ShowroomReminders'
import Dropdown from './ui/Dropdown'
import Segmented from './ui/Segmented'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

const REFRESH_MS = 60_000
type Slot = { day: string; time: string }

/**
 * Lead View › Calendar (2027-01-02 — the owner: "一本 calendar … 日、星期、月三种看法，可以选店。每格写几组、满了没有"): the visits booked to a showroom.
 * An hour pressed opens whoever is there; an empty one opens the booking window on it. The address keeps what is shown (?v= ?d= ?s=). Read again
 * each minute while it is looked at, and at once on coming back.
 */
export default function CalendarView({ shops, bookings, todo, view, day, shopId, today, now, canEdit, canSet }: {
  shops: Showroom[]
  /** Of the days the view covers, every showroom of theirs. */
  bookings: Booking[]
  /** What waits for a person, of any day and showroom of theirs; null: it could not be read. */
  todo: Todo[] | null
  view: View
  day: string
  shopId: string
  today: string
  now: number
  canEdit: boolean
  /** May set a showroom's hours and places. */
  canSet: boolean
}) {
  const router = useRouter()
  const [at, setAt] = useState({ view, day, shop: shopId })
  const [reading, startReading] = useTransition()
  const [slot, setSlot] = useState<Slot | null>(null)
  const [pickedId, setPicked] = useState<string | null>(null)
  const [form, setForm] = useState<{ booking?: Booking; visitor?: Visitor; at?: { shop: string } & Slot } | null>(null)
  const [hours, setHours] = useState(false)
  const [reminders, setReminders] = useState(false)
  // What was seen to since the list was read; a fresh one says it itself.
  const [done, setDone] = useState<{ of: Todo[] | null; keys: string[] }>({ of: null, keys: [] })
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') router.refresh() }
    const timer = window.setInterval(fresh, REFRESH_MS)
    document.addEventListener('visibilitychange', fresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', fresh) }
  }, [router])
  // What was pressed shows at once; the days' visits follow.
  const go = ({ pick, ...o }: Partial<typeof at> & { pick?: Booking }) => {
    const next = { ...at, ...o }
    if (pick) { setSlot({ day: dayOf(pick.start), time: hourOf(pick.start) }); setPicked(pick.id) }
    setAt(next)
    startReading(() => router.replace(`/leads/calendar?v=${next.view}&d=${next.day}&s=${encodeURIComponent(next.shop)}`, { scroll: false }))
  }

  const shop = shops.find(x => x.id === at.shop) ?? shops[0], range = rangeOf(at.view, at.day)
  const here = useMemo(() => bookings.filter(b => b.shop === shop?.id && dayOf(b.start) >= range.from && dayOf(b.start) <= range.to), [bookings, shop?.id, range.from, range.to])
  const byHour = useMemo(() => {
    const m = new Map<string, Booking[]>()
    for (const b of here) if (b.state !== 'cancelled') { const k = `${dayOf(b.start)}T${hourOf(b.start)}`; m.set(k, [...(m.get(k) ?? []), b]) }
    return m
  }, [here])
  if (!shop) return <div className={s.wrap}><div className={s.strip}>No showroom is yours to see yet.</div></div>

  const counted = at.view === 'month' ? here.filter(b => dayOf(b.start).startsWith(at.day.slice(0, 7))) : here
  const f = figuresOf(counted, now), split = (k: keyof Tally) => [`AI ${f.by.ai[k]}`, `CS ${f.by.cs[k]}`, ...(f.by.showroom[k] ? [`Showroom ${f.by.showroom[k]}`] : [])].join(' · ')
  const ahead = (d: string, t: string) => Date.parse(startAt(d, t)) + shop.minutes * 60_000 > now
  const picked = here.find(b => b.id === pickedId) ?? null, inSlot = slot ? byHour.get(`${slot.day}T${slot.time}`) ?? [] : []
  const open = (d: string, t: string) => { const l = byHour.get(`${d}T${t}`) ?? []; setSlot({ day: d, time: t }); setPicked(l.length === 1 ? l[0].id : null) }
  const show = (b: Booking) => { setSlot({ day: dayOf(b.start), time: hourOf(b.start) }); setPicked(b.id) }
  const book = (d: string, t: string) => setForm({ at: { shop: shop.id, day: d, time: t } })
  const unsaid = counted.filter(b => isLive(b) && isOver(b, now)), toCome = counted.filter(b => isLive(b) && !isOver(b, now))

  /** An hour of a day: how many are booked of its places; empty and still to come, the way to book it. */
  const hour = (d: string, t: string, isOpen: boolean) => {
    const l = byHour.get(`${d}T${t}`), n = l?.filter(holds).length ?? 0
    if (l) {
      const full = n >= shop.places
      return (
        <button type="button" className={s.slot} data-past={!ahead(d, t) || undefined} data-full={full || undefined} aria-pressed={slot?.day === d && slot.time === t} onClick={() => open(d, t)}
          aria-label={`${dayWords(d)}, ${timeLabel(t)}: ${n} of ${shop.places}${full ? ', full' : ''}`}>{n} / {shop.places}<small>{full ? 'Full' : l.some(b => b.state === 'no_show') ? 'No show' : ''}</small></button>
      )
    }
    return isOpen && ahead(d, t) && canEdit && shop.taking ? <button type="button" className={s.free} onClick={() => book(d, t)} aria-label={`Book ${dayWords(d)}, ${timeLabel(t)}`}>+</button> : null
  }
  const row = (b: Booking, withDay = false) => (
    <button key={b.id} type="button" className={s.who} aria-pressed={pickedId === b.id} onClick={() => show(b)}>
      <span className={s.whoName}>{b.name}<small>{[withDay ? whenWords(b.start) : '', seeWords(b), b.people ? `${b.people} people` : ''].filter(Boolean).join(' · ')}</small></span><StateChip b={b} now={now} />
    </button>
  )
  // Done by hand: gone at once; the database's word follows, and one it would not take comes back.
  const keyOf = (t: Todo) => `${t.id}${t.todo}`, seenTo = done.of === todo ? done.keys : []
  const settle = async (t: Todo) => {
    setDone({ of: todo, keys: [...seenTo, keyOf(t)] })
    const r = await remindedByHand(t, t.todo).catch(() => ({ ok: false as const, reason: 'It was not saved. Please try again.' }))
    if (!r.ok) { setDone(x => ({ ...x, keys: x.keys.filter(k => k !== keyOf(t)) })); router.refresh() }
    flash(!r.ok ? `${t.name}: ${r.reason}` : moving(t) || toRead(t) ? `Done: ${t.name}` : `Reminded: ${t.name}`, r.ok ? undefined : FLASH_LONG)
    return r.ok
  }
  // The agent's words, where it wrote any today; else the plain ones. Readied in the press, for a tab opened after the answer is a pop-up; shut again where the visit
  // was moved, somebody has reminded them, or they have written since.
  const whatsApp = async (t: Todo) => {
    const at = shops.find(s => s.id === t.shop) ?? shop, url = whatsAppLink(t.phone, byHand(t.words) || plainWords(t.todo as ReminderKind, t, at)), tab = window.open('', '_blank')
    if (tab) tab.opener = null
    if (!(await settle(t))) return tab?.close()
    if (tab) tab.location.href = url
    else window.location.assign(url)
  }
  // A new time for the visit that is to come, or a new visit for one that was missed.
  const another = (t: Todo) => setForm(t.state === 'no_show' && t.contactId
    ? { visitor: { id: t.contactId, brandId: t.brandId ?? '', outletId: null, name: t.name, phone: t.phone, interest: t.products }, at: { shop: t.shop, day: '', time: '' } } : { booking: t })
  const left = (todo ?? []).filter(t => !seenTo.includes(keyOf(t))), moving = (t: Todo) => t.todo === 'change' || t.todo === 'closed' || t.hold === 'another_time', toRead = (t: Todo) => !moving(t) && (t.todo === 'wrote' || !!t.hold)
  const needTime = left.filter(moving), first = left.filter(toRead), remind = left.filter(t => !moving(t) && !toRead(t))
  const task = (t: Todo) => (
    <div key={keyOf(t)} className={s.task}>
      <button type="button" className={s.who} aria-pressed={pickedId === t.id} onClick={() => go({ view: 'day', day: dayOf(t.start), shop: t.shop, pick: t })}>
        <span className={s.whoName}>{t.name}<small>{[whenWords(t.start), ...(shops.length > 1 ? [t.shopName] : [])].join(' · ')}</small>{t.why ? <small>{t.why}</small> : null}</span>
      </button>
      {canEdit ? (
        <div className={s.acts}>
          {moving(t) ? <button type="button" className={`${u.primary} ${s.act}`} onClick={() => another(t)}>{t.state === 'no_show' ? 'Book' : 'Change'}</button>
            : toRead(t) ? null : t.phone ? <button type="button" className={`${u.positive} ${s.act}`} onClick={() => void whatsApp(t)}>WhatsApp</button>
              : <span className={s.state} data-s="unsaid">No phone</span>}
          {t.contactId ? <Link className={`${toRead(t) ? u.primary : u.ghost} ${s.act}`} href={`/leads?c=${t.contactId}`}>Open chat</Link> : null}
          <button type="button" className={`${u.ghost} ${s.act}`} onClick={() => void settle(t)}>Done</button>
        </div>
      ) : null}
    </div>
  )
  const days = at.view === 'day' ? [at.day] : weekOf(at.day), times = at.view === 'month' ? [] : timesOver(shop, days, here)

  return (
    <div className={s.wrap} data-reading={reading || undefined}>
      <div className={s.bar}>
        <Segmented value={at.view} label="How it is shown" onChange={v => go({ view: v })} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        {shops.length > 1
          ? <Dropdown value={shop.id} icon="store" options={shops.map(x => ({ value: x.id, label: x.name }))} onChange={id => { setSlot(null); setPicked(null); go({ shop: id }) }} />
          : <span className={s.only}>{shop.name}</span>}
        <span className={s.period}>
          <button type="button" onClick={() => go({ day: stepped(at.view, at.day, -1) })} aria-label={`The ${at.view} before`}><LeadIcon name="chevron-left" size={15} /></button>
          <span>{rangeWords(at.view, at.day)}</span>
          <button type="button" onClick={() => go({ day: stepped(at.view, at.day, 1) })} aria-label={`The ${at.view} after`}><LeadIcon name="chevron-right" size={15} /></button>
        </span>
        {today < range.from || today > range.to ? <button type="button" className={u.ghost} onClick={() => go({ day: today })}>Today</button> : null}
        <span className={s.gap} />
        {canSet ? <button type="button" className={u.ghost} onClick={() => setHours(true)}><LeadIcon name="clock" size={15} />Hours & places</button> : null}
        {canSet ? <button type="button" className={u.ghost} onClick={() => setReminders(true)}><LeadIcon name="bell" size={15} />Reminders</button> : null}
        {canEdit ? <button type="button" className={u.primary} onClick={() => setForm({})}><LeadIcon name="plus" size={15} />Book</button> : null}
      </div>
      {shop.taking ? null : <div className={s.strip}>{shop.name} takes no bookings yet.{canSet ? ' Switch it on in Hours & places.' : ''}</div>}

      <div className={s.figs}>
        {([['Booked', f.booked, split('booked')], ['Came', f.came, split('came')], ['No show', f.noShow, split('noShow')], ['Nobody has said yet', f.unsaid, ''], ['Still to come', f.toCome, '']] as const).map(([label, n, by]) => (
          <div key={label} className={s.fig} data-look={(label === 'Nobody has said yet' && n > 0) || undefined}><b>{n}</b>{by ? <em>{by}</em> : null}<span>{label}</span></div>
        ))}
      </div>

      <div className={s.grid}>
        <section className={s.cal} aria-label={rangeWords(at.view, at.day)}>
          {at.view === 'month' ? (
            <table className={s.month}>
              <thead><tr>{weekOf(at.day).map(d => <th key={d}>{dayWords(d).slice(0, 3)}</th>)}</tr></thead>
              <tbody>{monthOf(at.day).map(w => <tr key={w[0]}>{w.map(d => {
                const n = here.filter(b => dayOf(b.start) === d && holds(b)).length, open = slotsOn(shop, d)
                const full = open.length > 0 && open.every(t => (byHour.get(`${d}T${t}`)?.filter(holds).length ?? 0) >= shop.places)
                return (
                  <td key={d}><button type="button" data-out={!d.startsWith(at.day.slice(0, 7)) || undefined} data-today={d === today || undefined} onClick={() => go({ view: 'day', day: d })} aria-label={`${dayWords(d)}: ${n} booked`}>
                    <span>{Number(d.slice(8))}</span>{n ? <b data-past={d < today || undefined} data-full={full || undefined}>{n}<small>{full ? 'Full' : ''}</small></b> : !open.length ? <i>Closed</i> : null}
                  </button></td>
                )
              })}</tr>)}</tbody>
            </table>
          ) : !times.length ? <div className={s.none}>{shop.name} is closed {at.view === 'day' ? 'that day' : 'that week'}.</div> : at.view === 'week' ? (
            <table className={s.week}>
              <thead><tr><th />{days.map(d => <th key={d} data-today={d === today || undefined}><button type="button" onClick={() => go({ view: 'day', day: d })}>{dayWords(d).slice(0, 3)}<b>{Number(d.slice(8))}</b>{slotsOn(shop, d).length ? null : <small>Closed</small>}</button></th>)}</tr></thead>
              <tbody>{times.map(t => <tr key={t}><th scope="row">{timeLabel(t)}</th>{days.map(d => { const isOpen = slotsOn(shop, d).includes(t); return <td key={d} data-shut={!isOpen || undefined}>{hour(d, t, isOpen)}</td> })}</tr>)}</tbody>
            </table>
          ) : (
            <table className={s.day}>
              <tbody>{times.map(t => {
                const l = byHour.get(`${at.day}T${t}`) ?? [], n = l.filter(holds).length, room = n < shop.places && slotsOn(shop, at.day).includes(t) && ahead(at.day, t) && canEdit && shop.taking
                return <tr key={t}><th scope="row">{timeLabel(t)}<small data-full={n >= shop.places || undefined}>{n} / {shop.places}{n >= shop.places ? ' · Full' : ''}</small></th><td><div>{l.map(b => row(b))}{room ? <button type="button" className={s.add} onClick={() => book(at.day, t)}><LeadIcon name="plus" size={14} />Book</button> : null}</div></td></tr>
              })}</tbody>
            </table>
          )}
        </section>

        <aside className={s.side} aria-label="Visits">
          {slot && (inSlot.length || picked) ? (
            <div className={s.panel}>
              <div className={s.panelHead} data-one={(picked && inSlot.length < 2) || undefined}>{picked && inSlot.length < 2 ? null : <b>{whenWords(startAt(slot.day, slot.time))}</b>}<button type="button" className={u.iconBtn} aria-label="Close" onClick={() => { setSlot(null); setPicked(null) }}><LeadIcon name="x" size={16} /></button></div>
              {inSlot.length > 1 || (inSlot.length && !picked) ? <div className={s.list}>{inSlot.map(b => row(b))}</div> : null}
              {picked ? (
                <BookingCard key={picked.id} b={picked} now={now} canEdit={canEdit} onChange={() => setForm({ booking: picked })} onSaved={() => undefined}
                  more={picked.contactId ? <Link className={`${u.ghost} ${s.act}`} href={`/leads?c=${picked.contactId}`}>Open chat</Link> : null} />
              ) : null}
              {canEdit && shop.taking && ahead(slot.day, slot.time) && slotsOn(shop, slot.day).includes(slot.time) && inSlot.filter(holds).length < shop.places
                ? <button type="button" className={s.add} onClick={() => book(slot.day, slot.time)}><LeadIcon name="plus" size={14} />Book another at {timeLabel(slot.time)}</button> : null}
            </div>
          ) : (
            <>
              {todo ? null : <div className={s.strip}>What is to be done by hand could not be read.</div>}
              {needTime.length ? <div className={s.panel} data-look=""><div className={s.panelHead}><b>Need another time · {needTime.length}</b></div><div className={s.list}>{needTime.map(task)}</div></div> : null}
              {first.length ? <div className={s.panel} data-look=""><div className={s.panelHead}><b>Read the chat first · {first.length}</b></div><div className={s.list}>{first.map(task)}</div></div> : null}
              {remind.length ? <div className={s.panel} data-look=""><div className={s.panelHead}><b>Remind by hand · {remind.length}</b></div><div className={s.list}>{remind.map(task)}</div></div> : null}
              {unsaid.length ? <div className={s.panel} data-look=""><div className={s.panelHead}><b>Did they come? · {unsaid.length}</b></div><div className={s.list}>{unsaid.map(b => row(b, true))}</div></div> : null}
              {at.view === 'day' ? <div className={s.panel}><p className={s.quiet}>Press a visit to see it.</p></div>
                : <div className={s.panel}><div className={s.panelHead}><b>Still to come · {toCome.length}</b></div>{toCome.length ? <div className={s.list}>{toCome.map(b => row(b, true))}</div> : <p className={s.quiet}>Nobody in these days.</p>}</div>}
            </>
          )}
        </aside>
      </div>

      {form ? <BookingForm key={form.booking?.id ?? form.visitor?.id ?? `${form.at?.day}${form.at?.time}`} visitor={form.visitor ?? null} booking={form.booking} at={form.at ?? { shop: shop.taking ? shop.id : '', day: '', time: '' }} onClose={() => setForm(null)}
        onSaved={b => { const d = dayOf(b.start); setForm(null); show(b); flash(`${form.booking ? 'Saved' : 'Booked'}: ${b.name}, ${whenWords(b.start)}`); if (b.shop !== shop.id || d < range.from || d > range.to) go({ shop: b.shop, day: d }) }} /> : null}
      {reminders ? <ShowroomReminders key={`r${shop.id}`} shop={shop} today={today} onClose={() => setReminders(false)} /> : null}
      {hours ? <ShowroomHours key={shop.id} shop={shop} today={today} onClose={() => setHours(false)} onSaved={() => setHours(false)} /> : null}
    </div>
  )
}
