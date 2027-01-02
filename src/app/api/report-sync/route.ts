import { timingSafeEqual } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { NO_OUTLET, syncAllSheets } from '@/lib/report/sheet-cron'
import { begin } from '@/lib/system-health/check-in'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-10; was 15 — the owner: "改成 5 分钟"): the showrooms' Google Sheets into the Sales & Marketing Report (Lead View's
 * showroom visits) — lib/report/sheet-cron.ts. Same caller as /api/push-flush: Vercel Cron with CRON_SECRET, nobody else.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.trim() !== secret || secret.length < 32) {
    return NextResponse.json({ error: 'Sheet sync is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const run = begin('sheets')
  try {
    // A branch with no outlet to read for is a setting, not a sheet that was not read.
    const lines = await run.step('read', syncAllSheets(), got => got === null || (got.some(l => !l.ok && l.reason !== NO_OUTLET) && 'not-read'))
    if (lines === null) return NextResponse.json({ error: 'Sheet sync is not configured' }, { status: 503, headers })
    if (lines.length) {
      revalidatePath('/report')
      revalidatePath('/leads', 'layout')
    }
    console.info('Report sheet sync', JSON.stringify(lines))
    return NextResponse.json({ ok: true, branches: lines }, { headers })
  } catch (e) {
    console.error('Report sheet sync failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  } finally {
    await run.done()
  }
}
