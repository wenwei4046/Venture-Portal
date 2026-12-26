import RouteSkeleton from '@/components/layout/RouteSkeleton'
import MvLoading from '@/components/mkt/frame/Loading'

/** My Space on its way, and every page of Marketing's that has no boundary of its own. */
export default function Loading() {
  return <MvLoading><RouteSkeleton /></MvLoading>
}
