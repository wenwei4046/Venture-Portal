'use client'

import { useFrame } from '@/components/mkt/frame/Bar'
import PortalError from '../error'
import MarketingError from '../marketing/projects/error'

/** This page did not load: in Marketing's shell under its own bar — the way to the menu —, in every other view as the portal says it. */
export default function ClaimError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return useFrame().bell !== null ? <MarketingError {...props} /> : <PortalError {...props} />
}
