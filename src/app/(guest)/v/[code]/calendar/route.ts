import { readLogCalendar } from '@/lib/showroom-log/session'

/**
 * GET /v/<code>/calendar?seen=<mark> — who is booked to the link's showroom (2027-01-02, mig 20270107100000), asked each minute while its
 * page is looked at. The mark is of what the page has: the same still, the answer is {"same":true} and nothing else. Read-only, so a GET, as
 * the ads are: a Server Action would wait its turn behind a save. The database asks the link's code and the name's token.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params, seen = new URL(request.url).searchParams.get('seen') ?? ''
  try {
    return Response.json(await readLogCalendar(code, /^[0-9a-f]{32}$/.test(seen) ? seen : ''), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch { return Response.json({}, { status: 503, headers: { 'Cache-Control': 'private, no-store' } }) }
}
