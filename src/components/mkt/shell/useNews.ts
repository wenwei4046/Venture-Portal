'use client'

import { useEffect, useRef, useState } from 'react'
import { drawnByWrite, FRESH_MS } from '@/lib/fresh'

/** A write says so twice, one after the other: the page that made it, and the shell the server drew again with its answer. Both are
 * waited for, so it is read once — and one that comes while that is being read is read after it. */
export const ONCE_MS = 150

/** When what is read beside a page — the menu's counts, the buddies' work, the comments — is due again (lib/fresh.ts): another number
 * after a write (`drawn`: the shell drawn again; `mkt:shell-reload`: a page that changed what is counted and drew nothing), and with
 * another page or as the window is looked at again once the last time was a minute ago. */
export function useNews(drawn: object, page: string): number {
  const [n, setN] = useState(0)
  const [due] = useState(() => {
    let at = Date.now()
    let timer = 0
    const read = () => {
      window.clearTimeout(timer)
      timer = 0
      at = Date.now()
      setN(x => x + 1)
    }
    return {
      written: () => { timer ||= window.setTimeout(read, ONCE_MS) },
      old: () => { if (Date.now() - at >= FRESH_MS) read() },
      off: () => { window.clearTimeout(timer); timer = 0 },
    }
  })
  const was = useRef(drawn)
  useEffect(() => {
    const written = was.current !== drawn && drawnByWrite(drawn)
    was.current = drawn
    if (written) due.written()
    else due.old()
  }, [drawn, page, due])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') due.old() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('mkt:shell-reload', due.written)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('mkt:shell-reload', due.written)
      due.off()
    }
  }, [due])
  return n
}
