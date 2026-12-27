'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { talkHref } from '@/lib/marketing/talk'
import { askCounts, openTalk, useTalkNews } from '../talk/store'

/** What one of them brings: a comment by its own id, and the way to it. */
export interface Letter { id: string; open: () => void }

/** The newest comment nobody has read for this login (Marketing View v2, notes 04 and 07), asked again with each page and each write.
 * Opening its conversation is what marks it read, here as from everywhere: nothing is written by bringing it. */
export default function BuddyNews({ beat, onNews }: { beat: unknown; onNews: (n: Letter | null) => void }) {
  const news = useTalkNews()
  const router = useRouter()
  useEffect(() => { void askCounts() }, [beat])
  useEffect(() => {
    onNews(news && { id: news.say, open: () => { if (!openTalk(news.code, news.thread)) router.push(talkHref(news.code, news.thread)) } })
  }, [news, onNews, router])
  return null
}
