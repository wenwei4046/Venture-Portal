// The ads as Performance shows them (Marketing View v2, note 13) — one shape, whoever hands them over. Today it is Meta, read
// by the portal with the ads_read it has had since Lead View (ads-server.ts); Lead Gen OS, which runs them, may fill the same
// shape through a read-only feed of its own (note 20, question 1), and no page changes. Read-only: a budget, a switch and a
// name are Lead Gen OS's. Pure.

import { isBrandingCampaign, leftOut } from '@/lib/report/spend-merge'
import { addDays, daysBetween } from './board'
import { gapsIn, listed, type Gap } from './gaps'
import type { OutletBrand } from './outlets'
import { daysLong, type Days } from './range'

/** What a campaign's money counts as: for inquiries, for the brand, or in no total at all. */
export type CountsAs = 'lead' | 'brand' | 'out'
export const COUNTS_AS: Record<CountsAs, string> = { lead: 'Lead Gen', brand: 'Branding', out: 'Excluded' }
/** A campaign named for hiring is not the outlet's money: Lead Gen OS leaves "HR Recruitment" out, as whole words (its
 * lib/ads/kind.ts). What somebody leaves out there by hand, the portal is not told. */
const HIRING = /(?<![a-z0-9])hr\s+recruitment(?![a-z0-9])/i
export const countsAs = (campaign: string): CountsAs => (leftOut(campaign) || HIRING.test(campaign) ? 'out' : isBrandingCampaign(campaign) ? 'brand' : 'lead')
export type AdKind = 'video' | 'photo' | 'deck'
export const AD_KINDS: Record<AdKind, string> = { video: 'Video', photo: 'Photo', deck: 'Carousel' }

/** A campaign or an ad set. `budget`: RM a day, where it is set there; one for the whole of its run is none. */
export interface AdGroup {
  name: string
  budget: number | null
  on: boolean | null
  /** Its last day is past: Meta still calls it on. */
  over: boolean
}
/** One day of an ad: [days after the feed's first, RM, inquiries, times shown, link clicks, films played 3 seconds]. */
export type AdDay = [at: number, rm: number, got: number, shown: number, clicks: number, plays: number]
export interface FeedAd {
  id: string
  name: string
  /** Its ad set and campaign, in the feed's lists. */
  set: string
  camp: string
  /** The branch of the report its account belongs to. */
  outlet: string
  account: string
  as: CountsAs
  /** What an inquiry is: a chat, or a form filled in. */
  goal: 'chat' | 'lead'
  kind: AdKind | null
  /** Pictures a carousel turns through. */
  slides: number
  photo: string | null
  /** Running now; null: not said. */
  on: boolean | null
  /** The day it was made. */
  since: string | null
  /** Its post. */
  url: string | null
  days: AdDay[]
}
export interface AdsFeed {
  /** The days it holds. */
  from: string
  to: string
  /** Whose the ads are: the branches of the report that have an ad account, by their id. */
  outlets: Record<string, { name: string; brand: OutletBrand }>
  /** The ad accounts, by their number. */
  accounts: Record<string, string>
  sets: Record<string, AdGroup>
  camps: Record<string, AdGroup>
  ads: FeedAd[]
  /** The tax on top of what Meta charges: an outlet's spend has it in, an ad's and a budget do not. */
  sst: number
  /** Whose days did not come, and why, in its own words. */
  refused: string[]
  /** The ad accounts Meta did not say what runs in, by the outlet each is of. */
  unlisted: { outlet: string; account: string }[]
  /** The days that did not come, account by account; and whose last days, or what runs, are of an earlier hour: Meta did not say just now. */
  gaps: (Gap & { outlet: string })[]
  late: { outlet: string; at: number }[]
  /** When Meta was asked, the earliest of what can still change; null when it gave nothing. */
  readAt: number | null
}
export const NO_ADS: AdsFeed = { from: '', to: '', outlets: {}, accounts: {}, sets: {}, camps: {}, ads: [], sst: 0, refused: [], unlisted: [], gaps: [], late: [], readAt: null }

