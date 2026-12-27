import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — Billing's writes (note 17, mig 20261227100000): what is a refusal and what is no answer — a page that took one for the
// other drew a bill as submitted that never was —, and what became of a line taken off, as the database says it.

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ requireActionOn: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { cutMktSold, readMktBills, saveMktSold, submitMktBills } from './bill-actions'

const L = '11111111-1111-4111-8111-111111111111'
const book = { read: 5, today: '2026-12-24', now: '2026-12-01', from: '2026-12-01', to: '2027-12-01', cos: [], goods: [], closed: [], lines: [{ id: L, name: 'Monthly ads', kind: 'recurring', first: '2026-12-01', over: 1, rev: 2, months: [] }] }
/** What the database answers to a write, and to the reading after it — the last one again and again. */
const says = (write: unknown, ...reads: unknown[]) => {
  const left = [...reads]
  mocks.rpc.mockReset().mockImplementation(async (name: string) => (name === 'mkt_bill_book' ? (left.length > 1 ? left.shift() : left[0]) : write))
}
const fine = (data: unknown = {}) => ({ data, error: null }), broke = (message: string, code = '') => ({ data: null, error: { message, code } })
beforeEach(() => { vi.clearAllMocks() })

describe('Billing’s writes', () => {
  it('refused in the database’s words, with the book as it stands', async () => {
    says(broke('Mei changed Monthly ads since you opened it.', 'PT409'), fine(book))
    expect(await saveMktSold(L, 1, { note: 'x' })).toMatchObject({ ok: false, reason: 'Mei changed Monthly ads since you opened it.', book: { read: 5 } })
  })

  it('no answer is thrown as none, never said as a refusal: the line to the database broke, or how it stands could not be read', async () => {
    says(broke('TypeError: fetch failed'), fine(book))
    await expect(submitMktBills('2026-12', [{ id: L, amount: 5 }])).rejects.toThrow('No answer')
    says(broke('Mei changed Monthly ads since you opened it.', 'PT409'), broke('fetch failed'))
    await expect(saveMktSold(L, 1, { note: 'x' })).rejects.toThrow('No answer')
    // Written, but not to be read since: it is asked again, or the book is — never said to be refused.
    says(fine(), broke('fetch failed'))
    await expect(saveMktSold(L, 1, { note: 'x' })).rejects.toThrow('No answer: it is saved')
    says(fine(), broke('fetch failed'), fine(book))
    expect(await saveMktSold(L, 1, { note: 'x' })).toMatchObject({ ok: true, lines: [{ id: L, rev: 2 }] })
  })

  it('the database’s own trouble is not said in its own words', async () => {
    says(broke('canceling statement due to statement timeout', '57014'), fine(book))
    expect(await submitMktBills('2026-12', [{ id: L, amount: 5 }])).toEqual({ ok: false, reason: 'It could not be submitted. Please try again.' })
  })

  it('a line taken off: removed, or stopped, as the database says it', async () => {
    says(fine({ did: 'stopped', was: '2027-03-01' }), fine(book))
    expect(await cutMktSold(L, 1, '2026-12')).toMatchObject({ ok: true, did: 'stopped', was: '2027-03', gone: [] })
    says(fine({ did: 'removed' }), fine({ ...book, lines: [] }))
    expect(await cutMktSold(L, 1, '2026-12')).toMatchObject({ ok: true, did: 'removed', was: null, gone: [L] })
  })

  it('the book read again; it cannot be: said', async () => {
    says(fine(), fine(book))
    expect(await readMktBills()).toMatchObject({ ok: true, book: { read: 5, closed: [] } })
    says(fine(), broke('fetch failed'))
    expect(await readMktBills()).toEqual({ ok: false, reason: 'It could not be read. Please try again.' })
  })
})
