import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The 5-minute push job (2026-12-09): the hourly sweep was cut before its push every hour, so reminders went hours late.
// This one only sends what waits, and only for Vercel Cron's secret.
const flush = vi.hoisted(() => vi.fn(async () => ({ sent: 2, gone: 0 })))
vi.mock('@/lib/push/outbox', () => ({ flushPush: flush }))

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
