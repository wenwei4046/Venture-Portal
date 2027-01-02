'use client'

import { useCallback, useEffect, useRef } from 'react'

/**
 * A voice note's words are there a few seconds after it (mig 20270109100000). The database says on `leads:inbox` which chats they came to (`words`), never
 * what was said; the chat that is open is read again, or once its screen is looked at. Nothing asks on a clock.
 */
export function useVoiceWords(open: string | null, read: (id: string) => void): (message: { payload?: unknown }) => void {
  const now = useRef({ open, read })
  useEffect(() => { now.current = { open, read } })
  return useCallback(message => {
    const chats = (message.payload as { chats?: unknown } | undefined)?.chats, id = now.current.open
    if (!id || !Array.isArray(chats) || !chats.includes(id)) return
    const again = () => { if (now.current.open === id) now.current.read(id) }
    if (document.visibilityState === 'visible') again()
    else document.addEventListener('visibilitychange', again, { once: true })
  }, [])
}
