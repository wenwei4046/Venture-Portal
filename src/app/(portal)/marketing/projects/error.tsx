'use client'

import { useEffect } from 'react'
import MvLoading from '@/components/mkt/frame/Loading'
import f from '@/components/mkt/frame/frame.module.css'

/** This page did not load: said on its own sheet, its bar — and with it the menu — still there. My Space's, and every page of
 * Marketing's without one of its own (marketing/error.tsx). */
export default function MarketingWorkError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[marketing error boundary]', error)
  }, [error])
  return (
    <MvLoading>
      <div className={`${f.mv} ${f.wrong}`} data-mv="">
        <h2>This page didn’t load</h2>
        {error.digest ? <small>Reference {error.digest}</small> : null}
        <button type="button" className={`${f.btn} ${f.dark}`} onClick={reset}>Try again</button>
      </div>
    </MvLoading>
  )
}
