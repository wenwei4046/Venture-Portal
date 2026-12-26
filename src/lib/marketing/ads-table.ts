// Performance › Ads (Marketing View v2, note 13), as Lead Gen OS lays the ads out: campaigns, the ad sets in them and the ads in
// those, over any days, as a table or as cards. What is ticked above narrows what stands under it; every rate is worked out
// from the sums, never averaged; excluded campaigns are in no total. Money is what Meta charged, the tax on it not in. Pure.

import { AD_KINDS, adName, adSum, shortPlace, type AdKind, type AdsFeed, type CountsAs, type FeedAd } from './ads-feed'
import { addDays, mondayOf } from './board'
import { monthEnd, sayDays, type Days } from './range'

export const LEVELS = ['camp', 'set', 'ad'] as const
export type Level = (typeof LEVELS)[number]
export const LEVEL_WORDS: Record<Level, { name: string; one: string }> = { camp: { name: 'Campaigns', one: 'campaign' }, set: { name: 'Ad sets', one: 'ad set' }, ad: { name: 'Ads', one: 'ad' } }

// ── The figures of some ads over some days ──

export interface Figs {
  rm: number
  /** What they brought, and what one cost; null for ads that are not for inquiries. */
  got: number | null
  each: number | null
  shown: number
  clicks: number
  plays: number
  ctr: number | null
  cpc: number | null
  cpm: number | null
}
export type FigKey = keyof Figs
const per = (a: number, b: number) => (b > 0 ? a / b : null)
export function figsOf(feed: AdsFeed, ads: readonly FeedAd[], days: Days): Figs {
  const all = adSum(feed, ads, days)
  const aimed = ads.filter(a => a.as !== 'brand')
  const mine = aimed.length === ads.length ? all : adSum(feed, aimed, days)
  return {
    rm: all.rm, shown: all.shown, clicks: all.clicks, plays: all.plays, got: aimed.length ? mine.got : null, each: aimed.length ? per(mine.rm, mine.got) : null,
    ctr: per(all.clicks, all.shown), cpc: per(all.rm, all.clicks), cpm: per(all.rm * 1000, all.shown),
  }
}
/** What their inquiries are: chats, forms, or some of both. */
export type Brings = FeedAd['goal'] | 'both' | ''
const bringsOf = (ads: readonly FeedAd[]): Brings => {
  const goals = [...new Set(ads.filter(a => a.as !== 'brand').map(a => a.goal))]
  return goals.length > 1 ? 'both' : (goals[0] ?? '')
}
export const BRINGS: Record<Brings, { many: string; each: string }> = {
  chat: { many: 'Conversations', each: 'Per conversation' }, lead: { many: 'Leads', each: 'Per lead' }, both: { many: 'Leads + chats', each: 'Per lead or chat' }, '': { many: '', each: '' },
}

// ── Its columns ──

