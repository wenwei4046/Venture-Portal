import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { keepMedia } from '@/lib/leads/media-keep'
import { sweepAllComments } from '@/lib/leads/meta-comments'
import { sweepPages } from '@/lib/leads/meta-sweep'
import { hearVoices } from '@/lib/leads/voice/hear'
import { adminClient } from '@/lib/supabase/admin'
import { begin } from '@/lib/system-health/check-in'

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
  const run = begin('chats')
  try {
    const started = Date.now()
    const client = adminClient() as unknown as SupabaseClient
    // The chats, and beside them the comments on the posts and ads (2026-12-30); the comments' failure only warns.
    // And the voice notes that still wait: our own, one that failed, the older ones once they are asked for, and what ElevenLabs has yet to delete
    // (2027-01-02, lib/leads/voice/hear.ts). None is begun past 25 seconds: one may take 30, and this job has 60.
    const [pages, comments, heard] = await Promise.all([
      run.step('chats', sweepPages(client, token, undefined, run.wrong('chats'))),
      run.step('comments', sweepAllComments(client, token, undefined, undefined, run.wrong('comments')), got => got.length > 0 && got.every(c => c.added === null) && 'no-answer').catch(e => { console.error('Lead comments failed', e instanceof Error ? e.message : e); return [] }),
      run.step('voices', hearVoices(client, started + 25_000, undefined, run.wrong('voices'))),
    ])
    if (heard) console.info('Lead voices heard', heard)
    if (comments.some(c => c.added !== 0)) console.info('Lead comments', JSON.stringify(comments), Date.now() - started, 'ms')
    // Photos still only at Meta's address, 30 a round, while there is time left (mig 20261216100000).
    let kept = 0
    for (let n = -1; n !== 0 && Date.now() - started < 35_000; kept += n) n = await run.step('photos', keepMedia(client, undefined, run.wrong('photos')))
    if (kept) console.info('Lead media kept', kept)
    if (pages.some(p => p.read || p.failed)) console.info('Lead sync', JSON.stringify(pages))
    return NextResponse.json({ ok: true, pages, kept, heard }, { headers })
  } catch (e) {
    console.error('Lead sync failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false }, { status: 500, headers })
  } finally {
    await run.done()
  }
}
