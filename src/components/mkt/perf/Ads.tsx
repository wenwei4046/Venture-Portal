'use client'

import { Suspense, use, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { useSearchParams } from 'next/navigation'
import { MKT_ADS_COLS_COOKIE } from '@/lib/marketing-view'
import { writeCookie } from '@/lib/hr-view'
import { AD_KINDS, adName, adsLost, adSum, each, gotWord, notCounted, shortPlace, type AdsFeed, type FeedAd } from '@/lib/marketing/ads-feed'
import { gapsIn } from '@/lib/marketing/gaps'
import { adState, budgetADay, CARD_SORTS, cardRows, colsFrom, NO_PICKS, NO_SIFT, splitOf, USUAL_SIFT, weeksTo, type CardRow, type CardSort, type ColKey, type Level, type Picks, type Sift } from '@/lib/marketing/ads-table'
import { count, FIGURES, lessOf, movedOf, notWhole, outletRows, pathOf, pct, rm, rmSen, unknownWord, type Change, type FigureKey, type Outlet, type Outlets, type Path } from '@/lib/marketing/outlets'
import type { Read } from '@/lib/marketing/outlets-server'
import { barsOf, daysBefore, daysLong, sayDay, sayDays, type Bars, type Days } from '@/lib/marketing/range'
import CoMark from '../frame/CoMark'
import { useDrop } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import { MvWindow, rove } from '../frame/Layer'
import MvPage from '../frame/Page'
import RangePick from '../frame/RangePick'
import f from '../frame/frame.module.css'
import AdPic from './AdPic'
import AdsTable, { siftWords } from './AdsTable'
import { adsWord, Cautions, DaysTools, Gone, NotAll, Wait } from './parts'
import { useDays, type PageDays } from './useDays'
import p from './perf.module.css'
import s from './ads.module.css'

// Performance › Ads (Marketing View v2, 2026-12-27 — note 13): one outlet or all of them, from what was spent to what was sold,
// a step at a time; the ads that run, as cards or as the table of campaigns, ad sets and ads; one of them in a window beside
// it. The outlets' figures are Overview's, SST in; an ad's are what Meta charged. Read-only: a budget, a switch and a name
// belong to Lead Gen OS.

export interface AdsProps extends PageDays {
  outlets: Promise<Read<Outlets>>
  ads: Promise<AdsFeed>
  /** The ad its address asks for. */
  ad: string
  /** The table's columns, as they were kept here. */
  cols: string
  onAgain: (what: { posts: boolean; past: boolean }) => Promise<void>
}
type View = 'look' | 'list' | 'cards'
const VIEWS: readonly { v: View; icon: IconName; name: string }[] = [{ v: 'look', icon: 'perf', name: 'Overview' }, { v: 'list', icon: 'list', name: 'Ads, table' }, { v: 'cards', icon: 'cards', name: 'Ads, cards' }]
const ALL = 'all'

/** What is on the page stands in its address: an outlet that is opened is a step Back takes back, the rest is not. */
function goTo(patch: Record<string, string>, step = false) {
  const q = new URLSearchParams(window.location.search)
  for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k)
  const said = q.toString().replace(/%7E/gi, '~')
  window.history[step ? 'pushState' : 'replaceState'](null, '', window.location.pathname + (said ? `?${said}` : ''))
}

