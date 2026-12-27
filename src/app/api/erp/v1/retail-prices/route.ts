import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { letGoOfRows } from '@/lib/marketing/performance-kept'
import { adminClient } from '@/lib/supabase/admin'
import { parseRetailDelivery } from '@/lib/erp-sync/retail'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'

/**
 * POST /api/erp/v1/retail-prices — what 2990's Home charges (contract §14, 2026-12-24).
 *
 * THE ERP'S FIFTH ENDPOINT, under the same narrow exception as the first (`../sales-orders/route.ts`): a static shared
 * secret compared in constant time and failing closed, the service-role client used for the one ingest RPC that owns every
 * write, every delivery logged. 401 wrong key, 422 a list the portal cannot read, 500 a database fault, 503 no key.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DOC = 'retail-prices'

export async function POST(request: Request) {
  const secrets = acceptedSecrets(process.env.ERP_SYNC_SECRET, await storedFeedSecret())
  if (secrets.length === 0) return NextResponse.json({ error: 'erp sync not configured' }, { status: 503 })
  if (!secretMatchesAny(providedSecret(request.headers), secrets)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  const sb = adminClient() as unknown as SupabaseClient
  const parsed = parseRetailDelivery(body)
  if (!parsed.ok) {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status: 'rejected', message: parsed.error })
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 422 })
  }

  const { delivery, unreadable } = parsed
  const { data, error } = await sb.rpc('ingest_erp_retail_prices', { p_batch: delivery })
  if (error) {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status: 'error', message: error.message, snapshot_at: delivery.snapshotAt })
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  const result = (data ?? {}) as Record<string, unknown>
  const stale = result.outcome === 'stale'
  await sb.from('erp_sync_events').insert({
    doc_no: DOC,
    status: stale ? 'stale' : 'applied',
    message: stale
      ? `an older price list than the one held (${String(result.kept ?? '')}) — nothing changed`
      : `${String(result.products)} products (${String(result.priced)} priced), ${String(result.combos)} sofa sets` +
        (Number(result.retired) > 0 ? `, ${String(result.retired)} gone` : '') + (unreadable > 0 ? ` — ${unreadable} unreadable and skipped` : ''),
    snapshot_at: delivery.snapshotAt,
    payload: { companyId: delivery.companyId, result },
  })
  if (!stale) {
    revalidatePath('/report')
    revalidatePath('/marketing/performance/products')
    letGoOfRows(0)
  }
  return NextResponse.json({ ok: true, unreadable, ...result })
}

export async function GET() {
  return NextResponse.json({ error: 'POST a price list here; GET /api/erp/v1/health to test the secret' }, { status: 405 })
}
