import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { contsConfigured } from '@/lib/conts/erp'
import { syncContsOrders } from '@/lib/conts/orders-sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-25): The Conts ERP's sales orders of our own salespeople, onto IR's and DC's Commission
 * Calculation. Same caller as /api/push-flush: Vercel Cron with CRON_SECRET, nobody else. Never the service role: as the ERP's
 * SKU push does (api/conts/skus), it writes through functions that ask for the ERP's key again.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.trim() !== secret || secret.length < 32 || !contsConfigured()) {
    return NextResponse.json({ error: 'The Conts order sync is not configured' }, { status: 503, headers })
  }
  const provided = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  try {
    const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: () => {} } }) as unknown as SupabaseClient
    const result = await syncContsOrders(db, { key: process.env.CONTS_ERP_KEY!, budgetMs: 45_000 })
    if (result?.changed || result?.gone) console.info('The Conts orders', JSON.stringify(result))
    return NextResponse.json({ ok: true, busy: result === null, ...result }, { headers })
  } catch (e) {
    console.error('The Conts orders were not read', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ ok: false }, { status: 500, headers })
  }
}