export type ColKey = 'as' | 'account' | 'budget' | 'days' | FigKey
export interface Col {
  key: ColKey
  name: string
  wide: number
  /** A figure: it is sorted by and held against the days before. */
  fig?: boolean
  how: string
}
export const COLS: readonly Col[] = [
  { key: 'as', name: 'Counts as', wide: 106, how: 'Lead Gen and Branding are the outlet’s money; Excluded is in no total' },
  { key: 'account', name: 'Ad account', wide: 176, how: 'The Meta ad account it runs in' },
  { key: 'budget', name: 'Budget', wide: 106, how: 'A day, without SST; it sits on the campaign or on its ad sets' },
  { key: 'days', name: 'Active days', wide: 93, how: 'Days with spend, of those chosen' },
  { key: 'got', name: 'Results', wide: 98, fig: true, how: 'Leads from a form, or chats begun on WhatsApp, Messenger or Instagram' },
  { key: 'each', name: 'Cost per result', wide: 116, fig: true, how: 'Spent ÷ results, without SST' },
  { key: 'rm', name: 'Amount spent', wide: 116, fig: true, how: 'What Meta charged, without SST' },
  { key: 'shown', name: 'Impressions', wide: 100, fig: true, how: 'Times it was on a screen' },
  { key: 'clicks', name: 'Link clicks', wide: 96, fig: true, how: 'Clicks on its link or button' },
  { key: 'ctr', name: 'CTR (link)', wide: 92, fig: true, how: 'Of 100 times it was shown, how many led to a click' },
  { key: 'cpc', name: 'CPC (link)', wide: 92, fig: true, how: 'Spent ÷ link clicks' },
  { key: 'cpm', name: 'CPM', wide: 92, fig: true, how: 'The cost of 1,000 impressions' },
  { key: 'plays', name: 'Video plays', wide: 98, fig: true, how: 'Times the video played three seconds or more' },
]
export const USUAL_COLS: readonly ColKey[] = ['as', 'budget', 'days', 'got', 'each', 'rm', 'shown', 'ctr']
/** The columns somebody keeps, in the table's own order; what is no column is left out. */
export const colsFrom = (word: string | null | undefined): readonly ColKey[] => {
  const keep = (word ?? '').split('.')
  const l = COLS.map(c => c.key).filter(k => keep.includes(k))
  return l.length ? l : USUAL_COLS
}

// ── What it is asked for ──

export interface Sift {
  /** Running now, spent in these days, stopped, or all. */
  on: 'now' | 'ran' | 'off' | 'all'
  as: CountsAs | 'all'
  kinds: readonly AdKind[]
  sorts: readonly string[]
  accounts: readonly string[]
  /** At least so much a result, and so many days with spend: as typed. */
  each: string
  days: string
}
export const NO_SIFT: Sift = { on: 'all', as: 'all', kinds: [], sorts: [], accounts: [], each: '', days: '' }
export const USUAL_SIFT: Sift = { ...NO_SIFT, on: 'now', as: 'lead' }
export type Picks = Record<Level, readonly string[]>
export const NO_PICKS: Picks = { camp: [], set: [], ad: [] }

export interface TableRow {
  id: string
  name: string
  /** A campaign's account, an ad set's campaign, what an ad is. */
  note: string
  ads: readonly FeedAd[]
  as: CountsAs
  on: boolean | null
  state: string
  account: string
  brings: Brings
  budget: { rm: number | null; word: string; /** Whose it is: money two rows share is added up once. */ of: string }
  days: number
  now: Figs
  was: Figs | null
}
export interface TableAsk {
  level: Level
  outlet: string
  days: Days
  before: Days | null
  picks: Picks
  sift: Sift
  q: string
}
/** What Meta says of it, else what its ads say. */
const runs = (said: boolean | null, ads: readonly FeedAd[]) => said ?? (ads.some(a => a.on) ? true : ads.every(a => a.on === false) ? false : null)
/** Why one stands still: its days are over, its campaign or its ad set is off, or it is off itself. */
function stateOf(feed: AdsFeed, level: Level, a: FeedAd, on: boolean | null): string {
  const [camp, set] = [feed.camps[a.camp], level === 'camp' ? undefined : feed.sets[a.set]]
  if (camp?.over || set?.over) return 'Completed'
  if (on !== false) return on ? 'Active' : '–'
  return level !== 'camp' && camp?.on === false ? 'Campaign off' : level === 'ad' && set?.on === false ? 'Ad set off' : 'Off'
}
export const adState = (feed: AdsFeed, a: FeedAd): string => stateOf(feed, 'ad', a, a.on)
const spentDays = (feed: AdsFeed, ads: readonly FeedAd[], { from, to }: Days) => {
  const seen = new Set<number>()
  for (const a of ads) for (const d of a.days) if (d[1] > 0 && !seen.has(d[0])) { const day = addDays(feed.from, d[0]); if (day >= from && day <= to) seen.add(d[0]) }
  return seen.size
}

