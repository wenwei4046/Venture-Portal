// Performance (2026-12-24 — the user: "social media 的话，它就可以 track 到 social media 的 performance … Meta 那边的 API
// 过来的数据 … 它的 data 表格"): a month of the brands' posts and of their ads, as Meta counts them, with the task each post was
// made by. What Meta sends, read into rows; a post known by its link. Pure.

import { leftOut } from '@/lib/report/spend-merge'

export type Channel = 'facebook' | 'instagram'
export interface PostFigures { views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null }
export interface MetaPost extends PostFigures {
  id: string
  channel: Channel
  page: string
  /** The office's day. */
  day: string
  text: string
  kind: string
  url: string
}
/** A post the portal knows: a task's posted mark, or a content's link. */
export interface KnownPost { url: string; day: string; title: string; track: string | null; code: string | null; brand: string }
export interface PostRow extends PostFigures {
  id: string
  channel: Channel | null
  page: string
  day: string
  title: string
  kind: string
  url: string
  track: string | null
  code: string | null
  /** False: Meta gave no figures for it. */
  read: boolean
}

export interface AdRow {
  id: string; name: string; campaign: string; account: string; accountName: string
  spend: number; impressions: number; reach: number; clicks: number; messages: number
}
export interface Campaign { key: string; name: string; accountName: string; ads: AdRow[]; total: Sum }
export interface Sum { spend: number; impressions: number; clicks: number; messages: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const zero = (v: unknown) => num(v) ?? 0
const OFFICE_MS = 8 * 3600e3
const dayOf = (at: unknown) => {
  const t = Date.parse(str(at).replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))
  return Number.isFinite(t) ? new Date(t + OFFICE_MS).toISOString().slice(0, 10) : ''
}
const firstLine = (v: unknown) => str(v).split('\n').map(x => x.trim()).find(Boolean)?.slice(0, 140) ?? ''
const total = (v: unknown) => (isObj(v) && isObj(v.summary) ? num(v.summary.total_count) : null)

/** `insights.data` as { metric: its value }. Meta may send one metric twice — a Facebook post's reach over its lifetime, then
 *  day by day (2026-12-24: 239 people, then 0) — and the lifetime's is the post's; else the first. */
export function metricsOf(v: unknown): Record<string, number> {
  const list = isObj(v) && Array.isArray(v.data) ? v.data.filter(isObj) : []
  const out: Record<string, number> = {}
  for (const m of [...list.filter(x => x.period === 'lifetime'), ...list.filter(x => x.period !== 'lifetime')]) {
    const n = isObj(m.total_value) ? num(m.total_value.value) : Array.isArray(m.values) && isObj(m.values[0]) ? num(m.values[0].value) : null
    if (n !== null) out[str(m.name)] ??= n
  }
  return out
}

const FB_KIND: Record<string, string> = { added_video: 'Video', added_photos: 'Photo', shared_story: 'Shared', mobile_status_update: 'Post' }
export function facebookPost(v: unknown, page: string, figures?: Record<string, number>): MetaPost | null {
  if (!isObj(v) || !str(v.id) || !dayOf(v.created_time)) return null
  const url = str(v.permalink_url)
  return {
    id: str(v.id), channel: 'facebook', page, day: dayOf(v.created_time), text: firstLine(v.message), kind: /\/reel\//.test(url) ? 'Reel' : FB_KIND[str(v.status_type)] ?? 'Post', url,
    views: figures?.post_media_view ?? null, reach: figures?.post_total_media_view_unique ?? null,
    likes: total(v.reactions), comments: total(v.comments),
    // Meta leaves `shares` out of a post nobody shared; it comes with the post, whatever else is refused.
    shares: isObj(v.shares) ? num(v.shares.count) : 0, saves: null,
  }
}
const IG_KIND: Record<string, string> = { VIDEO: 'Video', IMAGE: 'Photo', CAROUSEL_ALBUM: 'Carousel' }
export function instagramPost(v: unknown, page: string, figures?: Record<string, number>): MetaPost | null {
  if (!isObj(v) || !str(v.id) || !dayOf(v.timestamp)) return null
  return {
    id: str(v.id), channel: 'instagram', page, day: dayOf(v.timestamp), text: firstLine(v.caption),
    kind: str(v.media_product_type) === 'REELS' ? 'Reel' : IG_KIND[str(v.media_type)] ?? 'Post', url: str(v.permalink),
    views: figures?.views ?? null, reach: figures?.reach ?? null, likes: num(v.like_count), comments: num(v.comments_count),
    shares: figures?.shares ?? null, saves: figures?.saved ?? null,
  }
}

