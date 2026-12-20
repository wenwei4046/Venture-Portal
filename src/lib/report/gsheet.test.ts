import { describe, expect, it } from 'vitest'
import { csvUrlOf, fetchSheetCsv, sheetLinkOf } from './gsheet'
import { parseSheet } from './sales-sheet'

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'
const LINK = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=123`

const answer = (body: string, init: { status?: number; type?: string; url?: string } = {}) =>
  (async () => {
    const r = new Response(body, { status: init.status ?? 200, headers: { 'content-type': init.type ?? 'text/csv; charset=utf-8' } })
    Object.defineProperty(r, 'url', { value: init.url ?? 'https://doc-0s-docs.googleusercontent.com/export/x' })
    return r
  }) as unknown as typeof fetch

describe('a showroom\'s Google Sheet, read from its link', () => {
  it('takes only a Google Sheets link, and builds the address it fetches itself', () => {
    expect(sheetLinkOf(LINK)).toEqual({ id: ID, gid: '123' })
    expect(sheetLinkOf(`https://docs.google.com/spreadsheets/d/${ID}`)).toEqual({ id: ID, gid: null })
    expect(sheetLinkOf('https://evil.example/spreadsheets/d/' + ID)).toBeNull()
    expect(sheetLinkOf(`https://docs.google.com.evil.example/spreadsheets/d/${ID}`)).toBeNull()
    expect(csvUrlOf({ id: ID, gid: '123' })).toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=123`)
    expect(csvUrlOf({ id: ID, gid: null })).toBe(`https://docs.google.com/spreadsheets/d/${ID}/export?format=csv`)
  })

  it('a sheet shared by link comes back as its CSV', async () => {
    const r = await fetchSheetCsv(LINK, answer('Date,Name\n10/12/2026,Siti\n'))
    expect(r.ok).toBe(true)
  })

  it('a sheet NOT shared by link (Google\'s sign-in page) says how to share it', async () => {
    const r = await fetchSheetCsv(LINK, answer('<html>Sign in</html>', { type: 'text/html', url: 'https://accounts.google.com/ServiceLogin' }))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('Anyone with the link') })
    const r2 = await fetchSheetCsv(LINK, answer('', { status: 401 }))
    expect(r2.ok).toBe(false)
  })

  it('a wrong link and a missing sheet are told apart', async () => {
    expect((await fetchSheetCsv('https://example.com/x', answer(''))).ok).toBe(false)
    const r = await fetchSheetCsv(LINK, answer('', { status: 404 }))
    expect(r).toEqual({ ok: false, reason: expect.stringContaining('No sheet at that link') })
  })

  it('a CSV day stays day-first (10/12/2026 is 10 Dec, never 12 Oct)', () => {
    const csv = new TextEncoder().encode('Date,Name,Phone No,Status,Sales Amount\n10/12/2026,Siti,011-2223333,Close sales,3000\n')
    const p = parseSheet(csv, [{ id: 'o1', name: 'Carress KJ' }])
    expect(p.rows).toHaveLength(1)
    expect(p.rows[0].draft.visitOn).toBe('2026-12-10')
    expect(p.rows[0].draft.sales).toBe('3000')
  })
})