export function tableRows(feed: AdsFeed, { level, outlet, days, before, picks, sift, q }: TableAsk): TableRow[] {
  const any = <T,>(l: readonly T[], v: T | null) => !l.length || (v !== null && l.includes(v))
  const mine = feed.ads.filter(a => (!outlet || a.outlet === outlet) && any(sift.accounts, a.account) && (sift.as === 'all' || a.as === sift.as) && any(sift.kinds, a.kind) && any(sift.sorts, adName(a.name).sort)
    && (level === 'camp' || (level === 'ad' && picks.set.length ? picks.set.includes(a.set) : any(picks.camp, a.camp))))
  const groups = new Map<string, FeedAd[]>()
  for (const a of mine) {
    const id = level === 'ad' ? a.id : a[level]
    const l = groups.get(id)
    if (l) l.push(a)
    else groups.set(id, [a])
  }
  const typed = q.trim().toLowerCase()
  return [...groups].flatMap(([id, ads]): TableRow[] => {
    const [a] = ads
    const camp = feed.camps[a.camp]
    const set = feed.sets[a.set]
    const name = level === 'camp' ? camp?.name ?? '–' : level === 'set' ? set?.name ?? '–' : a.name
    if (typed && !name.toLowerCase().includes(typed)) return []
    const own = level === 'camp' ? camp?.on ?? null : level === 'set' ? set?.on ?? null : a.on
    const on = level === 'ad' ? own : runs(own, ads)
    if (sift.on === 'now' ? on === false : sift.on === 'off' ? on !== false : false) return []
    const now = figsOf(feed, ads, days)
    if (sift.on === 'ran' && !(now.rm > 0)) return []
    if (sift.each && !(now.each !== null && now.each >= Number(sift.each))) return []
    const long = spentDays(feed, ads, days)
    if (sift.days && long < Number(sift.days)) return []
    const at = outlet || level === 'camp' ? '' : `${shortPlace(feed.outlets[a.outlet])} · `
    const [kind, sort] = [a.kind ? AD_KINDS[a.kind] : '', adName(a.name).sort]
    return [{
      id, name, ads, as: a.as, on, state: stateOf(feed, level, a, on), account: feed.accounts[a.account] ?? a.account, brings: bringsOf(ads), budget: budgetOf(feed, level, a, ads), days: long, now, was: before && figsOf(feed, ads, before),
      note: level === 'camp' ? feed.accounts[a.account] ?? a.account : at + (level === 'set' ? camp?.name ?? '–' : [kind, sort, a.as === 'out' ? 'Excluded' : ''].filter(Boolean).join(' · ') || '–'),
    }]
  })
}
/** A budget sits on the campaign or on its ad sets, never on both. */
function budgetOf(feed: AdsFeed, level: Level, a: FeedAd, ads: readonly FeedAd[]): TableRow['budget'] {
  const camp = feed.camps[a.camp]?.budget ?? null
  const set = feed.sets[a.set]?.budget ?? null
  if (level === 'ad') return { rm: null, word: '', of: '' }
  if (level === 'set') return set !== null ? { rm: set, word: 'Daily', of: a.set } : { rm: null, word: camp === null ? '' : 'On campaign', of: a.camp }
  if (camp !== null) return { rm: camp, word: 'Campaign budget', of: a.camp }
  const sets = [...new Set(ads.map(x => x.set))].flatMap(id => (feed.sets[id]?.budget != null ? [feed.sets[id].on === false ? 0 : feed.sets[id].budget!] : []))
  return sets.length ? { rm: sets.reduce((t, n) => t + n, 0), word: 'Ad set budgets', of: a.camp } : { rm: null, word: '', of: a.camp }
}

