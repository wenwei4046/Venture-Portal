import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ rpc }) }))
import { POST } from './route'

const KEY = 'k'.repeat(40)
const send = (codes: unknown, key = KEY) => POST(new Request('https://crm.example/api/conts/skus', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ codes, skus: [{ code: 'A', sellPriceSen: 1 }] }) }))
const erp = vi.fn()
beforeEach(() => {
  vi.stubEnv('CONTS_ERP_API', 'https://api.example'); vi.stubEnv('CONTS_ERP_KEY', KEY); vi.stubGlobal('fetch', erp)
  erp.mockReset().mockResolvedValue(Response.json({ skus: [{ code: 'A', name: 'Sofa', active: true, sellPriceSen: 25_000 }] })); rpc.mockReset().mockResolvedValue({ data: 1, error: null })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

it("keeps the price the ERP answers, never one in the call", async () => {
  expect((await send(['A', 'A', 'GONE'])).status).toBe(200)
  expect(erp.mock.calls[0][0]).toBe('https://api.example/api/conts-ir-crm/skus/lookup')
  expect(rpc).toHaveBeenCalledWith('conts_sku_push', { p_key: KEY, p_codes: ['A', 'GONE'], p_rows: [expect.objectContaining({ code: 'A', price: '250.00' })] })
})
it('refuses a wrong key, no codes and too many, and reads nothing', async () => {
  expect((await send(['A'], 'x'.repeat(40))).status).toBe(401)
  expect((await send([])).status).toBe(422)
  expect((await send(Array.from({ length: 101 }, (_, i) => `S${i}`))).status).toBe(422)
  expect(erp).not.toHaveBeenCalled()
})
it('answers an error when it was not kept, so the ERP sends it again', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '42501' } })
  expect((await send(['A'])).status).toBe(500)
  vi.stubEnv('CONTS_ERP_KEY', '')
  expect((await send(['A'])).status).toBe(503)
})
