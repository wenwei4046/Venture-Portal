import 'server-only'
import { cache } from 'react'
import type { ManagedPage } from '@/lib/leads/pages'
import { managedPages } from '@/lib/leads/pages-server'
import { officeDay } from '@/lib/office-time'
import { metaKept, MetaRefusal } from '@/lib/report/meta-kept'
import { addMonths, indexBoard } from './board'
import { contentPosts } from './contents'
import { pageBrand, postRows, type KnownPost } from './performance'
import { kept } from './performance-kept'
import { POSTS_TAGS, readPosts, waitsUntil } from './performance-server'
import { monthEnd, type Days } from './range'
import { readBoard, readContents } from './server'
import { joinPosts, type Crowd, type PostRead, type Social } from './social'

/** The Pages, asked for once and kept a quarter of an hour; Meta busy, those it listed last. */
const listPages = async (): Promise<ManagedPage[] | null> => (await metaKept({
  key: ['mkt-pages-v1'], last: ['mkt-pages'], keep: 900, tag: POSTS_TAGS.now, wait: 8000,
  read: async () => {
    const list = await managedPages()
    if (!list) throw new MetaRefusal('Meta did not list the Pages.', true)
    return list
  },
})).got

/**
 * The brands' posts from Meta, each with the task or the content that made it, then the portal's own that Meta did not give —
 * for Performance and for an AI that asks (lib/mcp/toolkit/marketing.ts). A month at a time, whatever days are looked at, each
 * kept by itself (performance-server.ts), the portal's own five minutes (performance-kept.ts); the list of the Pages is asked for
 * once.
 */
export async function readPostRows(from: string, to: string, today: string): Promise<Omit<Social, 'posts' | 'crowds' | 'from'> & { posts: PostRead[]; pages: ManagedPage[] }> {
  const months: Days[] = []
  for (let m = addMonths(from, 0); m <= to; m = addMonths(m, 1)) months.push({ from: m, to: monthEnd(m) < today ? monthEnd(m) : today })
  const until = waitsUntil()
  const list = listPages()
  const [{ got: own }, pages, ...meta] = await Promise.all([kept(`posts ${from} ${to}`, () => knownPosts(from, to), k => !k.missing, { known: [], missing: true }), list, ...months.map(async m => readPosts(await list, m, m.to < today, until))])
  // An Instagram account is its Page's brand, whatever it calls itself.
  const brands = new Map<string, string>((pages ?? []).flatMap(p => (p.ig && p.name ? [[`@${p.ig.username}`, p.name] as const] : [])))
  const brandIs = (of: string) => pageBrand(brands.get(of) ?? of)
  return {
    posts: postRows(meta.flatMap(m => m.posts), own.known, from, to, brands), pages: pages ?? [], refused: [...new Set(meta.flatMap(m => m.refused))], tasksMissing: own.missing,
    gaps: meta.flatMap(m => m.gaps.map(g => ({ ...g, brand: g.of ? brandIs(g.of) : null }))), asked: (meta.at(-1)?.asked ?? []).map(({ of, ...a }) => ({ ...a, brand: brandIs(of) })),
    // The months before are settled: what the page says it was read at is the newest of them.
    readAt: meta.at(-1)?.readAt ?? null,
  }
}

/** The posts the portal knows of. Without the board or the contents the posts still stand, their tasks unsaid. */
async function knownPosts(from: string, to: string): Promise<{ known: KnownPost[]; missing: boolean }> {
  const none = (what: string) => (e: unknown) => {
    console.error(`[performance] ${what} not read:`, e instanceof Error ? e.message : e)
    return null
  }
  const [board, book] = await Promise.all([readBoard({ from, to }).catch(none('the board')), readContents().catch(none('the contents'))])
  const ix = board && indexBoard(board)
  return {
    known: [
      ...(board?.dates ?? []).flatMap(d => {
        const p = d.posted?.link ? board?.projects.find(x => x.id === d.project) : undefined
        return p && d.posted ? [{ url: d.posted.link, day: d.day, title: p.title, track: p.trackId, code: null, brand: ix?.sub(p.sub)?.name ?? '' }] : []
      }),
      ...(book ? contentPosts(book, at => officeDay(at).format('YYYY-MM-DD')) : []),
    ],
    missing: !board || !book,
  }
}

/** How many follow each Page and Instagram account today: Meta keeps no count of the days before. */
const crowdsOf = (pages: readonly ManagedPage[]): Crowd[] => pages.flatMap((p): Crowd[] => {
  const brand = pageBrand(p.name || p.id)
  return [{ net: 'facebook', brand, n: p.followers }, ...(p.ig ? [{ net: 'instagram' as const, brand, n: p.ig.followers }] : [])]
})

export const readSocial = cache(async (from: string, to: string, today: string): Promise<Social> => {
  const { posts, pages, ...rest } = await readPostRows(from, to, today)
  return { ...rest, from, posts: joinPosts(posts), crowds: crowdsOf(pages) }
})
