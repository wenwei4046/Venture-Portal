'use client'

import { Suspense, use, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import {
  buyersOf, fabricWord, feelOf, isAt, KINDS, moduleWord, monthsOf, oneProduct, ordersIn, partsOf, productLines, salesOf, salesParts, seatSaid, seatWord, sizeWord, sliceDays, sliceWord,
  type Goods, type GoodsOrder, type Kind, type Parts, type Place, type ProductLine, type Tally,
} from '@/lib/marketing/goods'
import { changeOf, count, kilo, rm } from '@/lib/marketing/outlets'
import type { GoodsRead } from '@/lib/marketing/goods-server'
import type { Read } from '@/lib/marketing/outlets-server'
import { MONTH_SHORT } from '@/lib/marketing/board'
import { daysBefore, daysFromWord, daysTooOld, sayDay, sayDays, type Days } from '@/lib/marketing/range'
import { productHref } from '@/lib/marketing/stories'
import CoMark from '../frame/CoMark'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import f from '../frame/frame.module.css'
import { BedSide, canDraw, SofaPlan } from './Drawings'
import { Ask, DaysTools, Gone, Mini, Moved, Shot, Wait } from './parts'
import { carryDays, keptDays, useReadAgain, type ReadMark } from './useDays'
import s from './perf.module.css'

// Performance › Products (Marketing View v2, 2026-12-27 — note 13): which brand, then its best seller, its best component, who
// buys and what it brings in — pressed, each opens what is behind it. Everything of a year is here once it is read, so any days
// and any place are counted at once. 2990 is counted as the Sales & Marketing Report counts it, Carres from its showroom's
// visit log. Totals only: no customer is named, nor on their way here.

export interface ProductsProps {
  goods: Promise<Read<GoodsRead>>
  today: string
  read: Promise<ReadMark>
  onAgain: () => Promise<void>
}
const HOME = '/marketing/performance/products'
type Tab = 'products' | 'parts' | 'buyers' | 'sales'
const TABS: readonly Tab[] = ['products', 'parts', 'buyers', 'sales']
const BRANDS = [{ key: '2990', own: true, code: '2990', name: '2990 Home', cover: '/mkt/perf/2990.webp' }, { key: 'carres', own: false, code: 'CAR', name: 'Carres', cover: '/mkt/perf/car.webp' }] as const
type Brand = (typeof BRANDS)[number]

const orders = (n: number) => `${count(n)} ${n === 1 ? 'order' : 'orders'}`
/** "45%", "<1%"; of nothing, 0%. */
const share = (n: number, of: number) => {
  const p = of ? (n / of) * 100 : 0
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
}

export default function Products({ goods, today, read, onAgain }: ProductsProps) {
  const at = useSearchParams()
  const brand = BRANDS.find(b => b.key === at.get('brand'))
  /** Which brand stands in the address, and the days beside it: Back leads to the question again, and nothing is read twice. */
  const open = (key: string) => {
    const days = new URLSearchParams(window.location.search).get('days')
    const said = [key && `brand=${key}`, days && `days=${days}`].filter(Boolean).join('&')
    window.history.pushState(null, '', said ? `${HOME}?${said}` : HOME)
  }
  if (!brand) {
    return (
      <MvPage title="Products Performance">
        <section className={s.prBrands} aria-label="Brand">
          {BRANDS.map(b => (
            <button key={b.key} type="button" className={s.prBrand} onClick={() => open(b.key)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a file of our own, drawn as large as the window lets it */}
              <span className={s.prBrandPic}><img src={b.cover} alt="" /></span>
              <span className={s.prBrandFoot}><CoMark co={b} /><Suspense fallback="…"><Total goods={goods} own={b.own} today={today} asked={at.get('days')} /></Suspense></span>
            </button>
          ))}
        </section>
      </MvPage>
    )
  }
  return (
    <Suspense fallback={(
      <MvPage {...bar(brand, open)}><div className={s.pfHere}><span className={s.pfChip}><Icon name="all" /><b>All places</b></span></div><div className={f.sheet}><Wait tall={94} /></div><div className={s.pfTwo}><div className={f.sheet}><Wait tall={480} /></div><div className={f.sheet}><Wait tall={480} /></div></div></MvPage>
    )}
    >
      <OneBrand key={brand.key} brand={brand} goods={goods} today={today} read={read} onAgain={onAgain} asked={at.get('days')} tab={at.get('tab')} open={open} />
    </Suspense>
  )
}
const bar = (b: Brand, open: (key: string) => void) => ({
  title: 'Products Performance', short: 'Products',
  back: { href: HOME, label: 'the brands', go: (e: MouseEvent<HTMLAnchorElement>) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open('') } },
  beside: <CoMark co={b} className={s.prMark} />, besideOnly: true,
})