/** What names a post in its link, however it was copied: "ig:DAbc", "fb:1234". Facebook's short share links name nothing. */
export function postKeys(url: string): string[] {
  let u: URL
  try { u = new URL(url) } catch { return [] }
  const host = u.hostname.toLowerCase().replace(/^(www|m|web|mbasic|l)\./, '')
  if (host === 'instagram.com') {
    const m = /\/(?:p|reel|reels|tv)\/([\w-]+)/.exec(u.pathname)
    return m ? [`ig:${m[1]}`] : []
  }
  if (host !== 'facebook.com' && host !== 'fb.watch') return []
  if (host === 'fb.watch' || /^\/share\//.test(u.pathname)) return []
  const out = [/\/(?:reel|videos|posts)\/(?:[^/]*\/)?([\w-]+)\/?$/.exec(u.pathname)?.[1], u.searchParams.get('story_fbid'), u.searchParams.get('v'), u.searchParams.get('fbid')]
  return out.filter((x): x is string => !!x).map(x => `fb:${x}`)
}
const keysOf = (p: MetaPost) => [...postKeys(p.url), ...(p.channel === 'facebook' && p.id.includes('_') ? [`fb:${p.id.split('_')[1]}`] : [])]
const channelOf = (url: string): Channel | null => (/instagram\.com/i.test(url) ? 'instagram' : /facebook\.com|fb\.watch/i.test(url) ? 'facebook' : null)

/** Meta's posts of the month, the newest first, each with its task; then the portal's own that Meta did not give. */
export function postRows(meta: readonly MetaPost[], known: readonly KnownPost[], from: string, to: string): PostRow[] {
  const at = new Map<string, KnownPost>()
  // The task's own mark wins over a content's: it is read first.
  for (const k of known) for (const key of postKeys(k.url)) if (!at.has(key)) at.set(key, k)
  const met = new Set<string>()
  const rows: PostRow[] = meta.filter(p => p.day >= from && p.day <= to).map(({ text, ...p }) => {
    const mine = keysOf(p as MetaPost).map(k => at.get(k)).find(Boolean)
    if (mine) met.add(mine.url)
    return { ...p, title: mine?.title || text || p.kind, track: mine?.track ?? null, code: mine?.code ?? null, read: true }
  })
  // Matched by any of its keys, whichever of the portal's two records it was.
  const seen = new Set(meta.flatMap(keysOf))
  for (const k of known) {
    if (met.has(k.url) || k.day < from || k.day > to || postKeys(k.url).some(x => seen.has(x)) || rows.some(r => !r.read && r.url === k.url)) continue
    rows.push({ id: k.url, channel: channelOf(k.url), page: k.brand, day: k.day, title: k.title, kind: 'Post', url: k.url, track: k.track, code: k.code, read: false,
      views: null, reach: null, likes: null, comments: null, shares: null, saves: null })
  }
  return rows.sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
}

/** What Meta did not give: whose; which figures ('' — the posts or the ads themselves); why, in its own words. */
export interface Refusal { who: string; what: string; why: string }
/** One line a reason, for everybody it holds for — Meta's words, without the links they end with. */
export function refusalLines(list: readonly Refusal[]): string[] {
  const each = new Map<string, Refusal>()
  for (const r of list) {
    const why = r.why.replace(/\s*Refer to https?:[\s\S]*$/, '').trim()
    const had = each.get(`${r.who}|${why}`)
    each.set(`${r.who}|${why}`, { who: r.who, what: [had?.what, r.what].filter(Boolean).join(', '), why })
  }
  const lines = new Map<string, string[]>()
  for (const r of each.values()) {
    const tail = `${r.what ? ` · ${r.what}` : ''}: ${r.why}`
    lines.set(tail, [...(lines.get(tail) ?? []), r.who])
  }
  return [...lines].map(([tail, who]) => `${who.join(', ')}${tail}`)
}

/** Likes, comments, shares and saves; null while the likes are not known — the rest alone would read as a quiet post. */
export const engagementOf = (p: PostFigures): number | null =>
  p.likes === null ? null : p.likes + (p.comments ?? 0) + (p.shares ?? 0) + (p.saves ?? 0)
export const sumOf = (rows: readonly PostRow[], of: (p: PostRow) => number | null) => {
  const l = rows.map(of).filter((n): n is number => n !== null)
  return l.length ? l.reduce((a, b) => a + b, 0) : null
}

/** Meta's insights at ad level; the campaigns the group's report leaves out (named PNG) are left out here too. */
export function adsOf(rows: readonly unknown[], account: { id: string; name: string }): AdRow[] {
  return rows.filter(isObj).flatMap(r => {
    const messages = (Array.isArray(r.actions) ? r.actions.filter(isObj) : []).find(a => a.action_type === 'onsite_conversion.messaging_conversation_started_7d')
    if (!str(r.ad_id) || leftOut(str(r.campaign_name))) return []
    return [{
      id: str(r.ad_id), name: str(r.ad_name) || str(r.ad_id), campaign: str(r.campaign_name) || '—', account: account.id, accountName: account.name,
      spend: zero(r.spend), impressions: zero(r.impressions), reach: zero(r.reach), clicks: zero(r.inline_link_clicks), messages: zero(messages?.value),
    }]
  })
}
export const totalOf = (ads: readonly AdRow[]): Sum => ads.reduce((t, a) => ({
  spend: Math.round((t.spend + a.spend) * 100) / 100, impressions: t.impressions + a.impressions, clicks: t.clicks + a.clicks, messages: t.messages + a.messages,
}), { spend: 0, impressions: 0, clicks: 0, messages: 0 })
/** Each account's campaigns, the most spent first, their ads the same. */
export function campaignsOf(ads: readonly AdRow[]): Campaign[] {
  const at = new Map<string, AdRow[]>()
  for (const a of ads) at.set(`${a.account}|${a.campaign}`, [...(at.get(`${a.account}|${a.campaign}`) ?? []), a])
  return [...at].map(([key, l]) => ({ key, name: l[0].campaign, accountName: l[0].accountName, ads: [...l].sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name)), total: totalOf(l) }))
    .sort((a, b) => b.total.spend - a.total.spend || a.name.localeCompare(b.name))
}
/** What one costs; null for none. */
export const costPer = (spend: number, n: number) => (n > 0 ? spend / n : null)
/** 1284 → "1,284"; unknown → "·". */
export const countWords = (n: number | null) => (n === null ? '·' : Math.round(n).toLocaleString('en-MY'))

/** `next`: there is a later month to go to. */
export interface MonthRange { month: string; from: string; to: string; next: boolean }
/** "2026-12" → its days, never after today; the month itself when it is not one (or still to come) is today's. */
export function monthRange(asked: string, today: string): MonthRange {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) && asked >= '2020-01' ? asked : today.slice(0, 7)
  const end = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10)
  return { month, from: `${month}-01`, to: end < today ? end : today, next: month < today.slice(0, 7) }
}
export const monthBeside = (month: string, by: number) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + by, 1)).toISOString().slice(0, 7)
