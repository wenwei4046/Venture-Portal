import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sync = vi.hoisted(() => vi.fn(async (): Promise<object | null> => ({ orders: 3, changed: 1, gone: 0, held: 0 })))
vi.mock('@/lib/conts/orders-sync', () => ({ syncContsOrders: sync }))
const client = vi.hoisted(() => vi.fn((_url: string, _key: string) => ({ rpc: vi.fn() })))
vi.mock('@supabase/ssr', () => ({ createServerClient: client }))

import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters', KEY = 'k'.repeat(40)
const call = (auth?: string) => GET(new Request('https://portal.example/api/conts/orders-sync', auth ? { headers: { authorization: auth } } : {}))

beforeEach(() => { vi.stubEnv('CRON_SECRET', SECRET); vi.stubEnv('CONTS_ERP_API', 'https://engine.example'); vi.stubEnv('CONTS_ERP_KEY', KEY); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'publishable'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service') })
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); vi.restoreAllMocks() })

describe('the 5-minute order sync', () => {
  it('runs for the cron secret, with the publishable key and the ERP’s, never the service role', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const res = await call(`Bearer ${SECRET}`)
    expect([res.status, await res.json()]).toEqual([200, { ok: true, busy: false, orders: 3, changed: 1, gone: 0, held: 0 }])
    expect(client.mock.calls[0][1]).toBe('publishable')
    expect(sync).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ key: KEY }))
  })
  it('says so when one is already running', async () => {
    sync.mockResolvedValueOnce(null)
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ ok: true, busy: true })
  })
  it('turns anybody else away', async () => {
    expect([(await call()).status, (await call('Bearer wrong')).status, (await call(`Bearer ${KEY}`)).status]).toEqual([401, 401, 401])
    vi.stubEnv('CONTS_ERP_KEY', '')
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503)
    expect(sync).not.toHaveBeenCalled()
  })
  it('answers 500 with no reason when it fails: the log has it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    sync.mockRejectedValueOnce(new Error('The Conts ERP did not answer.'))
    const res = await call(`Bearer ${SECRET}`)
    expect([res.status, await res.json()]).toEqual([500, { ok: false }])
  })
})
