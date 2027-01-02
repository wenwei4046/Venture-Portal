'use client'

import { useEffect } from 'react'
import NextGlobalError from 'next/dist/client/components/builtin/global-error'

/**
 * Where the frame itself breaks — a menu, a bar, a phone app's shell — and no page of it opens: Next's own screen, as it always was, and now
 * it is written down too (2027-01-02, System Health). This comes along with every page, customers' among them, so what writes it is
 * fetched only then.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    import('@/lib/page-crash').then(({ pageBroke }) => pageBroke(error), () => undefined)
  }, [error])
  return <NextGlobalError error={error} />
}
