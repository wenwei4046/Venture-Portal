'use client'

import { useEffect } from 'react'
import { logPageCrash } from './page-view'

/**
 * For a page's error boundary: says in the console what broke, and writes down that the page broke off in the browser (System Health ›
 * Problems). What broke on the server comes with its number, and has been told there (src/instrumentation.ts). A piece that is not there any
 * more is no fault of the page: a new version went live, and the window still has the old one.
 */
export function usePageCrash(error: Error & { digest?: string }): void {
  useEffect(() => {
    console.error('[page did not open]', error)
    if (!error.digest && error.name !== 'ChunkLoadError') logPageCrash(window.location.pathname, /^\w{1,40}$/.test(error.name) ? error.name : 'Error')
  }, [error])
}
