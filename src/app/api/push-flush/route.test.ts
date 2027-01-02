import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The 5-minute push job (2026-12-09): the hourly sweep was cut before its push every hour, so reminders went hours late.
// This one only sends what waits, and only for Vercel Cron's secret.
const flush = vi.hoisted(() => vi.fn<(opts: { rounds?: number; wrong?: (error: unknown) => void; phones?: (took: number, refused: number) => void }) => Promise<{ sent: number; gone: number } | null>>(async () => ({ sent: 2, gone: 0 })))
vi.mock('@/lib/push/outbox', () => ({ flushPush: flush }))
vi.mock('server-only', () => ({}))
const watch = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/system-health/door', () => ({ door: () => (watch.on ? { feed: 'https://watch.example/feed', key: {} } : null) }))

import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
const call = (auth?: string) => GET(new Request('https://erp.example/api/push-flush', auth ? { headers: { authorization: auth } } : {}))

beforeEach(() => { flush.mockClear(); process.env.CRON_SECRET = SECRET })
afterEach(() => { delete process.env.CRON_SECRET; vi.restoreAllMocks() })

describe('the 5-minute push job', () => {
  it('sends what waits for the cron secret', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const res = await call(`Bearer ${SECRET}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, sent: 2, gone: 0 })
    expect(flush).toHaveBeenCalledOnce()
  })
  it('turns anybody else away and sends nothing', async () => {
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503)
    expect(flush).not.toHaveBeenCalled()
  })
})

// 2 January 2027: with nothing sent at all it answered "ok" — and still does, for nobody reads it. The watch outside Venture is told.
describe('what the watch is told of it', () => {
  const steps: Record<string, string>[] = []
  beforeEach(() => {
    steps.length = 0
    watch.on = true
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { steps.push((JSON.parse(String(init.body)) as { steps: Record<string, string> }).steps); return new Response(null, { status: 204 }) }))
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
  })
  afterEach(() => { watch.on = false; vi.unstubAllGlobals() })

  it('whether the outbox could be read, and the answer is the same', async () => {
    await call(`Bearer ${SECRET}`)
    flush.mockResolvedValueOnce(null)
    const res = await call(`Bearer ${SECRET}`)
    expect([res.status, await res.json()]).toEqual([200, { ok: true, sent: 0, gone: 0 }])
    flush.mockImplementationOnce(async ({ wrong }) => { wrong?.({ code: 'PGRST003' }); return { sent: 0, gone: 0 } })
    await call(`Bearer ${SECRET}`)
    expect(steps).toEqual([{ outbox: 'ok', send: 'skipped' }, { outbox: 'failed', send: 'skipped' }, { outbox: 'PGRST003', send: 'skipped' }])
  })
  // Refused, a notice waits five minutes more: every other run had nothing to send, and was "well".
  it('whether phones took anything: not one phone alone, and nothing of a run that had nobody to send to', async () => {
    for (const [took, refused] of [[2, 0], [1, 5], [0, 2], [0, 3]]) {
      flush.mockImplementationOnce(async ({ phones }) => { phones?.(took, refused); return { sent: took, gone: 0 } })
      await call(`Bearer ${SECRET}`)
    }
    expect(steps.map(s => s.send)).toEqual(['ok', 'ok', 'skipped', 'refused'])
  })
  it('nothing, where nobody it knows asked', async () => {
    await call('Bearer wrong')
    expect(steps).toEqual([])
  })
})
