import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The hourly sweep (api/member-queue) writes the due notices before it flushes the phones' pushes — a probation or a
// contract ending among them (2026-10-23, mig 20261024223000 — the user: "HR 手机 app 里的提醒和推送"; a contract too,
// 30 and again 15 days before, since mig 20261025046500 — "need 30 days and 15 days before remind, 2 reminder").

const calls = vi.hoisted(() => [] as string[])
const answers = vi.hoisted(() => ({
  terms: { data: 3 as number | null, error: null as { code: string } | null },
  purge: { data: null as null, error: null as { code: string } | null },
  products: { data: null as null, error: null as { code: string } | null },
  copies: { data: null as object | null, error: null as { code: string } | null },
  delivered: { data: null as string[] | null, error: null as { code: string } | null },
  runs: { data: 2 as number | null, error: null as { code: string } | null },
  adsDue: { data: 1 as number | null, error: null as { code: string } | null },
  overdue: { data: 2 as number | null, error: null as { code: string } | null },
}))
const down = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/supabase/admin', () => ({
  adminClient: () => { if (down.on) throw new Error('supabaseKey is required.'); return ({
    rpc: async (name: string) => {
      calls.push(name)
      if (name === 'member_process_all_queues') return { data: { status: 'complete', runId: 'r1', departmentsProcessed: 0, newReservations: 0, failures: 0 }, error: null }
      if (name === 'member_run_due_replacements') return { data: { ran: 0, failed: 0 }, error: null }
      if (name === 'notify_term_ends') return answers.terms
      if (name === 'mkt_lib_purge') return answers.purge
      if (name === 'mkt_product_sweep') return answers.products
      if (name === 'mkt_product_copies') return answers.copies
      if (name === 'mkt_delivery_leftovers') return answers.delivered
      if (name === 'mkt_product_runs_due') return answers.runs
      if (name === 'mkt_ads_due') return answers.adsDue
      if (name === 'mkt_overdue_sweep') return answers.overdue
      return { data: 0, error: null }
    },
  }) },
}))
vi.mock('@/lib/push/outbox', () => ({ flushPush: vi.fn(async () => { calls.push('flushPush'); return null }) }))
vi.mock('@/lib/hiring/leftovers', () => ({ sweepHiringLeftovers: vi.fn(async () => ({ expired: 0, listed: 0, deleted: 0 })) }))
vi.mock('@/lib/documentation/drive-bin-sweep', () => ({ sweepDataCenterBin: vi.fn(async () => ({ expired: 0, deleted: 0, orphans: 0 })) }))
vi.mock('@/lib/member/crm-ad-names-meta', () => ({ refreshAdStatuses: vi.fn(async () => { calls.push('refreshAdStatuses'); return 0 }) }))
vi.mock('@/lib/messenger/blocked', () => ({ refreshMessengerBlocked: vi.fn(async () => 0) }))
vi.mock('@/lib/conts/auto-sync', () => ({ autoSyncConts: vi.fn(async () => null) }))
vi.mock('@/lib/member/crm-media-keep', () => ({ keepCustomerMedia: vi.fn(async () => { calls.push('keepCustomerMedia'); return { listed: 0, kept: 0 } }) }))
vi.mock('server-only', () => ({}))
/** The watch outside Venture: not set up, as in every test that is not about it. */
const watch = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/system-health/door', () => ({ door: () => (watch.on ? { feed: 'https://watch.example/feed', key: {} } : null) }))
/** The look at what Venture is connected to (lib/system-health/connections.ts): it goes on beside the rest, and ends when told. */
const links = vi.hoisted(() => ({ asked: [] as unknown[], ends: Promise.resolve() as Promise<void> }))
vi.mock('@/lib/system-health/connections', () => ({ lookAtConnections: (db: unknown) => { links.asked.push(db); return links.ends } }))
vi.mock('@/lib/storage/sweep',() => ({ sweepFileObjects: vi.fn(async () => ({ rowsWithoutFile: 0, filesWithoutRow: 0, stagedLeft: 0 })) }))