export type SortKey = 'name' | 'state' | 'budget' | 'days' | FigKey
const valueOf = (r: TableRow, by: SortKey): string | number | null => (by === 'name' ? r.name : by === 'state' ? Number(!!r.on) : by === 'budget' ? r.budget.rm : by === 'days' ? r.days : r.now[by])
/** What is not known stands last, whichever way. */
export function sortRows(rows: readonly TableRow[], by: SortKey, down: boolean): TableRow[] {
  const dir = down ? -1 : 1
  return rows.map(r => [valueOf(r, by), r] as const).sort(([a, x], [b, y]) =>
    (a === null ? (b === null ? 0 : 1) : b === null ? -1 : typeof a === 'string' ? dir * a.localeCompare(String(b)) : dir * (a - (b as number))) || y.now.rm - x.now.rm).map(x => x[1])
}

export interface Total {
  n: number
  /** Excluded, and so left out of the sum. */
  left: number
  brings: Brings
  /** RM a day of those that run. */
  budget: number | null
  now: Figs
  was: Figs | null
}
/** The rows on screen added up. Excluded campaigns stay out, unless they are all there is. */
export function totalOf(feed: AdsFeed, rows: readonly TableRow[], days: Days, before: Days | null): Total {
  const own = rows.filter(r => r.as !== 'out')
  const list = own.length ? own : rows
  const ads = list.flatMap(r => r.ads)
  const day = new Map<string, number>()
  for (const r of list) {
    const rm = r.budget.rm ?? (r.budget.word ? feed.camps[r.budget.of]?.budget ?? null : null)
    if (r.on !== false && rm !== null) day.set(r.budget.of, rm)
  }
  return { n: list.length, left: rows.length - list.length, brings: bringsOf(ads), budget: day.size ? [...day.values()].reduce((t, n) => t + n, 0) : null, now: figsOf(feed, ads, days), was: before && figsOf(feed, ads, before) }
}

export type Cut = 'none' | 'day' | 'week' | 'month'
/** The days cut into days, Monday to Sunday weeks or months, the newest first. */
export function piecesOf({ from, to }: Days, cut: Cut, today: string): { days: Days; name: string }[] {
  if (cut === 'none') return []
  const out: { days: Days; name: string }[] = []
  for (let d = from; d <= to;) {
    const end = cut === 'day' ? d : cut === 'week' ? addDays(mondayOf(d), 6) : monthEnd(d)
    const days = { from: d, to: end < to ? end : to }
    out.unshift({ days, name: sayDays(days, today) })
    d = addDays(days.to, 1)
  }
  return out
}

/** Against the days before: dearer is worse, more is better, and more spent is neither. */
export function deltaOf(key: FigKey, now: number | null, was: number | null): { text: string; good: boolean | null } {
  if (now === null || was === null) return { text: '–', good: null }
  if (!was) return { text: now ? 'new' : '0%', good: null }
  const p = Math.round((now / was - 1) * 100)
  return { text: p ? `${p > 0 ? '↑' : '↓'} ${Math.abs(p).toLocaleString('en-US')}%` : '0%', good: !p || key === 'rm' ? null : (p > 0) !== (key === 'each' || key === 'cpc' || key === 'cpm') }
}

// ── The ads as cards, and where their money goes ──

