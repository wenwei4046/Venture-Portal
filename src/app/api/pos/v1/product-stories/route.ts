import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { letGoOfRows } from '@/lib/marketing/performance-kept'
import { adminClient } from '@/lib/supabase/admin'
import { providedSecret } from '@/lib/erp-sync/auth'
import { keyMatchesHash, parseStoryDelivery } from '@/lib/pos-sync/stories'

/**
 * POST /api/pos/v1/product-stories — what the 2990 POS tells: its prices, and its product stories (2026-12-24, docs/pos-sync/contract.md).
 *
 * THE THIRD MACHINE SYSTEM (CLAUDE.md › Machine ingest), asked for by Loo: the POS's own database calls in through pg_net,
 * so there is no session and no Server Action. The same conditions as the ERP's: a static secret in `x-sync-secret`,
 * compared in constant time and failing closed when none is set, the service role for this feed's own functions alone, and
 * every delivery logged. Its key is its own — it opens nothing of the ERP's — and the portal keeps only the SHA-256 of it.
 *
 * Since 2026-12-27 it can read its products from here (../products): from the moment it does, this is read for its prices alone, whatever
 * else is in it (`pos_feed_heard`).
 *
 * 401 wrong key, 422 a delivery the portal cannot read, 500 a database fault, 503 no key set yet.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FEED = 'product-stories'

export async function POST(request: Request) {
  const sb = adminClient() as unknown as SupabaseClient
  const { data: hash, error: hashError } = await sb.rpc('pos_feed_key_hash', { p_feed: FEED })
  if (hashError || typeof hash !== 'string') {
    if (hashError) console.error('[pos] could not read the feed key', hashError.message)
    return NextResponse.json({ error: 'pos sync not configured' }, { status: 503 })
  }
  if (!keyMatchesHash(providedSecret(request.headers), hash)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  const parsed = parseStoryDelivery(body)
  if (!parsed.ok) {
    await sb.from('erp_sync_events').insert({ doc_no: FEED, status: 'rejected', message: parsed.error })
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 422 })
  }

  const { data, error } = await sb.rpc('pos_feed_heard', { p_batch: parsed.delivery })
  if (error) {
    await sb.from('erp_sync_events').insert({ doc_no: FEED, status: 'error', message: error.message, snapshot_at: parsed.delivery.snapshotAt })
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
  const result = (data ?? {}) as Record<string, unknown>
  const stale = result.outcome === 'stale'
  const told = [
    ...(result.stories === undefined ? [] : [`${String(result.stories)} product stories`]), ...(Number(result.retired) > 0 ? [`${String(result.retired)} gone`] : []),
    ...(result.prices === undefined ? [] : [`prices ${result.prices === 'changed' ? 'changed' : 'as they were'}`]),
  ]
  await sb.from('erp_sync_events').insert({
    doc_no: FEED,
    status: stale ? 'stale' : 'applied',
    message: stale ? 'older than what is held — nothing changed' : told.join(', ') + (parsed.unreadable > 0 ? ` — ${parsed.unreadable} unreadable and skipped` : ''),
    snapshot_at: parsed.delivery.snapshotAt,
    payload: { result },
  })
  if (!stale) {
    revalidatePath('/report')
    revalidatePath('/marketing/performance/products')
    letGoOfRows(0)
  }
  return NextResponse.json({ ok: true, unreadable: parsed.unreadable, ...result })
}

export async function GET() {
  return NextResponse.json({ error: 'POST the product stories here' }, { status: 405 })
}
