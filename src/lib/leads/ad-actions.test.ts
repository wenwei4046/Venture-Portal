import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_2990, LIST_CARRES } from '@/test/lead-catalogue'

vi.mock('server-only', () => ({}))
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
const h = vi.hoisted(() => ({ gate: vi.fn(async () => ({})), rpc: vi.fn(), config: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: h.gate }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: h.rpc }) }))
vi.mock('./server', () => ({ loadLeadConfig: h.config }))

// 2027-01-02 — What an ad sells: the brand's products to choose from, and the choice kept.

let a: typeof import('./ad-actions')
const MINI = { ...LIST_CARRES, v: 'm1', brand: { id: 'b9', name: '2990s mini' }, list: null, list_rows: [] }
const brands = (...names: string[]) => ({ ok: true, data: { brands: names.map((name, i) => ({ id: name === '2990s' ? 'b1' : `x${i}`, name })) } })
beforeEach(async () => { vi.resetModules(); for (const f of Object.values(h)) f.mockClear(); cache.revalidatePath.mockClear(); h.rpc.mockReset(); a = await import('./ad-actions') })

describe('the products to choose from', () => {
  it('are the brand’s own, those still sold first, by the kind an ad is said to be', async () => {
    h.rpc.mockResolvedValue({ data: LIST_2990, error: null })
    const r = await a.adProducts('b1')
    expect(h.gate).toHaveBeenCalledWith('/leads/settings', 'leads', 'manage')
    if (!r.ok) throw new Error(r.reason)
    expect(r.data.find(p => p.key === 'm-meranti')).toEqual({ key: 'm-meranti', name: 'MERANTI', code: '7101', kind: 'sofa', on: true })
    expect([r.data.at(-1)?.on, new Set(r.data.map(p => p.kind))]).toEqual([false, new Set(['sofa', 'mattress', 'bed frame', 'accessory'])])
  })
  it('of 2990s mini are 2990s’ own; of a brand with no list there are none', async () => {
    h.config.mockResolvedValue(brands('2990s mini', '2990s'))
    h.rpc.mockImplementation(async (_: string, p: { p_brand: string }) => ({ data: p.p_brand === 'b1' ? LIST_2990 : MINI, error: null }))
    const r = await a.adProducts('b9')
    expect([r.ok && r.data.some(p => p.name === 'MERANTI'), h.rpc.mock.calls.map(c => c[1].p_brand)]).toEqual([true, ['b9', 'b1']])
    h.rpc.mockResolvedValue({ data: { ...MINI, v: 'c9', brand: { id: 'b7', name: 'The Couch Factory' } }, error: null })
    expect(await a.adProducts('b7')).toEqual({ ok: true, data: [] })
  })
  it('say why they could not be read', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'no' } })
    expect(await a.adProducts('b1')).toEqual({ ok: false, reason: 'Lead View needs the right permission for that.' })
  })
})

describe('the choice', () => {
  const about = { name: 'Reel', kind: 'sofa' as const, products: [{ key: 'm-meranti', name: 'MERANTI' }] }
  it('is kept with who and when, or taken off; the pages that show it read it again', async () => {
    const kept = { ...about, by: 'Siti', at: '2027-01-02T03:00:00Z' }
    h.rpc.mockResolvedValueOnce({ data: kept, error: null }).mockResolvedValueOnce({ data: null, error: null })
    expect([await a.setAdProducts('77', 'b1', about), await a.setAdProducts('77', 'b1', null)]).toEqual([{ ok: true, data: kept }, { ok: true, data: null }])
    expect(h.rpc.mock.calls).toEqual([['lead_set_ad_products', { p_ad: '77', p_brand: 'b1', p_data: about }], ['lead_set_ad_products', { p_ad: '77', p_brand: 'b1', p_data: null }]])
    expect([h.gate.mock.calls.length, cache.revalidatePath.mock.calls[0]]).toEqual([2, ['/leads', 'layout']])
  })
  it('refused, says what the database says; anything else in plain words', async () => {
    const why = async (code: string, message = 'x') => { h.rpc.mockResolvedValueOnce({ data: null, error: { code, message } }); const r = await a.setAdProducts('77', 'b1', about); return r.ok ? '' : r.reason }
    expect([await why('22023', 'Say what the ad is about.'), await why('42501'), await why('PGRST202'), await why('08006')]).toEqual(['Say what the ad is about.', 'Lead View needs the right permission for that.', 'Lead View’s database is not set up yet.', 'It was not saved. Please try again.'])
    expect(cache.revalidatePath).not.toHaveBeenCalled()
  })
})
