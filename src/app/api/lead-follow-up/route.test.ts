import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// What the follow-ups' job tells the watch outside Venture (2 January 2027). What it does itself: lib/leads/follow-up.test.ts, lib/bookings/remind-send.test.ts.

const send = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<{ due: number; sent: number; failed: number }>>(async () => ({ due: 0, sent: 0, failed: 0 })))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({}) }))
vi.mock('@/lib/leads/follow-up-send', () => ({ sendLeadFollowUps: send }))
const remind = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<{ due: number; sent: number; failed: number }>>(async () => ({ due: 0, sent: 0, failed: 0 })))
vi.mock('@/lib/bookings/remind-send', () => ({ sendReminders: remind }))
vi.mock('@/lib/system-health/door', () => ({ door: () => ({ feed: 'https://watch.example/feed', key: {} }) }))

import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
const steps: unknown[] = []
const NONE = { due: 0, sent: 0, failed: 0 }, QUIET = { reminders: 'ok', 'reminders-sent': 'skipped' }
const run = async () => {
  const res = await GET(new Request('https://erp.example/api/lead-follow-up', { headers: { authorization: `Bearer ${SECRET}` } }))
  return [res.status, await res.json()]
}

beforeEach(() => {
  steps.length = 0
  vi.stubEnv('CRON_SECRET', SECRET)
  vi.stubEnv('META_SYSTEM_USER_TOKEN', 'SYS')
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { steps.push((JSON.parse(String(init.body)) as { steps: unknown }).steps); return new Response(null, { status: 204 }) }))
  for (const way of ['info', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('nobody due, and some refused while others went, is well; all refused is not', async () => {
  expect(await run()).toEqual([200, { ok: true, due: 0, sent: 0, failed: 0, reminders: NONE }])
  send.mockResolvedValueOnce({ due: 9, sent: 7, failed: 2 })
  await run()
  send.mockResolvedValueOnce({ due: 9, sent: 0, failed: 5 })
  expect(await run()).toEqual([200, { ok: true, due: 9, sent: 0, failed: 5, reminders: NONE }])
  // One whom Meta will not take, and nobody else due: theirs.
  send.mockResolvedValueOnce({ due: 2, sent: 0, failed: 2 })
  await run()
  // Each is tried once: a run with nobody due says nothing of the one before it.
  expect(steps).toEqual([{ ...QUIET, 'follow-ups': 'ok', 'follow-ups-sent': 'skipped' }, { ...QUIET, 'follow-ups': 'ok', 'follow-ups-sent': 'ok' }, { ...QUIET, 'follow-ups': 'ok', 'follow-ups-sent': 'refused' }, { ...QUIET, 'follow-ups': 'ok', 'follow-ups-sent': 'skipped' }])
})

it('what the database refused, by its code', async () => {
  send.mockImplementationOnce(async (...args) => { (args[4] as (error: unknown) => void)({ code: '42883' }); return { due: 2, sent: 0, failed: 0 } })
  expect(await run()).toEqual([200, { ok: true, due: 2, sent: 0, failed: 0, reminders: NONE }])
  send.mockRejectedValueOnce(new Error('lead_follow_up_due: no', { cause: { code: '57014' } }))
  expect(await run()).toEqual([500, { ok: false }])
  expect(steps).toEqual([{ ...QUIET, 'follow-ups': '42883', 'follow-ups-sent': 'skipped' }, { ...QUIET, 'follow-ups': '57014', 'follow-ups-sent': 'skipped' }])
})

it('the reminders go first and are told apart; where they cannot be read, the follow-ups go all the same', async () => {
  remind.mockResolvedValueOnce({ due: 4, sent: 3, failed: 1 })
  expect(await run()).toEqual([200, { ok: true, due: 0, sent: 0, failed: 0, reminders: { due: 4, sent: 3, failed: 1 } }])
  // Time enough is left for the last one that is begun.
  expect((send.mock.calls.at(-1)![2] as number) - (remind.mock.calls.at(-1)![2] as number)).toBe(80_000)
  remind.mockResolvedValueOnce({ due: 5, sent: 0, failed: 5 })
  await run()
  remind.mockImplementationOnce(async (...args) => { (args[4] as (error: unknown) => void)('down'); return { due: 2, sent: 0, failed: 0 } })
  await run()
  remind.mockRejectedValueOnce(new Error('lead_reminder_calls: no', { cause: { code: '57014' } }))
  send.mockResolvedValueOnce({ due: 1, sent: 1, failed: 0 })
  expect(await run()).toEqual([500, { ok: false, due: 1, sent: 1, failed: 0, reminders: null }])
  const followed = { 'follow-ups': 'ok', 'follow-ups-sent': 'skipped' }
  expect(steps).toEqual([{ reminders: 'ok', 'reminders-sent': 'ok', ...followed }, { reminders: 'ok', 'reminders-sent': 'refused', ...followed }, { reminders: 'down', 'reminders-sent': 'skipped', ...followed }, { reminders: '57014', 'reminders-sent': 'skipped', ...followed, 'follow-ups-sent': 'ok' }])
})
