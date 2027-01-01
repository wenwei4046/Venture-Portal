import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'

vi.mock('server-only', () => ({}))
const { may, rpc } = vi.hoisted(() => ({ may: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: may }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }))
let tryTool: typeof import('./tool-actions').tryTool
beforeEach(async () => {
  vi.resetModules(); may.mockReset(); rpc.mockReset(); rpc.mockResolvedValue({ data: LIST_2990, error: null })
  ;({ tryTool } = await import('./tool-actions'))
})

describe('AI Agent › Tools › Look it up', () => {
  it('answers as the AI will be answered, for the brand on the page', async () => {
    const r = await tryTool('b1', 'get_product', { product: '7101', layout: '2A + L', size: '24', fabric: 'songket' })
    expect(r.ok && r.data.answer.parts.find(p => p.table)?.table?.rows).toEqual([['L-shape for 3 (2-seater and a chaise)', '2A + L, either side', '24″', '3,000']])
    expect([may.mock.calls, rpc.mock.calls[0]]).toEqual([[['/leads/ai', 'leads', 'manage']], ['lead_ai_catalogue', { p_brand: 'b1', p_known: null }]])
  })
  it('asks who is asking before anything is read', async () => {
    may.mockRejectedValueOnce(new Error('no'))
    await expect(tryTool('b1', 'get_product', {})).rejects.toThrow('no')
    expect(rpc).not.toHaveBeenCalled()
  })
  it('a card of General info switched off for this agent is not told', async () => {
    const shown = async (off: string[]) => { const r = await tryTool('b1', 'get_store_info', { about: 'showrooms' }, off); return r.ok && r.data.answer.parts.map(p => p.title) }
    expect([await shown([]), await shown(['k1'])]).toEqual([['Main showroom', 'Pop up'], ['Pop up']])
  })
  it('a tool there is not, a person who may not, a database not ready, a fault: in words', async () => {
    const why = async (code?: string) => { if (code !== undefined) rpc.mockResolvedValueOnce({ data: null, error: { code } }); const r = await tryTool('b1', code === undefined ? 'drop_table' : 'get_campaigns', {}); return r.ok ? '' : r.reason }
    expect([await why(), await why('42501'), await why('PGRST202'), await why('57014')]).toEqual(['There is no such tool.', 'Lead View needs the right permission for that.', 'Lead View’s database is not set up yet.', 'The products could not be read. Please try again.'])
  })
})
