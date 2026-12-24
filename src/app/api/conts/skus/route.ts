import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { providedSecret, secretMatches } from '@/lib/erp-sync/auth'
import { contsConfigured, contsLookup } from '@/lib/conts/erp'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * POST /api/conts/skus { codes } — The Conts ERP says these SKUs changed (2026-12-23, the user: "erp 改了价格，crm 马上改").
 * A POST route under the ERP receivers' exception (api/erp/v1): the caller is the ERP's server, with the key both sides
 * hold. Nothing in the body is believed but the codes: the SKUs are read back from the ERP itself. Never the service
 * role — as the push outbox does, it writes through one function that asks for the key again (`conts_sku_push`).
 */
export async function POST(request: Request) {
  if (!contsConfigured()) return NextResponse.json({ error: 'Not configured' }, { status: 503, headers })
  const key = process.env.CONTS_ERP_KEY!
  if (!secretMatches(providedSecret(request.headers), key)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  const body = (await request.json().catch(() => null)) as { codes?: unknown } | null
  const codes = Array.isArray(body?.codes) ? [...new Set(body.codes.filter((c): c is string => typeof c === 'string' && c !== ''))] : []
  if (!codes.length || codes.length > 100) return NextResponse.json({ error: 'Name 1 to 100 codes.' }, { status: 422, headers })
  try {
    const rows = await contsLookup(codes)
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: () => {} } }) as unknown as SupabaseClient
    const { data, error } = await db.rpc('conts_sku_push', { p_key: key, p_codes: codes, p_rows: rows })
    if (error) throw new Error(`conts_sku_push ${error.code ?? 'unknown'}`)
    return NextResponse.json({ ok: true, changed: data }, { headers })
  } catch (e) {
    console.error('The Conts SKU change was not kept', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ error: 'Not kept' }, { status: 500, headers })
  }
}
