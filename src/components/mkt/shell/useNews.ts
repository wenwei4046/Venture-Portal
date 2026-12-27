'use client'

import { useEffect, useRef, useState } from 'react'
import { drawnByWrite, FRESH_MS } from '@/lib/fresh'

/** A write says so twice: the page that made it, and the shell the server drew again with its answer. */
const ONCE_MS = 400

/** When what is read beside a page — the menu's counts, the buddies' work, the comments — is due again (lib/fresh.ts): another number
 * after a write (`drawn`: the shell drawn again; `mkt:shell-reload`: a page that changed what is counted and drew nothing), and with
 * another page or as the window is looked at again once the last time was a minute ago. */
export function useNews(drawn: object, page: string): number {
  const [n, setN] = useState(0)
  const [due] = useState(() => {
    let at = Date.now()
    return (age: number) => {
      if (Date.now() - at < age) return
      at = Date.now()
      setN(x => x + 1)
    }
  })
  const was = useRef(drawn)
  useEffect(() => {
    const written = was.current !== drawn && drawnByWrite(drawn)
    was.current = drawn
    due(written ? ONCE_MS : FRESH_MS)
  }, [drawn, page, due])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') due(FRESH_MS) }
    const told = () => due(ONCE_MS)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('mkt:shell-reload', told)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('mkt:shell-reload', told)
    }
  }, [due])
  return n
}
