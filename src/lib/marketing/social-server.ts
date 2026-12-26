import 'server-only'
import { cache } from 'react'
import { managedPages } from '@/lib/leads/pages-server'
import { officeDay } from '@/lib/office-time'
import { addMonths, indexBoard } from './board'
import { contentPosts } from './contents'
import { pageBrand, postRows, type KnownPost } from './performance'
import { readPosts } from './performance-server'
import { monthEnd } from './range'
import { readBoard, readContents } from './server'
import { joinPosts, type Crowd, type PostRead, type Social } from './social'

/**
 * The brands' posts from Meta, each with the task or the content that made it, then the portal's own that Meta did not give —
 * for Performance and for an AI that asks (lib/mcp/toolkit/marketing.ts). A month at a time, whatever days are looked at: this
 * one's figures are kept a quarter of an hour, those of a month that is over six hours.
 */
const KEEP = { now: 900, past: 21600 } as const

export async function readPostRows(from: string, to: string, today: string): Promise<{ posts: PostRead[]; refused: string[] }> {
  const months: { from: string; to: string }[] = []
  for (let m = addMonths(from, 0); m <= to; m = addMonths(m, 1)) months.push({ from: m, to: monthEnd(m) < today ? monthEnd(m) : today })
  const [board, book, pages, ...meta] = await Promise.all([
    readBoard({ from, to }), readContents(), managedPages(),
    ...months.map(m => readPosts(m.from, m.to, m.to === today ? KEEP.now : KEEP.past)),
  ])
  const ix = indexBoard(board)
  const known: KnownPost[] = [
    ...board.dates.flatMap(d => {
      const p = d.posted?.link ? board.projects.find(x => x.id === d.project) : undefined
      return p && d.posted ? [{ url: d.posted.link, day: d.day, title: p.title, track: p.trackId, code: null, brand: ix.sub(p.sub)?.name ?? '' }] : []
    }),
    ...contentPosts(book, at => officeDay(at).format('YYYY-MM-DD')),
  ]
  // An Instagram account is its Page's brand, whatever it calls itself.
  const brands = new Map((pages ?? []).flatMap(p => (p.ig && p.name ? [[`@${p.ig.username}`, p.name] as const] : [])))
  return { posts: postRows(meta.flatMap(m => m.posts), known, from, to, brands), refused: [...new Set(meta.flatMap(m => m.refused))] }
}

/** How many follow each Page and Instagram account today: Meta keeps no count of the days before. */
async function readCrowds(): Promise<Crowd[]> {
  const pages = await managedPages()
  return (pages ?? []).flatMap((p): Crowd[] => {
    const brand = pageBrand(p.name || p.id)
    return [{ net: 'facebook', brand, n: p.followers }, ...(p.ig ? [{ net: 'instagram' as const, brand, n: p.ig.followers }] : [])]
  })
}

export const readSocial = cache(async (from: string, today: string): Promise<Social> => {
  const [{ posts, refused }, crowds] = await Promise.all([readPostRows(from, today, today), readCrowds()])
  return { posts: joinPosts(posts), crowds, refused }
})
