import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { mktAppPlace } from '@/lib/one-app'
import { openTarget } from '@/lib/push/notices'

export const dynamic = 'force-dynamic'

/**
 * `/mkt-app`, the Marketing app's one address until 2026-12-27. Its screens are Marketing's own pages now, at theirs
 * (components/mkt/shell/MktShell.tsx draws the app round them on a phone); what still names this one — a notice on a phone's
 * lock screen, a page kept open — is led to the page it meant.
 */
export default async function MktAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser()
  if (!user) redirect('/login?next=/mkt-app')
  const { open, talk } = await searchParams
  redirect(mktAppPlace(user, openTarget(typeof open === 'string' ? open : null), typeof talk === 'string' ? talk : null))
}
