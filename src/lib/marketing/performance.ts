// What Meta says of the brands' posts, read into the shape Performance counts (social.ts), a post known by its link so the
// task or the content that made it is found (2026-12-24 — the user: "social media 的话，它就可以 track 到 social media 的
// performance"; the pages since Marketing View v2, 2026-12-27). Pure.

import { brandOf } from './outlets-of'
import type { Net, PostCount, PostKind, PostRead } from './social'

export interface MetaPost extends PostCount {
  id: string
  channel: Net
  page: string
  /** The office's day. */
  day: string
  text: string
  kind: PostKind
  url: string
  photo: string | null
}
/** A post the portal knows: a task's posted mark, or a content's link. */
export interface KnownPost { url: string; day: string; title: string; track: string | null; code: string | null; brand: string }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const OFFICE_MS = 8 * 3600e3
const dayOf = (at: unknown) => {
  const t = Date.parse(str(at).replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))
  return Number.isFinite(t) ? new Date(t + OFFICE_MS).toISOString().slice(0, 10) : ''
}
const firstLine = (v: unknown) => str(v).split('\n').map(x => x.trim()).find(Boolean)?.slice(0, 140) ?? ''
const total = (v: unknown) => (isObj(v) && isObj(v.summary) ? num(v.summary.total_count) : null)
const photoOf = (...v: unknown[]) => v.map(str).find(u => /^https:\/\//.test(u)) ?? null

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

const FB_KIND: Record<string, PostKind> = { added_video: 'video', added_photos: 'photo' }
export function facebookPost(v: unknown, page: string, figures?: Record<string, number>): MetaPost | null {
  if (!isObj(v) || !str(v.id) || !dayOf(v.created_time)) return null
  const url = str(v.permalink_url)
  return {
    id: str(v.id), channel: 'facebook', page, day: dayOf(v.created_time), text: firstLine(v.message), kind: /\/reel\//.test(url) ? 'reel' : FB_KIND[str(v.status_type)] ?? 'post', url,
    photo: photoOf(v.full_picture),
    views: figures?.post_media_view ?? null, reach: figures?.post_total_media_view_unique ?? null,
    likes: total(v.reactions), comments: total(v.comments),
    // Meta leaves `shares` out of a post nobody shared; it comes with the post, whatever else is refused.
    shares: isObj(v.shares) ? num(v.shares.count) : 0, saves: null,
  }
}
const IG_KIND: Record<string, PostKind> = { VIDEO: 'video', IMAGE: 'photo', CAROUSEL_ALBUM: 'deck' }
export function instagramPost(v: unknown, page: string, figures?: Record<string, number>): MetaPost | null {
  if (!isObj(v) || !str(v.id) || !dayOf(v.timestamp)) return null
  return {
    id: str(v.id), channel: 'instagram', page, day: dayOf(v.timestamp), text: firstLine(v.caption),
    kind: str(v.media_product_type) === 'REELS' ? 'reel' : IG_KIND[str(v.media_type)] ?? 'post', url: str(v.permalink),
    // A film's own address is the film; its picture is the thumbnail.
    photo: photoOf(v.thumbnail_url, str(v.media_type) === 'VIDEO' ? null : v.media_url),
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
const channelOf = (url: string): Net | null => (/instagram\.com/i.test(url) ? 'instagram' : /facebook\.com|fb\.watch/i.test(url) ? 'facebook' : null)

/** Whose a Page is: one of the group's brands by its name, else its own. */
export const pageBrand = (name: string) => brandOf({ id: name, name: name.replace(/^@/, ''), crmBrand: null })

/** Meta's posts of some days, each with the task that made it; then the portal's own that Meta did not give. */
export function postRows(meta: readonly MetaPost[], known: readonly KnownPost[], from: string, to: string, brands: ReadonlyMap<string, string> = new Map()): PostRead[] {
  const at = new Map<string, KnownPost>()
  // The task's own mark wins over a content's: it is read first.
  for (const k of known) for (const key of postKeys(k.url)) if (!at.has(key)) at.set(key, k)
  const met = new Set<string>()
  const rows: PostRead[] = meta.filter(p => p.day >= from && p.day <= to).map(({ channel, ...p }) => {
    const mine = keysOf({ channel, ...p }).map(k => at.get(k)).find(Boolean)
    if (mine) met.add(mine.url)
    return { ...p, net: channel, brand: pageBrand(brands.get(p.page) ?? p.page), title: mine?.title || p.text, track: mine?.track ?? null, code: mine?.code ?? null, read: true }
  })
  // Matched by any of its keys, whichever of the portal's two records it was.
  const seen = new Set(meta.flatMap(keysOf))
  for (const k of known) {
    if (met.has(k.url) || k.day < from || k.day > to || postKeys(k.url).some(x => seen.has(x)) || rows.some(r => !r.read && r.url === k.url)) continue
    rows.push({ id: k.url, net: channelOf(k.url), page: k.brand, brand: pageBrand(k.brand), day: k.day, title: k.title, text: '', kind: 'post', url: k.url, photo: null, track: k.track, code: k.code, read: false,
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
    each.set(`${r.who}|${why}`, { who: r.who, what: [...new Set([had?.what, r.what].flatMap(x => x?.split(', ') ?? []).filter(Boolean))].join(', '), why })
  }
  const lines = new Map<string, string[]>()
  for (const r of each.values()) {
    const tail = `${r.what ? ` · ${r.what}` : ''}: ${r.why}`
    lines.set(tail, [...(lines.get(tail) ?? []), r.who])
  }
  return [...lines].map(([tail, who]) => `${who.join(', ')}${tail}`)
}

/** "2026-12" → its days, never after today; the month itself when it is not one (or still to come) is today's. */
export function monthRange(asked: string, today: string): { month: string; from: string; to: string } {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) && asked >= '2020-01' ? asked : today.slice(0, 7)
  const end = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10)
  return { month, from: `${month}-01`, to: end < today ? end : today }
}