export type CardSort = 'spent' | 'got' | 'cheap' | 'dear' | 'long' | 'new'
export const CARD_SORTS: Record<CardSort, string> = { spent: 'Most spent', got: 'Most inquiries', cheap: 'Cheapest', dear: 'Costliest', long: 'Longest running', new: 'Newest' }
export interface CardRow {
  ad: FeedAd
  rm: number
  got: number
  each: number | null
}
/** The ads for inquiries that run and have cost something in these days; of days that are over, every one that cost something. */
export function cardRows(feed: AdsFeed, { outlet, days, today, q = '', sort = 'spent' }: { outlet: string; days: Days; today: string; q?: string; sort?: CardSort }): CardRow[] {
  const over = days.to < today
  const typed = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const rows = feed.ads.filter(a => a.as === 'lead' && (!outlet || a.outlet === outlet) && (over || a.on !== false)).flatMap(ad => {
    const at = feed.outlets[ad.outlet]
    const said = [ad.name, adName(ad.name).sort, ad.kind ? AD_KINDS[ad.kind] : '', at?.name ?? '', at?.brand.name ?? '', feed.camps[ad.camp]?.name ?? ''].join(' ').toLowerCase()
    if (!typed.every(w => said.includes(w))) return []
    const s = adSum(feed, [ad], days)
    return s.rm > 0 ? [{ ad, rm: s.rm, got: s.got, each: per(s.rm, s.got) }] : []
  })
  const by: Record<CardSort, (r: CardRow) => string | number | null> = { spent: r => -r.rm, got: r => -r.got, cheap: r => r.each, dear: r => (r.each === null ? null : -r.each), long: r => r.ad.since, new: r => (r.ad.since ? -Number(r.ad.since.replace(/-/g, '')) : null) }
  return rows.map(r => [by[sort](r), r] as const).sort(([a, x], [b, y]) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : typeof a === 'string' ? a.localeCompare(String(b)) : a - (b as number)) || y.rm - x.rm).map(x => x[1])
}

export interface Slice {
  name: string
  rm: number
  got: number
}
/** Where one outlet's money for inquiries went: by the sort in the ads' names, or by what they are. */
export function splitOf(feed: AdsFeed, outlet: string, days: Days, by: 'sort' | 'kind'): Slice[] {
  const at = new Map<string, Slice>()
  for (const a of feed.ads) {
    if (a.outlet !== outlet || a.as !== 'lead') continue
    const s = adSum(feed, [a], days)
    if (!s.rm) continue
    const name = by === 'sort' ? adName(a.name).sort || 'Other' : a.kind ? AD_KINDS[a.kind] : 'Not known'
    const x = at.get(name) ?? { name, rm: 0, got: 0 }
    at.set(name, { name, rm: x.rm + s.rm, got: x.got + s.got })
  }
  return [...at.values()].sort((a, b) => b.rm - a.rm)
}

/**
 * RM a day, the tax on it in, of what runs and is the outlet's money — as its ad spend is. One budget that is not known by the
 * day (Meta says one for the whole of a run as such) and the sum would read too small: it is not known, and why.
 */
export function budgetADay(feed: AdsFeed, outlet: string): { rm: number | null; why: string } {
  const dark = feed.unlisted.filter(u => !outlet || u.outlet === outlet)
  if (dark.length) return { rm: null, why: `Meta did not say what runs in ${dark.map(u => u.account).join(', ')}` }
  if (!feed.ads.length && feed.refused.length) return { rm: null, why: feed.refused.join('\n') }
  const rows = tableRows(feed, { level: 'camp', outlet, days: { from: feed.to, to: feed.to }, before: null, picks: NO_PICKS, sift: { ...NO_SIFT, on: 'now' }, q: '' }).filter(r => r.as !== 'out' && r.on)
  let rm = 0
  const open = new Set<string>()
  for (const r of rows) {
    const camp = feed.camps[r.id]?.budget ?? null
    if (camp !== null) {
      rm += camp
      continue
    }
    for (const id of new Set(r.ads.map(a => a.set))) {
      const set = feed.sets[id]
      if (!runs(set?.on ?? null, r.ads.filter(a => a.set === id))) continue
      if (set?.budget == null) open.add(r.name)
      else rm += set.budget
    }
  }
  if (open.size) return { rm: null, why: `${[...open].join(', ')}: its budget is for the whole run, not by the day` }
  return { rm: rm * (1 + feed.sst), why: '' }
}

/** The eight weeks up to a day, Monday to Sunday, as far as was read: `to` is the last day there is. */
export function weeksTo(day: string, to: string, from: string, n = 8): Days[] {
  const last = mondayOf(day)
  return Array.from({ length: n }, (_, i) => addDays(last, 7 * (i - n + 1))).filter(d => d >= from || d === last).map(d => ({ from: d, to: addDays(d, 6) < to ? addDays(d, 6) : to }))
}
