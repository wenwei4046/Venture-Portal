import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sheetLinks, syncAllSheets } from './sheet-cron'

// The showrooms' sheets by the server's own way (2026-12-27): whoever holds a link reads the customers in it, so no session is given one.

vi.mock('server-only', () => ({}))
const asked: [string, unknown][] = []
const db = (answer: { data: unknown; error: { message: string } | null }) => ({ rpc: async (name: string, args: unknown) => { asked.push([name, args]); return answer } }) as unknown as SupabaseClient
afterEach(() => { asked.length = 0; vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('are asked for with the server’s secret, by branch', async () => {
  const client = db({ data: [{ id: 'CKJ', sheetUrl: 'https://docs.google.com/spreadsheets/d/x', outlets: [] }], error: null })
  expect(await sheetLinks({ client, secret: 's' })).toEqual({ CKJ: 'https://docs.google.com/spreadsheets/d/x' })
  expect(asked).toEqual([['report_sheet_due', { p_secret: 's' }]])
})
it('are none where the server has no secret or is refused: the sheets are not read, and the page still stands', async () => {
  vi.stubEnv('VAPID_PRIVATE_KEY', '')
  const client = db({ data: null, error: { message: 'Not this caller.' } })
  expect(await sheetLinks({ client })).toEqual({})
  expect([asked, await syncAllSheets({ client })]).toEqual([[], null])
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  expect(await sheetLinks({ client, secret: 'another' })).toEqual({})
  expect(said).toHaveBeenCalledOnce()
})
