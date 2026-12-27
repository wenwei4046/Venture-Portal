import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { providedSecret } from '@/lib/erp-sync/auth'
import { keyMatchesHash } from '@/lib/pos-sync/stories'
import { answerOf, askedOf } from '@/lib/pos-sync/read'

/**
 * GET /api/pos/v1/products — 2990's products as Marketing tells them, for its POS (2026-12-27, docs/pos-sync/contract.md). The user: the
 * spec, the story and the kind of a product are written here from now on and the POS shows them; its prices, combos, sizes and
 * compartments stay its own. Nothing is sent to it: its own database asks, twice a minute.
 *
 * A MACHINE READER (CLAUDE.md › Machine ingest): a new endpoint of the 2990 POS's feed, so its key is the one that feed has —
 * `x-sync-secret`, of which the portal keeps the SHA-256 alone, compared in constant time, failing closed. The service role is
 * used for ONE thing: the feed's own functions, the hash and `pos_products_read`, which answers what a customer may read of what is
 * published — no draft, no price, no home without its owner's yes, nobody's name — and notes when it was asked, at most once a minute, a
 * line in `erp_sync_events` when something is given or taken back.
 *
 * `If-None-Match: "<version>"` says "that answer is in place there": the first one turns the switch, and the page's *On the
 * tablets* goes by it; `?not=<modelId,…>`: the products it could not put in. 304 nothing newer · 401 wrong key · 500 a database fault ·
 * 503 no key set, or held off here: the POS keeps what it has.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const sb = adminClient() as unknown as SupabaseClient
  const { data: hash, error: unread } = await sb.rpc('pos_feed_key_hash', { p_feed: 'product-stories' })
  if (unread || typeof hash !== 'string') {
    if (unread) console.error('[pos] could not read the feed key', unread.message)
    return NextResponse.json({ error: 'pos sync not configured' }, { status: 503, headers })
  }
  if (!keyMatchesHash(providedSecret(request.headers), hash)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })

  const { have, not } = askedOf(request.url, request.headers)
  const { data, error } = await sb.rpc('pos_products_read', { p_have: have, p_not: not })
  const answer = error ? null : answerOf(data)
  if (!answer) {
    console.error('[pos] the products could not be read', error?.message ?? 'no answer')
    return NextResponse.json({ error: 'the products could not be read' }, { status: 500, headers })
  }
  if (answer.status === 503) return NextResponse.json({ error: 'held off by the portal' }, { status: 503, headers })
  const tagged = { ...headers, ETag: `"${answer.version}"` }
  return answer.status === 304 ? new NextResponse(null, { status: 304, headers: tagged }) : NextResponse.json(answer.body, { headers: tagged })
}
