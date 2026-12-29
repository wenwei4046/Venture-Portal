import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { keepMedia } from '@/lib/leads/media-keep'
import { sweepPages } from '@/lib/leads/meta-sweep'
import { adminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-15): each Page's Messenger and Instagram conversations against Lead View's — a missing one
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
    const started = Date.now()
    const client = adminClient() as unknown as SupabaseClient
    const pages = await sweepPages(client, token)
    // Photos still only at Meta's address, 30 at a time, while there is time left (mig 20261216100000).
    let kept = 0
    for (let n = -1; n !== 0 && Date.now() - started < 25_000; kept += n) n = await keepMedia(client)
    if (kept) console.info('Lead media kept', kept)
    if (pages.some(p => p.read || p.failed)) console.info('Lead sync', JSON.stringify(pages))
    return NextResponse.json({ ok: true, pages, kept }, { headers })
  } catch (e) {
    console.error('Lead sync failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  }
}
