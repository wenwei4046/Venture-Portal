'use client'

import { useOnTheScreen } from '@/components/layout/RouteSkeleton'
import More from '@/components/mkt-app/More'

/** It reads nothing: it stands at once. */
export default function Loading() {
  useOnTheScreen()
  return <More />
}
