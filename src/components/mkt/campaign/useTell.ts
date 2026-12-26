'use client'

import { useCallback, useEffect, useRef } from 'react'
import { flash, FLASH_LONG } from '@/components/hrv/toast'

export type Tell = (words: string, undo?: () => void) => void
/** What did not reach the server, or came back from it as nothing at all. */
export const UNSAVED = 'It could not be saved. Please try again.'

/** Says what became of something at the foot of its page — or, where the page was left meanwhile (a photo on its way up, the
 * last words typed), in the shell, with the name of what it is about. */
export function useTell(say: Tell, name: string): Tell {
  const now = useRef({ say, name, here: true })
  now.current = { ...now.current, say, name }
  useEffect(() => {
    now.current.here = true
    return () => { now.current.here = false }
  }, [])
  return useCallback((words, undo) => {
    const { say: tell, name: of, here } = now.current
    if (here) tell(words, undo)
    else flash(`${of}: ${words}`, FLASH_LONG)
  }, [])
}
