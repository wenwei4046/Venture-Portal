import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { flushPush } from '@/lib/push/outbox'
import { begin } from '@/lib/system-health/check-in'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-09): send whatever phone notification is still waiting — and nothing else, so it
 * always finishes. The hourly sweep (/api/member-queue) ran past its limit every hour from about 2026-11-30 and was cut
 * before its push; the CRM's "customer waiting" reminders then went an hour or three late. However the hourly run goes,
 * a notice now waits at most 5 minutes. Same caller as the sweep: Vercel Cron with CRON_SECRET, nobody else.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.trim() !== secret || secret.length < 32) {
    return NextResponse.json({ error: 'Push scheduler is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const run = begin('push')
  // One phone alone may be refused for a day, and is no fault of the sending: three are, where none took anything.
  const phones = (took: number, refused: number) => run.say('send', took ? 'ok' : refused >= 3 ? 'refused' : 'skipped')
  const result = await run.step('outbox', flushPush({ rounds: 6, wrong: run.wrong('outbox'), phones }), got => got === null)
  run.say('send', 'skipped')
  if (result?.sent || result?.gone) console.info('Push flush', result)
  await run.done()
  return NextResponse.json({ ok: true, sent: result?.sent ?? 0, gone: result?.gone ?? 0 }, { headers })
}