export default function Ads({ outlets, ads, ad, cols: kept, onAgain, ...page }: AdsProps) {
  const { asked, shown, busy, failed, pick, again, gone } = useDays(page, { onAgain: past => onAgain({ posts: false, past }) })
  const at = useSearchParams()
  /** An outlet's id, `all`, or none — which is all of them, and on a narrow page the list to choose from. */
  const opened = at.get('outlet') ?? ''
  const outlet = opened === ALL ? '' : opened
  const view = VIEWS.find(x => x.v === at.get('view'))?.v ?? 'look'
  const [q, setQ] = useState('')
  const [level, setLevel] = useState<Level>('camp')
  const [picks, setPicks] = useState<Picks>(NO_PICKS)
  const [sift, setSift] = useState<Sift>(USUAL_SIFT)
  const [cols, setCols] = useState<readonly ColKey[]>(() => colsFrom(kept))
  const show = (v: View, step = false) => {
    goTo({ view: v === 'look' ? '' : v }, step)
    if (v === 'look') setQ('')
  }
  const open = (id: string) => {
    goTo({ outlet: id, view: '' }, true)
    setQ('')
    setPicks(NO_PICKS)
    setSift(x => ({ ...x, accounts: [] }))
  }
  const keepCols = (l: readonly ColKey[]) => {
    setCols(l)
    writeCookie(MKT_ADS_COLS_COOKIE, l.join('.'))
  }
  const find = (words: string) => {
    setQ(words)
    if (words && view === 'look') show('cards')
  }
  const tags = view === 'list' ? siftWords(sift, sayDays(shown, page.today)) : []
  const off = (x: Partial<Sift>) => setSift(o => ({ ...o, ...x }))
  const field = (extra: string) => (
    <div className={`${f.search} ${extra}`} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.querySelector('input')?.focus() }}>
      <Icon name="find" />
      {tags.map(t => <button key={t.name} type="button" className={s.tag} title="Remove" onClick={() => off(t.off)}>{t.name}<Icon name="x" /></button>)}
      <input
        type="search"
        placeholder={view === 'list' ? 'Search by name' : 'Search'}
        aria-label="Search ads"
        value={q}
        onChange={e => find(e.target.value)}
        onKeyDown={e => { if (e.key === 'Backspace' && !q && tags.length) off(tags[tags.length - 1].off) }}
      />
      {tags.length > 1 ? <button type="button" className={s.clear} onClick={() => setSift(NO_SIFT)}>Clear all</button> : null}
    </div>
  )
  const part = { outlet, days: shown, today: page.today, first: page.first }
  return (
    <MvPage
      title="Ads Performance"
      tools={(
        <>
          <DaysTools days={asked} today={page.today} first={page.first} read={page.read} busy={busy} failed={failed} onPick={pick} onAgain={again} barOnly />
          {field(`${p.find}${view === 'list' ? ` ${s.findWide}` : ''}`)}
          <div className={`${f.seg} ${p.barOnly}`} role="group" aria-label="View">
            <i className={f.thumb} style={{ transform: `translateX(${VIEWS.findIndex(x => x.v === view) * 40}px)` }} aria-hidden="true" />
            {VIEWS.map(x => <button key={x.v} type="button" title={x.name} aria-label={x.name} aria-pressed={view === x.v} onClick={() => show(x.v)}><Icon name={x.icon} /></button>)}
          </div>
        </>
      )}
    >
      <div className={`${s.page}${busy ? ` ${p.busy}` : ''}`} data-in={opened || (view === 'look' ? undefined : ALL)} aria-busy={busy || undefined}>
        <div className={s.when}><RangePick days={asked} today={page.today} first={page.first} onPick={pick} large /></div>
        <Suspense fallback={<><div className={`${p.pfHere} ${s.here}`}><span className={p.pfChip}><Icon name="all" /><b>All outlets</b><Icon name="pick" /></span></div><div className={`${f.sheet} ${s.outs}`}><Wait tall={420} /></div></>}>
          <Where outlets={outlets} ads={ads} {...part} gone={gone} opened={!!opened || view !== 'look'} onOpen={open} onBack={() => (view === 'look' ? open('') : show('look'))} />
        </Suspense>
        <div className={s.right}>
          {view === 'look' ? <Suspense fallback={<><div className={f.sheet}><Wait tall={296} /></div><div className={`${f.sheet} ${s.sheetTable}`}><Wait tall={300} /></div></>}><Look outlets={outlets} ads={ads} {...part} onOpen={open} /></Suspense> : null}
          <Suspense fallback={<div className={s.head}><Wait tall={24} /></div>}>
            <OnScreen ads={ads} {...part} view={view} onView={show} q={q} search={field(p.findPhone)} ask={ad} table={{ level, onLevel: setLevel, picks, onPicks: setPicks, sift, onSift: setSift, cols, onCols: keepCols, onClear: () => { setSift(NO_SIFT); setPicks(NO_PICKS); setQ('') } }} />
          </Suspense>
          {view === 'look' ? <Suspense fallback={<div className={`${f.sheet} ${s.sheetTable}`}><Wait tall={380} /></div>}><Lines outlets={outlets} {...part} /></Suspense> : null}
        </div>
      </div>
    </MvPage>
  )
}

interface Part {
  /** One outlet, or '' for all of them. */
  outlet: string
  days: Days
  today: string
  first: string
}
type ReadOutlets = { outlets: AdsProps['outlets'] }
const only = (outlets: readonly Outlet[], id: string) => (outlets.some(o => o.id === id) ? outlets.filter(o => o.id === id) : outlets)
const sen = (v: number | null) => (v === null ? '–' : rmSen(v))

// ── Which outlet ──

