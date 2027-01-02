'use client'

import { useEffect } from 'react'
import { pageBroke } from './page-crash'

/** For an error page: every `error.tsx` calls it, or hands on one that does. */
export function usePageCrash(error: Error & { digest?: string }): void {
  useEffect(() => pageBroke(error), [error])
}
