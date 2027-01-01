import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { parseDeliveryPhotos } from '@/lib/erp-sync/delivery-photos'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'

/**
 * POST /api/erp/v1/delivery-photos — which photos there are of a delivery of 2990's, and what was delivered (contract §16, 2027-01-01). Answers `{ want: [photoId, …] }`:
 * those the portal does not have yet; each of them comes by itself (`[photoId]/route.ts`).
 *
 * THE ERP'S SEVENTH ENDPOINT, under the same narrow exception as the first (`../sales-orders/route.ts`): a static shared secret compared in constant time and failing closed,
 * the service-role client used for the one ingest RPC that owns every write, every delivery logged — by its id, never with what it says. 401 wrong key, 422 a delivery the
 * portal cannot read, 500 a database fault, 503 no key. One read before what is held answers 200 like any other: nothing of it is applied.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DOC = 'delivery-photos'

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
  const parsed = parseDeliveryPhotos(body)
  if (!parsed.ok) {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status: 'rejected', message: parsed.error })
    return NextResponse.json({ error: parsed.error }, { status: 422 })
  }

  const { batch } = parsed
  const about = { deliveries: batch.deliveries.map((d) => ({ id: d.deliveryId, state: d.state, photos: d.photos.length })) }
  const { data, error } = await sb.rpc('ingest_erp_delivery_photos', { p_batch: batch })
  if (error) {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status: 'error', message: error.message, snapshot_at: batch.snapshotAt, payload: about })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const { want, stale } = (data ?? {}) as { want?: string[]; stale?: number }
  const all = batch.deliveries.length
  await sb.from('erp_sync_events').insert({
    doc_no: DOC,
    status: stale === all ? 'stale' : 'applied',
    message: `${all} deliver${all === 1 ? 'y' : 'ies'}, ${want?.length ?? 0} photos wanted` + (stale ? ` — ${stale} read before the one held, left as they were` : ''),
    snapshot_at: batch.snapshotAt,
    payload: about,
  })
  return NextResponse.json({ want: want ?? [] })
}

export async function GET() {
  return NextResponse.json({ error: 'POST deliveries here, then PUT each photo that is wanted; GET /api/erp/v1/health to test the secret' }, { status: 405 })
}
