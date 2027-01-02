import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// What Lead View's 5-minute check tells the watch outside Venture (2 January 2027). What it does itself: lib/leads/meta-sweep.test.ts.

type Wrong = (error: unknown) => void
const m = vi.hoisted(() => ({
  pages: vi.fn<(...args: unknown[]) => Promise<object[]>>(async () => [{ pageId: '1', read: 0, failed: 0 }]),
  comments: vi.fn<(...args: unknown[]) => Promise<{ pageId: string; added: number | null }[]>>(async () => [{ pageId: '1', added: 0 }, { pageId: '2', added: null }]),
  media: vi.fn<(...args: unknown[]) => Promise<number>>(async () => 0),
  voices: vi.fn<(...args: unknown[]) => Promise<number>>(async () => 0),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({}) }))
vi.mock('@/lib/leads/meta-sweep', () => ({ sweepPages: m.pages }))
vi.mock('@/lib/leads/meta-comments', () => ({ sweepAllComments: m.comments }))
vi.mock('@/lib/leads/media-keep', () => ({ keepMedia: m.media }))
vi.mock('@/lib/leads/voice/hear', () => ({ hearVoices: m.voices }))
vi.mock('@/lib/system-health/door', () => ({ door: () => ({ feed: 'https://watch.example/feed', key: {} }) }))

import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
const steps: Record<string, string>[] = []
const run = async () => {
  const res = await GET(new Request('https://erp.example/api/lead-sync', { headers: { authorization: `Bearer ${SECRET}` } }))
  return [res.status, await res.json()] as [number, { ok: boolean; kept?: number; heard?: number }]
}

beforeEach(() => {
  steps.length = 0
  vi.stubEnv('CRON_SECRET', SECRET)
  vi.stubEnv('META_SYSTEM_USER_TOKEN', 'SYS')
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { steps.push((JSON.parse(String(init.body)) as { steps: Record<string, string> }).steps); return new Response(null, { status: 204 }) }))
  for (const way of ['info', 'warn', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('one Page that does not answer is that Page’s; the rest is well', async () => {
  m.media.mockResolvedValueOnce(30).mockResolvedValueOnce(4)
  expect(await run()).toMatchObject([200, { ok: true, kept: 34 }])
  expect(steps).toEqual([{ chats: 'ok', comments: 'ok', photos: 'ok', voices: 'ok' }])
})

it('each of the four for itself: none of the Pages, none of the comments, photos that are not kept, voices nobody takes', async () => {
  m.pages.mockImplementationOnce(async (...args) => { (args[3] as Wrong)('no-answer'); return [] })
  expect(await run()).toMatchObject([200, { ok: true }])
  m.comments.mockResolvedValueOnce([{ pageId: '1', added: null }, { pageId: '2', added: null }])
  expect(await run()).toMatchObject([200, { ok: true }])
  m.comments.mockRejectedValueOnce(new Error('lead_brands: no', { cause: { code: '57014' } }))
  expect(await run()).toMatchObject([200, { ok: true }])
  m.media.mockImplementationOnce(async (...args) => { (args[2] as Wrong)({ code: '42501' }); return 0 })
  expect(await run()).toMatchObject([200, { ok: true }])
  m.voices.mockImplementationOnce(async (...args) => { (args[3] as Wrong)('no-credit'); return 1 })
  expect(await run()).toMatchObject([200, { ok: true, heard: 1 }])
  const well = { chats: 'ok', comments: 'ok', photos: 'ok', voices: 'ok' }
  expect(steps).toEqual([
    { ...well, chats: 'no-answer' }, { ...well, comments: 'no-answer' }, { ...well, comments: '57014' }, { ...well, photos: '42501' }, { ...well, voices: 'no-credit' },
  ])
})

// One may take 30 seconds and the job has 60: none is begun in its second half.
it('no voice is begun past its 25th second', async () => {
  const from = Date.now()
  await run()
  const until = m.voices.mock.lastCall![1] as number
  expect(until - from).toBeGreaterThanOrEqual(25_000)
  expect(until - from).toBeLessThan(27_000)
})

it('broken off, it says so, and that it never came to the photos', async () => {
  m.pages.mockRejectedValueOnce(new Error('lead_brands: no', { cause: { code: 'PGRST002' } }))
  expect(await run()).toEqual([500, { ok: false }])
  expect(steps).toEqual([expect.objectContaining({ chats: 'PGRST002', photos: 'not-reached' })])
})
