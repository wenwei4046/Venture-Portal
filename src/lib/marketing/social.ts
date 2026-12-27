// Performance › Social Media (Marketing View v2, note 13): the brands' posts, each on the platforms it stands on, with what
// people did — counted for any days, any brand, any platform. What Meta does not give is not known, never 0. Facebook and
// Instagram are all there is a feed of. Pure.

import { listed, type Gap } from './gaps'
import type { Days } from './range'

export type Net = 'facebook' | 'instagram'
export const NETS: Record<Net, { name: string; hue: string }> = {
  facebook: { name: 'Facebook', hue: 'var(--mv-net-fb)' },
  instagram: { name: 'Instagram', hue: 'var(--mv-net-ig)' },
}
export const NET_KEYS: readonly Net[] = ['facebook', 'instagram']

export type PostKind = 'reel' | 'video' | 'deck' | 'photo' | 'post'
export const POST_KINDS: Record<PostKind, string> = { reel: 'Reel', video: 'Video', deck: 'Carousel', photo: 'Photo', post: 'Post' }
export const isFilm = (k: PostKind): boolean => k === 'reel' || k === 'video'

/** What a post did on one platform; null: Meta does not say. */
export interface PostCount {
  views: number | null
  reach: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
}
export interface PostOn extends PostCount {
  id: string
  page: string
  url: string
}
export interface SocialPost {
  id: string
  day: string
  title: string
  kind: PostKind
  brand: { code: string; name: string }
  photo: string | null
  /** The task or the content it was made by. */
  track: string | null
  code: string | null
  on: Partial<Record<Net, PostOn>>
  /** Where it was marked posted, when Meta gave no figures for it. */
  link: string | null
}
/** How many follow a brand on a platform. */
export interface Crowd {
  net: Net
  brand: { code: string; name: string }
  n: number | null
}
type Brand = SocialPost['brand']
/** What did not come of an account; no brand: the accounts themselves were not listed. */
export interface SocialGap extends Gap {
  net: Net
  brand: Brand | null
}
/** When an account was asked for its newest posts; null: it gave none of them. `late`: Meta did not answer just now, these are the last it said. */
export interface SocialAsked {
  net: Net
  brand: Brand
  at: number | null
  late: boolean
}
export interface Social {
  /** The first day the posts were read from. */
  from: string
  posts: SocialPost[]
  crowds: Crowd[]
  /** What Meta did not give, and why, in its own words. */
  refused: string[]
  gaps: SocialGap[]
  asked: SocialAsked[]
  /** Marketing's own tasks and contents could not be read: which of them made a post is then not said. */
  tasksMissing: boolean
  /** When Meta was asked; null when it gave nothing. */
  readAt: number | null
}

/** One post of one platform, as it was read. */
export interface PostRead extends PostCount {
  id: string
  net: Net | null
  page: string
  brand: { code: string; name: string }
  day: string
  title: string
  /** The first line of what it says: the same on two platforms, it is one post. */
  text: string
  kind: PostKind
  url: string
  photo: string | null
  track: string | null
  code: string | null
  /** False: the portal's own record of a post Meta did not give. */
  read: boolean
}
const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** The same words by the same brand within a day of each other, on another platform, are one post in two places. */
export function joinPosts(list: readonly PostRead[]): SocialPost[] {
  const out: (SocialPost & { said: string })[] = []
  for (const p of [...list].sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id))) {
    const net = p.read ? p.net : null
    const said = plain(p.text)
    const near = (d: string) => Math.abs(Date.parse(d) - Date.parse(p.day)) <= 864e5
    const twin = net && said.length > 3 ? out.find(x => !x.on[net] && Object.keys(x.on).length > 0 && x.said === said && x.brand.code === p.brand.code && near(x.day)) : undefined
    const on = net ? { [net]: { id: p.id, page: p.page, url: p.url, views: p.views, reach: p.reach, likes: p.likes, comments: p.comments, shares: p.shares, saves: p.saves } } : {}
    if (twin) {
      Object.assign(twin.on, on)
      twin.photo ??= p.photo
      twin.track ??= p.track
      twin.code ??= p.code
      if (p.track || p.code) twin.title = p.title
      if (p.kind === 'reel' || twin.kind === 'post') twin.kind = p.kind
      continue
    }
    out.push({ id: p.id, day: p.day, title: p.title, kind: p.kind, brand: p.brand, photo: p.photo, track: p.track, code: p.code, on, link: net ? null : p.url || null, said })
  }
  return out.map(({ said: _said, ...p }) => p)
}

