'use client'

import { Fragment, useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { phoneText, voiceTime, type VisitStatus, type VisitWhy } from '@/lib/leads/visits'
import { Icon, type IconName } from '@/components/mkt/frame/icons'
import { officeToday } from '@/lib/office-time'
import { logCame, logSaid, logSave, logSignIn, logTeam } from '@/lib/showroom-log/actions'
import { formFrom, type LinkBooking } from '@/lib/showroom-log/booked'
import { SOLD, asked, blankForm, brandLines, formOf, formProblem, inWords, isMasked, isOther, isWhy, longDay, phoneFound, optionsOf, rates, withVisit, wordOf, type LogAd, type LogFieldDef, type LogForm, type LogOption, type LogProduct, type LogHome, type LogPage, type LogSales, type LogShop, type LogTeam, type LogVisit, type LogWhy, salesIn, teamIn, type Span } from '@/lib/showroom-log/model'
import { dayOf, whenWords } from '@/lib/bookings/model'
import { listed, nameIn, namesIn, shownProduct, typedName } from '@/lib/showroom-log/products'
import AddBooking from './AddBooking'
import Booked, { FromBooking, useBooked } from './Booked'
import Days, { dayWord, MONTH, plus, spanWord } from './Days'
import { Choice, Field, Head, notSaved } from './Fields'
import { leave } from './leave'
import { Say, sendVoice, useMic, type Mic, type Take } from './Voice'
import s from './log.module.css'

// /marketing/showroom/<name> — whoever walked into a showroom, logged by who served them (2026-12-30). On a phone one thing at a time: the customers,
// then the form over them. On a computer both stand side by side. The same visit is opened again when the customer comes back to buy.

const rm = (n: number) => `RM ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
const NOT_SAVED = 'No connection. Nothing is lost: press Save again.'

export default function ShowroomLog({ code, page, home: first }: { code: string; page: LogPage; home: LogHome | null }) {
  const [home, setHome] = useState(first)
  const [said, setSaid] = useState('')
  if (!page.shop) return <main className={s.root}><div className={s.door}><h1>This link is closed</h1><p className={s.quiet}>Ask Marketing for the current one.</p></div></main>
  return <Log code={code} shop={page.shop} practice={page.practice} home={home} said={said} onSaid={setSaid} onHome={setHome} />
}

// ── The customers and the form ──

type Open = { id: string; was: LogVisit | null; form: LogForm; /** The booking it came of. */ booking?: LinkBooking }
/** A recording whose visit is saved: on its way, or `lost` — why it did not arrive, in words where there are any. */
type Sent = { visit: string; status: VisitStatus; name: string; take: Take; lost?: string }
/** The brands with a look of their own: the mark stands for the name. */
const HOUSES = [
  { id: 'carres', of: /^carress?$/i, word: /^carress?\b\s*/i, name: 'Carres', src: '/mkt/product/carres.webp', w: 560, h: 99 },
  { id: '2990', of: /^2990/, word: /^2990(['’]?s)?\b\s*/i, name: '2990', src: '/mkt/co/2990.png', w: 212, h: 96 },
] as const
const ALL = 'all'
const STATES = ['follow_up', 'close_sales', 'not_buying'] as const

function Log({ code, shop, practice, home, said, onSaid, onHome }: { code: string; shop: LogShop; /** Nothing is counted before this day. */ practice?: string; /** Whose customers and sales these are; null: no name picked yet. */ home: LogHome | null; said: string; onSaid: (why: string) => void; onHome: Dispatch<SetStateAction<LogHome | null>> }) {
  const [open, setOpen] = useState<Open | null>(null)
  // A new visit begins with who served: their name first, the form after it.
  const [asking, setAsking] = useState(false)
  const [going, setGoing] = useState(false)
  const [done, setDone] = useState('')
  const [page, setPage] = useState<'customers' | 'calendar' | 'sales'>('customers')
  const tab = page === 'calendar' && !home?.calendar ? 'customers' : page
  // The Calendar: the day that is open on it, a booking being added, the one something is said of, and what was refused.
  const [day, setDay] = useState('')
  const [adding, setAdding] = useState(false)
  const [saying, setSaying] = useState('')
  const [refused, setRefused] = useState('')
  const [span, setSpan] = useState<Span | null>(null)
  /** Everybody's figures, picked as All among the names; null: one person's page. */
  const [team, setTeam] = useState<LogTeam | null>(null)
  const [see, setSee] = useState<'all' | (typeof STATES)[number]>('all')
  const [find, setFind] = useState('')
  const [moved, setMoved] = useState(false)
  const [sent, setSent] = useState<Sent[]>([])
  const unsent = sent.length > 0
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => setDone(''), 3500)
    return () => window.clearTimeout(t)
  }, [done])
  useEffect(() => {
    if (!moved && !unsent) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [moved, unsent])
  const letGo = (x: Sent) => { URL.revokeObjectURL(x.take.url); setSent(l => l.filter(y => y.take !== x.take)) }
  /** After its visit, which is kept whatever comes of this. */
  const send = async ({ lost, ...x }: Sent) => {
    setSent(l => (lost === undefined ? [...l, x] : l.map(y => (y.take === x.take ? x : y))))
    const r = await sendVoice(code, x.visit, x.status, x.take).catch(() => ({ ok: false as const, reason: '' }))
    if (!r.ok) return setSent(l => l.map(y => (y.take === x.take ? { ...x, lost: r.reason } : y)))
    letGo(x)
    onHome(h => (h?.visits.some(v => v.id === x.visit) ? { ...h, visits: withVisit(h.visits, r.visit) } : h))
    setOpen(o => (o?.id === x.visit ? { ...o, was: r.visit } : o))
  }
  const leave = () => !moved || window.confirm('Leave without saving?')
  const names = shop.staff.map(x => [x.id, x.name] as const)
  /** That name's own page: their sales, their customers. */
  const as = async (id: string): Promise<LogHome | null> => {
    if (home?.meId === id) { setTeam(null); return home }
    if (going) return null
    setGoing(true)
    onSaid('')
    try {
      const r = await logSignIn(code, id)
      if (r.ok) { setTeam(null); onHome(r.home); return r.home }
      onSaid(r.reason)
    } catch (e) { onSaid(notSaved(e, 'No connection. Please try again.')) } finally { setGoing(false) }
    return null
  }
  /** Where the list stood when a visit was opened: back to that customer. */
  const spot = useRef(0)
  const shut = () => { setMoved(false); setOpen(null); setAsking(false); setAdding(false) }
  const show = (v: LogVisit) => {
    if (!home || !leave()) return
    spot.current = window.scrollY
    shut()
    setOpen({ id: v.id, was: v, form: formOf(v, home) })
    window.scrollTo(0, 0)
  }
  const ask = () => {
    if (!leave()) return
    spot.current = window.scrollY
    shut()
    onSaid('')
    setAsking(true)
    window.scrollTo(0, 0)
  }
  const begin = async (id: string) => {
    const h = await as(id)
    if (!h) return
    setAsking(false)
    setOpen({ id: crypto.randomUUID(), was: null, form: blankForm(h) })
  }
  const swap = async (id: string) => {
    if (!leave()) return
    shut()
    if (id !== ALL) return void await as(id)
    if (going) return
    setGoing(true)
    onSaid('')
    try {
      const r = await logTeam(code)
      if (r.ok) setTeam(r.team)
      else onSaid(r.reason)
    } catch (e) { onSaid(notSaved(e, 'No connection. Please try again.')) } finally { setGoing(false) }
  }
  const out = (why: string) => { shut(); setTeam(null); onHome(null); onSaid(why) }
  const booked = useBooked(code, tab === 'calendar' && !team && !open && !asking, { onOut: out, onOff: () => { onHome(h => h && { ...h, calendar: false }); shut() } })
  /** They came: the visit's own form, with what the booking knows. Nothing is said of the booking until it is saved. */
  const arrived = (b: LinkBooking) => {
    if (!home || !leave()) return
    spot.current = window.scrollY
    shut()
    setRefused('')
    setOpen({ id: crypto.randomUUID(), was: null, form: formFrom(b, home), booking: b })
    window.scrollTo(0, 0)
  }
  const sayOf = async (b: LinkBooking, state: 'no_show' | 'booked' | 'cancelled') => {
    if (saying) return
    setSaying(b.id)
    setRefused('')
    try {
      const r = await logSaid(code, b.id, state)
      if (!r.ok && r.out) return out(r.reason)
      if (r.ok) setDone(state === 'booked' ? `Undone: ${b.name}` : `${b.name}: ${state === 'no_show' ? '没有来' : 'cancelled'}`)
      else setRefused(r.reason)
      await booked.read()
    } catch (e) { setRefused(notSaved(e, 'No connection. Please try again.')) } finally { setSaying('') }
  }
  const close = () => { if (!leave()) return; shut(); requestAnimationFrame(() => window.scrollTo(0, spot.current)) }
  const q = find.trim().toLowerCase()
  const digits = q.replace(/\D/g, '')
  const rows = (home?.visits ?? []).filter(v => (!span || (v.visitOn >= span.from && v.visitOn <= span.to)) && (see === 'all' || v.status === see) && (!q || v.name.toLowerCase().includes(q) || phoneFound(v.phone, digits)))
  const came = new Map<string, number>()
  for (const v of home?.visits ?? []) came.set(v.visitOn, (came.get(v.visitOn) ?? 0) + 1)
  const dates = (none: string) => home ? <Days none={none} today={home.today} since={plus(home.today, -90)} came={came} now={span} onPick={setSpan} /> : null
  /** Carres's own showroom wears its mark and its colour; the rest of the name stands beside the mark. */
  const own = HOUSES.find(h => h.of.test(shop.house))
  const fields = home?.fields ?? []
  const tabs = ([['customers', 'Customers', 'team'], ['calendar', 'Calendar', 'cal'], ['sales', 'Performance', 'perf']] as const).filter(t => t[0] !== 'calendar' || home?.calendar)
  const adds = tab === 'calendar' && !!home && !team && !!booked.cal?.adds
  const add = () => { if (!leave()) return; spot.current = window.scrollY; shut(); setRefused(''); setAdding(true); window.scrollTo(0, 0) }
  const who = (
    <select className={`${s.input} ${s.drop} ${s.who}`} aria-label="Whose sales and customers" value={team ? ALL : home?.meId ?? ''} data-is={home || team ? undefined : ''} disabled={going} onChange={e => void swap(e.target.value)}>
      <option value="" disabled hidden>Choose your name</option>
      <option value={ALL}>All</option>
      {names.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
    </select>
  )
  return (
    <main className={`${s.root} ${s.log}`} data-house={own?.id} data-open={open || asking || adding ? '' : undefined} data-new={home || team ? undefined : ''} data-all={team ? '' : undefined}>
      <section className={s.side} aria-label="Your customers">
        <div className={s.top}>
          <header className={s.head}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a public file of 17 KB, as it is */}
            <h1>{own ? <><img src={own.src} alt={own.name} width={own.w} height={own.h} />{' '}{shop.name.replace(own.word, '')}</> : shop.name}</h1>
            {home || team ? who : null}
          </header>
          {home && !team ? (
            <div className={s.tabs} data-at={tab} role="group" aria-label="Page" style={{ '--n': tabs.length, '--at': tabs.findIndex(t => t[0] === tab) } as CSSProperties} data-three={tabs.length > 2 ? '' : undefined}>
              {tabs.map(([k, l, i]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setPage(k)}><Icon name={i} />{l}</button>)}
            </div>
          ) : null}
          <div className={s.new}><button type="button" className={s.main} onClick={adds ? add : ask}><Icon name="plus" />{adds ? 'Add booking' : 'Log a visit'}</button></div>
        </div>
        {practice && officeToday() < practice ? <p className={s.practice}><Icon name="flag" />Practice · counted from {longDay(practice)}</p> : null}
        {said && !asking ? <p className={s.why} role="alert">{said}</p> : null}
        {sent.filter(x => x.lost !== undefined).map(x => (
          <p key={x.take.url} className={s.lost} role="alert">
            <span>{x.name} is saved.<br />The recording is not.{x.lost ? <small>{x.lost}</small> : null}</span>
            <button type="button" onClick={() => void send(x)}>Try again</button>
            <button type="button" aria-label="Leave the recording out" title="Leave the recording out" onClick={() => letGo(x)}><Icon name="x" /></button>
          </p>
        ))}
        {team ? <Team team={team} span={span} onSpan={setSpan} onOpen={id => void swap(id)} /> : home ? (
          <>
            <div className={s.page} hidden={tab !== 'customers'}>
              <div className={s.look}>
                <label className={s.with}><Icon name="find" /><input className={s.input} type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Name or phone" aria-label="Find a name or phone" /></label>
                {dates('All dates')}
                <label className={s.with} data-bare={see === 'all' ? '' : undefined} title="Status"><Icon name="sift" /><select className={s.input} aria-label="Show" value={see} data-is={see} onChange={e => setSee(e.target.value as typeof see)}><option value="all">All</option>{STATES.map(k => <option key={k} value={k}>{wordOf(fields, 'status', k)}</option>)}</select></label>
              </div>
              {span ? <p className={s.count} role="status"><b>{rows.length} {rows.length === 1 ? 'customer' : 'customers'}</b><button type="button" aria-label="Show all dates" title="Show all dates" onClick={() => setSpan(null)}><Icon name="x" /></button></p> : null}
              {rows.length ? (
                <ul className={s.rows} data-one={home.brands.length > 1 ? undefined : ''}>
                  {rows.map(v => (
                    <li key={v.id}>
                      <button type="button" className={s.row} aria-current={open?.id === v.id || undefined} onClick={() => show(v)}>
                        <b className={s.name}>{v.name}{v.whys.some(w => w.voice) ? <><Icon name="mic" /><span className="sr-only"> (with a recording)</span></> : null}</b>
                        <i data-is={v.status}>{wordOf(fields, 'status', v.status)}</i>
                        <small className={s.what}>{[...namesIn(v.status === 'close_sales' && v.items ? v.items : v.products).map(p => nameIn(home.products, p)), ...(v.addOns ? [v.addOns] : [])].join(', ')}</small>
                        {v.sales ? <b className={s.sum}>{rm(v.sales)}</b> : null}
                        {v.phone ? <small className={s.phone}>{phoneText(v.phone)}</small> : null}
                        <small className={s.source}>{wordOf(fields, 'source', v.source)}</small>
                        <small className={s.brand}>{wordOf(fields, 'brand', v.brand)}</small>
                        <small className={s.day}>{dayWord(v.visitOn, home.today)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {!rows.length ? <p className={s.none}>{home.visits.length ? (span && !q && see === 'all' ? 'Nobody came then' : 'Nobody by that') : 'No customer in the last 90 days'}</p> : null}
            </div>
            {home.calendar ? (
              <div className={s.page} hidden={tab !== 'calendar'}>
                <Booked cal={booked.cal} today={home.today} now={booked.now} lost={booked.lost} day={day || home.today} onDay={d => { setDay(d); setRefused('') }} busy={saying} why={refused} onCame={arrived} onSay={(b, state) => void sayOf(b, state)} />
              </div>
            ) : null}
            <div className={s.page} hidden={tab !== 'sales'}><div className={s.when}>{dates('This month')}</div><Figures home={home} span={span} /><Ads code={code} /></div>
          </>
        ) : <section className={s.mine}>{who}</section>}
      </section>
      <section className={s.stage} aria-label="Visit">
        {open && home ? (
          <Form
            key={open.id} code={code} home={home} open={open} onMoved={setMoved} onBack={close} onOut={out} as={as} said={said} going={sent.filter(x => x.visit === open.id)}
            onSaved={(v, sales, given, take) => {
              shut()
              setDone(take === null ? `${v.name} is saved. The recording was cut off.` : given ? `${v.name} is on ${given}’s list` : open.was ? `${v.name} is up to date` : `${v.name} is logged`)
              onHome(h => h && { ...h, sales: sales ?? h.sales, visits: given ? h.visits.filter(x => x.id !== v.id) : withVisit(h.visits, v) })
              if (take) void send({ visit: v.id, status: v.status, name: v.name, take })
              window.scrollTo(0, 0)
            }}
          />
        ) : adding && booked.cal ? (
          <AddBooking
            code={code} cal={booked.cal} now={booked.now} day={day || home?.today || ''} onMoved={setMoved} onBack={close} onOut={out} onFull={() => void booked.read()}
            onSaved={b => { shut(); setDay(dayOf(b.start)); setDone(`${b.name} is booked · ${whenWords(b.start)}`); void booked.read(); window.scrollTo(0, 0) }}
          />
        ) : asking ? (
          <div className={s.form}>
            <Head name="New visit" onBack={close} />
            <div className={s.cards}>
              <section className={s.card}>
                {names.length ? <Choice name="Salesperson" rows={names} now="" busy={going} why={(asking && said) || undefined} onPick={id => void begin(id)} wide /> : <p className={s.quiet}>Nobody is on this showroom’s list yet. Ask Marketing.</p>}
              </section>
            </div>
          </div>
        ) : null}
      </section>
      {done ? <p key={done} className={s.done} role="status">{done}</p> : sent.some(x => x.lost === undefined) ? <p className={s.done} data-stay="" role="status">Sending the recording…</p> : null}
    </main>
  )
}

const whole = (n: number) => rm(Math.round(n))
/** What stands under a sum: the same four, by the same signs, wherever they are said. */
const four = (x: { visits: number; orders: number; aov: number | null; conversion: number | null }): { icon: IconName; name: string; says: string }[] => [
  { icon: 'walk', name: 'Visits', says: x.visits.toLocaleString('en-US') },
  { icon: 'bill', name: 'Orders', says: x.orders.toLocaleString('en-US') },
  { icon: 'tag', name: 'AOV', says: x.aov === null ? '–' : whole(x.aov) },
  { icon: 'pie', name: 'Conversion rate', says: x.conversion === null ? '–' : `${(x.conversion * 100).toFixed(1)}%` },
]
const ratesOf = (x: { sales: number; orders: number; visits: number }) => four({ ...x, aov: x.orders ? x.sales / x.orders : null, conversion: x.visits ? x.orders / x.visits : null })

/** All: the showroom's figures, and each salesperson's apart, the most sold first. One pressed opens their own page. */
function Team({ team, span, onSpan, onOpen }: { team: LogTeam; span: Span | null; onSpan: (s: Span | null) => void; onOpen: (id: string) => void }) {
  const lines = teamIn(team, span ?? { from: `${team.today.slice(0, 7)}-01`, to: team.today })
  const all = lines.reduce((t, x) => ({ sales: t.sales + x.sales, orders: t.orders + x.orders, visits: t.visits + x.visits }), { sales: 0, orders: 0, visits: 0 })
  const came = new Map<string, number>()
  for (const d of team.days) if (d.visits) came.set(d.on, (came.get(d.on) ?? 0) + d.visits)
  return (
    <div className={`${s.page} ${s.team}`}>
      <div className={s.when}><Days none="This month" today={team.today} since={plus(team.today, -90)} came={came} now={span} onPick={onSpan} /></div>
      <section className={s.figures} aria-label="Whole showroom">
        <h2>Whole showroom</h2>
        <dl className={s.big}><div><dt>{span ? spanWord(span, team.today) : MONTH[Number(team.today.slice(5, 7)) - 1]}</dt><dd>{whole(all.sales)}</dd></div></dl>
        <dl className={s.lines}>{ratesOf(all).map(x => <div key={x.name}><dt><Icon name={x.icon} />{x.name}</dt><dd>{x.says}</dd></div>)}</dl>
      </section>
      <ul className={s.each} aria-label="Salespeople">
        {lines.map(x => {
          const on = team.people.some(p => p.id === x.id)
          return (
            <li key={x.id || x.name}>
              <button type="button" disabled={!on} onClick={() => onOpen(x.id)}>
                <b>{x.name}</b><b>{whole(x.sales)}</b>
                <span>{ratesOf(x).map(y => <i key={y.name} title={y.name}><Icon name={y.icon} /><span className="sr-only">{y.name} </span>{y.says}</i>)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Theirs, then the whole showroom's, a card each: what was sold, how many came in, how many ordered, what an order is worth, and how
 *  many of who came bought: the month's, or the picked days' — a line a brand where there are several. */
function Figures({ home, span }: { home: LogHome; /** The days picked; null: today and this month. */ span: Span | null }) {
  const month = MONTH[Number(home.today.slice(5, 7)) - 1]
  const sales = span ? salesIn(home.sales, span) : home.sales
  const lines = brandLines({ brands: home.brands, sales }), several = lines.length > 1
  const card = (name: string, of: 'mine' | 'shop', today?: number) => {
    const r = rates(sales, of)
    return (
      <section className={s.figures} aria-label={name}>
        <h2>{name}</h2>
        <dl className={s.big}>
          {today === undefined || span ? null : <div><dt>Today</dt><dd>{whole(today)}</dd></div>}
          <div><dt>{span ? spanWord(span, home.today) : month}</dt><dd>{whole(sales[of])}</dd></div>
        </dl>
        <dl className={s.lines}>
          {several ? lines.map(b => <div key={b.brand} data-sub=""><dt>{b.brand ? wordOf(home.fields, 'brand', b.brand) : 'No brand'}</dt><dd>{whole(b[of])}</dd></div>) : null}
          {four({ visits: sales.visits[of], ...r }).map(x => <div key={x.name}><dt><Icon name={x.icon} />{x.name}</dt><dd>{x.says}</dd></div>)}
        </dl>
      </section>
    )
  }
  return <>{card(home.me, 'mine', home.sales.today)}{card('Whole showroom', 'shop')}</>
}

/** What runs for their showroom, and how many asked by it this month. Read behind the page, by a GET: Meta may take its time, and an action would keep a save waiting. */
function Ads({ code }: { code: string }) {
  const [ads, setAds] = useState<LogAd[] | null | undefined>(undefined)
  useEffect(() => {
    let here = true
    fetch(`/v/${encodeURIComponent(code)}/ads`).then(async r => (r.ok ? ((await r.json()) as { ads: LogAd[] | null }).ads : null))
      .then(a => { if (here) setAds(a) }, () => { if (here) setAds(null) })
    return () => { here = false }
  }, [code])
  if (ads === null) return <p className={s.adsNone}>Ads could not be read just now</p>
  if (!ads?.length) return null
  const asked = ads.reduce((t, a) => t + a.asked, 0)
  return (
    <details className={s.ads}>
      <summary><Icon name="ads" /><b>{ads.length} {ads.length === 1 ? 'ad' : 'ads'} running</b><span>{asked.toLocaleString('en-US')} inquiries</span></summary>
      <ul>
        {ads.map(a => (
          <li key={a.id}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Meta's own thumbnail, of an address that changes */}
            {a.photo ? <img src={a.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <i aria-hidden="true" />}
            <span>{a.name}</span><b aria-label={`${a.asked} inquiries`}>{a.asked}</b>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** One taken off the list since stays with the visit that has it. */
const withNow = (rows: readonly (readonly [string, string])[], now: string, word = now) => (!now || rows.some(r => r[0] === now) ? rows : [...rows, [now, word] as const])

function Form({ code, home, open, as, said, going, onMoved, onBack, onSaved, onOut }: { code: string; home: LogHome; open: Open; as: (id: string) => Promise<LogHome | null>; said: string; /** Recordings of this visit that are not with it yet. */ going: readonly Sent[]; onMoved: (m: boolean) => void; onBack: () => void; onSaved: (v: LogVisit, sales: LogSales | null, given: string, /** Said aloud, to go after it; null: cut off. */ take?: Take | null) => void; onOut: (why: string) => void }) {
  const [f, setF] = useState(open.form)
  const [bad, setBad] = useState<{ at: string | null; why: string; /** The visit that has this number that day: theirs? */ there?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLFormElement>(null)
  const mic = useMic(f.status, () => onMoved(true))
  const set = (p: Partial<LogForm>) => { setF(x => ({ ...x, ...p })); setBad(null); onMoved(true) }
  /** `there`: the visit is logged already, and the booking is tied to it. */
  const save = async (there?: string) => {
    if (busy) return
    const no = there ? null : formProblem(ready, home)
    if (no) {
      void mic.stop()
      setBad(no)
      box.current?.querySelector(`[data-at="${no.at}"]`)?.scrollIntoView({ block: 'center' })
      return
    }
    setBusy(true)
    try {
      const take = ready.status && !there ? await mic.finish(ready.status) : undefined
      const r = open.booking ? await logCame(code, open.booking.id, there ?? open.id, there ? null : ready, home.fields) : await logSave(code, open.id, ready, home.fields)
      // One of a colleague's is theirs still.
      if (r.ok) return onSaved(r.visit, r.sales, r.given || (there && r.visit.by !== home.me ? r.visit.by : ''), take)
      if (r.out) return onOut(r.reason)
      setBad({ at: null, why: r.reason, ...('there' in r && typeof r.there === 'string' ? { there: r.there } : {}) })
    } catch (e) { setBad({ at: null, why: notSaved(e, NOT_SAVED) }) } finally { setBusy(false) }
  }
  // Bought what they asked for: the products above, whatever they become.
  const [same, setSame] = useState(() => f.status === 'close_sales' && f.items.length > 0 && f.items.join() === f.products.join())
  const ready = same ? { ...f, items: f.products, itemOther: f.productOther } : f
  const say = (at: string) => (bad?.at === at ? bad.why : undefined)
  // A new visit is its salesperson's from the start; one already logged is handed to a colleague when it is saved.
  const served = async (id: string) => { if (open.was || await as(id)) set({ staff: id, staffOther: '' }) }
  // A showroom of one brand is not asked which.
  const rows = asked(home.fields, home.sections, f.status, home.whys).filter(x => x.key !== 'brand' || home.brands.length > 1 || (f.brand && !home.brands.includes(f.brand)))
  const servedAt = rows.find(x => x.key === 'staff')?.section
  /** One field, as its showroom has it: the reports' own by name, any other by what it is. */
  const one = (x: LogFieldDef) => {
    const p = { name: x.label, at: x.key, why: say(x.key), must: x.must }
    const choices = (now: string) => withNow(x.options.filter(o => !o.off || o.v === now).map(o => [o.v, o.label] as const), now)
    const text = (key: 'name' | 'orderNo' | 'addOns' | 'sales', max: number, more: { wide?: boolean; amount?: boolean } = {}) =>
      <Field {...p} wide={more.wide} must={x.must || (key === 'name' && !!f.phone.trim())}><input className={s.input} aria-required={x.must || undefined} autoComplete="off" inputMode={more.amount ? 'decimal' : undefined} value={f[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} /></Field>
    switch (x.key) {
      case 'staff': return <Choice {...p} why={p.why ?? (said || undefined)} rows={home.staff.map(y => [y.id, y.name])} now={f.staff} onPick={v => void served(v)} must />
      case 'visitOn': return <Field {...p} must><input className={s.input} aria-required type="date" min={open.was && open.was.visitOn < home.from ? open.was.visitOn : home.from || undefined} max={home.today} value={f.visitOn} onChange={e => set({ visitOn: e.target.value })} /></Field>
      case 'name': return text('name', 120)
      case 'phone': return <Field {...p}><input className={s.input} aria-required={x.must || undefined} type="tel" inputMode="tel" autoComplete="off" value={f.phone} maxLength={24} onFocus={e => { if (isMasked(f.phone)) e.target.select() }} onChange={e => set({ phone: e.target.value })} /></Field>
      case 'repeat': return <Choice {...p} rows={choices(f.repeat)} now={f.repeat} onPick={v => set({ repeat: v as LogForm['repeat'] })} />
      case 'source': return <Choice {...p} rows={withNow(choices(''), f.source, wordOf(home.fields, 'source', f.source))} now={f.source} onPick={v => set({ source: v })} />
      case 'brand': return <Choice {...p} wide rows={withNow(choices(''), f.brand, wordOf(home.fields, 'brand', f.brand))} now={f.brand} onPick={v => set({ brand: v })} />
      case 'products': return <Products {...p} all={home.products} kinds={x.options.filter(o => !o.off)} now={f.products} onPick={products => set({ products })} other={f.productOther} onOther={productOther => set({ productOther })} />
      case 'status': return <Choice {...p} wide rows={choices(f.status)} now={f.status} onPick={v => { void mic.stop(); set({ status: v as LogForm['status'] }) }} />
      case 'purchaseOn': return <Field {...p} must><input className={s.input} aria-required type="date" min={f.visitOn} max={home.today} value={f.purchaseOn} onChange={e => set({ purchaseOn: e.target.value })} /></Field>
      case 'orderNo': return text('orderNo', 40)
      case 'items': return (
        <Products {...p} all={home.products} kinds={optionsOf(home.fields, 'products').filter(o => !o.off)} now={ready.items} onPick={items => set({ items })} other={ready.itemOther} onOther={itemOther => set({ itemOther })} fixed={same}>
          {home.fields.some(y => y.key === 'products') ? <label className={s.same}><input type="checkbox" checked={same} onChange={() => { setSame(!same); set({}) }} />Same as product inquiry</label> : null}
        </Products>
      )
      case 'addOns': return text('addOns', 200, { wide: true })
      case 'sales': return text('sales', 14, { wide: true, amount: true })
      case 'remarks': return <Field {...p} wide><textarea className={s.input} rows={1} maxLength={500} value={f.remarks} onChange={e => set({ remarks: e.target.value })} /></Field>
    }
    if (isWhy(x.key) && f.status) {
      const { status } = f
      return <Why {...p} options={x.options} now={f.whys[status] ?? { picks: [], said: '' }} status={status} mic={home.voice ? mic : null} kept={open.was?.whys.find(w => w.status === status)?.voice} going={going.find(x => x.status === status)?.take.seconds} onSay={w => set({ whys: { ...f.whys, [status]: w } })} before={inWords((open.was?.whys ?? []).filter(w => w.status !== status), home.whys)} fields={home.fields} today={home.today} />
    }
    const v = f.extra[x.key], now = typeof v === 'string' ? v : '', give = (n: string | string[]) => set({ extra: { ...f.extra, [x.key]: n } })
    if (x.kind === 'one') return <Choice {...p} rows={choices(now)} now={now} onPick={give} clear={!x.must} />
    if (x.kind === 'many') return <Many {...p} options={x.options.filter(o => !o.off || (Array.isArray(v) && v.includes(o.v)))} now={Array.isArray(v) ? v : []} onPick={give} />
    if (x.kind === 'long') return <Field {...p} wide><textarea className={s.input} rows={2} maxLength={500} aria-required={x.must || undefined} value={now} onChange={e => give(e.target.value)} /></Field>
    return <Field {...p}><input className={s.input} type={x.kind === 'date' ? 'date' : 'text'} inputMode={x.kind === 'number' ? 'decimal' : undefined} autoComplete="off" aria-required={x.must || undefined} maxLength={200} value={now} onChange={e => give(e.target.value)} /></Field>
  }
  return (
    <form ref={box} className={s.form} onSubmit={e => { e.preventDefault(); void save() }}>
      <Head name={open.was ? open.was.name : 'New visit'} onBack={onBack} />
      <div className={s.cards}>
        {open.booking ? <FromBooking b={open.booking} today={home.today} /> : null}
        <section className={s.card}>
          {rows.map((x, i) => (
            <Fragment key={x.key}>
              {x.section !== SOLD && x.section !== rows.slice(0, i).findLast(y => y.section !== SOLD)?.section ? <h3>{home.sections.find(y => y.v === x.section)?.label}</h3> : null}
              {one(x)}
              {/* Under the first line, where somebody not on the list is named. */}
              {x.section === servedAt && rows[i + 1]?.section !== servedAt && isOther(home.staff.find(p => p.id === f.staff)?.name) ? <Field wide name="Salesperson’s name" at="staffOther" why={say('staffOther')} must><input className={s.input} autoComplete="off" aria-required value={f.staffOther} maxLength={80} onChange={e => set({ staffOther: e.target.value })} /></Field> : null}
            </Fragment>
          ))}
        </section>
      </div>
      <footer className={s.foot}>
        {bad && !bad.at ? <p className={s.why} role="alert">{bad.why}</p> : null}
        {bad?.there ? <button type="button" className={s.yes} disabled={busy} onClick={() => void save(bad.there)}>Yes, the same visit</button> : null}
        <button type="submit" className={s.main} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </footer>
    </form>
  )
}

// ── Its parts ──

/** A list dropped down under its field, to tick several of. What the field says stands still while it is open; the page never moves for it. */
function Drop({ name, at, why, must, names, onShut, over, under, short, children }: { /** As tall as what is in it: a list that does not change while it is open. */ short?: boolean; name: string; at: string; why?: string; must?: boolean; /** What is ticked. */ names: readonly string[]; onShut?: () => void; /** Over the field, and under it. Null for the field itself: shown, not picked here. */ over?: ReactNode; under?: ReactNode; children: ((shut: () => void) => ReactNode) | null }) {
  const [open, setOpen] = useState<{ said: string; up: boolean; room: number } | null>(null)
  const box = useRef<HTMLDivElement>(null), shutting = useRef(onShut)
  useEffect(() => { shutting.current = onShut })
  const shut = () => { leave(box.current); setOpen(null); shutting.current?.() }
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) { leave(box.current); setOpen(null); shutting.current?.() } }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  const said = open ? open.said : names.join(', ')
  /** Under its field or over it, whichever has the room, clear of the Save bar. */
  const drop = (e: HTMLElement) => {
    const b = e.getBoundingClientRect(), below = window.innerHeight - b.bottom - 92, above = b.top - 12
    const up = below < 400 && above > below
    setOpen({ said: names.join(', '), up, room: Math.max(260, Math.min(440, up ? above : below)) })
  }
  return (
    <div ref={box} className={s.field} data-wide="" role="group" aria-label={name} data-at={at} data-bad={why ? '' : undefined} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); shut(); box.current?.querySelector('button')?.focus() } }}>
      <span data-must={must ? '' : undefined}>{name}</span>
      {over}
      {children ? (
        <div className={s.pick} data-pick="">
          <button type="button" className={`${s.input} ${s.drop}`} data-is={said ? undefined : ''} aria-expanded={!!open} aria-label={`Choose: ${name}`} title={names.join(', ') || undefined} onClick={e => (open ? shut() : drop(e.currentTarget))}>{said || 'Choose'}</button>
          {open ? (
            <>
              <div className={s.shade} data-goes="shade" onClick={shut} />
              <div className={s.panel} data-goes="panel" data-short={short ? '' : undefined} data-up={open.up ? '' : undefined} style={{ '--room': `${open.room}px` } as CSSProperties}>
                {children(shut)}
                <div className={s.end}><button type="button" className={s.main} onClick={shut}>Done</button></div>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      {under}
      {why ? <em role="alert">{why}</em> : null}
    </div>
  )
}

/** A multiple choice of the showroom's own. */
function Many({ options, now, onPick, ...p }: { name: string; at: string; why?: string; must?: boolean; options: readonly LogOption[]; now: readonly string[]; onPick: (v: string[]) => void }) {
  const rows = [...options, ...now.filter(v => !options.some(o => o.v === v)).map(v => ({ v, label: v }))]
  return (
    <Drop {...p} short names={rows.filter(o => now.includes(o.v)).map(o => o.label)}>
      {() => <div className={s.goods}>{rows.map(o => <label key={o.v}><input type="checkbox" checked={now.includes(o.v)} onChange={() => onPick(now.includes(o.v) ? now.filter(v => v !== o.v) : [...now, o.v])} /><span>{o.label}</span></label>)}</div>}
    </Drop>
  )
}

/** Why: its choices to press, several at once, then a line of their own words; under it what was said while the visit stood at another status. */
function Why({ name, at, why, must, options, now, status, mic, kept, going, onSay, before, fields, today }: { name: string; at: string; why?: string; must?: boolean; options: readonly LogOption[]; now: LogWhy; status: VisitStatus; mic: Mic | null; kept?: number; going?: number; onSay: (w: LogWhy) => void; before: readonly VisitWhy[]; fields: readonly LogFieldDef[]; today: string }) {
  const { picks } = now, known = options.filter(o => !o.off || picks.includes(o.v))
  // One taken off the list since stays with the visit that has it.
  const rows = [...known, ...picks.filter(v => !known.some(o => o.v === v)).map(v => ({ v, label: v }))]
  return (
    <div className={`${s.field} ${s.whys}`} data-wide="" role="group" aria-label={name} data-at={at} data-bad={why ? '' : undefined}>
      <span data-must={must ? '' : undefined}>{name}</span>
      <div className={s.chips}>{rows.map(o => <button key={o.v} type="button" aria-pressed={picks.includes(o.v)} onClick={() => onSay({ ...now, picks: picks.includes(o.v) ? picks.filter(v => v !== o.v) : [...picks, o.v] })}>{o.label}</button>)}</div>
      {why ? <em role="alert">{why}</em> : null}
      <Say name={name} status={status} said={now.said} onSaid={said => onSay({ ...now, said })} mic={mic} kept={kept} going={going} />
      {before.map(w => (
        <p key={w.status} className={s.before}>
          <i data-is={w.status}>{wordOf(fields, 'status', w.status)}{w.on ? ` · ${dayWord(w.on, today)}` : ''}</i>
          {w.picks.length ? <span>{w.picks.join('、')}</span> : null}
          {w.said ? <q>{w.said}</q> : null}
          {w.voice ? <small><Icon name="mic" />有录音 {voiceTime(w.voice)}</small> : null}
        </p>
      ))}
    </div>
  )
}

/** What the showroom sells, by its own categories: found by name, ticked, several at once; what is not on the list is typed. */
function Products({ all, kinds: every, now, onPick, other, onOther, fixed, children, ...p }: { name: string; at: string; why?: string; must?: boolean; all: readonly LogProduct[]; /** Its categories. */ kinds: readonly LogOption[]; now: readonly string[]; onPick: (v: string[]) => void; /** "Other" ticked, and what it is. */ other: string | null; onOther: (v: string | null) => void; /** Shown, not picked here. */ fixed?: boolean; children?: ReactNode }) {
  const [find, setFind] = useState('')
  // The categories ticked: only theirs are listed; none ticked, all.
  const [kinds, setKinds] = useState<string[]>([])
  const flip = (x: string) => onPick(now.includes(x) ? now.filter(y => y !== x) : [...now, x])
  const groups = [...every, { v: '', label: 'Other' }]
  const known = (c: string) => (every.some(o => o.v === c) ? c : '')
  // One they typed stands on the list too, to be taken off there.
  const list: LogProduct[] = [...all, ...now.filter(n => !all.some(x => x.name === n)).map(n => ({ name: n, category: shownProduct(n).kind as string }))].map(x => ({ ...x, category: known(x.category) }))
  const q = find.trim().toLowerCase()
  const rows = list.filter(x => (!kinds.length || kinds.includes(x.category)) && (!q || `${x.name} ${x.label ?? ''}`.toLowerCase().includes(q)))
  const typed = typedName(find)
  const write = listed(kinds.length === 1 ? kinds[0] : '', typed)
  return (
    <Drop
      {...p} names={[...now.map(n => nameIn(all, n)), ...(other === null ? [] : ['Other'])]} onShut={() => setFind('')}
      over={<>{children}{fixed && (now.length || other) ? <p className={s.quiet}>{[...now.map(n => nameIn(all, n)), ...(other ? [other] : [])].join(', ')}</p> : null}</>}
      under={other !== null && !fixed ? <input className={s.input} autoFocus autoComplete="off" aria-required aria-label={`Other: ${p.name}`} placeholder="Which product?" value={other} maxLength={80} onChange={e => onOther(e.target.value)} /> : null}
    >
      {fixed ? null : shut => (
        <>
          <div className={s.kinds} role="group" aria-label={`Kinds: ${p.name}`}>
            {groups.filter(k => list.some(x => x.category === k.v)).map(k => <label key={k.v}><input type="checkbox" checked={kinds.includes(k.v)} onChange={() => setKinds(x => (x.includes(k.v) ? x.filter(y => y !== k.v) : [...x, k.v]))} />{k.label}</label>)}
          </div>
          <input className={s.input} type="search" value={find} maxLength={80} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} placeholder="Find" aria-label={`Find a product: ${p.name}`} />
          <div className={s.goods}>
            {groups.map(k => {
              const of = rows.filter(x => x.category === k.v)
              return of.length ? (
                <div key={k.v} role="group" aria-label={k.label}>
                  <h4>{k.label}</h4>
                  {of.map(({ name: n }) => { const { line } = shownProduct(n), name = nameIn(all, n); return <label key={n}><input type="checkbox" checked={now.includes(n)} onChange={() => flip(n)} /><span>{name}</span>{line && of.some(y => y.name !== n && nameIn(all, y.name) === name) ? <small>{line}</small> : null}</label> })}
                </div>
              ) : null
            })}
            {!rows.length && !typed ? <p className={s.quiet}>Nothing on the list</p> : null}
            {q && typed && !all.some(x => nameIn(all, x.name).toLowerCase() === q) ? <button type="button" className={s.typed} onClick={() => { if (!now.includes(write)) onPick([...now, write]); setFind('') }}><Icon name="plus" />{typed}</button> : null}
            {/* Named under the field, so the list makes way for it. */}
            <label><input type="checkbox" checked={other !== null} onChange={() => { onOther(other === null ? '' : null); if (other === null) shut() }} /><span>Other</span></label>
          </div>
        </>
      )}
    </Drop>
  )
}