function Where({ outlets: read, ads, outlet, days, today, first, gone, opened, onOpen, onBack }: Part & ReadOutlets & { ads: AdsProps['ads']; gone: string | null; opened: boolean; onOpen: (id: string) => void; onBack: () => void }) {
  const got = use(read)
  const { choose } = useDrop()
  if (!got.ok) return null
  const here = got.outlets.find(o => o.id === outlet)
  const all = pathOf(only(got.outlets, outlet), days)
  const cost = FIGURES.cpl.of(all, 1)
  const rows = (pick: (id: string) => void) => <Outs outlets={got.outlets} ads={ads} days={days} now={here?.id ?? ALL} onPick={pick} />
  return (
    <>
      <div className={`${p.pfHere} ${s.here}`}>
        <button
          type="button"
          className={`${p.pfChip} ${s.chip}`}
          title="Outlet"
          aria-haspopup="dialog"
          onClick={e => choose(e, { label: 'Outlet', look: s.pick, body: api => <div onKeyDown={rove}>{rows(id => { api.close(true); onOpen(id === ALL ? '' : id) })}</div> })}
        >
          {here ? <><CoMark co={here.brand} /><b>{here.name}</b></> : <><Icon name="all" /><b>All outlets</b></>}
          <Icon name="pick" />
          <b data-n="" title={cost === null ? noneWord('cpl', all) : 'Per inquiry, SST included'}>{sen(cost)}</b>
        </button>
        <Gone days={gone} first={first} today={today} />
        <Cautions outlets={only(got.outlets, outlet)} days={days} today={today} noOrders={got.noOrders} />
      </div>
      <div className={`${f.sheet} ${s.outs}`}>{rows(onOpen)}</div>
      {opened ? (
        <div className={s.place}>
          <button type="button" className={f.round} aria-label="Back" onClick={onBack}><Icon name="left" /></button>
          {here ? <CoMark co={here.brand} /> : null}
          <h2>{here?.name ?? 'All outlets'}</h2>
        </div>
      ) : null}
    </>
  )
}

/** Each outlet with what an inquiry costs there, and what its ads may spend a day; a brand's mark stands once. */
function Outs({ outlets, ads, days, now, onPick }: { outlets: readonly Outlet[]; ads: AdsProps['ads']; days: Days; now: string; onPick: (id: string) => void }) {
  const row = (id: string, name: string, mine: readonly Outlet[], mark: ReactNode) => {
    const path = pathOf(mine, days)
    return (
      <button
        key={id}
        type="button"
        data-opt=""
        className={`${s.co}${now === id ? ` ${s.coOn}` : ''}${path.spend ? '' : ` ${s.idle}`}`}
        aria-pressed={now === id}
        title={path.spend ? `${name}\n${count(path.inq)} inquiries, ${rm(path.spend)} spent` : `${name}: nothing spent in these days`}
        onClick={() => onPick(id)}
      >
        <span className={s.mark}>{mark}</span>
        <span className={s.name}>{name}</span>
        <span className={s.cost}>{sen(FIGURES.cpl.of(path, 1))}</span>
        <span className={s.day}><Suspense fallback="…"><ADay ads={ads} outlet={id === ALL ? '' : id} /></Suspense></span>
        {id === ALL ? <span className={s.goal}>per inquiry</span> : null}
      </button>
    )
  }
  return (
    <>
      {row(ALL, 'All', outlets, <Icon name="all" />)}
      {outlets.map((o, i) => row(o.id, o.name, [o], i && outlets[i - 1].brand.code === o.brand.code ? null : <CoMark co={o.brand} />))}
    </>
  )
}
function ADay({ ads, outlet }: { ads: AdsProps['ads']; outlet: string }) {
  const { rm: day, why } = budgetADay(use(ads), outlet)
  return <span title={day === null ? why : 'What its ads may spend a day, SST included'}>{day === null ? '–' : `${rm(day)} a day`}</span>
}

// ── From ad to sale ──

interface Step {
  key: FigureKey
  name: string
  rate: FigureKey
  /** The rate's own name and unit, and how it reads under the step. */
  called: string
  unit: string
  says: (v: number, path: Path) => string
}
const STEPS: readonly Step[] = [
  { key: 'spend', name: 'Spent', rate: 'cost', called: 'Ad cost', unit: 'of sales', says: v => `${pct(v)} of sales` },
  { key: 'inq', name: 'Inquiries', rate: 'cpl', called: 'Cost per inquiry', unit: 'RM', says: v => `${rmSen(v)} each` },
  { key: 'visits', name: 'Visits', rate: 'vr', called: 'Visit rate', unit: '', says: (v, path) => `${count(path.ads)} from ads, ${pct(v)}` },
  { key: 'orders', name: 'Orders', rate: 'cv', called: 'Closing rate', unit: '', says: pct },
  { key: 'sales', name: 'Sales', rate: 'aov', called: 'Each order', unit: 'RM', says: v => `${rm(v)} each` },
]
const NONE: Partial<Record<FigureKey, string>> = {
  sales: 'The orders of these days are without their amounts', cost: 'No sales in these days', cpl: 'No inquiry from an ad in these days', vr: 'No visit from an ad, or no inquiry from one, in these days', cv: 'No order, or no visit, in these days',
  aov: 'No order with an amount in these days', pv: 'No visit in these days', cpa: 'No order in these days',
}
const noneWord = (key: FigureKey, path: Path) => unknownWord(key, path) ?? NONE[key]
const read = (key: FigureKey, path: Path) => FIGURES[key].of(path, 1)
const say = (key: FigureKey, v: number | null) => (v === null ? '–' : FIGURES[key].say(v))
const tip = (key: FigureKey, path: Path, v: number | null) => (v === null ? noneWord(key, path) : FIGURES[key].how?.(path, 1))
const changed = (m: Change | null) => (m ? `${m.down ? '↓' : '↑'} ${m.word}` : '–')
const moved = (key: FigureKey, now: Path, was: Path | null) => changed(movedOf(key, now, 1, was, 1))

