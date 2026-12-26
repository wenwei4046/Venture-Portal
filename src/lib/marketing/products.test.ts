import { describe, expect, it } from 'vitest'
import { accountLabel, margin, productBookFromRow, ringgitOf } from './products'

// 2026-10-23, trimmed 2026-12-27 — Marketing's products as the price list, the quotations and the AI connector read them. What Builder ›
// Product does with them: packs.test.ts; the database's side: tests/member-sql/validate-marketing-products.mjs, …-sold-lines.mjs.

const row = {
  products: [
    { id: 'p1', code: 'PRD-26001', name: 'Social Media Package A', description: 'Monthly social media.', kind: 'recurring', status: 'active',
      groups: [{ name: 'Graphic design', items: [{ name: 'Image posts', qty: 4, price: 450, workflow: 'w1' }, { name: 'Banners', qty: 0, price: '600.50', workflow: 'w1' }] },
        { name: 'Video', items: [{ name: 'Reels', qty: 2, price: 1200, workflow: 'w2' }] }],
      intake: 'm1', price: 4800, cost: 3100, effectiveFrom: '2026-11-01', rev: 4, version: 3, changed: false, live: 6 },
  ],
  workflows: [{ id: 'w1', action: 'Design photo', tname: 'Simple', version: 1 }, { id: 'w2', action: 'Reels video', tname: 'Standard', version: 0 }],
  minutes: [{ id: 'm1', name: 'Kickoff', version: 2, fields: 9 }],
}
const book = productBookFromRow(row)
const p = book.products[0]

describe('what is read', () => {
  it('each product with what it includes, its prices, its version', () => {
    expect([p.code, p.kind, p.status, p.price, p.cost, p.version, p.live]).toEqual(['PRD-26001', 'recurring', 'active', 4800, 3100, 3, 6])
    expect(p.groups[0].items[1].price).toBe(600.5)
    expect(book.workflows.map(w => w.version)).toEqual([1, 0])
    expect(book.minutes[0]).toEqual({ id: 'm1', name: 'Kickoff' })
  })
  it('nothing: no products', () => {
    expect(productBookFromRow(null)).toEqual({ products: [], workflows: [], minutes: [], accounts: [] })
  })
  // ②b-2h (2026-10-26): the revenue account Finance's import posts a product's billing to, and Finance's list of them.
  it('its revenue account — none until picked — and the accounts Finance offers', () => {
    expect(p.account).toBeNull()
    const withAcct = productBookFromRow({ ...row, products: [{ ...row.products[0], account: '5019' }],
      accounts: [{ code: '5019', name: 'Design Income' }, { code: '', name: 'nothing' }, 'x'] })
    expect([withAcct.products[0].account, withAcct.accounts]).toEqual(['5019', [{ code: '5019', name: 'Design Income' }]])
    expect(accountLabel('5019', withAcct.accounts)).toBe('5019 · Design Income')
    expect(accountLabel('5016', withAcct.accounts)).toBe("5016 · no longer on Finance's list")
  })
})

describe('figures', () => {
  it('the margin on the list price, whole per cent', () => {
    expect(margin(4800, 3100)).toBe(35)
    expect(margin(1500, 1250)).toBe(17)
    expect(margin(4800, null)).toBeNull()
    expect(margin(null, 100)).toBeNull()
  })
  it('typed ringgit: digits and two decimals', () => {
    expect(ringgitOf('RM 4,800')).toBe(4800)
    expect(ringgitOf('12.')).toBe(12)
    expect(ringgitOf('12.345')).toBeUndefined()
    expect(ringgitOf('')).toBeNull()
  })
})
