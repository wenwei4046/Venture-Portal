'use client'

import RouteSkeleton from '@/components/layout/RouteSkeleton'
import { useFrame } from '@/components/mkt/frame/Bar'
import MvLoading from '@/components/mkt/frame/Loading'

/** In Marketing's shell the page brings its own bar (2026-12-27): it stands already. In every other view, on its sheet. */
export default function Loading() {
  return useFrame().bell !== null ? <MvLoading><RouteSkeleton /></MvLoading> : <RouteSkeleton />
}
