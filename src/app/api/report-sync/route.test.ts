import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SheetSyncLine } from '@/lib/report/sheet-cron'

// What the showrooms' sheets' job tells the watch outside Venture (2 January 2027). What it does itself: lib/report/sheet-cron.test.ts.

const sync = vi.hoisted(() => vi.fn(async (): Promise<SheetSyncLine[] | null> => []))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/report/sheet-cron', async original => ({ ...(await original<typeof import('@/lib/report/sheet-cron')>()), syncAllSheets: sync }))
vi.mock('@/lib/system-health/door', () => ({ door: () => ({ feed: 'https://watch.example/feed', key: {} }) }))

import { NO_ROWS } from '@/lib/report/gsheet'
import { GET } from './route'

const SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
const steps: unknown[] = []
const run = async (lines: SheetSyncLine[] | null | Error) => {
  if (lines instanceof Error) sync.mockRejectedValueOnce(lines)
  else sync.mockResolvedValueOnce(lines)
  return (await GET(new Request('https://erp.example/api/report-sync', { headers: { authorization: `Bearer ${SECRET}` } }))).status
}

beforeEach(() => {
  steps.length = 0
  vi.stubEnv('CRON_SECRET', SECRET)
  vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => { steps.push((JSON.parse(String(init.body)) as { steps: unknown }).steps); return new Response(null, { status: 204 }) }))
  for (const way of ['info', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

// A new showroom's sheet has its headings alone until somebody comes in.
it('every sheet read is well; a branch with no outlet to read for, and a sheet with nothing in it yet, are how things are set up', async () => {
  expect(await run([{ branch: 'a', ok: true, added: 1, updated: 0, unchanged: 3, failed: 2 }, { branch: 'b', ok: false, reason: 'no Lead View outlet' }, { branch: 'c', ok: false, reason: NO_ROWS }])).toBe(200)
  expect(steps).toEqual([{ read: 'ok' }])
})

it('one sheet that was not read is not: the job answers as it did, and its words stay here', async () => {
  expect(await run([{ branch: 'a', ok: true }, { branch: 'b', ok: false, reason: 'Google Sheets did not answer.' }])).toBe(200)
  expect(await run(null)).toBe(503)
  expect(await run(new Error('report_sheet_due: no', { cause: { code: '42501' } }))).toBe(500)
  expect(steps).toEqual([{ read: 'not-read' }, { read: 'failed' }, { read: '42501' }])
})