function Look({ outlets: from, ads, outlet, days, today, first, onOpen }: Part & ReadOutlets & { ads: AdsProps['ads']; onOpen: (id: string) => void }) {
  const got = use(from)
  const [on, setOn] = useState<FigureKey>('inq')
  if (!got.ok) return <div className={f.sheet}><p className={p.ovNone}>{got.reason}</p></div>
  const mine = only(got.outlets, outlet)
  const now = pathOf(mine, days)
  const step = STEPS.find(x => x.key === on) ?? STEPS[1]
  const bars = barsOf(days, today, first)
  const each_ = bars.list.map(b => pathOf(mine, b))
  const small = (key: FigureKey) => (v: number) => (key === 'cpl' && v < 9.95 ? v.toFixed(1) : FIGURES[key].small(v))
  return (
    <>
      <div className={f.sheet}>
        <div className={s.flow} role="group" aria-label="From ad to sale">
          {STEPS.map(x => {
            const [v, r] = [read(x.key, now), read(x.rate, now)]
            const lacks = (key: FigureKey, of: number | null) => (of !== null && notWhole(key, now) ? lessOf(key, mine, days, today) : '')
            const less = lacks(x.key, v)
            /** The amount is all there, its rate is not. */
            const part = less ? '' : lacks(x.rate, r)
            return (
              <button key={x.key} type="button" className={`${s.part}${on === x.key ? ` ${s.partOn}` : ''}`} aria-pressed={on === x.key} title={[tip(x.rate, now, r), part].filter(Boolean).join('\n')} onClick={() => setOn(x.key)}>
                <span className={s.label}>{x.name}</span>
                <b>{say(x.key, v)}</b>
                <span className={`${s.rate}${less || part ? ` ${s.less}` : ''}`}>{less || (r === null ? '–' : [x.says(r, now), part].filter(Boolean).join(', '))}</span>
              </button>
            )
          })}
        </div>
        <div className={s.weekly}>
          <Chart name={`${step.name} a ${bars.unit}`} unit={step.key === 'spend' || step.key === 'sales' ? 'RM' : ''} bars={bars} values={each_.map(x => read(step.key, x))} show={small(step.key)} says={v => say(step.key, v)} />
          <Chart name={step.called} unit={step.unit} bars={bars} whole values={each_.map(x => read(step.rate, x))} show={small(step.rate)} says={v => say(step.rate, v)} />
        </div>
      </div>
      {got.outlets.some(o => o.id === outlet) ? <Duo mine={mine} ads={ads} outlet={outlet} days={days} today={today} first={first} /> : <Sides outlets={got.outlets} days={days} today={today} onOpen={onOpen} />}
    </>
  )
}

function Chart({ name, unit, bars, whole, values, show, says }: { name: string; unit: string; bars: Bars; /** A rate stands whole while its week still runs. */ whole?: boolean; values: readonly (number | null)[]; show: (v: number) => string; says: (v: number | null) => string }) {
  const most = Math.max(...values.map(v => v ?? 0), 0)
  const n = { '--n': bars.list.length } as CSSProperties
  return (
    <div className={`${s.chart}${bars.thin ? ` ${s.thin}` : ''}`} role="img" aria-label={`${name}: ${bars.list.map((b, i) => `${b.name} ${says(values[i])}`).join(', ')}`}>
      <h3>{name}{unit ? <small>{unit}</small> : null}</h3>
      <div className={s.plot} style={n}>
        {bars.list.map((b, i) => {
          const v = values[i]
          return (
            <span key={b.from} className={s.bar} title={`${b.name}\n${says(v)}`}>
              <i className={!v ? s.nil : b.open && !whole ? s.open : undefined} style={{ height: `calc(var(--plot) * ${(most ? (v ?? 0) / most : 0).toFixed(3)})` }}>{bars.thin && (!v || v !== most) ? null : <b>{v === null ? '–' : show(v)}</b>}</i>
            </span>
          )
        })}
      </div>
      <div className={s.axis} style={n}>{bars.list.map(b => <span key={b.from}>{b.word}</span>)}</div>
    </div>
  )
}