/** Whose they are, in words: a platform all of whose accounts are among them, else a brand there. `brand`: of one alone. */
export function whose(l: readonly { net: Net; brand: Brand | null }[], all: readonly { net: Net; brand: Brand }[], brand = ''): string {
  return listed(NET_KEYS.flatMap(net => {
    const of = (x: { net: Net; brand: Brand | null }) => x.net === net && (!brand || !x.brand || x.brand.code === brand)
    const mine = l.filter(of)
    if (!mine.length) return []
    const whole = mine.some(x => !x.brand) || all.filter(of).every(x => mine.some(m => m.brand?.code === x.brand.code))
    return whole ? [NETS[net].name] : mine.map(x => `${x.brand!.name} on ${NETS[net].name}`)
  }))
}

export type Figure = keyof PostCount | 'eng' | 'posts'
/** What a figure is made of: any of them missing, it is not held against one that has it. */
export const PARTS: Record<Figure, readonly (keyof PostCount)[]> = {
  views: ['views'], reach: ['reach'], likes: ['likes'], comments: ['comments'], shares: ['shares'], saves: ['saves'], eng: ['likes', 'comments', 'shares', 'saves'], posts: [],
}
/** …and what it cannot be told without: engagement begins with who liked it (`engOn`). */
export const HEART: Record<Figure, readonly (keyof PostCount)[]> = { ...PARTS, eng: ['likes'] }
/** Of one platform: what people did — once it is known who liked it, or it would read as a quiet post. */
const engOn = (c: PostCount) => (c.likes === null ? null : c.likes + (c.comments ?? 0) + (c.shares ?? 0) + (c.saves ?? 0))
const add = (l: (number | null | undefined)[]): number | null => {
  const known = l.filter((n): n is number => n !== null && n !== undefined)
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}
/** A figure of a post on the platforms asked; null where none of them gives it. */
export function ofPost(p: SocialPost, what: Figure, nets: readonly Net[]): number | null {
  const on = nets.flatMap(k => p.on[k] ?? [])
  return what === 'posts' ? on.length || Number(!!p.link) : what === 'eng' ? add(on.map(engOn)) : add(on.map(c => c[what]))
}
export const sumPosts = (l: readonly SocialPost[], what: Figure, nets: readonly Net[]): number | null => add(l.map(p => ofPost(p, what, nets)))
/** Engagement out of views, of the posts and platforms that give both. */
export function rateOf(l: readonly SocialPost[], nets: readonly Net[]): number | null {
  const both = l.flatMap(p => nets.flatMap(k => p.on[k] ?? [])).filter(c => c.views !== null && c.likes !== null)
  const views = add(both.map(c => c.views))
  return views ? (add(both.map(engOn)) ?? 0) / views : null
}

/** The posts of some days, a brand's, on the platforms asked, that say what is searched for. */
export function postsIn(l: readonly SocialPost[], { days, brand = '', nets, q = '' }: { days: Days; brand?: string; nets: readonly Net[]; q?: string }): SocialPost[] {
  const words = plain(q)
  return l.filter(p => p.day >= days.from && p.day <= days.to && (!brand || p.brand.code === brand) && (nets.some(k => p.on[k]) || (!!p.link && nets.length === NET_KEYS.length))
    && (!words || plain(`${p.title} ${p.brand.name} ${POST_KINDS[p.kind]} ${p.track ?? ''}`).includes(words)))
}

export type PostSort = Exclude<Figure, 'posts'> | 'rate' | 'day'
/** What is asked for first; a post it is not known of goes last. */
export function sortPosts(l: readonly SocialPost[], by: PostSort, nets: readonly Net[]): SocialPost[] {
  const of = (p: SocialPost) => (by === 'rate' ? rateOf([p], nets) : by === 'day' ? null : ofPost(p, by, nets))
  return [...l].sort((a, b) => (by === 'day' ? 0 : (of(b) ?? -1) - (of(a) ?? -1)) || b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
}
/** The figure to open with: the first there is anything of. */
export const firstKnown = (l: readonly SocialPost[]): 'views' | 'eng' | 'posts' => (['views', 'eng', 'posts'] as const).find(k => k === 'posts' || sumPosts(l, k, NET_KEYS) !== null) ?? 'posts'

/** "10,241" → "10K", over a bar. */
export function short(x: number): string {
  const one = (v: number) => v.toFixed(1).replace(/\.0$/, '')
  return x >= 1e6 ? `${one(x / 1e6)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}K` : x >= 1e3 ? `${one(x / 1e3)}K` : Math.round(x).toLocaleString('en-US')
}
