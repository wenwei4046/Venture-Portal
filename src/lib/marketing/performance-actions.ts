'use server'

import { refresh, unstable_cache, updateTag } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { opensPage } from '@/lib/page-tabs'
import { SPEND_TAGS } from '@/lib/report/live-spend'
import { ADS_TAGS } from './ads-server'
import { letGoOfRows } from './performance-kept'
import { POSTS_TAGS } from './performance-server'

/**
 * Performance's *Read again* (2026-12-27): what Meta said is kept some minutes (ads-server.ts, performance-server.ts and the
 * report's live-spend.ts), so drawing the page anew alone would show the same numbers. This lets go of what can still have
 * changed — the last three days' figures, what runs, this month's posts — and answers with the page, which then asks Meta. With
 * `past`, of the closed months too: they are what is looked at, or something of them was not given. It writes nothing and asks
 * Meta for each of them once in five minutes at most, whoever presses and on whichever server; in between the page is only
 * drawn again, with what the database says now — its rows are kept some minutes too (performance-kept.ts) and let go here. A page
 * that is not open to whoever asks has no such button: nothing is done.
 */
const GAP_S = 300

/** The first to ask for it in five minutes. A stamp that is over is handed out once more while a new one is kept behind it. */
async function first(tag: string): Promise<boolean> {
  const now = Date.now()
  const last = await unstable_cache(async () => Date.now(), ['meta-read-again', tag], { revalidate: GAP_S })()
  return last >= now || now - last >= GAP_S * 1000
}
async function letGo(tags: readonly string[]): Promise<void> {
  const mine = await Promise.all(tags.map(async t => ((await first(t)) ? [t] : [])))
  const due = mine.flat()
  if (due.length) due.forEach(t => updateTag(t))
  else refresh()
}

/** On Overview and Ads: what the ads cost and brought, by outlet and by ad — and Overview's posts. */
export async function readAdsAgain({ posts, past }: { posts: boolean; past: boolean }): Promise<void> {
  const { tabs } = await requireActionOn(['/marketing/performance', '/marketing/performance/ads'], 'marketing', 'view')
  if (!opensPage(tabs, '/marketing/performance') && !opensPage(tabs, '/marketing/performance/ads')) return
  letGoOfRows()
  await letGo([SPEND_TAGS.recent, ADS_TAGS.recent, ...(posts ? [POSTS_TAGS.now] : []), ...(past ? [SPEND_TAGS.old, ADS_TAGS.old, ...(posts ? [POSTS_TAGS.past] : [])] : [])])
}

/** On Products: 2990's orders and the visit logs, the database's own. */
export async function readGoodsAgain(): Promise<void> {
  const { tabs } = await requireActionOn('/marketing/performance/products', 'marketing', 'view')
  if (!opensPage(tabs, '/marketing/performance/products')) return
  letGoOfRows()
  refresh()
}

/** On Social Media: the posts. */
export async function readPostsAgain({ past }: { past: boolean }): Promise<void> {
  const { tabs } = await requireActionOn('/marketing/performance/social', 'marketing', 'view')
  if (!opensPage(tabs, '/marketing/performance/social')) return
  letGoOfRows()
  await letGo([POSTS_TAGS.now, ...(past ? [POSTS_TAGS.past] : [])])
}