/** The days a brand opens on: those its address asks for, else those chosen on the page before — else everything there is. */
function useAsked(asked: string | null, today: string, first: string): Days | null {
  const [kept, setKept] = useState<Days | null>(null)
  // The cookie is the browser's: read once the page stands, as the server drew it without.
  useEffect(() => { setKept(keptDays(today, first)) }, [today, first])
  return daysFromWord(asked, today, first) ?? (asked ? null : kept)
}
/** How many orders of a brand in the days it opens on, and which days those are. */
function Total({ goods, own, today, asked }: { goods: ProductsProps['goods']; own: boolean; today: string; asked: string | null }) {
  const got = use(goods)
  const g = got.ok ? (own ? got.own : got.carres) : null
  const days = useAsked(asked, today, g?.first ?? today)
  if (!g?.first) return <span title={got.ok ? (own && got.noOrders) || 'Nothing sold yet' : got.reason}>–</span>
  return <span>{orders(days ? ordersIn(g, days).length : g.orders.length)}<small>{days ? sayDays(days, today) : `since ${sayDay(g.first, today)}`}</small></span>
}

function OneBrand({ brand, goods, today, read, onAgain, asked, tab: asks, open }: { brand: Brand; goods: ProductsProps['goods']; today: string; read: Promise<ReadMark>; onAgain: () => Promise<void>; asked: string | null; tab: string | null; open: (key: string) => void }) {
  const got = use(goods)
  const g = got.ok ? (brand.own ? got.own : got.carres) : null
  if (!g || !g.first) {
    return <MvPage {...bar(brand, open)}><div className={f.sheet}><p className={f.none}>{got.ok ? (brand.own && got.noOrders) || 'Nothing sold yet' : got.reason}</p></div></MvPage>
  }
  return <Sold brand={brand} g={g} first={g.first} today={today} read={read} onAgain={onAgain} asked={asked} asks={TABS.find(t => t === asks) ?? 'products'} open={open} />
}

