'use client'

import { useMemo, useRef, useState, type CSSProperties, type MouseEvent, type UIEvent } from 'react'
import { AD_KINDS, adName, adsLost, COUNTS_AS, type AdKind, type AdsFeed, type CountsAs, type FeedAd } from '@/lib/marketing/ads-feed'
import {
  BRINGS, COLS, deltaOf, figsOf, LEVELS, LEVEL_WORDS, NO_PICKS, piecesOf, sortRows, tableRows, totalOf, USUAL_COLS, USUAL_SIFT, NO_SIFT,
  type Brings, type Col, type ColKey, type Cut, type FigKey, type Figs, type Level, type Picks, type Sift, type SortKey, type TableRow,
} from '@/lib/marketing/ads-table'
import { alike, gapsIn, listed, without } from '@/lib/marketing/gaps'
import { count, rmSen } from '@/lib/marketing/outlets'
import { sayDays, type Days } from '@/lib/marketing/range'
import { useDrop } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import { rove } from '../frame/Layer'
import f from '../frame/frame.module.css'
import AdPic from './AdPic'
import { NotAll } from './parts'
import s from './ads.module.css'

// Performance › Ads, the table (Marketing View v2, note 13), as Lead Gen OS and Meta's own Ads Manager have it: campaigns, ad
// sets, ads. A name opens what is inside it, a tick narrows the levels under it; the filters stand as words in the page's
// search field; a breakdown cuts the days, Compare holds every figure against the days before. The totals stay at its foot.

const ICONS: Record<Level, IconName> = { camp: 'lib', set: 'cards', ad: 'deck' }
const CUTS: Record<Cut, string> = { none: 'None', day: 'Day', week: 'Week', month: 'Month' }
const ON: Record<Sift['on'], string> = { now: 'Active now', ran: 'Active in dates', off: 'Off now', all: 'All' }
const FIRST = 100

/** The filters that are on, a word each, and what takes it off. */
export function siftWords(x: Sift, days: string): { name: string; off: Partial<Sift> }[] {
  return [
    ...(x.on === 'all' ? [] : [{ name: x.on === 'ran' ? `Active in ${days}` : ON[x.on], off: { on: 'all' } as Partial<Sift> }]),
    ...(x.as === 'all' ? [] : [{ name: COUNTS_AS[x.as], off: { as: 'all' } as Partial<Sift> }]),
    ...x.kinds.map(k => ({ name: AD_KINDS[k], off: { kinds: x.kinds.filter(v => v !== k) } })),
    ...x.sorts.map(k => ({ name: k, off: { sorts: x.sorts.filter(v => v !== k) } })),
    ...x.accounts.map((k, i) => ({ name: x.accounts.length > 1 ? `Account ${i + 1}` : 'One account', off: { accounts: x.accounts.filter(v => v !== k) } })),
    ...(x.each ? [{ name: `From RM ${x.each}`, off: { each: '' } }] : []),
    ...(x.days ? [{ name: `${x.days}+ days`, off: { days: '' } }] : []),
  ]
}

