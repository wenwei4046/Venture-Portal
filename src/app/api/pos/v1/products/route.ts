import { after, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { providedSecret } from '@/lib/erp-sync/auth'
import { keyMatchesHash } from '@/lib/pos-sync/stories'
import { answerOf, askedOf } from '@/lib/pos-sync/read'
import { syncProductPhotos } from '@/lib/marketing/story-copies'

/**
 * GET /api/pos/v1/products — 2990's products as Marketing tells them, for its POS (2026-12-27, docs/pos-sync/contract.md). The user: the
 * spec, the story and the kind of a product are written here from now on and the POS shows them; its prices, combos, sizes and
 * compartments stay its own. Nothing is sent to it: its own database asks, twice a minute.
 *
 * A MACHINE READER (CLAUDE.md › Machine ingest): a new endpoint of the 2990 POS's feed, so its key is the one that feed has —
 * `x-sync-secret`, of which the portal keeps the SHA-256 alone, compared in constant time, failing closed. The service role is
 * used for the feed alone: its own functions, the hash and `pos_products_asked`, which answers what a customer may read of what is
 * published — no draft, no price, no home nobody put in use, nobody's name — and notes when it was asked, at most once a minute, a
 * line in `erp_sync_events` when something is given or taken back; and, once the answer has gone, the public copies of the photos it is
 * told with (`copy`, lib/marketing/story-copies.ts): none is made before the POS asked for the first time.
 *
 * `If-None-Match: "<version>"` says "that answer is in place there": the first one turns the switch, and the page's *On the
 * tablets* goes by it; `?not=<modelId,…>`: the products it could not put in; `?homes=1`: it can show a product by its homes alone, and is given
 * those too. 304 nothing newer · 401 wrong key · 500 a database fault ·
 * 503 no key set, or held off here: the POS keeps what it has.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const sb = adminClient() as unknown as SupabaseClient
  const { data: hash, error: unread } = await sb.rpc('pos_feed_key_hash', { p_feed: 'product-stories' })
  if (unread || typeof hash !== 'string') {
    if (unread) console.error('[pos] could not read the feed key', unread.message)
    return NextResponse.json({ error: 'pos sync not configured' }, { status: 503, headers })
  }
  if (!keyMatchesHash(providedSecret(request.headers), hash)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })

  const { have, not, homes } = askedOf(request.url, request.headers)
  const { data, error } = await sb.rpc('pos_products_asked', { p_have: have, p_not: not, p_homes: homes })
  const answer = error ? null : answerOf(data)
  if (!answer) {
    console.error('[pos] the products could not be read', error?.message ?? 'no answer')
    return NextResponse.json({ error: 'the products could not be read' }, { status: 500, headers })
  }
  // Photos that nobody copied lately: the products they stand in wait for them, and come with a later answer.
  if ((data as { copy?: unknown }).copy === true) after(async () => { await syncProductPhotos(sb, null) })
  if (answer.status === 503) return NextResponse.json({ error: 'held off by the portal' }, { status: 503, headers })
  const tagged = { ...headers, ETag: `"${answer.version}"` }
  return answer.status === 304 ? new NextResponse(null, { status: 304, headers: tagged }) : NextResponse.json(answer.body, { headers: tagged })
}
