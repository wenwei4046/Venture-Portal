import 'server-only'
import { cache } from 'react'
import { SST } from '@/lib/leads/overview'
import type { PerfRows } from '@/lib/report/load'
import { graphRows, metaDays, metaKept } from '@/lib/report/meta-kept'
import { keepFor, spendRanges } from '@/lib/report/spend-merge'
import { adDayRows, adListRows, feedOf, NO_ADS, type AdsFeed, type MetaAdRow, type MetaDayRow } from './ads-feed'
import { brandOf, placeOf } from './outlets-of'
import { refusalLines, type Refusal } from './performance'
import { outletRows } from './performance-kept'

/**
 * The ads' feed (ads-feed.ts) as Meta gives it, with the system user's token (META_SYSTEM_USER_TOKEN, env only; ads_read, no
 * new permission) — never written to. Only the accounts of the report's branches, which the database names to whoever Performance
 * is open to (`mkt_perf_outlets`). A month at a time, so the days asked today are the days asked tomorrow, each kept the longer the
 * older it is (`keepFor`: the last three days ten minutes, a closed month a day, then a week); what the ads look like and
 * whether they run, an hour. Next keeps nothing over 2 MB, so the rows are kept as the feed wants them, never as Meta writes
 * them — with when they were asked for, which is what the page says it was read at. What Meta does not say just now is as it said
 * it last (meta-kept.ts), and the feed says of when.
 */

const WAIT_MS = 12000
const LIST_S = 3600
/** What runs and the last three days, let go when somebody asks for them again (performance-actions.ts); and the days before. */
export const ADS_TAGS = { recent: 'mkt-ads-now', old: 'mkt-ads-past' } as const

const daysOf = async (account: string, since: string, until: string, token: string): Promise<MetaDayRow[]> => adDayRows(await graphRows(
  `act_${account}/insights?level=ad&fields=ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions&time_increment=1&limit=500&time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`, token, 12))

const LOOKS = 'id,name,effective_status,created_time,adset{id,name,effective_status,daily_budget,end_time,optimization_goal},campaign{id,name,effective_status,daily_budget,stop_time},creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url,image_url,video_id,object_type,effective_object_story_id,instagram_permalink_url,object_story_spec{link_data{child_attachments{link}}}}'
/** Every ad that runs, and of those that do not the latest: an ad that is in neither list does not run. */
async function listOf(account: string, token: string): Promise<MetaAdRow[]> {
  const ask = (status: string[], max: number) => graphRows(`act_${account}/ads?fields=${LOOKS}&effective_status=${encodeURIComponent(JSON.stringify(status))}&limit=100`, token, max)
  const [on, off] = await Promise.all([ask(['ACTIVE'], 4), ask(['PAUSED', 'ADSET_PAUSED', 'CAMPAIGN_PAUSED'], 2)])
  return adListRows([...on, ...off])
}

/** The ad accounts, and whose each is: the first branch that lists it. `rows`: from which day on the page reads its outlets, which
 * name them too — the database is then asked once for both. */
const accountsOf = cache(async (rows: string | null): Promise<{ accounts: { id: string; name: string; outlet: string }[]; outlets: AdsFeed['outlets'] } | string> => {
  const { data, error } = (await outletRows(rows)).got
  if (error) return error.code === '42501' ? 'The ad accounts are not open to your account.' : 'The ad accounts could not be read.'
  const raw = data as Partial<PerfRows> | null
  const at = new Map<string, string>()
  for (const b of raw?.branches ?? []) for (const a of b.adAccounts ?? []) if (/^\d{1,24}$/.test(a) && !at.has(a)) at.set(a, b.id)
  const mine = new Set(at.values())
  return {
    accounts: [...at].map(([id, outlet]) => ({ id, outlet, name: raw?.accounts?.find(a => a.id === id)?.name || id })),
    outlets: Object.fromEntries((raw?.branches ?? []).filter(b => mine.has(b.id)).map(b => [b.id, { name: placeOf(b), brand: brandOf(b) }])),
  }
})

/** Every ad's days from a day on, to today or to the month that is asked. Never throws: what Meta does not give is said. `rows`: accountsOf's. */
export const readAdsFeed = cache(async (from: string, today: string, to: string = today, rows: string | null = null): Promise<AdsFeed> => {
  const none = (why: string): AdsFeed => ({ ...NO_ADS, from, to, sst: SST, refused: [why] })
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!token) return none('Meta is not connected on this server.')
  const mine = await accountsOf(rows)
  if (typeof mine === 'string') return none(mine)
  return feedFor(mine, { from, to }, today, token)
})

async function feedFor({ accounts, outlets }: { accounts: { id: string; name: string; outlet: string }[]; outlets: AdsFeed['outlets'] }, { from, to }: { from: string; to: string }, today: string, token: string): Promise<AdsFeed> {
  const ranges = spendRanges(from, today).filter(r => r.since <= to)
  const newest = ranges.at(-1)
  const got = await Promise.all(accounts.map(async a => {
    const [list, { days, whys }] = await Promise.all([
      metaKept({ key: ['mkt-ad-list-v4', a.id, today], last: ['mkt-ad-list', a.id], keep: LIST_S, tag: ADS_TAGS.recent, wait: WAIT_MS, read: () => listOf(a.id, token) }),
      metaDays('mkt-ad-days-v3', a.id, ranges, { keep: until => keepFor(until, today), tags: ADS_TAGS, wait: WAIT_MS, read: (since, until) => daysOf(a.id, since, until, token) }),
    ])
    // The older days are settled: what the page says it was read at is the newest of them, and what runs.
    const last = days.filter(d => newest && d.since >= newest.since)
    const late = [list, ...(newest?.kind === 'recent' ? last : [])].flatMap(x => (x.late && x.at ? [x.at] : []))
    const refused: Refusal[] = [...whys.map(why => ({ who: a.name, what: 'figures', why })), ...(list.why ? [{ who: a.name, what: 'pictures, what runs', why: list.why }] : [])]
    return {
      id: a.id, name: a.name, outlet: a.outlet, days: days.flatMap(d => d.rows ?? []), list: list.got, at: [list.at, ...last.map(d => d.at)], refused,
      gone: days.filter(d => !d.rows).map(d => ({ from: d.since, to: d.until })), late: late.length ? Math.min(...late) : null,
    }
  }))
  const at = got.flatMap(a => a.at.flatMap(x => x ?? []))
  return feedOf({ from, to }, { outlets, sst: SST, readAt: at.length ? Math.min(...at) : null, now: Date.now() }, got, refusalLines(got.flatMap(a => a.refused)))
}

/** What runs for one showroom, and how many asked by each this month, for its salespeople's own link (lib/showroom-log): its accounts
 * are named by the database to who is signed in there. The same answers as the page's, asked of Meta no oftener — and no money goes
 * with them. Null: Meta did not say, whole. */
export async function readShopAds(shop: string, accounts: readonly string[], today: string): Promise<{ id: string; name: string; photo: string | null; asked: number }[] | null> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!token) return null
  const mine = accounts.filter(a => /^\d{1,24}$/.test(a)).map(id => ({ id, name: id, outlet: shop }))
  const feed = await feedFor({ accounts: mine, outlets: {} }, { from: `${today.slice(0, 8)}01`, to: today }, today, token)
  if (feed.unlisted.length || feed.gaps.length) return null
  return feed.ads.filter(a => a.on && a.as !== 'out').map(a => ({ id: a.id, name: a.name, photo: a.photo, asked: a.days.reduce((t, d) => t + d[2], 0) }))
    .sort((a, b) => b.asked - a.asked || a.name.localeCompare(b.name))
}
