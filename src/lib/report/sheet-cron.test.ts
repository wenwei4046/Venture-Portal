import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { notRead, sheetLinks, syncAllSheets } from './sheet-cron'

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

// 2 January 2027, System Health's jobs: a sheet that was read and not kept was told as one Google had not given.
it('what the database would not keep of a sheet is told by its code; one with nothing in it yet is how things are', async () => {
  const csv = (rows: string) => (async () => new Response('Date,Name,Phone\n' + rows, { headers: { 'content-type': 'text/csv' } })) as unknown as typeof fetch
  const no = { code: '57014', message: 'canceling statement' }
  const client = { rpc: async (fn: string) => (fn === 'report_sheet_due' ? { data: [{ id: 'CKJ', sheetUrl: `https://docs.google.com/spreadsheets/d/${'a'.repeat(24)}/edit#gid=0`, outlets: [{ id: 'o', name: 'PJ' }] }], error: null } : { data: null, error: no }) } as unknown as SupabaseClient
  const run = async (rows: string) => { const wrong = vi.fn(); const lines = await syncAllSheets({ client, secret: 's', fetcher: csv(rows), wrong }); return [lines!.map(notRead), wrong.mock.calls.flat()] }
  expect(await run('1/1/2027,Ali,0123456789\n')).toEqual([[true], [no]])
  expect(await run('')).toEqual([[false], []])
  const gone = await syncAllSheets({ client, secret: 's', fetcher: (async () => new Response('', { status: 404 })) as unknown as typeof fetch })
  expect(gone!.map(notRead)).toEqual([true])
})
