import 'server-only'

import { officeDay } from '@/lib/office-time'
import { indexBoard } from '@/lib/marketing/board'
import { contentPosts } from '@/lib/marketing/contents'
import { postRows, type KnownPost, type MonthRange, type PostRow } from '@/lib/marketing/performance'
import { readPosts } from '@/lib/marketing/performance-server'
import { readBoard, readContents } from '@/lib/marketing/server'

/** A month's posts as Performance draws them — and an AI reads them (lib/mcp/toolkit/marketing.ts): Meta's, each with the
 * task or the content that made it, then the portal's own that Meta did not give. */
export async function readMonthPosts(range: MonthRange): Promise<{ posts: PostRow[]; refused: string[] }> {
  const [board, book, meta] = await Promise.all([readBoard(range), readContents(), readPosts(range.from, range.to)])
  const ix = indexBoard(board)
  const known: KnownPost[] = [
    ...board.dates.flatMap(d => {
      const p = d.posted?.link ? board.projects.find(x => x.id === d.project) : undefined
      return p && d.posted ? [{ url: d.posted.link, day: d.day, title: p.title, track: p.trackId, code: null, brand: ix.sub(p.sub)?.name ?? '' }] : []
    }),
    ...contentPosts(book, at => officeDay(at).format('YYYY-MM-DD')),
  ]
  return { posts: postRows(meta.posts, known, range.from, range.to), refused: meta.refused }
}
