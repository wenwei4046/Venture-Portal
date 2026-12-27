import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { officeToday } from '@/lib/office-time'
import { feedKeyRefusal } from '@/lib/leadgen-feed/key'
import { asOf, askedOf, crmOf, readCursor } from '@/lib/leadgen-feed/leads'
import { readLeads } from '@/lib/leadgen-feed/leads-read'
import { feedTurn } from '@/lib/leadgen-feed/limit'

/**
 * GET /api/leadgen/v1/leads?crm=IR|DC[&since=YYYY-MM-DD][&changed_since=<moment>][&cursor=…] — the CRM's leads for Lead Gen OS
 * (2026-12-27, docs/leadgen-feed/contract.md).
 *
 * A MACHINE READER, as the orders route beside it (CLAUDE.md › Machine ingest): Lead Gen OS's server asks, so there is no
 * session. It proves itself with the feed's one key in `x-sync-secret`, of which the portal holds only the SHA-256. The
 * service role READS the CRM and writes nothing — no table, no log row; the one function it calls is the read the CRM's
 * own sales figures come from (lib/leadgen-feed/leads-read.ts).
 *
 * No name, no phone, no word anybody wrote: a lead is rebuilt from named fields (lib/leadgen-feed/leads.ts). Those leave
 * by `leads/people` alone.
 *
 * 401 wrong key · 422 a crm, day, moment or cursor it cannot read · 429 asked too often · 500 a database fault · 503 no key set.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const refused = feedKeyRefusal(request.headers)
  if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status, headers })

  const url = new URL(request.url), params = url.searchParams
  const which = crmOf(params.get('crm'))
  if (!which.ok) return NextResponse.json({ ok: false, error: which.error }, { status: 422, headers })
  const asked = askedOf({ since: params.get('since'), changedSince: params.get('changed_since') }, officeToday())
  if (!asked.ok) return NextResponse.json({ ok: false, error: asked.error }, { status: 422, headers })
  const cursor = readCursor(params.get('cursor'))
  if (!cursor.ok) return NextResponse.json({ ok: false, error: cursor.error }, { status: 422, headers })

  const turn = feedTurn(`leads:${which.crm}`)
  if (!turn.ok) return NextResponse.json({ ok: false, error: 'asked too often: wait and ask again' }, { status: 429, headers: { ...headers, 'Retry-After': String(turn.retryAfter) } })

  // Taken before the reads: what is written while they run is handed over again at the next look, never lost.
  const as_of = asOf(Date.now())
  try {
    const sb = adminClient() as unknown as SupabaseClient
    const answer = await readLeads(sb, { crm: which.crm, brand: which.brand, asked: { since: asked.since, changedSince: asked.changedSince }, after: cursor.after, origin: url.origin })
    console.info('[leadgen] leads read', JSON.stringify({ crm: which.crm, since: asked.since, changed_since: asked.changedSince, leads: answer.leads.length, more: answer.next_cursor !== null }))
    return NextResponse.json({
      ok: true, service: 'venture-portal', feed: 'leadgen-leads', version: 1, crm: which.crm, as_of, since: asked.since, changed_since: asked.changedSince, ...answer,
    }, { headers })
  } catch (e) {
    console.error('[leadgen] the leads could not be read', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ ok: false, error: 'the leads could not be read' }, { status: 500, headers })
  }
}
