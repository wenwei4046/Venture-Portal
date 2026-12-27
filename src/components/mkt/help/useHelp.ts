'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { HELP, helpIn, withHelp } from '@/lib/marketing/help'

/** Whom the address says one works for, and the way in and out: it changes in place — a state of the page, no place of its own —, so
 * Back leads where it led, and nothing is read for it. Whether one may is the page's to say. */
export function useHelp(): { asked: string | null; go: (who: string | null, at?: string) => void } {
  const params = useSearchParams()
  const go = useCallback((who: string | null, at?: string) => {
    const { pathname, search, hash } = window.location
    window.history.replaceState(null, '', withHelp(at ?? `${pathname}${search}${hash}`, who))
  }, [])
  return { asked: helpIn(params?.get(HELP)), go }
}
