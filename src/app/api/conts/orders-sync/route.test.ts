import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sync = vi.hoisted(() => vi.fn(async (): Promise<object | null> => ({ orders: 3, changed: 1, gone: 0, held: 0 })))
vi.mock('@/lib/conts/orders-sync', () => ({ readContsOrders: sync }))
vi.mock('server-only', () => ({}))
const watch = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/system-health/door', () => ({ door: () => (watch.on ? { feed: 'https://watch.example/feed', key: {} } : null) }))

import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters', KEY = 'k'.repeat(40)
const call = (auth?: string) => GET(new Request('https://portal.example/api/conts/orders-sync', auth ? { headers: { authorization: auth } } : {}))

beforeEach(() => { vi.stubEnv('CRON_SECRET', SECRET); vi.stubEnv('CONTS_ERP_API', 'https://engine.example'); vi.stubEnv('CONTS_ERP_KEY', KEY) })
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); vi.restoreAllMocks() })

describe('the 5-minute order sync', () => {
  it('runs for the cron secret', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const res = await call(`Bearer ${SECRET}`)
    expect([res.status, await res.json()]).toEqual([200, { ok: true, busy: false, orders: 3, changed: 1, gone: 0, held: 0 }])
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
  // 2 January 2027: one that is running already is no failure.
  it('tells the watch outside Venture how it went', async () => {
    const steps: unknown[] = []
    watch.on = true
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { steps.push((JSON.parse(String(init.body)) as { steps: unknown }).steps); return new Response(null, { status: 204 }) }))
    for (const way of ['info', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
    await call(`Bearer ${SECRET}`)
    sync.mockResolvedValueOnce(null)
    await call(`Bearer ${SECRET}`)
    sync.mockRejectedValueOnce(new Error('The Conts ERP did not answer.'))
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500)
    watch.on = false
    vi.unstubAllGlobals()
    expect(steps).toEqual([{ read: 'ok' }, { read: 'ok' }, { read: 'failed' }])
  })
})
