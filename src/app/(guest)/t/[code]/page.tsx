import type { Metadata } from 'next'
import { readPicMinutes, readPicPage } from '@/lib/marketing/pic-server'
import PicMinutes from './_components/PicMinutes'
import PicPage from './_components/PicPage'
import { MARKETING_NAME } from '@/lib/company'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `${MARKETING_NAME} · Project tracking`,
  robots: { index: false, follow: false },
}

/**
 * The PIC's link (2026-10-23, Marketing ⑤-1 — `PIC Link.dc.html`): public, no sign-in, outside the portal's layout,
 * as the guest link. The code in the address is the only key; the database answers "closed" for a wrong one, a project
 * never sent or cancelled. Never requirePage — there is no account here. Minutes that stand on their own have a code of
 * their own (2026-12-27): the same address, a page of theirs.
 */
export default async function PicLinkPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const [page, minutes] = await Promise.all([readPicPage(code), readPicMinutes(code)])
  return minutes && !page ? <PicMinutes code={code} initial={minutes} /> : <PicPage code={code} initial={page} />
}