import { keepCustomerMedia } from '@/lib/member/crm-media-keep'
import { refreshAdStatuses } from '@/lib/member/crm-ad-names-meta'
import { sweepFileObjects } from '@/lib/storage/sweep'
import { sweepHiringLeftovers } from '@/lib/hiring/leftovers'
import { JOBS } from '@/lib/system-health/job-list'
import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
const sweep = (auth = `Bearer ${SECRET}`) => GET(new Request('https://erp.example/api/member-queue', { headers: { authorization: auth } }))

beforeEach(() => {
  calls.length = 0
  answers.terms = { data: 3, error: null }
  answers.purge = { data: null, error: null }
  answers.products = { data: null, error: null }
  answers.copies = { data: { make: [], drop: [] }, error: null }
  answers.delivered = { data: [], error: null }
  answers.runs = { data: 2, error: null }
  answers.adsDue = { data: 1, error: null }
  answers.overdue = { data: 2, error: null }
  process.env.CRON_SECRET = SECRET
})
afterEach(() => {
  delete process.env.CRON_SECRET
  vi.restoreAllMocks()
})

describe('the hourly sweep', () => {
  it('writes the probation and contract notices before it flushes the pushes, and says how many — a count only', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const res = await sweep()
    expect(res.status).toBe(200)
    expect(calls.indexOf('notify_term_ends')).toBeGreaterThan(-1)
    expect(calls.indexOf('notify_term_ends')).toBeLessThan(calls.indexOf('flushPush'))
    // The sweep before 20261025046500 — nothing calls it any more.
    expect(calls).not.toContain('notify_probation_due')
    expect(calls.indexOf('notify_crm_due')).toBeLessThan(calls.indexOf('flushPush'))
    expect(info).toHaveBeenCalledWith('Term end notices written', 3)
  })

  it('a failed term end sweep is logged by its code and never stops the rest', async () => {
    answers.terms = { data: null, error: { code: '42501' } }
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const res = await sweep()
    expect(res.status).toBe(200)
    expect(error).toHaveBeenCalledWith('Term end notices failed', '42501')
    expect(calls).toContain('flushPush')
  })

  it("purges Marketing's Dustbin every hour; a failure is logged by its code and stops nothing", async () => {
    // The user (2026-10-24): "60 days , auto clean" — not only when somebody next touches the Library.
    const res = await sweep()
    expect(res.status).toBe(200)
    expect(calls).toContain('mkt_lib_purge')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.purge = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing Dustbin purge failed', '42883')
  })

  // Marketing View v2's Product (2026-12-27): customers' homes on a deleted product do not wait for somebody to write on another.
  it("sweeps Marketing's deleted products every hour; a failure is logged by its code and stops nothing", async () => {
    expect((await sweep()).status).toBe(200)
    expect(calls).toContain('mkt_product_sweep')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.products = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing product sweep failed', '42883')
  })

  // 2 January 2027: not used for ninety days, a driver's photo goes, whether or not anybody opens the page.
  it('lets go of the photos drivers took that nobody needs any more; a failure stops nothing', async () => {
    expect((await sweep()).status).toBe(200)
    expect(calls).toContain('mkt_delivery_leftovers')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.delivered = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Delivery photos not looked after')
  })

  // 27 December 2026: a photo a tablet shows no more does not stay public because a save could not see to it.
  it('looks after the public copies of the stories’ photos, all of them, once what was deleted is gone; a failure stops nothing', async () => {
    expect((await sweep()).status).toBe(200)
    expect(calls.indexOf('mkt_product_copies')).toBeGreaterThan(calls.indexOf('mkt_product_sweep'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.copies = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing product photos not looked after')
  })

  // ②b-2f — the user's answer 12: a recurring Marketing product runs every month on its run day, worked or not.
  it("makes Marketing's recurring products' months before the pushes go; a failure is logged by its code and stops nothing", async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect((await sweep()).status).toBe(200)
    expect(calls.indexOf('mkt_product_runs_due')).toBeGreaterThan(-1)
    expect(calls.indexOf('mkt_product_runs_due')).toBeLessThan(calls.indexOf('flushPush'))
    expect(info).toHaveBeenCalledWith('Marketing monthly runs made', 2)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.runs = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing monthly runs failed', '42883')
  })

  // ⑤-3d — the user, asked whether an Ads report should tell when a period is due: "can do".
  it("tells Marketing's Ads reports due before the pushes go; a failure is logged by its code and stops nothing", async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect((await sweep()).status).toBe(200)
    expect(calls.indexOf('mkt_ads_due')).toBeGreaterThan(-1)
    expect(calls.indexOf('mkt_ads_due')).toBeLessThan(calls.indexOf('flushPush'))
    expect(info).toHaveBeenCalledWith('Marketing Ads reports due told', 1)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.adsDue = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing Ads reports due failed', '42883')
    expect(calls).toContain('mkt_lib_purge')
  })

  it('answers nobody without the cron secret — nothing is written', async () => {
    expect((await sweep('Bearer wrong-secret-wrong-secret-wrong-secret')).status).toBe(401)
    expect(calls).toEqual([])
  })

  // The Workflow Builder 2a (mig 20261113210000): a stage late by its template's rule is told before the pushes go.
  it("tells Marketing's overdue stages before the pushes go; a failure is logged by its code and stops nothing", async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect((await sweep()).status).toBe(200)
    expect(calls.indexOf('mkt_overdue_sweep')).toBeGreaterThan(-1)
    expect(calls.indexOf('mkt_overdue_sweep')).toBeLessThan(calls.indexOf('flushPush'))
    expect(info).toHaveBeenCalledWith('Marketing overdue stages told', 2)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    answers.overdue = { data: null, error: { code: '42883' } }
    expect((await sweep()).status).toBe(200)
    expect(error).toHaveBeenCalledWith('Marketing overdue stages failed', '42883')
    expect(calls).toContain('mkt_lib_purge')
  })

  // 2026-12-09: the sweep ran past 60 s every hour, cut before its one flush — the CRM's "waiting" reminders went an hour or
  // three late. The notices are pushed before the slow Meta steps, and once more at the end.
  it('pushes the notices it wrote before the slow Meta steps, and again after them', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect((await sweep()).status).toBe(200)
    const first = calls.indexOf('flushPush')
    expect(first).toBeGreaterThan(calls.indexOf('notify_crm_due'))
    expect(first).toBeLessThan(calls.indexOf('refreshAdStatuses'))
    expect(first).toBeLessThan(calls.indexOf('keepCustomerMedia'))
    expect(calls.lastIndexOf('flushPush')).toBeGreaterThan(calls.indexOf('keepCustomerMedia'))
  })
})