// ── From Meta's own rows ──

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : 0
}
const sen = (v: number) => Math.round(v * 100) / 100
const CHAT = 'onsite_conversion.messaging_conversation_started_7d'
/** A form filled in goes by a name of its own on a Page's form, by the shorter one elsewhere: never both. */
const LEADS = ['onsite_conversion.lead_grouped', 'leadgen_grouped', 'lead']

export interface MetaDayRow {
  ad: string
  name: string
  set: string
  setName: string
  camp: string
  campName: string
  day: string
  rm: number
  chats: number
  leads: number
  shown: number
  clicks: number
  plays: number
}
/** Meta's insights, an ad a day (`level=ad`, `time_increment=1`). */
export function adDayRows(rows: readonly unknown[]): MetaDayRow[] {
  return rows.filter(isObj).flatMap(r => {
    if (!str(r.ad_id) || !/^\d{4}-\d\d-\d\d$/.test(str(r.date_start))) return []
    const did = new Map((Array.isArray(r.actions) ? r.actions.filter(isObj) : []).map(a => [str(a.action_type), num(a.value)]))
    return [{
      ad: str(r.ad_id), name: str(r.ad_name) || str(r.ad_id), set: str(r.adset_id), setName: str(r.adset_name), camp: str(r.campaign_id), campName: str(r.campaign_name),
      day: str(r.date_start), rm: num(r.spend), chats: did.get(CHAT) ?? 0, leads: LEADS.map(k => did.get(k)).find(n => n !== undefined) ?? 0,
      shown: num(r.impressions), clicks: num(r.inline_link_clicks), plays: did.get('video_view') ?? 0,
    }]
  })
}

