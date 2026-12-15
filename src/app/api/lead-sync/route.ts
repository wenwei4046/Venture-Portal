import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sweepPages } from '@/lib/leads/meta-sweep'
import { adminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-15): each Page's Messenger conversations against Lead View's — a missing one
 * brought in, one read on Facebook marked read (lib/leads/meta-sweep.ts). Same caller as /api/push-flush: Vercel Cron
 * with CRON_SECRET, nobody else.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!secret || secret.trim() !== secret || secret.length < 32 || !token) {
    return NextResponse.json({ error: 'Lead sync is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  try {
    const pages = await sweepPages(adminClient() as unknown as SupabaseClient, token)
    if (pages.some(p => p.read || p.failed)) console.info('Lead sync', JSON.stringify(pages))
    return NextResponse.json({ ok: true, pages }, { headers })
  } catch (e) {
    console.error('Lead sync failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  }
}