/** One outlet: what each step costs, held against the days before; and where the money went. */
const RUNGS: readonly [FigureKey, string][] = [['cpl', 'Per inquiry'], ['pv', 'Per visit'], ['cpa', 'Per order'], ['cost', 'Of sales']]
function Duo({ mine, ads, outlet, days, today, first }: Part & { mine: readonly Outlet[]; ads: AdsProps['ads'] }) {
  const before = daysBefore(days, first)
  const [now, was] = [pathOf(mine, days), before && pathOf(mine, before)]
  const rungs = RUNGS.map(([key, name]) => ({ key, name, v: read(key, now), old: was && !notWhole(key, now) && !notWhole(key, was) ? read(key, was) : null }))
  const held = rungs.some(x => x.v !== null && x.old)
  return (
    <div className={s.duo}>
      <section className={`${f.sheet} ${s.box}`} aria-label="Cost">
        <h3>Cost</h3>
        <div className={s.ladder}>
          {held && before ? <span className={s.aim}>{sayDays(before, today)}</span> : null}
          {rungs.map(x => (
            <p key={x.key} className={`${s.rung}${x.v === null ? ` ${s.blank}` : ''}`} title={[tip(x.key, now, x.v), before && x.old ? `${sayDays(before, today)}: ${say(x.key, x.old)}` : ''].filter(Boolean).join('\n')}>
              <span>{x.name}</span><i><i style={{ width: `${x.v && x.old ? Math.min(100, (x.v / x.old) * 40).toFixed(1) : 0}%` }} /></i><b>{say(x.key, x.v)}</b><small>{moved(x.key, now, was)}</small>
            </p>
          ))}
        </div>
      </section>
      <section className={`${f.sheet} ${s.box}`} aria-label="Where the money goes">
        <Suspense fallback={<Wait tall={196} />}><Split ads={ads} outlet={outlet} days={days} /></Suspense>
      </section>
    </div>
  )
}
const SPLITS = { sort: 'By type', kind: 'By format' } as const
function Split({ ads, outlet, days }: { ads: AdsProps['ads']; outlet: string; days: Days }) {
  const feed = use(ads)
  const { choose } = useDrop()
  const [by, setBy] = useState<keyof typeof SPLITS>('sort')
  const rows = splitOf(feed, outlet, days, by)
  const [money, got] = rows.reduce(([m, g], x) => [m + x.rm, g + x.got], [0, 0])
  const pick = (e: MouseEvent<HTMLElement>) => choose(e, { label: 'Split by', end: true, now: by, items: Object.entries(SPLITS).map(([v, name]) => ({ v, name })), pick: v => setBy(v as keyof typeof SPLITS) })
  return (
    <>
      <h3>Where the money goes<button type="button" className={`${f.choice} ${s.by}`} title="Split by" aria-haspopup="listbox" onClick={pick}><span>{SPLITS[by]}</span><Icon name="pick" /></button></h3>
      {rows.length ? (
        <div className={s.split}>
          <p className={s.splitHead}><span /><i /><span>Money</span><span>Inquiries</span><span>Each</span></p>
          {rows.map(x => (
            <p key={x.name} title={`${x.name}: ${rm(x.rm * (1 + feed.sst))}, ${count(x.got)} inquiries`}>
              <span>{x.name}</span><i><i style={{ width: `${Math.max(1.5, (x.rm / rows[0].rm) * 100).toFixed(1)}%` }} /></i>
              <span>{Math.round((x.rm / money) * 100)}%</span><span>{got ? `${Math.round((x.got / got) * 100)}%` : '–'}</span><b>{x.got ? rmSen((x.rm * (1 + feed.sst)) / x.got) : '–'}</b>
            </p>
          ))}
        </div>
      ) : <p className={p.ovNone} title={feed.refused.join('\n') || undefined}>{feed.refused.length ? 'Meta gave no ads' : 'Nothing spent on inquiries in these days'}</p>}
    </>
  )
}

