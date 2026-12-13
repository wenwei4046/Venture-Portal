import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { dayOf, mapHeaders, parseSheet, rowKey } from './sales-sheet'

const book = (rows: unknown[][]) => {
  const wb = utils.book_new()
  utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), 'Sales')
  return new Uint8Array(write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
}
const OUTLETS = [{ id: 'o1', name: 'Carress Kelana Jaya' }, { id: 'o2', name: '2990s Kelana Jaya' }]

describe('a showroom\'s sales sheet, uploaded', () => {
  it('reads days the way the sheets write them (day first)', () => {
    expect(dayOf('2026-12-09')).toBe('2026-12-09')
    expect(dayOf('9/12/2026')).toBe('2026-12-09')
    expect(dayOf('10 Dec 2026')).toBe('2026-12-10')
    expect(dayOf(46000)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(dayOf('')).toBeNull()
  })

  it('finds the header row and its columns', () => {
    const h = mapHeaders(['Date', 'Customer Name', 'Contact', 'Sales Person', 'Amount'])
    expect(h).toMatchObject({ visitOn: 0, name: 1 })
  })

  it('turns rows into visits on the right outlet, and says which rows it skipped', () => {
    const p = parseSheet(book([
      ['Carress sales 2026'],
      ['Date', 'Name', 'Phone', 'Outlet', 'Status', 'Sales'],
      ['9/12/2026', 'Siti', '011-222 3333', '2990s Kelana Jaya', 'Close sales', 'RM 3,000'],
      ['10/12/2026', 'Ali', '', '', 'Follow up', ''],
      ['', 'No date', '012', '', '', ''],
    ]), OUTLETS)
    expect(p.rows).toHaveLength(2)
    expect(p.rows[0].line).toBe(3)
    expect(p.rows[0].draft).toMatchObject({ visitOn: '2026-12-09', name: 'Siti', outletId: 'o2' })
    expect(p.rows[1].draft.outletId).toBe('o1')
    expect(p.skipped.map((s) => s.line)).toEqual([5])
  })

  it('one key for one sale, whichever way its phone is written', () => {
    const a = rowKey({ outletId: 'o1', visitOn: '2026-12-09', phone: '+60 11-222 3333', name: 'Siti ', orderNo: null })
    const b = rowKey({ outletId: 'o1', visitOn: '2026-12-09', phone: '011 2223333', name: 'siti', orderNo: null })
    expect(a).toBe(b)
  })
})

describe('a visit with no name and no phone (2026-12-13)', () => {
  it('is kept as "N/A" when a sales person or product is written; an otherwise empty day is still skipped', () => {
    const csv = 'Date,Name,Phone No.,Sales Person,Brand,Source,Product Inquiry,Status\n13/12/2026,,,Dan,Carress,Facebook,Sofa,Follow Up\n13/12/2026,,,,Carress,Facebook,,Follow Up\n'
    const p = parseSheet(new TextEncoder().encode(csv), [{ id: 'o1', name: 'Carress Kelana Jaya' }])
    expect(p.rows.map((r) => [r.line, r.draft.name, r.draft.phone])).toEqual([[2, 'N/A', '']])
    expect(p.skipped).toEqual([{ line: 3, why: 'No name or phone' }])
  })
})
