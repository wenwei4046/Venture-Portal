import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { keyMatchesHash } from '@/lib/pos-sync/stories'
import { LEADGEN_FEED_KEY_SHA256, feedOrders, firstDay, lineCodes, type OrderRow, type ProductRow } from './orders'

const order = (over: Partial<OrderRow> = {}): OrderRow => ({
  doc_no: '2990-SO-0001', order_date: '2026-12-20', status: 'CONFIRMED', salesperson: 'STAFF ONE', venue: 'Showroom A', state: 'Selangor',
  total: '4180.00', snapshot_at: '2026-12-20T03:00:00+00:00',
  lines: [{ g: 'sofa', c: 'M1-2A', n: 'SOFA M1 2A', q: 1, a: 2090, f: 'F-01', fl: 'F-01 Sand', sh: '28', up: ['Latex Seat'], note: 'CALL CUSTOMER 0123456789' }],
  ...over,
})
const product = (over: Partial<ProductRow> = {}): ProductRow => ({
  item_code: 'M1-2A', category: 'SOFA', base_model: 'M1', module_code: '2A', size_label: null, size_display: null, model_erp_id: 7,
  removed_at: null, synced_at: '2026-12-01T00:00:00Z', ...over,
})

describe("2990's orders for Lead Gen OS", () => {
  it('reads from the day asked for, 45 days back when none is named', () => {
    expect(firstDay('2026-12-01', '2026-12-24')).toEqual({ ok: true, from: '2026-12-01' })
    expect(firstDay(null, '2026-12-24')).toEqual({ ok: true, from: '2026-11-09' })
    expect(firstDay('', '2026-12-24')).toEqual({ ok: true, from: '2026-11-09' })
  })
  it('refuses a day that is not a day, and more than 400 days back', () => {
    expect(firstDay('1 Dec', '2026-12-24')).toMatchObject({ ok: false })
    expect(firstDay('2026-02-31', '2026-12-24')).toMatchObject({ ok: false })
    expect(firstDay('2025-11-18', '2026-12-24')).toMatchObject({ ok: false })
    expect(firstDay('2025-11-19', '2026-12-24')).toEqual({ ok: true, from: '2025-11-19' })
  })

  it('hands over the order and what was bought, a line rebuilt from its named fields', () => {
    const [o] = feedOrders([order()], [product()], [{ erp_id: 7, name: 'Model One' }])
    expect(o).toEqual({
      id: '2990-SO-0001', day: '2026-12-20', venue: 'Showroom A', state: 'Selangor', by: 'STAFF ONE', total: 4180,
      lines: [{ g: 'sofa', c: 'M1-2A', n: 'SOFA M1 2A', q: 1, a: 2090, f: 'F-01', fl: 'F-01 Sand', sh: '28', up: ['Latex Seat'], k: 'SOFA', m: 'Model One', mod: '2A' }],
    })
    expect(JSON.stringify(o)).not.toMatch(/CALL CUSTOMER|0123456789|note/)
  })
  it('leaves out an order that was never sold: a draft, a cancelled or a deleted one', () => {
    const rows = ['DRAFT', 'CANCELLED', 'DELETED', 'CONFIRMED'].map((status, i) => order({ doc_no: `2990-SO-000${i}`, status }))
    expect(feedOrders(rows, [], []).map((o) => o.id)).toEqual(['2990-SO-0003'])
  })
  it('names a product from the catalogue: the row still sold first, then the newest; the model by name, else its base', () => {
    const rows = [order()]
    const gone = product({ category: 'OLD', removed_at: '2026-11-01T00:00:00Z', synced_at: '2026-12-10T00:00:00Z' })
    expect(feedOrders(rows, [gone, product()], [])[0].lines[0]).toMatchObject({ k: 'SOFA', m: 'M1', mod: '2A' })
    const newer = product({ module_code: '2A(N)', synced_at: '2026-12-15T00:00:00Z' })
    expect(feedOrders(rows, [product(), newer], [])[0].lines[0]).toMatchObject({ mod: '2A(N)' })
    expect(feedOrders(rows, [product({ size_display: '7FT' })], [])[0].lines[0]).toMatchObject({ sz: '7FT' })
  })
  it('still hands over the orders when the catalogue has nothing for a line', () => {
    const [o] = feedOrders([order({ lines: [{ g: 'service', c: 'SVC', n: 'Delivery fee', q: 1, a: 250 }, 'junk', { n: 'no code' }] })], [], [])
    expect(o.lines).toEqual([{ g: 'service', c: 'SVC', n: 'Delivery fee', q: 1, a: 250 }])
  })
  it('orders by day, then number, whatever order they were read in', () => {
    const rows = [order({ doc_no: 'B', order_date: '2026-12-21' }), order({ doc_no: 'C', order_date: '2026-12-20' }), order({ doc_no: 'A', order_date: '2026-12-21' })]
    expect(feedOrders(rows, [], []).map((o) => o.id)).toEqual(['C', 'A', 'B'])
  })
  it('lists each item code once for the catalogue read', () => {
    expect(lineCodes([order(), order({ lines: [{ c: 'M1-2A' }, { c: 'X' }, { c: '' }, null] })])).toEqual(['M1-2A', 'X'])
  })

  it("holds the key's SHA-256 only, and nothing but that key opens the feed", () => {
    expect(LEADGEN_FEED_KEY_SHA256).toMatch(/^[0-9a-f]{64}$/)
    expect(keyMatchesHash('x'.repeat(64), LEADGEN_FEED_KEY_SHA256)).toBe(false)
    expect(keyMatchesHash('', LEADGEN_FEED_KEY_SHA256)).toBe(false)
    const key = 'k'.repeat(64)
    expect(keyMatchesHash(key, createHash('sha256').update(key).digest('hex'))).toBe(true)
  })
  it('the route reads and writes nothing', () => {
    const route = readFileSync(resolve(process.cwd(), 'src/app/api/leadgen/v1/orders/route.ts'), 'utf8')
    expect(route).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/)
    expect(route).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/)
  })
})