/** Meta keeps money in sen. */
const budgetOf = (v: unknown) => (num(v) > 0 ? num(v) / 100 : null)
const running = (v: unknown) => (str(v) ? str(v) === 'ACTIVE' : null)
const picture = (v: unknown) => (/^https:\/\/[^/]+\.(?:fbcdn\.net|cdninstagram\.com|facebook\.com)\//.test(str(v)) ? str(v) : null)
/** When an ad set or a campaign ends, in milliseconds; null: it does not. Meta has no word for one that is over: it stays ACTIVE. */
const endOf = (v: unknown) => {
  const t = Date.parse(str(v).replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))
  return Number.isFinite(t) && t > 0 ? t : null
}
type MetaGroup = { id: string; until: number | null } & Omit<AdGroup, 'over'>
/** One of an account's ads as Meta lists them: what it looks like, whether it runs, its budgets. */
export interface MetaAdRow {
  id: string
  name: string
  on: boolean | null
  since: string | null
  kind: AdKind | null
  slides: number
  photo: string | null
  url: string | null
  goal: 'chat' | 'lead' | null
  set: MetaGroup
  camp: MetaGroup
}
export function adListRows(rows: readonly unknown[]): MetaAdRow[] {
  return rows.filter(isObj).flatMap(r => {
    if (!str(r.id)) return []
    const set = isObj(r.adset) ? r.adset : {}
    const camp = isObj(r.campaign) ? r.campaign : {}
    const c = isObj(r.creative) ? r.creative : {}
    const story = isObj(c.object_story_spec) ? c.object_story_spec : {}
    const link = isObj(story.link_data) ? story.link_data : {}
    const film = !!str(c.video_id) || isObj(story.video_data) || str(c.object_type) === 'VIDEO'
    const slides = Array.isArray(link.child_attachments) ? link.child_attachments.length : 0
    const deck = slides > 1
    const post = /^\d+_\d+$/.test(str(c.effective_object_story_id)) ? `https://www.facebook.com/${str(c.effective_object_story_id)}` : ''
    return [{
      id: str(r.id), name: str(r.name), on: running(r.effective_status), since: /^\d{4}-\d\d-\d\d/.exec(str(r.created_time))?.[0] ?? null,
      kind: film ? 'video' as const : deck ? 'deck' as const : str(c.thumbnail_url) || str(c.image_url) ? 'photo' as const : null,
      slides: deck && !film ? slides : 0, photo: picture(c.thumbnail_url) ?? picture(c.image_url), url: post || (/^https:\/\/www\.instagram\.com\//.test(str(c.instagram_permalink_url)) ? str(c.instagram_permalink_url) : null),
      goal: /LEAD|QUALITY_LEAD/.test(str(set.optimization_goal)) ? 'lead' as const : /CONVERSATIONS|REPLIES/.test(str(set.optimization_goal)) ? 'chat' as const : null,
      set: { id: str(set.id), name: str(set.name), budget: budgetOf(set.daily_budget), on: running(set.effective_status), until: endOf(set.end_time) },
      camp: { id: str(camp.id), name: str(camp.name), budget: budgetOf(camp.daily_budget), on: running(camp.effective_status), until: endOf(camp.stop_time) },
    }]
  })
}

/** Meta's rows of some accounts, made the feed. `now`: what is over by then runs no more. */
export function feedOf(span: Days, { outlets, sst, readAt, now }: Pick<AdsFeed, 'outlets' | 'sst' | 'readAt'> & { now: number }, accounts: readonly { id: string; name: string; outlet: string; days: readonly MetaDayRow[]; /** null: not given; every ad that runs is in one that is */ list: readonly MetaAdRow[] | null; /** The days that did not come. */ gone?: readonly Days[]; /** Of when it is, if not of now. */ late?: number | null }[], refused: string[]): AdsFeed {
  const feed: AdsFeed = {
    ...span, outlets, accounts: Object.fromEntries(accounts.map(a => [a.id, a.name])), sets: {}, camps: {}, ads: [], sst, refused, readAt,
    unlisted: accounts.filter(a => !a.list).map(a => ({ outlet: a.outlet, account: a.name })),
    gaps: accounts.flatMap(a => gapsIn((a.gone ?? []).map(d => ({ ...d, of: a.id, outlet: a.outlet, what: [] })), span)),
    late: accounts.flatMap(a => (a.late ? [{ outlet: a.outlet, at: a.late }] : [])),
  }
  const group = (g: MetaGroup | undefined, name: string): AdGroup => {
    const over = g?.until != null && g.until <= now
    return { name: g?.name || name || '–', budget: g?.budget ?? null, on: over ? false : g?.on ?? null, over }
  }
  for (const a of accounts) {
    const listed = new Map((a.list ?? []).map(r => [r.id, r]))
    const rows = new Map<string, MetaDayRow[]>()
    for (const d of a.days) if (d.day >= span.from && d.day <= span.to) rows.set(d.ad, [...(rows.get(d.ad) ?? []), d])
    // One that runs and has cost nothing yet stands with the others; one that did neither says nothing.
    const runs = (l: MetaAdRow) => l.on && ![l.set, l.camp].some(g => g.until !== null && g.until <= now)
    for (const l of a.list ?? []) if (runs(l) && !rows.has(l.id)) rows.set(l.id, [])
    for (const [id, days] of rows) {
      const l = listed.get(id)
      const last = days.reduce<MetaDayRow | null>((m, d) => (!m || d.day > m.day ? d : m), null)
      const camp = l?.camp.id || last?.camp || ''
      const set = l?.set.id || last?.set || ''
      const campName = l?.camp.name || last?.campName || ''
      const leads = days.reduce((t, d) => t + d.leads, 0)
      const chats = days.reduce((t, d) => t + d.chats, 0)
      const goal = l?.goal ?? (leads > chats ? 'lead' : 'chat')
      feed.camps[camp] ??= group(l?.camp, campName)
      feed.sets[set] ??= group(l?.set, last?.setName ?? '')
      feed.ads.push({
        id, name: l?.name || last?.name || id, set, camp, outlet: a.outlet, account: a.id,
        as: countsAs(campName),
        goal, kind: l?.kind ?? null, slides: l?.slides ?? 0, photo: l?.photo ?? null, on: l ? runs(l) : a.list ? false : null, since: l?.since ?? null, url: l?.url ?? null,
        days: days.sort((x, y) => x.day.localeCompare(y.day)).map(d => [daysBetween(span.from, d.day), sen(d.rm), goal === 'lead' ? d.leads : d.chats, d.shown, d.clicks, d.plays]),
      })
    }
  }
  return feed
}

/** Whether some outlets have no ad here because Meta did not give them, not because there are none. */
export const adsLost = (feed: AdsFeed, days: Days, outlets: readonly string[]): boolean => !feed.ads.some(a => outlets.includes(a.outlet))
  && (feed.unlisted.some(u => outlets.includes(u.outlet)) || gapsIn(feed.gaps, days).some(g => outlets.includes(g.outlet)))

/** Of these outlets, whose list of what runs did not come: they are in no count of ads that run. '' for none. */
export const notCounted = (feed: AdsFeed, outlets: readonly string[]): string =>
  listed([...new Set(feed.unlisted.filter(u => outlets.includes(u.outlet)).map(u => feed.outlets[u.outlet]?.name ?? ''))])

// ── Some ads over some days ──

export interface AdSum {
  rm: number
  got: number
  shown: number
  clicks: number
  plays: number
}
export const adSum = (feed: Pick<AdsFeed, 'from'>, ads: readonly Pick<FeedAd, 'days'>[], days: Days): AdSum => {
  const [a, b] = [daysBetween(feed.from, days.from), daysBetween(feed.from, days.to)]
  const t: AdSum = { rm: 0, got: 0, shown: 0, clicks: 0, plays: 0 }
  for (const ad of ads) {
    for (const [at, rm, got, shown, clicks, plays] of ad.days) {
      if (at < a || at > b) continue
      t.rm += rm
      t.got += got
      t.shown += shown
      t.clicks += clicks
      t.plays += plays
    }
  }
  return { ...t, rm: sen(t.rm) }
}
/** What one inquiry cost; null where none came. */
export const each = (s: AdSum): number | null => (s.got ? s.rm / s.got : null)
export const gotWord = (goal: FeedAd['goal'], n: number): string => (goal === 'lead' ? (n === 1 ? 'lead' : 'leads') : n === 1 ? 'chat' : 'chats')

/** Fewer inquiries than this are too few to say what one costs. */
export const fewIn = (days: Days): number => {
  const long = daysLong(days)
  return long >= 25 ? 20 : Math.max(2, Math.floor(long * 0.75))
}
export interface AdRow extends AdSum {
  ad: FeedAd
}
/** The ads whose inquiries were the cheapest in these days, of those that brought enough to say so. */
export function cheapest(feed: AdsFeed, ads: readonly FeedAd[], days: Days, most = 3): AdRow[] {
  const few = fewIn(days)
  return ads.filter(a => a.as === 'lead').map(ad => ({ ad, ...adSum(feed, [ad], days) })).filter(r => r.got >= few)
    .sort((a, b) => a.rm / a.got - b.rm / b.got || a.ad.name.localeCompare(b.ad.name)).slice(0, most)
}

/** Marketing names an ad "[产品USP] …": what sort it is, and what it says. The sort in one spelling, whoever typed it. */
const SORTS: Record<string, string> = { 产品USP: '产品 USP', 介绍型短视频: '介绍型', 教育性: '教育型', 痛点: '痛点型', UGC型: 'UGC', UGC型短视频: 'UGC' }
export function adName(name: string): { sort: string; says: string } {
  const [, sort = '', says = ''] = /^(?:[A-Z]+-\d+@)?\s*[【[]\s*([^】\]]+?)\s*[】\]]\s*(.*)$/.exec(name) ?? []
  return says ? { sort: SORTS[sort] ?? sort, says } : { sort: '', says: name }
}
/** An outlet in a few letters: Kelana Jaya is KJ; one that goes by its brand is known by the brand's code. */
export function shortPlace(at: { name: string; brand: OutletBrand } | undefined): string {
  if (!at) return ''
  const words = at.name.split(/\s+/).filter(Boolean)
  return at.name === at.brand.name ? at.brand.code : words.length > 1 ? words.map(w => w[0].toUpperCase()).join('') : at.name
}

/** What the Overview shows of them: the ads for inquiries, and of their days what each cost and brought. */
export const slimFeed = (feed: AdsFeed): AdsFeed => ({
  ...feed, sets: {}, camps: {},
  ads: feed.ads.filter(a => a.as === 'lead').map(a => ({ ...a, set: '', camp: '', url: null, days: a.days.filter(d => d[1] || d[2]).map(d => [d[0], d[1], d[2], 0, 0, 0] as AdDay) })),
})
/** The day a feed's day is. */
export const feedDay = (feed: Pick<AdsFeed, 'from'>, at: number): string => addDays(feed.from, at)