// 2 January 2027: most of these steps failed into the log alone, and the job answered 200. It still does; the watch is told.
describe('beside the hourly work, what Venture is connected to', () => {
  const hang = () => { let end = () => {}; links.ends = new Promise(done => { end = done }); return () => end() }
  beforeEach(() => { links.asked.length = 0; for (const way of ['info', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined) })
  afterEach(() => { links.ends = Promise.resolve(); down.on = false })

  it('is looked at once, as it begins: nothing of the work waits for it, and the answer does', async () => {
    const end = hang()
    let answered = false
    const swept = sweep().then(res => { answered = true; return res })
    await vi.waitFor(() => expect(calls).toContain('mkt_product_sweep'))
    await new Promise(go => setTimeout(go, 20))
    expect([links.asked.length, answered]).toEqual([1, false])
    expect(links.asked[0]).toHaveProperty('rpc')
    end()
    expect((await swept).status).toBe(200)
  })

  it('is waited for too where the work broke off, and is not begun where it never could', async () => {
    const { flushPush } = await import('@/lib/push/outbox')
    vi.mocked(flushPush).mockRejectedValueOnce(new Error('no'))
    const end = hang()
    setTimeout(end, 20)
    expect((await sweep()).status).toBe(503)
    expect(links.asked).toHaveLength(1)
    down.on = true
    expect((await sweep()).status).toBe(503)
    await sweep('Bearer another')
    expect(links.asked).toHaveLength(1)
  })
})

describe('what the watch outside Venture is told of it', () => {
  const told: { url: string; body: { job: string; steps: Record<string, string> } }[] = []
  let answer: () => Promise<Response>
  beforeEach(() => {
    told.length = 0
    watch.on = true
    answer = async () => new Response(null, { status: 204 })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { told.push({ url, body: JSON.parse(String(init.body)) }); return answer() }))
    for (const way of ['info', 'warn', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
  })
  afterEach(() => { watch.on = false; vi.unstubAllGlobals() })
  const all = (how: string) => Object.fromEntries(Object.keys(JOBS.hourly.steps).map(step => [step, how]))

  it('each step, once, after all of them: well', async () => {
    const res = await sweep()
    expect(res.status).toBe(200)
    expect(told).toHaveLength(1)
    expect(told[0]).toMatchObject({ url: 'https://watch.example/feed/jobs', body: { job: 'hourly', steps: all('ok') } })
  })

  it('a step that failed by its code, one that gave up without a word, and what answered nothing; the job answers as it did', async () => {
    const before = await (await sweep()).json()
    answers.terms = { data: null, error: { code: '42501' } }
    answers.delivered = { data: null, error: { code: '42883' } }
    vi.mocked(refreshAdStatuses).mockImplementationOnce(async (...args) => { args[4]?.('no-answer'); return 0 })
    vi.mocked(keepCustomerMedia).mockImplementationOnce(async (_, opts) => { opts?.wrong?.({ code: 'PGRST002' }); return { listed: 0, kept: 0 } })
    vi.mocked(sweepFileObjects).mockRejectedValueOnce(new Error('R2 said no to customer-photo.jpg'))
    vi.mocked(sweepHiringLeftovers).mockResolvedValueOnce({ expired: null, listed: 0, deleted: 0 })
    const res = await sweep()
    expect([res.status, await res.json()]).toEqual([200, { ...before, hiringLeftovers: { expired: null, listed: 0, deleted: 0 } }])
    expect(told[1].body.steps).toEqual({
      ...all('ok'), terms: '42501', 'driver-photos': '42883', 'ad-status': 'no-answer', 'crm-files': 'PGRST002', files: 'failed', 'hiring-files': 'failed',
    })
    expect(JSON.stringify(told)).not.toContain('customer-photo')
  })

  it('what it never came to is not called well, and that it broke off is told all the same', async () => {
    const { flushPush } = await import('@/lib/push/outbox')
    vi.mocked(flushPush).mockRejectedValueOnce(new Error('no'))
    expect((await sweep()).status).toBe(503)
    expect(told[0].body.steps).toMatchObject({ seats: 'ok', 'late-stages': 'ok', 'ad-status': 'not-reached', 'conts-skus': 'not-reached' })
  })

  it('with no key to begin with, that it did nothing', async () => {
    down.on = true
    expect((await sweep()).status).toBe(503)
    down.on = false
    expect(told[0].body.steps).toEqual(all('not-reached'))
  })

  it('whatever the watch says to it, the job answers the same', async () => {
    for (const no of [async () => new Response(null, { status: 403 }), () => Promise.reject(new TypeError('fetch failed'))]) {
      answer = no
      expect((await sweep()).status).toBe(200)
    }
  })

  it('nobody else makes it say anything', async () => {
    expect((await sweep('Bearer wrong-secret-wrong-secret-wrong-secret')).status).toBe(401)
    expect(told).toEqual([])
  })
})
