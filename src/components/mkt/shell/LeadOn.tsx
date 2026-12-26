'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Another page stands for this one: there, with what the address asked to open on it (`#talk-…`, `#now`) — which only the
 * browser knows, so no redirect of the server's can take it along. */
export default function LeadOn({ to }: { to: string }) {
  const router = useRouter()
  useEffect(() => { router.replace(to + window.location.hash) }, [router, to])
  return null
}