const HEADS: readonly [string, FigureKey][] = [['Per inquiry', 'cpl'], ['Per visit', 'pv'], ['Per order', 'cpa'], ['Of sales', 'cost'], ['Sales', 'sales']]
function Sides({ outlets, days, today, onOpen }: { outlets: readonly Outlet[]; days: Days; today: string; onOpen: (id: string) => void }) {
  const rows = outletRows(outlets, days).sort((a, b) => b.path.spend - a.path.spend)
  if (!rows.length) return null
  const most = Math.max(1, rows[0].path.spend)
  return (
    <div className={`${f.sheet} ${s.sheetTable}`}>
      <table className={`${s.tab} ${s.sides}`}>
        <thead><tr><th scope="col">Outlet</th><th scope="col">Spent</th>{HEADS.map(([name]) => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>
          {rows.map(({ outlet: o, path }) => {
            /** Some of it did not come: in amber, and which days when pointed at. */
            const less = (key: FigureKey) => (read(key, path) !== null && notWhole(key, path) ? lessOf(key, [o], days, today) : '')
            return (
            <tr key={o.id} onClick={() => onOpen(o.id)}>
              <td><button type="button"><span className={s.sideLogo}><CoMark co={o.brand} /></span><span>{o.name}</span></button></td>
              <td title={less('spend') || tip('spend', path, read('spend', path))}><span className={s.money}><i style={{ width: `${path.spend ? Math.max(1.5, (path.spend / most) * 100).toFixed(1) : 0}%` }} /><span className={less('spend') ? s.less : undefined}>{say('spend', read('spend', path))}</span></span></td>
              {HEADS.map(([name, key]) => { const v = read(key, path); return <td key={name} title={[tip(key, path, v), less(key)].filter(Boolean).join('\n') || undefined}>{less(key) ? <span className={s.less}>{say(key, v)}</span> : say(key, v)}</td> })}
            </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Every number of what is open, beside the days before. */
function Lines({ outlets: from, outlet, days, today, first }: Part & ReadOutlets) {
  const got = use(from)
  if (!got.ok) return null
  const mine = only(got.outlets, outlet)
  const before = daysBefore(days, first)
  const [now, was] = [pathOf(mine, days), before && pathOf(mine, before)]
  const rows: [string, FigureKey][] = [...STEPS.flatMap((x, i): [string, FigureKey][] => [[x.name, x.key], ...(i ? [[x.called, x.rate] as [string, FigureKey]] : [])]), [STEPS[0].called, STEPS[0].rate]]
  return (
    <div className={`${f.sheet} ${s.sheetTable}`}>
      <table className={`${s.tab} ${s.lines}`}>
        <thead><tr><th scope="col"><span className="sr-only">Figure</span></th><th scope="col">{sayDays(days, today)}</th><th scope="col">{before ? sayDays(before, today) : 'Before'}</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {rows.map(([name, key]) => {
            const [v, old] = [read(key, now), was && read(key, was)]
            return <tr key={name}><th scope="row">{name}</th><td title={tip(key, now, v)}>{say(key, v)}</td><td title={before ? undefined : `Nothing is read from before ${sayDay(first, today)}`}>{say(key, old)}</td><td>{moved(key, now, was)}</td></tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── The ads ──

/** As many cards as one line holds: five at first, then as wide as it is. */
function useRoom(box: RefObject<HTMLElement | null>, on: boolean): number {
  const [room, setRoom] = useState(5)
  useEffect(() => {
    const el = box.current
    if (!on || !el || typeof ResizeObserver === 'undefined') return
    const look = () => setRoom(el.offsetWidth <= 616 ? 4 : Math.max(2, Math.floor((el.offsetWidth + 12) / 208)))
    const o = new ResizeObserver(look)
    o.observe(el)
    return () => o.disconnect()
  }, [box, on])
  return room
}
const NARROW = '(max-width: 700px)'

interface TableState {
  level: Level
  onLevel: (l: Level) => void
  picks: Picks
  onPicks: (x: Picks) => void
  sift: Sift
  onSift: (x: Sift) => void
  cols: readonly ColKey[]
  onCols: (l: readonly ColKey[]) => void
  onClear: () => void
}
function OnScreen({ ads, outlet: asked, days, today, first, view, onView, q, search, ask, table }: Part & { ads: AdsProps['ads']; view: View; onView: (v: View, step?: boolean) => void; q: string; search: ReactNode; ask: string; table: TableState }) {
  const feed = use(ads)
  const { choose, by } = useDrop()
  const outlet = feed.outlets[asked] ? asked : ''
  const [sort, setSort] = useState<CardSort>('spent')
  const [sheet, setSheet] = useState<FeedAd | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const room = useRoom(box, view === 'look')
  const rows = useMemo(() => cardRows(feed, { outlet, days, today, q: view === 'cards' ? q : '', sort: view === 'cards' ? sort : 'spent' }), [feed, outlet, days, today, q, sort, view])
  const over = days.to < today
  const here = feed.ads.filter(a => a.as === 'lead' && (!outlet || a.outlet === outlet))
  const live = here.filter(a => a.on).length
  const known = here.some(a => a.on !== null)
  const why = feed.refused.join('\n')
  const outs = outlet ? [outlet] : Object.keys(feed.outlets)
  const word = adsWord(feed, days, outs, today)
  const dark = notCounted(feed, outs)
  const open = (e: MouseEvent<HTMLElement>, ad: FeedAd) => {
    if (window.matchMedia?.(NARROW).matches) return setSheet(ad)
    choose(e, { label: ad.name, look: s.pop, middle: true, body: () => <OneAd feed={feed} ad={ad} days={days} today={today} /> })
  }
  // The ad an address asks for opens once, beside its card; one with no card here is looked for among the cards, else alone.
  const wanted = useRef(ask)
  useEffect(() => {
    if (!wanted.current) return
    const id = wanted.current
    const ad = feed.ads.find(a => a.id === id)
    const card = document.getElementById(`ad-${id}`)
    if (ad && !card && view === 'look') return onView('cards')
    wanted.current = ''
    goTo({ ad: '' })
    if (!ad) return
    if (!card) return setSheet(ad)
    card.scrollIntoView?.({ block: 'center' })
    card.click()
  }, [feed, view, onView])
  const none = !feed.ads.length
  const lost = adsLost(feed, days, outs)
  if (view === 'list' && !none) return <AdsTable feed={feed} outlet={outlet} days={days} before={daysBefore(days, first)} today={today} q={q} onOpen={open} {...table} why={why} word={word} />
  const shown = view === 'look' ? rows.slice(0, room) : rows
  const goals = new Set(rows.map(r => r.ad.goal))
  const unit = goals.size === 1 ? [...goals][0] : null
  const [money, got] = rows.reduce(([m, n], r) => [m + r.rm, n + r.got], [0, 0])
  const total = over || !known ? `${count(rows.length)} ${rows.length === 1 ? 'ad' : 'ads'}`
    : (view === 'look' ? `${count(live)} ${live === 1 ? 'ad' : 'ads'} running` : q ? `${count(rows.length)} of ${count(live)}` : `${count(rows.length)} running`) + (dark ? `, without ${dark}` : '')
  return (
    <>
      <div className={s.head}>
        <span className={s.count}>{none || lost ? '' : total}</span>
        {view === 'cards' && q && rows.length ? <p className={s.sums}><span><b>{got ? rmSen(money / got) : '–'}</b> per {unit ?? 'inquiry'}</span><span><b>{count(got)}</b> {unit ? gotWord(unit, got) : 'inquiries'}</span><span><b>{rm(money)}</b> spent</span></p> : null}
        <NotAll refused={feed.refused} word={word} />
        {view === 'look' && rows.length ? <button type="button" className={`${f.choice} ${s.sort}`} onClick={() => onView('cards', true)}><span>See all</span><Icon name="right" /></button> : null}
        {view === 'cards' && rows.length ? (
          <button type="button" className={`${f.choice} ${s.sort}`} title="Order" aria-haspopup="listbox" onClick={e => choose(e, { label: 'Order', end: true, now: sort, items: Object.entries(CARD_SORTS).map(([v, name]) => ({ v, name })), pick: v => setSort(v as CardSort) })}>
            <span>{CARD_SORTS[sort]}</span><Icon name="pick" />
          </button>
        ) : null}
      </div>
      {view === 'cards' ? search : null}
      <div ref={box} className={`${s.cards}${view === 'look' ? ` ${s.top}` : ''}`}>
        {shown.map(r => <Card key={r.ad.id} row={r} feed={feed} where={!outlet} on={by?.id === `ad-${r.ad.id}` || sheet === r.ad} onOpen={open} />)}
      </div>
      {rows.length ? null : <p className={f.none} title={why || undefined}>{lost || (none && why) ? 'Meta gave no ads' : q ? 'No ads' : over ? 'No ads in these days' : 'No ads running'}</p>}
      {sheet ? <MvWindow label={sheet.name} look={s.sheet} onClose={() => setSheet(null)}><OneAd feed={feed} ad={sheet} days={days} today={today} onClose={() => setSheet(null)} /></MvWindow> : null}
    </>
  )
}

/** One that stands still, in a word: over, or off — by itself, its ad set or its campaign. */
const stood = (feed: AdsFeed, ad: FeedAd) => (adState(feed, ad) === 'Completed' ? 'Completed' : 'Off')
function Card({ row: { ad, rm: spent, got, each: cost }, feed, where, on, onOpen }: { row: CardRow; feed: AdsFeed; where: boolean; on: boolean; onOpen: (e: MouseEvent<HTMLElement>, ad: FeedAd) => void }) {
  const at = feed.outlets[ad.outlet]
  const off = ad.on === false
  return (
    <button type="button" id={`ad-${ad.id}`} className={`${s.card}${off ? ` ${s.off}` : ''}`} aria-haspopup="dialog" aria-expanded={on} onClick={e => onOpen(e, ad)}>
      <AdPic ad={ad} />
      {off ? <b className={s.offMark}>{stood(feed, ad)}</b> : null}
      <span className={s.title} title={ad.name}>{adName(ad.name).says}</span>
      <span className={s.line}>
        <b title="Without SST">{sen(cost)}</b><small>per {ad.goal}</small>
        {where && at ? <span className={s.where} title={at.name}><CoMark co={at.brand} />{shortPlace(at)}</span> : null}
      </span>
      <span className={`${s.line} ${s.pair}`}><span>{count(got)} {gotWord(ad.goal, got)}</span><span>{rm(spent)}</span></span>
    </button>
  )
}

/** One ad: what it is and may spend, and what an inquiry cost week by week; a finger along the bars reads one week. */
function OneAd({ feed, ad, days, today, onClose }: { feed: AdsFeed; ad: FeedAd; days: Days; today: string; onClose?: () => void }) {
  const [week, setWeek] = useState(-1)
  const bars = useRef<HTMLDivElement>(null)
  const { sort, says } = adName(ad.name)
  const at = feed.outlets[ad.outlet]
  const weeks = weeksTo(days.to, feed.to, feed.from).map(d => ({ d, ...adSum(feed, [ad], d) }))
  const now = weeks[week] ?? adSum(feed, [ad], days)
  const cost = each(now)
  const most = Math.max(0, ...weeks.map(w => each(w) ?? 0))
  const [set, camp] = [feed.sets[ad.set], feed.camps[ad.camp]]
  const budget = set?.budget ?? camp?.budget ?? null
  const share = feed.ads.filter(a => a.on && (set?.budget == null ? a.camp === ad.camp : a.set === ad.set)).length
  const scrub = (x: number) => {
    const b = bars.current?.getBoundingClientRect()
    if (!b?.width) return
    const i = Math.max(0, Math.min(weeks.length - 1, Math.floor(((x - b.left) / b.width) * weeks.length)))
    setWeek(weeks[i].rm ? i : -1)
  }
  const name = (w: { d: Days }) => sayDays(w.d, today)
  return (
    <div className={s.body}>
      <AdPic ad={ad} />
      <div className={s.side}>
        {at ? <span className={s.where}><CoMark co={at.brand} />{at.name}</span> : null}
        {ad.url ? <a className={`${f.round} ${s.toPost}`} href={ad.url} target="_blank" rel="noopener noreferrer" title="Open the post" aria-label="Open the post"><Icon name="open" /></a> : null}
        {onClose ? <button type="button" className={`${f.round} ${s.shut}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button> : null}
        <h2>{says}</h2>
        <p className={s.facts}>{[sort, ad.kind && AD_KINDS[ad.kind], ad.since && `since ${sayDay(ad.since, today)}`].filter(Boolean).join(' · ')}</p>
        <div className={s.set}>
          <div className={s.row}><span>Delivery</span><b className={`${s.live}${ad.on ? ` ${s.liveOn}` : ''}`}>{ad.on === null ? 'Not known' : ad.on ? 'Running' : stood(feed, ad)}</b></div>
          <div className={s.row} title={set?.budget == null && camp?.budget != null ? 'The campaign’s, without SST' : 'Without SST'}><span>Daily budget{budget !== null && share > 1 ? <small title="These ads share one budget">{share} ads</small> : null}</span><b>{budget === null ? '–' : rm(budget)}</b></div>
        </div>
      </div>
      <div className={s.days}>
        <div className={s.figs}><span><b>{sen(cost)}</b>per {ad.goal}</span><span><b>{count(now.got)}</b>{gotWord(ad.goal, now.got)}</span><span><b>{rm(now.rm)}</b>spent</span></div>
        <div
          ref={bars}
          className={s.weeks}
          role="img"
          aria-label={`Cost per ${ad.goal} by week: ${weeks.map(w => { const v = each(w); return `${name(w)} ${v === null ? (w.rm ? `no ${gotWord(ad.goal, 0)}` : gapsIn(feed.gaps, w.d).some(g => g.of === ad.account) ? 'not read' : 'not running') : rmSen(v)}` }).join(', ')}`}
          onPointerMove={e => scrub(e.clientX)}
          onPointerDown={e => scrub(e.clientX)}
          onPointerLeave={() => setWeek(-1)}
        >
          {weeks.map((w, i) => {
            const v = each(w)
            return <i key={w.d.from} className={[v === null ? (w.rm ? s.none : s.rest) : '', week >= 0 && week !== i ? s.dim : ''].filter(Boolean).join(' ') || undefined} style={{ height: `${v === null ? (w.rm ? 100 : 0) : ((v / most) * 100).toFixed(1)}%` }} />
          })}
        </div>
        <div className={s.span}>
          {week >= 0 ? <b style={{ left: `${Math.max(12, Math.min(88, ((week + 0.5) / weeks.length) * 100)).toFixed(1)}%` }}>{name(weeks[week])}</b> : <><span>{sayDay(weeks[0].d.from, today)}</span><span>{sayDay(weeks[weeks.length - 1].d.to, today)}</span></>}
        </div>
      </div>
    </div>
  )
}
