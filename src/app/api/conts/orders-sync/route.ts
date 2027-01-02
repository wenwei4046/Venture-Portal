import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { contsConfigured } from '@/lib/conts/erp'
import { readContsOrders } from '@/lib/conts/orders-sync'
import { begin } from '@/lib/system-health/check-in'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

/**
 * Every 5 minutes (vercel.json, 2026-12-25): The Conts ERP's sales orders of our own salespeople, onto IR's and DC's Commission
 * Calculation. Same caller as /api/push-flush: Vercel Cron with CRON_SECRET, nobody else. Never the service role (readContsOrders).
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
  const run = begin('conts-orders')
  try {
    const result = await run.step('read', readContsOrders(45_000))
    if (result?.changed || result?.gone) console.info('The Conts orders', JSON.stringify(result))
    return NextResponse.json({ ok: true, busy: result === null, ...result }, { headers })
  } catch (e) {
    console.error('The Conts orders were not read', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ ok: false }, { status: 500, headers })
  } finally {
    await run.done()
  }
}
