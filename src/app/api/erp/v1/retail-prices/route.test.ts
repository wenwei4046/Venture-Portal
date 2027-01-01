import { beforeEach, describe, expect, it, vi } from 'vitest'

// What 2990's Home charges (POST /api/erp/v1/retail-prices, contract §15). The ERP reads the answer: it counts a list as
// delivered only when each newer part it sent was kept (2027-01-01), so those counts are always in it. What is read of a
// list: src/lib/erp-sync/retail.test.ts; what is stored: tests/member-sql/validate-retail-levels.mjs.

const db = vi.hoisted(() => ({ rpc: vi.fn(), log: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: db.rpc, from: () => ({ insert: async (row: Record<string, unknown>) => { db.log.push(row); return { error: null } } }) }) }))
vi.mock('@/lib/erp-sync/feed-secret', () => ({ storedFeedSecret: async () => 'k'.repeat(40) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/marketing/performance-kept', () => ({ letGoOfRows: vi.fn() }))

import { GET as health } from '../health/route'
import { POST } from './route'

const KEY = 'k'.repeat(40)
const headers = (key: string) => ({ 'x-sync-secret': key })
const send = (body: unknown, key = KEY) => POST(new Request('https://vp.example/api/erp/v1/retail-prices', { method: 'POST', headers: headers(key), body: typeof body === 'string' ? body : JSON.stringify(body) }))
const LIST = { companyId: 2, snapshotAt: '2027-01-01T09:00:00Z', products: [{ code: 'A', onSale: true, priceSen: 100 }], combos: [] }
const NONE = { levelPrices: 0, comboLevelPrices: 0, fabrics: 0, promotions: 0, deliveryRules: 0, orderAddOns: 0 }
const said = () => db.log.map((x) => [x.status, x.message])

beforeEach(() => {
  db.log.length = 0
  db.rpc.mockReset().mockResolvedValue({ data: { outcome: 'applied', products: 1, priced: 1, combos: 0, retired: 0 }, error: null })
})

describe('POST /api/erp/v1/retail-prices', () => {
  it('answers a count of every newer part, 0 where none was sent or the database does not know it yet', async () => {
    const r = await send(LIST)
    expect([r.status, await r.json()]).toEqual([200, { ok: true, unreadable: 0, ...NONE, outcome: 'applied', products: 1, priced: 1, combos: 0, retired: 0 }])
    db.rpc.mockResolvedValue({ data: { outcome: 'stale', kept: '2027-01-02' }, error: null })
    expect(await (await send(LIST)).json()).toMatchObject({ ok: true, outcome: 'stale', ...NONE })
  })
  it('says what was kept of them, and logs it', async () => {
    db.rpc.mockResolvedValue({ data: { outcome: 'applied', products: 1, priced: 1, combos: 0, retired: 2, ...NONE, levelPrices: 1410, fabrics: 192 }, error: null })
    expect(await (await send(LIST)).json()).toMatchObject({ levelPrices: 1410, comboLevelPrices: 0, fabrics: 192 })
    expect(said()).toEqual([['applied', '1 products (1 priced), 0 sofa sets, 1,410 level prices, 192 fabrics, 2 gone']])
  })
  it('takes nothing without the key, nor what is no list', async () => {
    expect((await send(LIST, 'x'.repeat(40))).status).toBe(401)
    expect((await send('{')).status).toBe(400)
    expect((await send({ ...LIST, companyId: 1 })).status).toBe(422)
    expect(db.rpc).not.toHaveBeenCalled()
  })
  it('refuses a list over 4 MB before reading it, and keeps the one it holds', async () => {
    const r = await send({ ...LIST, products: [{ code: 'A', name: '价'.repeat(1_400_000) }] })
    expect([r.status, await r.json()]).toEqual([413, { ok: false, error: 'a price list is at most 4 MB' }])
    expect(said()).toEqual([['rejected', 'a price list is at most 4 MB']])
    expect(db.rpc).not.toHaveBeenCalled()
  })
})

describe('GET /api/erp/v1/health', () => {
  it('tells the ERP which price list this receiver takes in, to whoever has the key', async () => {
    const ask = (key: string) => health(new Request('https://vp.example/api/erp/v1/health', { headers: headers(key) }))
    expect(await (await ask(KEY)).json()).toMatchObject({ ok: true, version: 1, retailPrices: 2 })
    expect((await ask('x'.repeat(40))).status).toBe(401)
  })
})
