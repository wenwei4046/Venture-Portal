import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendReminders } from '@/lib/bookings/remind-send'
import { sendLeadFollowUps, type FollowUpRun } from '@/lib/leads/follow-up-send'
import { adminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-23): Lead View's follow-up templates (lib/leads/follow-up-send.ts) and, before them, the reminders
 * of a visit booked (2027-01-02, lib/bookings/remind-send.ts): the fewer, and the ones with an hour to keep. The database holds the days, the
 * times and the switches. One that fails does not stop the other. Same caller as /api/push-flush: Vercel Cron with CRON_SECRET.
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
  const db = adminClient() as unknown as SupabaseClient, until = Date.now() + 240_000
  const run = async (what: string, job: () => Promise<FollowUpRun>) => {
    try {
      const result = await job()
      if (result.due) console.info(what, JSON.stringify(result))
      return result
    } catch (e) {
      console.error(`${what} failed`, e instanceof Error ? e.message : e)
      return null
    }
  }
  const reminders = await run('Visit reminders', () => sendReminders(db, token, until)), result = await run('Lead follow-up', () => sendLeadFollowUps(db, token, until))
  return NextResponse.json({ ok: !!(reminders && result), ...result, reminders }, { status: reminders && result ? 200 : 500, headers })
}