const some = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? '' : 's'}`
const said = (key: FigKey, v: number | null) => (v === null ? '–' : key === 'ctr' ? `${(v * 100).toFixed(2)}%` : key === 'rm' || key === 'each' || key === 'cpc' || key === 'cpm' ? rmSen(v) : count(v))
const NOTES: Partial<Record<FigKey, string>> = { rm: 'Total spent', shown: 'Total', clicks: 'Total', cpc: 'Per click', cpm: 'Per 1,000 shown', plays: 'Total' }

export interface AdsTableProps {
  feed: AdsFeed
  outlet: string
  days: Days
  before: Days | null
  today: string
  q: string
  /** What Meta did not give: why, in its own words; and whose is missing, in few. */
  why: string
  word: string | null
  level: Level
  onLevel: (l: Level) => void
  picks: Picks
  onPicks: (p: Picks) => void
  sift: Sift
  onSift: (s: Sift) => void
  cols: readonly ColKey[]
  onCols: (l: readonly ColKey[]) => void
  /** Takes every filter, tick and word away. */
  onClear: () => void
  onOpen: (e: MouseEvent<HTMLElement>, ad: FeedAd) => void
}

export default function AdsTable({ feed, outlet, days, before, today, q, why, word, level, onLevel, picks, onPicks, sift, onSift, cols: chosen, onCols, onClear, onOpen }: AdsTableProps) {
  const { choose, by: opener } = useDrop()
  const [by, setBy] = useState<{ key: SortKey; down: boolean }>({ key: 'rm', down: true })
  const [cut, setCut] = useState<Cut>('none')
  const [side, setSide] = useState(false)
  const [sums, setSums] = useState(true)
  const [more, setMore] = useState(false)
  const last = useRef('')
  const grid = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => sortRows(tableRows(feed, { level, outlet, days, before, picks, sift, q }), by.key, by.down), [feed, level, outlet, days, before, picks, sift, q, by])
  const total = useMemo(() => totalOf(feed, rows, days, before), [feed, rows, days, before])
  const pieces = piecesOf(days, cut, today)
  const cols = COLS.filter(c => chosen.includes(c.key) && (c.key !== 'as' || level === 'camp'))
  const versus = side && !!before
  const words = LEVEL_WORDS[level]
  const ids = rows.map(r => r.id)
  const ticked = picks[level]
  const all = ids.length > 0 && ids.every(id => ticked.includes(id))
  const filters = siftWords(sift, '').length
  /** The days that did not come of the accounts the rows are of. Held against the days before only what is made of the same. */
  const gaps = feed.gaps.filter(g => (!outlet || g.outlet === outlet) && (!sift.accounts.length || sift.accounts.includes(g.of)))
  const gone = gapsIn(gaps, days)
  const same = (account?: string) => !before || alike(account ? gaps.filter(g => g.of === account) : gaps, days, before)

  /** Ticked otherwise, what stands under it is chosen afresh. */
  const tick = (what: readonly string[], on: boolean) => {
    const l = on ? [...new Set([...ticked, ...what])] : ticked.filter(id => !what.includes(id))
    onPicks({ ...picks, ...(level === 'camp' ? { set: [], ad: [] } : level === 'set' ? { ad: [] } : {}), [level]: l })
  }
  const press = (e: MouseEvent, id: string) => {
    const [a, b] = [e.shiftKey ? ids.indexOf(last.current) : -1, ids.indexOf(id)]
    tick(a < 0 ? [id] : ids.slice(Math.min(a, b), Math.max(a, b) + 1), !ticked.includes(id))
    last.current = id
  }
  const into = (e: MouseEvent<HTMLElement>, r: TableRow) => {
    if (level === 'ad') return onOpen(e, r.ads[0])
    onPicks(level === 'camp' ? { ...NO_PICKS, camp: [r.id] } : { ...picks, set: [r.id], ad: [] })
    onLevel(level === 'camp' ? 'set' : 'ad')
    setMore(false)
  }
  const rank = (key: SortKey) => setBy(o => ({ key, down: o.key === key ? !o.down : key !== 'name' }))
  /** Header, rows and totals slide sideways as one. */
  const slide = (e: UIEvent<HTMLDivElement>) => {
    const from = e.currentTarget
    for (const el of grid.current?.querySelectorAll<HTMLElement>('[data-slide]') ?? []) if (el !== from && Math.abs(el.scrollLeft - from.scrollLeft) > 0.5) el.scrollLeft = from.scrollLeft
    grid.current?.toggleAttribute('data-slid', from.scrollLeft > 1)
  }
  const wide = (c: Col) => (c.fig && versus ? 3 : 1) * c.wide
  const least: CSSProperties = { minWidth: 338 + cols.reduce((t, c) => t + wide(c), 0) }
  const widths = <colgroup><col style={{ width: 40 }} /><col style={{ width: 82 }} /><col />{cols.flatMap(c => Array.from({ length: c.fig && versus ? 3 : 1 }, (_, i) => <col key={c.key + i} style={{ width: c.wide }} />))}</colgroup>
  const fig = (key: FigKey, now: Figs, was: Figs | null, note: string, account?: string) => {
    const first = <td key={key}><span>{said(key, now[key])}</span>{note ? <small>{note}</small> : null}</td>
    if (!versus) return [first]
    const d = deltaOf(key, now[key], was && same(account) ? was[key] : null)
    return [first, <td key={`${key}-was`} className={s.was}><span>{said(key, was ? was[key] : null)}</span></td>, <td key={`${key}-by`} className={d.good === null ? undefined : d.good ? s.good : s.bad}><span>{d.text}</span></td>]
  }
  const cell = (r: TableRow, c: Col) => {
    if (c.key === 'as') return [<td key="as" className={s.tdL}><span className={s.kind} data-as={r.as}>{COUNTS_AS[r.as]}</span></td>]
    if (c.key === 'account') return [<td key="account" className={`${s.tdL} ${s.was}`} title={r.account}><span>{r.account}</span></td>]
    if (c.key === 'budget') return [<td key="budget"><span>{r.budget.rm === null ? '–' : rmSen(r.budget.rm)}</span>{r.budget.word ? <small>{r.budget.word}</small> : null}</td>]
    if (c.key === 'days') return [<td key="days"><span>{r.days ? count(r.days) : '–'}</span></td>]
    return fig(c.key, r.now, r.was, c.key === 'got' && r.now.got !== null ? BRINGS[r.brings].many : '', r.ads[0].account)
  }
  const head = (key: SortKey, name: string, look: string, c?: Col) => {
    const on = by.key === key
    const three = !!c?.fig && versus
    return (
      <th key={key} scope="col" colSpan={three ? 3 : 1} className={`${look}${three ? ` ${s.thSide}` : ''}`} title={c?.how} aria-sort={on ? (by.down ? 'descending' : 'ascending') : 'none'}>
        <button type="button" className={`${s.sorter}${on ? ` ${s.sorterOn}` : ''}`} onClick={() => rank(key)}>{name}<Icon name={on ? (by.down ? 'down' : 'up') : key === 'name' ? 'up' : 'down'} /></button>
        {three && before ? <span className={s.periods}><span>{sayDays(days, today)}</span><span>{sayDays(before, today)}</span><span>Change</span></span> : null}
      </th>
    )
  }
  const tabName = (l: Level) => {
    const from = l === 'ad' && picks.set.length ? 'set' : l !== 'camp' && picks.camp.length ? 'camp' : null
    return LEVEL_WORDS[l].name + (from ? ` for ${some(picks[from].length, LEVEL_WORDS[from].one)}` : '')
  }
  const footNote = (key: FigKey, brings: Brings) => (total.now[key] === null ? '' : key === 'got' ? BRINGS[brings].many : key === 'each' ? BRINGS[brings].each : NOTES[key] ?? '')
  return (
    <>
      <div className={s.tabs}>
        <div className={s.levels} role="tablist" aria-label="Level">
          <i style={{ transform: `translateX(${LEVELS.indexOf(level) * 100}%)` }} aria-hidden="true" />
          {LEVELS.map(l => (
            <span key={l} className={`${s.level}${l === level ? ` ${s.levelOn}` : ''}`}>
              <button type="button" role="tab" aria-selected={l === level} title={tabName(l)} onClick={() => { onLevel(l); setMore(false) }}><Icon name={ICONS[l]} /><span>{tabName(l)}</span></button>
              {picks[l].length ? <button type="button" className={s.ticked} title="Clear selection" aria-label={`Clear selection, ${some(picks[l].length, LEVEL_WORDS[l].one)}`} onClick={() => onPicks(l === 'camp' ? NO_PICKS : l === 'set' ? { ...picks, set: [], ad: [] } : { ...picks, ad: [] })}>{picks[l].length}<Icon name="x" /></button> : null}
            </span>
          ))}
        </div>
        <NotAll refused={why ? [why] : []} word={word} />
      </div>
      <div className={`${f.sheet} ${s.grid}`} ref={grid}>
        <div className={s.gBar}>
          <span className={s.howMany}>{some(rows.length, words.one)}</span>
          <button type="button" className={`${f.choice} ${s.tool}`} aria-haspopup="listbox" onClick={e => choose(e, { label: 'Breakdown', now: cut, items: Object.entries(CUTS).map(([v, name]) => ({ v, name })), pick: v => setCut(v as Cut) })}><Icon name="rows" /><span>Breakdown{cut === 'none' ? '' : `: ${CUTS[cut]}`}</span><Icon name="pick" /></button>
          <button type="button" className={`${f.choice} ${s.tool}${versus ? ` ${s.toolOn}` : ''}`} aria-pressed={versus} disabled={!before} title={before ? `${sayDays(days, today)} and ${sayDays(before, today)}` : 'Nothing is read from before these days'} onClick={() => setSide(!side)}><Icon name="swap" /><span>Compare</span></button>
          <button type="button" className={`${f.choice} ${s.tool}`} aria-haspopup="dialog" onClick={e => choose(e, { label: 'Columns', end: true, look: `${s.win} ${s.winCols}`, body: () => <Columns cols={chosen} sums={sums} onCols={onCols} onSums={setSums} /> })}><Icon name="cols" /><span>Columns</span><Icon name="pick" /></button>
          <button type="button" className={`${f.choice} ${s.tool}`} aria-haspopup="dialog" aria-label={filters ? `Filters, ${filters} on` : 'Filters'} onClick={e => choose(e, { label: 'Filters', end: true, look: `${s.win} ${s.winSift}`, body: () => <Filters feed={feed} outlet={outlet} sift={sift} onSift={onSift} /> })}><Icon name="sift" /><span>Filters</span><b className={`${s.num}${filters ? '' : ` ${s.numNone}`}`} aria-hidden="true">{filters}</b></button>
        </div>
        <div className={s.gHead} data-slide="" onScroll={slide}>
          <table className={s.table} style={least}>
            {widths}
            <thead>
              <tr>
                <th scope="col" className={`${s.fz} ${s.fz1}`}><button type="button" role="checkbox" className={s.tick} aria-checked={all ? 'true' : ids.some(id => ticked.includes(id)) ? 'mixed' : 'false'} aria-label="Select all rows" onClick={() => tick(ids, !all)} /></th>
                {head('state', 'Delivery', `${s.thL} ${s.fz} ${s.fz2}`)}
                {head('name', words.one[0].toUpperCase() + words.one.slice(1), `${s.thL} ${s.fz} ${s.fz3}`)}
                {cols.map(c => (c.key === 'as' || c.key === 'account' ? <th key={c.key} scope="col" className={s.thL} title={c.how}>{c.name}</th> : head(c.key, c.name, s.thR, c)))}
              </tr>
            </thead>
          </table>
        </div>
        <div className={s.gBody} data-slide="" onScroll={slide}>
          <table className={s.table} style={least}>
            {widths}
            <tbody>
              {rows.slice(0, more ? undefined : FIRST).map((r, i) => {
                const on = ticked.includes(r.id)
                return [
                  <tr key={r.id} className={`${!pieces.length && !(i % 2) ? s.odd : ''}${on || opener?.id === `row-${r.id}` ? ` ${s.rowOn}` : ''}`}>
                    <td className={`${s.fz} ${s.fz1}`}><button type="button" role="checkbox" className={s.tick} aria-checked={on} aria-label={`Select ${r.name}`} onClick={e => press(e, r.id)} /></td>
                    <td className={`${s.fz} ${s.fz2}`}><small className={`${s.state}${r.on ? ` ${s.stateOn}` : ''}`} title={r.on === null ? 'Meta did not say whether it runs' : undefined}>{r.state}</small></td>
                    <td className={`${s.fz} ${s.fz3}`}>
                      <div className={level === 'ad' ? s.whoPic : undefined}>
                        {level === 'ad' ? <AdPic ad={r.ads[0]} /> : null}
                        <div><button type="button" id={`row-${r.id}`} className={s.go} title={r.name} aria-haspopup={level === 'ad' ? 'dialog' : undefined} onClick={e => into(e, r)}>{r.name}</button><small title={r.note}>{r.note}{gone.some(g => g.of === r.ads[0].account) ? <span className={s.less}>{r.note ? ' · ' : ''}{without('', gone.filter(g => g.of === r.ads[0].account), days, today)}</span> : null}</small></div>
                      </div>
                    </td>
                    {cols.flatMap(c => cell(r, c))}
                  </tr>,
                  ...pieces.map(x => (
                    <tr key={`${r.id} ${x.days.from}`} className={s.piece}>
                      <td className={`${s.fz} ${s.fz1}`} /><td className={`${s.fz} ${s.fz2}`} /><td className={`${s.fz} ${s.fz3}`}><span className={s.pieceName}>{x.name}</span></td>
                      {cols.flatMap(c => {
                        if (!c.fig) return [<td key={c.key} />]
                        const now = figsOf(feed, r.ads, x.days)
                        return [<td key={c.key}><span>{said(c.key as FigKey, now[c.key as FigKey])}</span></td>, ...(versus ? [<td key={`${c.key}-was`} />, <td key={`${c.key}-by`} />] : [])]
                      })}
                    </tr>
                  )),
                ]
              })}
            </tbody>
          </table>
          {rows.length ? null : adsLost(feed, days, outlet ? [outlet] : Object.keys(feed.outlets)) ? <div className={s.nothing}>Meta gave no ads</div> : <div className={s.nothing}>Nothing matches the filter<button type="button" onClick={onClear}>Show all</button></div>}
          {rows.length > FIRST && !more ? <div className={s.nothing}><button type="button" onClick={() => setMore(true)}>Show all {count(rows.length)}</button></div> : null}
        </div>
        <div className={s.gFoot} data-slide="" onScroll={slide}>
          <table className={s.table} style={least}>
            {widths}
            {sums && rows.length ? (
              <tfoot>
                <tr>
                  <td className={`${s.fz} ${s.fz1}`} /><td className={`${s.fz} ${s.fz2}`} />
                  <td className={`${s.fz} ${s.fz3}`}><span>Results from {some(total.n, words.one)}</span>{gone.length ? <small className={s.less}>{without(outlet ? '' : listed(gone.map(g => feed.outlets[g.outlet]?.name ?? '')), gone, days, today)}</small> : null}{total.left ? <small>{count(total.left)} excluded, not counted</small> : null}</td>
                  {cols.flatMap(c => {
                    if (c.key === 'budget') return [<td key="budget">{level === 'ad' ? null : <><span>{total.budget === null ? '–' : rmSen(total.budget)}</span><small>{rows.every(r => r.on) ? 'Total daily' : 'Daily, active only'}</small></>}</td>]
                    return c.fig ? fig(c.key as FigKey, total.now, total.was, footNote(c.key as FigKey, total.brings)) : [<td key={c.key} />]
                  })}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>
    </>
  )
}

// ── Its small windows: each keeps what it shows, the table hears of every change ──

function Columns({ cols, sums, onCols, onSums }: { cols: readonly ColKey[]; sums: boolean; onCols: (l: readonly ColKey[]) => void; onSums: (on: boolean) => void }) {
  const [now, setNow] = useState(cols)
  const [foot, setFoot] = useState(sums)
  const put = (l: readonly ColKey[]) => {
    setNow(l)
    onCols(l)
  }
  const line = (key: string, name: string, on: boolean, flip: () => void, gap = '') => <button key={key} type="button" data-opt="" role="checkbox" aria-checked={on} className={`${s.box1} ${gap}`} onClick={flip}><i className={s.tick} /><span>{name}</span></button>
  return (
    <div onKeyDown={rove}>
      {COLS.map(c => line(c.key, c.name, now.includes(c.key), () => put(COLS.map(x => x.key).filter(k => (k === c.key ? !now.includes(k) : now.includes(k))))))}
      {line('sums', 'Totals row', foot, () => { setFoot(!foot); onSums(!foot) }, s.gap)}
      <button type="button" data-opt="" className={`${s.box1} ${s.gap}`} onClick={() => { put(USUAL_COLS); setFoot(true); onSums(true) }}><Icon name="back" /><span>Reset columns</span></button>
    </div>
  )
}

function Filters({ feed, outlet, sift, onSift }: { feed: AdsFeed; outlet: string; sift: Sift; onSift: (x: Sift) => void }) {
  const [now, setNow] = useState(sift)
  const put = (x: Partial<Sift>) => {
    const next = { ...now, ...x }
    setNow(next)
    onSift(next)
  }
  const here = feed.ads.filter(a => !outlet || a.outlet === outlet)
  const has = <T extends string>(l: readonly (T | null)[]) => [...new Set(l)].filter((v): v is T => !!v)
  const one = <T extends string>(name: string, on: T, items: readonly (readonly [T, string])[], pick: (v: T) => void) => (
    <div className={s.group} role="group" aria-label={name}><span>{name}</span><div className={s.segs}>{items.map(([v, n]) => <button key={v} type="button" aria-pressed={on === v} onClick={() => pick(v)}>{n}</button>)}</div></div>
  )
  const many = <T extends string>(name: string, on: readonly T[], items: readonly (readonly [T, string])[], pick: (l: T[]) => void) => (items.length > 1 ? (
    <div className={s.group} role="group" aria-label={name}><span>{name}</span><div className={s.chips}>{items.map(([v, n]) => <button key={v} type="button" title={n} aria-pressed={on.includes(v)} onClick={() => pick(on.includes(v) ? on.filter(x => x !== v) : [...on, v])}>{n}</button>)}</div></div>
  ) : null)
  return (
    <>
      {one('Status', now.on, (Object.keys(ON) as Sift['on'][]).map(k => [k, ON[k]] as const), on => put({ on }))}
      {one<CountsAs | 'all'>('Counts as', now.as, [['all', 'All'], ...(Object.keys(COUNTS_AS) as CountsAs[]).map(k => [k, COUNTS_AS[k]] as const)], as => put({ as }))}
      {many<AdKind>('Format', now.kinds, has(here.map(a => a.kind)).map(k => [k, AD_KINDS[k]] as const), kinds => put({ kinds }))}
      {many('Type', now.sorts, has(here.map(a => adName(a.name).sort)).map(k => [k, k] as const), sorts => put({ sorts }))}
      {many('Account', now.accounts, has(here.map(a => a.account)).map(k => [k, feed.accounts[k] ?? k] as const), accounts => put({ accounts }))}
      <div className={s.group}>
        <span>Numbers</span>
        <div className={s.nums}>
          <label>Cost per result ≥<span className={s.in}>RM<input data-later="" inputMode="decimal" aria-label="Cost per result from" value={now.each} onChange={e => put({ each: e.target.value.replace(/[^\d.]/g, '') })} /></span></label>
          <label>Active days ≥<span className={`${s.in} ${s.inS}`}><input data-later="" inputMode="numeric" aria-label="Active days from" value={now.days} onChange={e => put({ days: e.target.value.replace(/\D/g, '') })} /></span></label>
        </div>
      </div>
      <div className={s.winFoot}>
        <button type="button" className={f.choice} onClick={() => put(USUAL_SIFT)}><span>Lead Gen, active now</span></button>
        <button type="button" className={f.choice} onClick={() => put(NO_SIFT)}><span>Show everything</span></button>
      </div>
    </>
  )
}
