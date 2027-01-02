import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendReminders } from '@/lib/bookings/remind-send'
import { sendLeadFollowUps } from '@/lib/leads/follow-up-send'
import { adminClient } from '@/lib/supabase/admin'
import { begin } from '@/lib/system-health/check-in'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-23): Lead View's follow-up templates (lib/leads/follow-up-send.ts) and, before them, the
 * reminders of a visit booked, which the brand's agent writes (2027-01-02, lib/bookings/remind-send.ts): the fewer, and the ones
 * with an hour to keep. The database holds the days, the times and the switches. One that fails does not stop the other. Same
 * caller as /api/push-flush: Vercel Cron with CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!secret || secret.trim() !== secret || secret.length < 32 || !token) {
    return NextResponse.json({ error: 'Lead follow-up is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const run = begin('follow-ups'), db = adminClient() as unknown as SupabaseClient, until = Date.now() + 240_000
  try {
    // The agent may take over a minute for one: none is begun that the five minutes could cut off.
    const reminders = await run.step('reminders', sendReminders(db, token, until - 80_000, undefined, run.wrong('reminders'))).catch((e: unknown) => {
      console.error('Visit reminders failed', e instanceof Error ? e.message : e)
      return null
    })
    if (reminders?.due) console.info('Visit reminders', JSON.stringify(reminders))
    run.say('reminders-sent', reminders?.sent ? 'ok' : (reminders?.failed ?? 0) >= 3 ? 'refused' : 'skipped')
    const result = await run.step('follow-ups', sendLeadFollowUps(db, token, until, undefined, run.wrong('follow-ups')))
    // One or two whom Meta would not take are theirs: of three and more, one goes.
    run.say('follow-ups-sent', result.sent ? 'ok' : result.failed >= 3 ? 'refused' : 'skipped')
    if (result.due) console.info('Lead follow-up', JSON.stringify(result))
    return NextResponse.json({ ok: !!reminders, ...result, reminders }, { status: reminders ? 200 : 500, headers })
  } catch (e) {
    console.error('Lead follow-up failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  } finally {
    await run.done()
  }
}
