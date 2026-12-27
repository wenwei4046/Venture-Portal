import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { feedKeyRefusal } from '@/lib/leadgen-feed/key'
import { peopleAsked } from '@/lib/leadgen-feed/leads'
import { readPeople } from '@/lib/leadgen-feed/leads-read'
import { feedTurn } from '@/lib/leadgen-feed/limit'

/**
 * POST /api/leadgen/v1/leads/people with { crm, ids } — the names and numbers of up to 200 of the CRM's leads, for Lead
 * Gen OS's Lead Stage (2026-12-27, docs/leadgen-feed/contract.md).
 *
 * THE ONE ROUTE OF THE FEED THAT CARRIES A NAME OR A PHONE. A machine reader as the routes beside it: Lead Gen OS's
 * server asks at the moment somebody with the right opens Lead Stage, with the feed's one key, and keeps nothing of the
 * answer. A POST only so that the ids travel in the body, never in an address a log keeps: it READS crm_contacts and
 * writes nothing — no table, no log row, no function call. The server's log says that it was asked, for which CRM and
 * for how many — never for whom.
 *
 * 401 wrong key · 422 a body it cannot read, or more than 200 ids · 429 asked too often · 500 a database fault · 503 no key set.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const headers = { 'Cache-Control': 'no-store' }
/** 200 ids are under 10,000 characters. */
const BODY_AT_MOST = 20_000

export async function POST(request: Request) {
  const refused = feedKeyRefusal(request.headers)
  if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status, headers })

  let body: unknown = null
  try {
    const text = await request.text()
    body = text.length > BODY_AT_MOST ? null : JSON.parse(text)
  } catch { body = null }
  const asked = peopleAsked(body)
  if (!asked.ok) return NextResponse.json({ ok: false, error: asked.error }, { status: 422, headers })

  const turn = feedTurn(`people:${asked.crm}`)
  if (!turn.ok) return NextResponse.json({ ok: false, error: 'asked too often: wait and ask again' }, { status: 429, headers: { ...headers, 'Retry-After': String(turn.retryAfter) } })

  try {
    const sb = adminClient() as unknown as SupabaseClient
    const people = await readPeople(sb, { brand: asked.brand, ids: asked.ids })
    console.info('[leadgen] people read', JSON.stringify({ crm: asked.crm, asked: asked.ids.length, found: Object.keys(people).length }))
    return NextResponse.json({ ok: true, service: 'venture-portal', feed: 'leadgen-people', version: 1, crm: asked.crm, people }, { headers })
  } catch (e) {
    console.error('[leadgen] the people could not be read', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ ok: false, error: 'the people could not be read' }, { status: 500, headers })
  }
}