function Sold({ brand, g, first, today, read, onAgain, asked, asks, open }: { brand: Brand; g: Goods; first: string; today: string; read: Promise<ReadMark>; onAgain: () => Promise<void>; asked: string | null; asks: Tab; open: (key: string) => void }) {
  const { choose } = useDrop()
  const all: Days = { from: first, to: today }
  const [days, setDays] = useState<Days>(() => daysFromWord(asked, today, first) ?? all)
  const [place, setPlace] = useState<Place>('all')
  const [tab, setTab] = useState<Tab>(asks)
  const [picked, setPicked] = useState<number | null>(null)
  const [deep, setDeep] = useState(false)
  const again = useReadAgain(read)
  useEffect(() => {
    // The days chosen on the page before, where the address says none.
    const kept = asked ? null : keptDays(today, first)
    if (kept) setDays(kept)
    // Once, as the brand opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const before = daysBefore(days, first)
  // The address asks for days before the brand's first order; those chosen here are always from it on.
  const early = daysTooOld(asked, today, first)
  const list = useMemo(() => ordersIn(g, days, place), [g, days, place])
  const lines = useMemo(() => productLines(g, days, before, place, today), [g, days, before?.from, before?.to, place, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const old = before ? ordersIn(g, before, place) : null
  const parts = useMemo(() => partsOf(g, list), [g, list])
  const buyers = useMemo(() => buyersOf(g, list), [g, list])
  const lays = useMemo(() => layoutsOf(g), [g])
  const pick = (d: Days) => {
    setDays(d)
    window.history.replaceState(null, '', carryDays(d, today))
  }
  const show = (t: Tab) => {
    setTab(t)
    setDeep(false)
  }
  const see = (product: number) => {
    setPicked(product)
    setTab('products')
    setDeep(true)
  }
  const [money, was] = [salesOf(list), old ? salesOf(old) : null]
  const moved = changeOf({ up: 1 }, money, was)
  const best = lines.find(l => l.kind !== 'Bed frame' || g.own)
  const rooms = g.places.flatMap((p, i) => (p.room ? [i] : []))
  const placed: { v: string; name: string; at: Place }[] = [{ v: 'all', name: 'All places', at: 'all' }, ...rooms.map(i => ({ v: String(i), name: g.places[i].name, at: i })), { v: 'fairs', name: 'Fairs', at: 'fairs' }]
  const here = placed.find(p => p.at === place) ?? placed[0]
  const mod = parts.mods[0]
  const mats = parts.feel.reduce((t, x) => t + x[1], 0)
  const known = list.filter(o => o.st).length
  const top = buyers.states[0]
  const bars = sliceDays(days)
  const tile = (t: Tab, label: string, name: string, line: string, pic: ReactNode, title?: string) => (
    <button key={t} type="button" className={`${s.pfTop}${tab === t ? ` ${s.pfTopOn}` : ''}`} title={title} aria-pressed={tab === t} onClick={() => show(t)}>
      {pic}
      <span className={s.pfTopText}><span className={s.pfLabel}>{label}</span><b>{name}</b><small>{line}</small></span>
    </button>
  )
  return (
    <MvPage {...bar(brand, open)} tools={<DaysTools days={days} today={today} first={first} read={read} busy={again.busy} failed={again.failed} onPick={pick} onAgain={() => again.ask(onAgain)} />}>
      <div className={s.pfHere}>
        {g.own ? (
          <button type="button" className={s.pfChip} title="Where it was sold" aria-haspopup="listbox" onClick={e => choose(e, { label: 'Where it was sold', now: here.v, items: placed.map(p => ({ v: p.v, name: p.name, note: count(ordersIn(g, days, p.at).length) })), pick: v => setPlace(placed.find(p => p.v === v)?.at ?? 'all') })}>
            <Icon name="all" /><b>{here.name}</b><Icon name="pick" />
          </button>
        ) : <span className={s.pfChip} title="Where it was sold"><Icon name="store" /><b>{g.places[0].name}</b></span>}
        <Gone days={early && sayDays(early, today)} first={first} today={today} />
        {g.missing ? <Ask more="The ERP sent them before the portal kept 2990’s orders; they count once they are sent again">{orders(g.missing)} not in yet</Ask> : null}
        {g.own ? null : <span className={s.pfSays} title="Kelana Jaya’s visit log names the model: how many of it, its price and its size are not written there">From the visit log: orders, not pieces</span>}
      </div>
      <div className={`${f.sheet} ${s.pfTops}`} role="group" aria-label="What to look at">
        {tile('products', 'Best seller', best?.name ?? '–', best ? (g.own ? `${count(best.units)} sold` : orders(best.units)) : 'Nothing sold', <Look line={best} lay={best ? lays.get(best.i) : undefined} className={s.pfTopPic} />)}
        {g.own
          ? tile('parts', 'Best component', mod?.[0] ?? '–', mod ? [moduleWord(mod[0]), `${count(mod[1])} ${mod[1] === 1 ? 'piece' : 'pieces'}`].filter(Boolean).join(' · ') : 'No sofa sold',
            <span className={`${s.pfTopPic} ${s.pfTopDraw}`}>{canDraw(mod?.[0] ?? '2A') ? <SofaPlan layout={mod?.[0] ?? '2A'} room={140} tall={112} /> : <Icon name="blocks" />}</span>)
          : tile('parts', 'Best component', parts.feel[0]?.[0] ?? '–', parts.feel[0] ? `${share(parts.feel[0][1], mats)} of mattresses` : 'No mattress sold', <span className={`${s.pfTopPic} ${s.pfTopDraw}`}><BedSide soft={parts.feel[0]?.[0] === 'Soft'} /></span>)}
        {g.own && top
          ? tile('buyers', 'Top buyers', top[0], `${orders(top[1])} · ${share(top[1], known)}`, <span className={s.pfTopPic}><Mini values={buyers.states.slice(0, 5).map(x => x[1])} /></span>, 'Where the buyers live: the ERP does not send their race or age')
          : tile('buyers', 'Top buyers', 'Not recorded', 'No race or age', <span className={s.pfTopPic}><Icon name="user" /></span>)}
        {tile('sales', 'Sales', rm(money), `${orders(list.length)}${moved ? ` · ${moved.down ? '−' : '+'}${moved.word}` : ''}`, <span className={s.pfTopPic}><Mini values={bars.slice(-8).map(b => salesOf(ordersIn(g, b, place)))} /></span>)}
      </div>
      {tab === 'products' ? <Ranking g={g} days={days} before={before} place={place} today={today} list={list} lines={lines} lays={lays} picked={picked} onPick={setPicked} deep={deep} onDeep={setDeep} /> : null}
      {tab === 'parts' ? (g.own ? <Built parts={parts} /> : <Rests parts={parts} />) : null}
      {tab === 'buyers' ? <Who g={g} list={list} buyers={buyers} lays={lays} onSee={see} /> : null}
      {tab === 'sales' ? <Money g={g} days={days} before={before} place={place} today={today} list={list} old={old} /> : null}
    </MvPage>
  )
}

/** How most of a sofa's orders have it, for the drawing it has in place of a photo. */
function layoutsOf(g: Goods): Map<number, string> {
  const at = new Map<number, Map<string, number>>()
  for (const o of g.orders) {
    for (const x of o.items) {
      if (!x.lay || !canDraw(x.lay)) continue
      const m = at.get(x.p) ?? new Map<string, number>()
      m.set(x.lay, (m.get(x.lay) ?? 0) + 1)
      at.set(x.p, m)
    }
  }
  return new Map([...at].map(([p, m]) => [p, [...m].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0]]))
}
/** A product's photo; without one, what it is drawn as. */
function Look({ line, lay, className, over, children }: { line: Pick<ProductLine, 'kind' | 'name' | 'photo'> | undefined; lay?: string; className: string; over?: ReactNode; children?: ReactNode }) {
  const soft = line ? feelOf(line.name) === 'Soft' || /soft$/i.test(line.name) : false
  const drawn = line && line.kind === 'Sofa' && lay ? <SofaPlan layout={lay} room={260} tall={200} className={s.pfDraw} /> : line?.kind === 'Mattress' ? <BedSide soft={soft} className={s.pfDraw} /> : <Icon name="camera" />
  return <Shot src={line?.photo ?? null} icon="camera" over={over} className={className}><>{drawn}{children}</></Shot>
}

// ── The ranking, and the one that is picked beside it ──

const FIRST = 12
function Ranking({ g, days, before, place, today, list, lines, lays, picked, onPick, deep, onDeep }: {
  g: Goods
  days: Days
  before: Days | null
  place: Place
  today: string
  list: readonly GoodsOrder[]
  lines: readonly ProductLine[]
  lays: ReadonlyMap<number, string>
  picked: number | null
  onPick: (product: number) => void
  deep: boolean
  onDeep: (on: boolean) => void
}) {
  const [kind, setKind] = useState<Kind | ''>('')
  const [by, setBy] = useState<'units' | 'rm'>('units')
  const [more, setMore] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  /** Shut, where it stands over the page: whoever came by key is on its row again. */
  const shut = () => {
    if (box.current?.querySelector('aside')?.contains(document.activeElement)) box.current.querySelector<HTMLElement>('tr [aria-pressed="true"]')?.focus({ preventScroll: true })
    onDeep(false)
  }
  useEscape(deep, shut)
  const mine = useMemo(() => {
    const l = lines.filter(x => g.own || x.kind !== 'Bed frame')
    return by === 'rm' ? [...l].sort((a, b) => b.rm - a.rm || b.units - a.units) : l
  }, [lines, by, g])
  const kinds = KINDS.filter(k => mine.some(l => l.kind === k))
  const only = kinds.includes(kind as Kind) ? kind : ''
  const rows = mine.filter(l => !only || l.kind === only)
  const now = rows.find(l => l.i === picked) ?? rows[0]
  const max = Math.max(1, ...rows.map(l => l[by]))
  const months = monthsOf(g, today)
  const lit = (m: string) => m >= days.from.slice(0, 7) && m <= days.to.slice(0, 7)
  const since = `Since ${MONTH_SHORT[+months[0].slice(5) - 1]}`
  const said = (l: ProductLine) => months.map((m, i) => `${MONTH_SHORT[+m.slice(5) - 1]} ${l.months[i]}`).join(', ')
  const head = (k: 'units' | 'rm', name: string) => (
    <th scope="col" aria-sort={by === k ? 'descending' : 'none'}><button type="button" className={`${s.pfSort}${by === k ? ` ${s.pfSortOn}` : ''}`} onClick={() => setBy(k)}>{name}<Icon name="down" /></button></th>
  )
  if (!rows.length || !now) return <div className={`${f.sheet} ${s.pfGap}`}><p className={f.none}>Nothing sold in these days</p></div>
  return (
    <div ref={box} className={`${s.pfTwo}${deep ? ` ${s.pfDeep}` : ''}`}>
      <section className={f.sheet} aria-label="Products">
        {kinds.length > 1 ? (
          <div className={s.pfCats}>
            <div className={`${f.seg} ${f.words} ${s.seg}`} role="group" aria-label="Category">
              {(['', ...kinds] as const).map(k => <button key={k} type="button" aria-pressed={only === k} onClick={() => { setKind(k); setMore(false) }}>{k || 'All'}</button>)}
            </div>
          </div>
        ) : null}
        <table className={`${s.pfTable}${g.own ? '' : ` ${s.pfTableOne}`}${before ? ` ${s.pfTableWas}` : ''}`}>
          <thead>
            <tr>
              <th scope="col"><span className={s.pfOff}>Rank</span></th>
              <th scope="col">Product</th>
              {head('units', g.own ? 'Sold' : 'Orders')}
              {g.own ? head('rm', 'Sales') : null}
              {before ? <th scope="col" title={`Against ${sayDays(before, today)}`}>Change</th> : null}
              <th scope="col">{since}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, more ? undefined : FIRST).map((l, i) => {
              const by_ = l.was === null ? 0 : l.units - l.was
              const top = Math.max(1, ...l.months)
              return (
                <tr key={l.i} className={l === now ? s.pfRowOn : undefined} onClick={() => { onPick(l.i); onDeep(true) }}>
                  <td>{i + 1}</td>
                  <td><button type="button" className={s.pfWho} aria-pressed={l === now} title={l.name}><Look line={l} lay={lays.get(l.i)} className={s.pfPic} /><span className={s.pfName}>{l.name}{only ? null : <small>{l.kind}</small>}</span></button></td>
                  <td><span className={s.pfSold}><i><i style={{ width: `${((l[by] / max) * 100).toFixed(1)}%` }} /></i><b>{count(l.units)}</b></span></td>
                  {g.own ? <td>{rm(l.rm)}</td> : null}
                  {before ? <td className={by_ > 0 ? s.pfUp : by_ < 0 ? s.pfLess : undefined}>{by_ ? <><Icon name={by_ > 0 ? 'mup' : 'mdown'} />{count(Math.abs(by_))}</> : '–'}</td> : null}
                  <td><span className={s.pfSpark} role="img" aria-label={said(l)} title={said(l)}>{l.months.map((n, k) => <i key={months[k]} className={lit(months[k]) ? s.pfLit : undefined} style={{ height: `${Math.max(n ? 12 : 4, (n / top) * 100).toFixed(0)}%` }} />)}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length > FIRST ? <button type="button" className={`${f.choice} ${s.pfMore}`} onClick={() => setMore(!more)}><span>{more ? 'Show less' : `Show all ${rows.length}`}</span><Icon name={more ? 'up' : 'down'} /></button> : null}
      </section>
      {deep ? <div className={s.pfDim} onClick={shut} aria-hidden="true" /> : null}
      <One key={now.i} g={g} line={now} list={list} lay={lays.get(now.i)} months={months} lit={lit} place={place} deep={deep} onShut={shut} />
    </div>
  )
}

function One({ g, line, list, lay, months, lit, place, deep, onShut }: { g: Goods; line: ProductLine; list: readonly GoodsOrder[]; lay?: string; months: readonly string[]; lit: (m: string) => boolean; place: Place; deep: boolean; onShut: () => void }) {
  const one = oneProduct(g, list, line.i)
  const shut = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (deep && shut.current?.getClientRects().length) shut.current.focus({ preventScroll: true }) }, [deep])
  const sofa = line.kind === 'Sofa'
  const sized = one.sizes.reduce((t, x) => t + x[1], 0)
  const figs = g.own
    ? [[count(line.units), 'sold'], [rm(line.rm), 'sales'], [share(one.orders, list.length), 'of orders']]
    : [[count(one.orders), one.orders === 1 ? 'order' : 'orders'], [share(one.orders, list.length), 'of all orders'], ...(line.kind === 'Mattress' ? [[share(one.based, one.orders), 'with a bed frame']] : [])]
  // Who buys it, from two orders on: one order is one customer.
  const who: [string, number][] = [...(one.states.slice(0, 3).map(([k, n]): [string, number] => [k, n])), ...(g.own && place === 'all' && one.orders > 1 ? [(one.rooms * 2 >= one.orders ? ['Showroom', one.rooms] : ['Fairs', one.orders - one.rooms]) as [string, number]] : [])]
  const seats = one.seats.filter(x => seatSaid(x[0]))
  const facts: [string, string][] = [
    ...(sofa && one.fabs.length ? [['Fabric', one.fabs.map(x => { const w = fabricWord(x[0]); return w.name }).join(', ')] as [string, string]] : []),
    ...(sofa && seats.length ? [['Seat', seats.map(x => `${seatWord(x[0])} ${share(x[1], one.orders)}`).join(', ')] as [string, string]] : []),
    ...(!g.own && one.beside.length ? [['Often with', one.beside.map(x => x[0]).join(', ')] as [string, string]] : []),
    ...(!g.own && feelOf(line.name) ? [['Feel', feelOf(line.name)!] as [string, string]] : []),
  ]
  const most = Math.max(...line.months)
  return (
    <aside className={`${f.sheet} ${s.pfOne}`} aria-label={line.name}>
      <Look
        line={line} lay={lay} className={s.pfOnePic}
        over={line.page ? <Link href={productHref(g.own ? '2990' : 'carres', { model: line.page })} prefetch={false} className={`${f.btn} ${s.pfPage}`} title="Its spec and story">Product<Icon name="open" /></Link> : null}
      />
      <button ref={shut} type="button" className={`${f.round} ${s.pfShut}`} title="Close" aria-label="Close" onClick={onShut}><Icon name="x" /></button>
      <div className={s.pfOneIn}>
        <h2>{line.name}</h2>
        <div className={s.pfFigs}>{figs.map(([v, k]) => <p key={k}><b>{v}</b>{k}</p>)}</div>
        <h3>{g.own ? 'Sold a month' : 'Orders a month'}</h3>
        <Cols rows={months.map((m, i): [string, number] => [MONTH_SHORT[+m.slice(5) - 1], line.months[i]])} look={i => (line.months[i] === most ? s.pfFirst : '') + (lit(months[i]) ? '' : ` ${s.pfPast}`)} />
        {who.length ? (
          <>
            <h3>Who buys it</h3>
            <div className={s.pfList}>{who.map(([k, n]) => <p key={k} title={`${count(n)} of ${orders(one.orders)}`}><span>{k}</span><i><i style={{ width: `${((n / one.orders) * 100).toFixed(1)}%` }} /></i><b>{share(n, one.orders)}</b></p>)}</div>
          </>
        ) : null}
        {sofa && one.builds.length ? (
          <>
            <h3>Built as</h3>
            <div className={s.pfBuilds}>{one.builds.slice(0, 3).map(([k, n]) => <p key={k} title={k}>{canDraw(k) ? <SofaPlan layout={k} room={236} tall={132} /> : null}<span>{k.replace(/ \+ /g, '+')}</span><b>{share(n, one.orders)}</b></p>)}</div>
          </>
        ) : one.sizes.length ? (
          <>
            <h3>Size</h3>
            <div className={s.pfBuilds}>{one.sizes.slice(0, 3).map(([k, n]) => <p key={k}><span>{sizeWord(k)}</span><b>{share(n, sized)}</b></p>)}</div>
          </>
        ) : null}
        {facts.length ? <dl className={s.pfFacts}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null}
      </div>
    </aside>
  )
}

// ── What the sheets are drawn with ──

/** Columns: the highest is solid, the others step back; every one says its number. */
function Cols({ rows, look, say = count, tall = '', tip }: { rows: readonly (readonly [string, number])[]; look?: (i: number) => string; say?: (n: number) => string; tall?: string; tip?: (i: number) => string }) {
  const max = Math.max(1, ...rows.map(r => r[1]))
  return (
    <div className={`${s.pfCols} ${tall}`} style={{ '--n': rows.length } as CSSProperties} role="img" aria-label={rows.map(([k, n]) => `${k} ${say(n)}`).join(', ')}>
      {rows.map(([k, n], i) => (
        <span key={`${k}${i}`} title={tip?.(i) ?? `${k}: ${say(n)}`}>
          <i className={look ? look(i) : n === max ? s.pfFirst : undefined} style={{ height: `${((n / max) * 100).toFixed(1)}%` }}><b>{n ? say(n) : ''}</b></i>
          <small>{k}</small>
        </span>
      ))}
    </div>
  )
}
function Box({ name, unit, look, children }: { name: string; unit?: string; look: string; children: ReactNode }) {
  return <section className={`${f.sheet} ${s.pfBox} ${look}`} aria-label={name}><h3>{name}{unit ? <small>{unit}</small> : null}</h3>{children}</section>
}
/** A ranking of names: the first solid. */
function Rows({ rows, of }: { rows: readonly { k: string; n: number; sub?: string }[]; of?: string }) {
  const max = Math.max(1, ...rows.map(r => r.n))
  return (
    <div className={`${s.pfList} ${s.pfListWide}`}>
      {rows.map((r, i) => <p key={`${r.k}${r.sub}`} title={`${r.k}: ${count(r.n)}${of ? ` ${of}` : ''}`}><span>{r.k}{r.sub ? <small>{r.sub}</small> : null}</span><i><i className={i ? undefined : s.pfFirst} style={{ width: `${((r.n / max) * 100).toFixed(1)}%` }} /></i><b>{count(r.n)}</b></p>)}
    </div>
  )
}
function MoneyRows({ rows }: { rows: readonly Tally[] }) {
  const max = Math.max(1, ...rows.map(r => r[2]))
  return (
    <div className={`${s.pfList} ${s.pfListMoney}`}>
      {rows.map(([k, n, a], i) => <p key={k} title={`${k}: ${orders(n)}, ${rm(a)}`}><span>{k}</span><i><i className={i ? undefined : s.pfFirst} style={{ width: `${((a / max) * 100).toFixed(1)}%` }} /></i><small>{count(n)}</small><b>{rm(a)}</b></p>)}
    </div>
  )
}
function Stat({ n, of, says }: { n: number; of: number; says: string }) {
  return <div className={s.pfStat}><b>{share(n, of)}</b><span>{says}</span><i><i style={{ width: `${((n / Math.max(1, of)) * 100).toFixed(1)}%` }} /></i></div>
}
const rowsOf = (l: readonly Tally[]) => l.map(([k, n]) => ({ k, n }))

// ── What a sofa, or a mattress, is made of ──

function Built({ parts }: { parts: Parts }) {
  const mods = parts.mods.slice(0, 8)
  const seats = parts.seats.filter(x => seatSaid(x[0])).sort((a, b) => (parseFloat(a[0]) || 99) - (parseFloat(b[0]) || 99))
  if (!mods.length && !parts.sizes.length) return <div className={`${f.sheet} ${s.pfGap}`}><p className={f.none}>No sofa and no mattress sold in these days</p></div>
  return (
    <div className={s.pfParts}>
      {mods.length ? (
        <Box name="Sofa modules" unit="pieces" look={s.pfWide}>
          <div className={s.pfMods}>
            {mods.map(([k, n, inn, left], i) => (
              <p key={k} title={`In ${share(inn, parts.sofas)} of the sofas`}>
                {canDraw(k) ? <SofaPlan layout={k} room={190} tall={110} /> : <Icon name="blocks" />}
                <span><b>{k}</b><small>{moduleWord(k)}</small></span>
                <i><i className={i ? undefined : s.pfFirst} style={{ width: `${((n / mods[0][1]) * 100).toFixed(1)}%` }} /></i>
                <b>{count(n)}</b>
                <small>{left && left < n ? `L ${count(left)} · R ${count(n - left)}` : ''}</small>
              </p>
            ))}
          </div>
        </Box>
      ) : null}
      {parts.lays.length ? (
        <Box name="Layouts" unit="share of sofas" look={s.pfSlim}>
          <div className={s.pfLays}>
            {parts.lays.slice(0, 6).map(([k, n], i) => <p key={k} className={i ? undefined : s.pfLayOn} title={`${count(n)} of ${orders(parts.sofas)} with a sofa`}>{canDraw(k) ? <SofaPlan layout={k} room={250} tall={150} /> : null}<b>{share(n, parts.sofas)}</b><span>{k}</span></p>)}
          </div>
        </Box>
      ) : null}
      {parts.fabs.length ? <Box name="Fabric" unit="sofas" look={s.pfThird}><Rows rows={parts.fabs.slice(0, 6).map(([k, n]) => { const w = fabricWord(k); return { k: w.name, sub: w.code, n } })} /></Box> : null}
      {seats.length ? <Box name="Seat size" unit="sofas" look={s.pfThird}><Cols rows={seats.map(([k, n]) => [seatWord(k), n])} tall={s.pfColsTall} /></Box> : null}
      {parts.sizes.length ? <Box name="Mattress and bed size" look={s.pfThird}><Cols rows={parts.sizes.map(([k, n]) => [sizeWord(k), n])} tall={s.pfColsTall} /></Box> : null}
      {parts.ups.length ? <Box name="Upgrades" unit="orders" look={s.pfThird}><Rows rows={rowsOf(parts.ups.slice(0, 6))} /></Box> : null}
    </div>
  )
}

function Rests({ parts }: { parts: Parts }) {
  const all = parts.feel.reduce((t, x) => t + x[1], 0)
  if (!all && !parts.based[1]) return <div className={`${f.sheet} ${s.pfGap}`}><p className={f.none}>No mattress sold in these days</p></div>
  return (
    <div className={s.pfParts}>
      <Box name="Feel" unit="mattresses" look={s.pfHalf}>
        <div className={s.pfFeel}>{parts.feel.map(([k, n], i) => <p key={k} className={i ? undefined : s.pfLayOn} title={`${count(n)} of ${count(all)}`}><BedSide soft={k === 'Soft'} /><b>{share(n, all)}</b><span>{k}</span></p>)}</div>
      </Box>
      {parts.heights.length ? <Box name="Height" unit="mattresses" look={s.pfHalf}><Cols rows={[...parts.heights].sort((a, b) => +a[0] - +b[0]).map(([k, n]) => [`${k}″`, n])} tall={s.pfColsTall} /></Box> : null}
      <Box name="With a bed frame" look={s.pfHalf}><Stat n={parts.based[0]} of={parts.based[1]} says={`${count(parts.based[0])} of ${count(parts.based[1])} mattress orders`} /></Box>
      <Box name="Size" look={s.pfHalf}><p className={s.pfWhy}><b>–</b>The visit log does not say the size</p></Box>
    </div>
  )
}

// ── Who buys ──

function Who({ g, list, buyers, lays, onSee }: { g: Goods; list: readonly GoodsOrder[]; buyers: ReturnType<typeof buyersOf>; lays: ReadonlyMap<number, string>; onSee: (product: number) => void }) {
  const source = buyers.sources[0]
  return (
    <div className={s.pfParts}>
      {buyers.states.length ? <Box name="Where they live" unit="orders" look={s.pfWide}><Rows rows={rowsOf(buyers.states)} of="orders" /></Box> : null}
      {g.own ? null : source ? (
        <Box name="Where they came from" unit="orders" look={s.pfWide}>
          <Stat n={source[1]} of={list.length} says={`${source[0]} · ${count(source[1])} of ${orders(list.length)}`} />
          {buyers.sources.length > 1 ? <div className={s.pfUnder}><Rows rows={rowsOf(buyers.sources)} of="orders" /></div> : null}
        </Box>
      ) : null}
      <Box name="Race and age" look={s.pfSlim}><p className={s.pfWhy}><b>–</b>{g.own ? 'The ERP does not send a buyer’s race or age' : 'The visit log does not say a buyer’s race or age'}</p></Box>
      {buyers.groups.length ? (
        <Box name="What each state buys" look="">
          <div className={s.pfGroups}>
            {buyers.groups.map(x => (
              <div key={x.name}>
                <p><b>{x.name}</b><span>{orders(x.orders)}</span></p>
                {x.top.map(([p, n]) => <button key={p} type="button" title={`See ${g.products[p].name}`} onClick={() => onSee(p)}><Look line={g.products[p]} lay={lays.get(p)} className={s.pfPic} /><span>{g.products[p].name}</span><b>{count(n)}</b></button>)}
              </div>
            ))}
          </div>
        </Box>
      ) : null}
    </div>
  )
}

// ── Sales: what the Analysis page showed ──

function Money({ g, days, before, place, today, list, old }: { g: Goods; days: Days; before: Days | null; place: Place; today: string; list: readonly GoodsOrder[]; old: readonly GoodsOrder[] | null }) {
  const [by, setBy] = useState<'rm' | 'n'>('rm')
  const [money, n] = [salesOf(list), list.length]
  const [wasMoney, wasN] = [old ? salesOf(old) : null, old ? old.length : null]
  const bars = sliceDays(days).map(b => {
    const l = g.orders.filter(o => o.d >= b.from && o.d <= b.to && isAt(g, o, place))
    return { b, rm: salesOf(l), n: l.length }
  })
  const most = Math.max(...bars.map(b => b[by]))
  const parts = salesParts(g, list)
  const versus = before ? `Against ${sayDays(before, today)}` : undefined
  const figs = [
    { v: rm(money), k: 'sales', moved: changeOf({ up: 1 }, money, wasMoney) },
    { v: count(n), k: n === 1 ? 'order' : 'orders', moved: changeOf({ up: 1 }, n, wasN) },
    { v: n ? rm(money / n) : '–', k: 'an order', moved: n && wasN && wasMoney ? changeOf({ up: 1 }, money / n, wasMoney / wasN) : null },
  ]
  return (
    <div className={s.pfParts}>
      <section className={`${f.sheet} ${s.pfBox}`} aria-label="Sales over time">
        <div className={s.pfSaleHead}>
          <div className={s.pfFigs}>{figs.map(x => <p key={x.k}><b>{x.v}</b>{x.k}{x.moved ? <small><Moved by={x.moved} title={versus} /></small> : null}</p>)}</div>
          <div className={`${f.seg} ${f.words} ${s.seg}`} role="group" aria-label="Show">
            <button type="button" aria-pressed={by === 'rm'} onClick={() => setBy('rm')}>Sales</button>
            <button type="button" aria-pressed={by === 'n'} onClick={() => setBy('n')}>Orders</button>
          </div>
        </div>
        <Cols
          rows={bars.map(b => [sliceWord(b.b, days), b[by]])}
          say={by === 'rm' ? kilo : count}
          tall={s.pfColsBig}
          look={i => (bars[i][by] === most ? s.pfFirst : '') + (i === bars.length - 1 && days.to === today ? ` ${s.pfOpen}` : '')}
          tip={i => `${sayDays(bars[i].b, today)}: ${rm(bars[i].rm)}, ${orders(bars[i].n)}`}
        />
      </section>
      {parts.kinds.length ? <Box name="Category" unit={g.own ? 'orders · sales' : 'orders'} look={g.own ? s.pfHalf : s.pfTrio}>{g.own ? <MoneyRows rows={parts.kinds} /> : <Rows rows={rowsOf(parts.kinds)} of="orders" />}</Box> : null}
      {g.own ? <Box name="Where it was sold" unit="orders · sales" look={s.pfHalf}><MoneyRows rows={parts.places} /></Box> : null}
      {parts.staff.length ? <Box name="Salespeople" unit="orders · sales" look={s.pfTrio}><MoneyRows rows={parts.staff.slice(0, 6)} /></Box> : null}
      {parts.pairs.length ? <Box name="Bought together" unit="orders" look={s.pfTrio}><Rows rows={rowsOf(parts.pairs)} of="orders" /></Box> : null}
      {parts.fees.length ? <Box name="Delivery and other fees" unit="orders · fees" look={s.pfTrio}><MoneyRows rows={parts.fees} /></Box> : null}
    </div>
  )
}
