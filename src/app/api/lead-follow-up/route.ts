import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendLeadFollowUps } from '@/lib/leads/follow-up-send'
import { adminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 10 minutes (vercel.json, 2026-12-23): Lead View's follow-up templates (lib/leads/follow-up-send.ts). The
 * database holds the hours (10 am to 7 pm) and the switch. Same caller as /api/push-flush: Vercel Cron with CRON_SECRET.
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
  try {
    const result = await sendLeadFollowUps(adminClient() as unknown as SupabaseClient, token, Date.now() + 40_000)
    if (result.due) console.info('Lead follow-up', JSON.stringify(result))
    return NextResponse.json({ ok: true, ...result }, { headers })
  } catch (e) {
    console.error('Lead follow-up failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  }
}
