import { readLogAds } from '@/lib/showroom-log/session'

/**
 * GET /v/<code>/ads — what runs for the link's showroom (2026-12-31). Read-only, so a GET, as /member/crm-ad-figures is: a Server
 * Action waits its turn, and Meta may take 12 s — picking a name or saving a visit stood behind it. The database asks the
 * link's code and the name's token, as before.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const ads = await readLogAds(code).catch(() => null)
  return Response.json({ ads }, { headers: { 'Cache-Control': 'private, no-store' } })
}
