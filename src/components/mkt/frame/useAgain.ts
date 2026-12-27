'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { askedAgain } from '@/lib/route-freshen'
import { MINUTE } from '../shell/pulse'

/** The open page read again: when it is asked for — a step was refused, so what the page shows is not so any more — and when
 * the window comes back a minute or more after the page was read last (the server draws the whole of it). It waits while something is under way (`busy`, asked
 * after every drawing): a list that is open, a card that is held, a step or a file on its way. `read`: how, where the page
 * does not come from the server — a task open inside a campaign. No Server Action (speed.md). */
export function useAgain(busy: () => boolean, read?: () => void): () => void {
  const router = useRouter()
  const due = useRef(false)
  const at = useRef(0)
  useEffect(() => { at.current = Date.now() }, [])
  const [, draw] = useState(0)
  const ask = useCallback(() => {
    due.current = true
    draw(n => n + 1)
  }, [])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - at.current >= MINUTE) ask() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [ask])
  useEffect(() => {
    if (!due.current || busy()) return
    due.current = false
    at.current = Date.now()
    if (read) read()
    else {
      askedAgain(performance.now())
      router.refresh()
    }
  })
  return ask
}
