import type { Metadata, Viewport } from 'next'
import { readLogPage } from '@/lib/showroom-log/session'
import ShowroomLog from './_components/ShowroomLog'

export const dynamic = 'force-dynamic'
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }
export const metadata: Metadata = { title: 'Showroom visits', robots: { index: false, follow: false } }

/**
 * The showrooms' visit log (2026-12-30, mig 20261231090000): a link a showroom for its salespeople, who have no account here — who
 * served, no password. Public, outside the portal's layout; the database answers "closed" for a code that is not the
 * link's or while it is off. Never requirePage.
 */
export default async function ShowroomLogPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ShowroomLog code={code} {...await readLogPage(code)} />
}
