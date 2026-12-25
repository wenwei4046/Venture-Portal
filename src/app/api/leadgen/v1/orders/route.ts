import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { providedSecret } from '@/lib/erp-sync/auth'
import { keyMatchesHash } from '@/lib/pos-sync/stories'
import { officeToday } from '@/lib/office-time'
import { fetchAllRowsParallel, fetchByKeys } from '@/lib/paginate'
import {
  LEADGEN_COMPANY, LEADGEN_FEED_KEY_SHA256, LEADGEN_HIDDEN_STATUSES, ORDER_COLUMNS, PRODUCT_COLUMNS,
  feedOrders, firstDay, lineCodes, type ModelRow, type OrderRow, type ProductRow,
} from '@/lib/leadgen-feed/orders'

/**
 * GET /api/leadgen/v1/orders?from=YYYY-MM-DD — 2990's Home orders for Lead Gen OS (2026-12-24, docs/leadgen-feed/contract.md).
 *
 * A MACHINE READER (CLAUDE.md › Machine ingest): Lead Gen OS's server calls once a day, so there is no session. It proves
 * itself with its own key in `x-sync-secret`, of which the portal holds only the SHA-256, compared in constant time and
 * failing closed. The service role is used for ONE thing: reading the report's copy of the 2990 orders and the catalogue's
 * names for their lines. A GET that WRITES NOTHING — no table, no log row, no function call.
 *
 * 401 wrong key · 422 a first day it cannot read · 500 a database fault · 503 no key set.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  if (!/^[0-9a-f]{64}$/.test(LEADGEN_FEED_KEY_SHA256)) return NextResponse.json({ error: 'leadgen feed not configured' }, { status: 503, headers })
  if (!keyMatchesHash(providedSecret(request.headers), LEADGEN_FEED_KEY_SHA256)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })

  const day = firstDay(new URL(request.url).searchParams.get('from'), officeToday())
  if (!day.ok) return NextResponse.json({ ok: false, error: day.error }, { status: 422, headers })

  try {
    const sb = adminClient() as unknown as SupabaseClient
    const rows = await fetchAllRowsParallel<OrderRow>((from, to, withCount) => sb
      .from('report_erp_orders')
      .select(ORDER_COLUMNS, withCount ? { count: 'exact' } : undefined)
      .eq('company_id', LEADGEN_COMPANY)
      .gte('order_date', day.from)
      .not('status', 'in', `(${LEADGEN_HIDDEN_STATUSES.join(',')})`)
      .order('order_date', { ascending: true })
      .order('doc_no', { ascending: true })
      .range(from, to), 'leadgen orders')

    // The catalogue only names a line (category, model, module, size): without it the orders still go out whole.
    let products: ProductRow[] = []
    let models: ModelRow[] = []
    let catalogue = true
    try {
      products = await fetchByKeys<ProductRow, string>(lineCodes(rows), (codes) => sb
        .from('erp_products').select(PRODUCT_COLUMNS).eq('erp_company_id', LEADGEN_COMPANY).in('item_code', codes), 'leadgen catalogue')
      const ids = [...new Set(products.map((p) => p.model_erp_id).filter((id): id is string | number => id != null))]
      models = await fetchByKeys<ModelRow, string | number>(ids, (chunk) => sb
        .from('erp_product_models').select('erp_id, name').in('erp_id', chunk), 'leadgen models')
    } catch (e) {
      catalogue = false
      console.error('[leadgen] the catalogue could not be read', e instanceof Error ? e.message : 'unknown')
    }

    const orders = feedOrders(rows, products, models)
    const lastAt = rows.reduce<string | null>((max, o) => (o.snapshot_at && (!max || o.snapshot_at > max) ? o.snapshot_at : max), null)
    console.info('[leadgen] orders read', JSON.stringify({ from: day.from, orders: orders.length, catalogue }))
    return NextResponse.json({ ok: true, service: 'venture-portal', feed: 'leadgen-orders', version: 1, from: day.from, lastAt, catalogue, orders }, { headers })
  } catch (e) {
    console.error('[leadgen] the orders could not be read', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ ok: false, error: 'the orders could not be read' }, { status: 500, headers })
  }
}
