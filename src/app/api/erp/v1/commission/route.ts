import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { parseCommissionDelivery } from '@/lib/erp-sync/commission'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'

/**
 * POST /api/erp/v1/commission — what Houzs Century paid on each sales order (contract §14, 2026-12-24).
 *
 * THE ERP'S FIFTH ENDPOINT, under the SAME narrow exception the first one documents (`../sales-orders/route.ts`) — a
 * further endpoint of an existing feed is not a new exception: the caller is the ERP, which cannot call a Server Action
 * and has no session. Every condition of that exception holds here too — a static shared secret compared in constant
 * time and failing closed when unset, the service-role client used for ONE thing (calling the single ingest RPC that
 * owns every write), and every delivery logged.
 *
 * Non-2xx only for what a human or a retry must fix: 401 wrong key, 422 a delivery the portal cannot read (with the
 * reason — the database's own refusal included), 500 a database fault, 503 no key configured yet. An older snapshot
 * than the one held answers 200 `stale`.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function client(): SupabaseClient {
  return adminClient() as unknown as SupabaseClient
}

const DOC = 'commission'

export async function POST(request: Request) {
  const secrets = acceptedSecrets(process.env.ERP_SYNC_SECRET, await storedFeedSecret())
  if (secrets.length === 0) {
    return NextResponse.json({ error: 'erp sync not configured' }, { status: 503 })
  }
  if (!secretMatchesAny(providedSecret(request.headers), secrets)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  const sb = client()
  const parsed = parseCommissionDelivery(body)
  if (!parsed.ok) {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status: 'rejected', message: parsed.error })
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 422 })
  }

  const { delivery, counts } = parsed
  const about = { companyId: delivery.companyId, ...counts }
  const { data, error } = await sb.rpc('ingest_erp_commission', { p_batch: delivery })
  if (error) {
    // 22023 = the function could not read the delivery: sending the same again will not help.
    const refused = error.code === '22023'
    await sb.from('erp_sync_events').insert({
      doc_no: DOC, status: refused ? 'rejected' : 'error', message: error.message, snapshot_at: delivery.snapshotAt, payload: about,
    })
    return NextResponse.json({ ok: false, error: error.message }, { status: refused ? 422 : 500 })
  }

  const result = (data ?? {}) as Record<string, unknown>
  const stale = result.outcome === 'stale'
  await sb.from('erp_sync_events').insert({
    doc_no: DOC,
    status: stale ? 'stale' : 'applied',
    message: stale
      ? `an older snapshot than the one held (${String(result.kept ?? '')}) — nothing changed`
      : `${String(result.orders)} order payment(s) in ${counts.months} closed month(s)`,
    snapshot_at: delivery.snapshotAt,
    payload: { ...about, result },
  })
  if (!stale) revalidatePath('/revenue/[sub]', 'page')

  return NextResponse.json({ ok: true, ...result })
}

export async function GET() {
  return NextResponse.json(
    { error: 'POST a commission delivery here; GET /api/erp/v1/health to test the secret' },
    { status: 405 },
  )
}
