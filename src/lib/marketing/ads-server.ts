import 'server-only'
import { cache } from 'react'
import { after } from 'next/server'
import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { pages } from '@/lib/leads/ad-spend-server'
import { SST } from '@/lib/leads/overview'
import type { RawBranch } from '@/lib/report/load'
import { spendRanges } from '@/lib/report/spend-merge'
import { createClient } from '@/lib/supabase/server'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { addDays } from './board'
import { adDayRows, adListRows, feedOf, NO_ADS, type AdsFeed, type MetaAdRow, type MetaDayRow } from './ads-feed'
import { brandOf, placeOf } from './outlets-of'
import { refusalLines, type Refusal } from './performance'

/**
 * The ads' feed (ads-feed.ts) as Meta gives it, with the system user's token (META_SYSTEM_USER_TOKEN, env only; ads_read, no
 * new permission) — never written to. Only the accounts of the report's branches, which the database hands to those who may
 * read them (`report_scope`). A month at a time, so the days asked today are the days asked tomorrow: the last three days are
 * kept ten minutes, the rest of a month an hour, one over a week ago a day; what the ads look like and whether they run, an
 * hour. Next keeps nothing over 2 MB, so the rows are kept as the feed wants them, never as Meta writes them.
 */

const WAIT_MS = 12000
const KEEP = { recent: 600, month: 3600, past: 86400 } as const

async function rowsOf(path: string, token: string, max: number): Promise<unknown[]> {
  const got = await pages<unknown>(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, token, fetch, max)
  // Thrown, so nothing is kept and the next to open the page asks again.
  if (!got.ok) throw new Error(got.reason)
  return got.rows
}
const daysOf = async (account: string, since: string, until: string, token: string): Promise<MetaDayRow[]> => adDayRows(await rowsOf(
  `act_${account}/insights?level=ad&fields=ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions&time_increment=1&limit=500&time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`, token, 12))

const LOOKS = 'id,name,effective_status,created_time,adset{id,name,effective_status,daily_budget,optimization_goal},campaign{id,name,effective_status,daily_budget},creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url,image_url,video_id,object_type,effective_object_story_id,instagram_permalink_url,object_story_spec{link_data{child_attachments{link}}}}'
/** Every ad that runs, and of those that do not the latest: an ad that is in neither list does not run. */
async function listOf(account: string, token: string): Promise<MetaAdRow[]> {
  const ask = (status: string[], max: number) => rowsOf(`act_${account}/ads?fields=${LOOKS}&effective_status=${encodeURIComponent(JSON.stringify(status))}&limit=100`, token, max)
  const [on, off] = await Promise.all([ask(['ACTIVE'], 4), ask(['PAUSED', 'ADSET_PAUSED', 'CAMPAIGN_PAUSED'], 2)])
  return adListRows([...on, ...off])
}

/** Null when it is late: it carries on behind the answer, and the next to open the page has it. */
function inTime<T>(p: Promise<T>): Promise<T | null> {
  try { after(p.catch(() => undefined)) } catch { /* outside a request: it just runs */ }
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<null>(res => { timer = setTimeout(() => res(null), WAIT_MS) })]).finally(() => clearTimeout(timer))
}

/** The ad accounts this person may read of, and whose each is: the first branch that lists it. */
const accountsOf = cache(async (today: string): Promise<{ accounts: { id: string; name: string; outlet: string }[]; outlets: AdsFeed['outlets'] } | string> => {
  const db = (await createClient()) as unknown as SupabaseClient
  const { data, error } = await db.rpc('report_read', { p_from: today })
  if (error) return error.code === '42501' ? 'The ad accounts are not open to your account.' : 'The ad accounts could not be read.'
  const raw = data as { branches?: RawBranch[]; accounts?: { id: string; name: string }[] } | null
  const at = new Map<string, string>()
  for (const b of raw?.branches ?? []) for (const a of b.adAccounts ?? []) if (/^\d{1,24}$/.test(a) && !at.has(a)) at.set(a, b.id)
  const mine = new Set(at.values())
  return {
    accounts: [...at].map(([id, outlet]) => ({ id, outlet, name: raw?.accounts?.find(a => a.id === id)?.name || id })),
    outlets: Object.fromEntries((raw?.branches ?? []).filter(b => mine.has(b.id)).map(b => [b.id, { name: placeOf(b), brand: brandOf(b) }])),
  }
})

/** Every ad's days from a day on, to today or to the month that is asked. Never throws: what Meta does not give is said. */
export const readAdsFeed = cache(async (from: string, today: string, to: string = today): Promise<AdsFeed> => {
  const none = (why: string): AdsFeed => ({ ...NO_ADS, from, to, sst: SST, refused: [why] })
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!token) return none('Meta is not connected on this server.')
  const mine = await accountsOf(today)
  if (typeof mine === 'string') return none(mine)
  const { accounts, outlets } = mine
  const got = await Promise.all(accounts.map(async a => {
    /** One read of the account's, kept; refused or late it is said, and what else there is still stands. */
    const ask = async <T,>(what: string, key: string[], keep: number, read: () => Promise<T>): Promise<{ rows: T | null; refused: Refusal[] }> => {
      let why = 'Meta did not answer in time. Open the page again in a minute.'
      const rows = await inTime(unstable_cache(read, key, { revalidate: keep })()).catch((e: unknown) => {
        why = e instanceof Error ? e.message : 'Meta did not answer.'
        return null
      })
      return { rows, refused: rows === null ? [{ who: a.name, what, why }] : [] }
    }
    const [list, ...days] = await Promise.all([
      ask('pictures, what runs', ['mkt-ad-list-v2', a.id], KEEP.month, () => listOf(a.id, token)),
      ...spendRanges(from, today).filter(r => r.since <= to).map(r => ask('figures', ['mkt-ad-days-v1', a.id, r.since, r.until], r.kind === 'recent' ? KEEP.recent : r.until < addDays(today, -7) ? KEEP.past : KEEP.month, () => daysOf(a.id, r.since, r.until, token))),
    ])
    return { id: a.id, name: a.name, outlet: a.outlet, days: days.flatMap(d => d.rows ?? []), list: list.rows, refused: [...days, list].flatMap(x => x.refused) }
  }))
  return feedOf({ from, to }, { outlets, sst: SST }, got, refusalLines(got.flatMap(a => a.refused)))
})
