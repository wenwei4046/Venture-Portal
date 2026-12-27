'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { pageIsOld, readingAgain } from '@/lib/fresh'

/** The open page read again: when it is asked for — a step was refused, so what the page shows is not so any more — and when
 * the window comes back to one that was read a minute ago or longer (lib/fresh.ts: somebody who only fetched a word from the next
 * window is not kept waiting for it). It waits while something is under way (`busy`, asked
 * after every drawing): a list that is open, a card that is held, a step or a file on its way. `read`: how, where the page
 * does not come from the server — a task open inside a campaign. No Server Action (speed.md). */
export function useAgain(busy: () => boolean, read?: () => void): () => void {
  const router = useRouter()
  const due = useRef<'asked' | 'back' | null>(null)
  const [, draw] = useState(0)
  const want = useCallback((why: 'asked' | 'back') => {
    if (due.current !== 'asked') due.current = why
    draw(n => n + 1)
  }, [])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && pageIsOld()) want('back') }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [want])
  useEffect(() => {
    const why = due.current
    if (!why || busy()) return
    due.current = null
    if (read) return read()
    if (why === 'back') readingAgain()
    router.refresh()
  })
  return useCallback(() => want('asked'), [want])
}
