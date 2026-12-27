import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — Billing's writes (note 17, migs 20261227100000, 20261227160000 and 20261227224500): what is a refusal and what is no answer — a page that took one for the
// other drew a bill as submitted that never was —, and what became of a line taken off, as the database says it.

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ requireActionOn: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { cutMktSold, linkMktBill, readMktBills, saveMktSold, sellMktAgain, submitMktBills, tieMktTask } from './bill-actions'

const L = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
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
    await expect(submitMktBills('2026-12', [{ id: L, amount: 5, bill: B }])).rejects.toThrow('No answer')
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
    expect(await submitMktBills('2026-12', [{ id: L, amount: 5, bill: B }])).toEqual({ ok: false, reason: 'It could not be submitted. Please try again.' })
  })

  it('submitted at the amount that stood on the page, under the id the page gives its bill; the answer names those this call made', async () => {
    says(fine({ confirmed: 1, bills: [{ id: B, line: L, amount: 5 }] }), fine(book))
    expect(await submitMktBills('2026-12', [{ id: L, amount: 5, bill: B }])).toMatchObject({ ok: true, bills: [{ id: B, line: L }] })
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_bill_confirm', { p_month: '2026-12-01', p_projects: [L], p_seen: { [L]: { amount: 5, bill: B } } })
    // Somebody had submitted it at that amount already: none is this call's.
    says(fine({ confirmed: 0, bills: [] }), fine(book))
    expect(await submitMktBills('2026-12', [{ id: L, amount: 5, bill: B }])).toMatchObject({ ok: true, bills: [] })
    says(fine(), fine(book))
    expect([await submitMktBills('2026-12', [{ id: L, amount: 5, bill: 'mine' }]), mocks.rpc.mock.calls.length]).toEqual([{ ok: false, reason: 'Pick what to submit.' }, 0])
  })

  // The review of #1387: the question is the server's, as it is pressed.
  it('billed by Finance since the page was read: said, and nothing is submitted; told of it, it goes', async () => {
    const own = [{ id: 'o1', co: 'car', month: '2026-12-01', no: 'HV-1', total: 100, is: 'sent' }, { id: 'o2', co: 'car', month: '2026-12-01', no: 'HV-2', total: 5, is: 'draft' }, { id: 'o3', co: 'hc', month: '2026-12-01', no: 'HV-3', total: 7, is: 'sent' }, { id: 'o4', co: 'car', month: '2026-11-01', no: 'HV-4', total: 9, is: 'sent' }]
    const theirs = { ...book, cos: [{ id: 'car', code: 'CAR', name: 'Carres' }, { id: 'hc', code: 'HC', name: 'Houzs Century' }], lines: [{ ...book.lines[0], co: 'car' }], own }
    const go = (known?: string[]) => submitMktBills('2026-12', [{ id: L, amount: 5, bill: B }], known)
    says(fine({ bills: [{ id: B, line: L }] }), fine(theirs))
    expect(await go(['o1'])).toMatchObject({ ok: false, asks: true, reason: 'Finance already billed Carres RM 100 for Dec, and has a draft of RM 5. Nothing was submitted.', book: { own: [{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }, { id: 'o4' }] } })
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['mkt_bill_book'])
    // Another company's, or month's, is none of this.
    expect(await go(['o1', 'o2'])).toMatchObject({ ok: true, bills: [{ id: B }] })
    says(fine(), broke('fetch failed'))
    await expect(go()).rejects.toThrow('No answer')
  })

  it('a line’s change, only what changed: over how many months, and the month they begin in', async () => {
    says(fine(), fine(book))
    await saveMktSold(L, 1, { over: 1, first: '2026-12' })
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_save', { p_id: L, p_rev: 1, p_patch: { over: 1, first: '2026-12-01' } })
    await saveMktSold(L, 1, { over: 2 })
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_save', { p_id: L, p_rev: 1, p_patch: { over: 2 } })
    expect(await saveMktSold(L, 1, { over: 1, first: 'soon' })).toEqual({ ok: false, reason: 'Pick the month.' })
  })

  it('a line taken off: removed, or stopped, as the database says it', async () => {
    says(fine({ did: 'stopped', was: '2027-03-01' }), fine(book))
    expect(await cutMktSold(L, 1, '2026-12')).toMatchObject({ ok: true, did: 'stopped', was: '2027-03', gone: [] })
    says(fine({ did: 'removed' }), fine({ ...book, lines: [] }))
    expect(await cutMktSold(L, 1, '2026-12')).toMatchObject({ ok: true, did: 'removed', was: null, gone: [L] })
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_cut', { p_id: L, p_rev: 1, p_month: '2026-12-01' })
  })

  it('…and what was submitted of those months taken back with it: one request, so both or neither', async () => {
    says(fine({ did: 'stopped', was: null, back: [B] }), fine(book))
    expect(await cutMktSold(L, 1, '2026-12', [B])).toMatchObject({ ok: true, did: 'stopped', back: [B] })
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['mkt_sold_cancel', 'mkt_bill_book'])
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_cancel', { p_id: L, p_rev: 1, p_month: '2026-12-01', p_bills: [B] })
    // Somebody had taken it back before: it went back with nobody's press but theirs.
    says(fine({ did: 'stopped', was: null, back: [] }), fine(book))
    expect(await cutMktSold(L, 1, '2026-12', [B])).toMatchObject({ ok: true, back: [] })
    // Finance has it on an invoice by now: in the database's words, with the book as it stands.
    says(broke('Finance has it on HV-INV-202612-0044 (Draft) — ask Finance to delete that draft, then withdraw it.', '22023'), fine(book))
    expect(await cutMktSold(L, 1, '2026-12', [B])).toMatchObject({ ok: false, reason: expect.stringContaining('HV-INV-202612-0044'), book: { read: 5 } })
    says(fine(), fine(book))
    expect([await cutMktSold(L, 1, '2026-12', ['mine']), mocks.rpc.mock.calls.length]).toEqual([{ ok: false, reason: 'Pick what to take back.' }, 0])
  })

  it('sold again: one request, on the count of the line it is sold again from; the answer has both', async () => {
    const N = '33333333-3333-4333-8333-333333333333'
    says(fine({ id: N, rev: 2 }), fine({ ...book, lines: [...book.lines, { ...book.lines[0], id: N }] }))
    expect(await sellMktAgain(N, L, 4, '2027-01')).toMatchObject({ ok: true, lines: [{ id: L }, { id: N }], gone: [] })
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['mkt_sold_again', 'mkt_bill_book'])
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_again', { p_id: N, p_of: L, p_rev: 4, p_month: '2027-01-01' })
    says(broke('Monthly ads was sold again already, from Jan 2027.', 'PT409'), fine(book))
    expect(await sellMktAgain(N, L, 4, '2027-01')).toMatchObject({ ok: false, reason: 'Monthly ads was sold again already, from Jan 2027.', book: { read: 5 } })
    says(fine(), fine(book))
    expect([await sellMktAgain(N, 'old', 4, '2027-01'), await sellMktAgain(N, L, 4, 'soon'), mocks.rpc.mock.calls.length]).toMatchObject([{ ok: false }, { ok: false }, 0])
  })

  it('…or set going again where it was sold again since: refused, and which one that is', async () => {
    const N = '33333333-3333-4333-8333-333333333333'
    const clash = (details?: string) => ({ data: null, error: { message: 'Monthly ads was sold again already, from Dec 2026.', code: 'PT409', details } })
    says(clash(N), fine(book))
    expect(await saveMktSold(L, 1, { last: null })).toMatchObject({ ok: false, reason: 'Monthly ads was sold again already, from Dec 2026.', newer: N, book: { read: 5 } })
    says(clash('somebody was faster'), fine(book))
    expect(await saveMktSold(L, 1, { last: null })).not.toHaveProperty('newer')
  })

  it('a task that exists, for this line or for none; the answer has the lines whose tasks changed', async () => {
    says(fine(null), fine(book))
    expect(await tieMktTask(L, B, [L])).toMatchObject({ ok: true, lines: [{ id: L }] })
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_task', { p_sold: L, p_project: B })
    await tieMktTask(null, B, [L])
    expect(mocks.rpc).toHaveBeenCalledWith('mkt_sold_task', { p_sold: null, p_project: B })
    says(broke('That line is not on this company\'s bill any more.', 'P0002'), fine(book))
    expect(await tieMktTask(L, B, [L])).toMatchObject({ ok: false, reason: 'That line is not on this company\'s bill any more.', book: { read: 5 } })
    says(fine(null), fine(book))
    expect([await tieMktTask('l', B, []), await tieMktTask(L, 't', []), mocks.rpc.mock.calls.length]).toMatchObject([{ ok: false }, { ok: false }, 0])
  })

  it('…from the task’s page: done, or why not — never in the database’s own words, never no answer said as a refusal', async () => {
    says(fine(null))
    expect([await linkMktBill(B, L), mocks.rpc.mock.calls]).toEqual([{ ok: true }, [['mkt_sold_task', { p_sold: L, p_project: B }]]])
    says(broke('That task is not there any more.', 'P0002'))
    expect(await linkMktBill(B, null)).toEqual({ ok: false, reason: 'That task is not there any more.' })
    says(broke('canceling statement due to statement timeout', '57014'))
    expect(await linkMktBill(B, L)).toEqual({ ok: false, reason: 'It could not be saved. Please try again.' })
    says(broke('TypeError: fetch failed'))
    await expect(linkMktBill(B, L)).rejects.toThrow('No answer')
  })

  it('the book read again; it cannot be: said', async () => {
    says(fine(), fine(book))
    expect(await readMktBills()).toMatchObject({ ok: true, book: { read: 5, closed: [] } })
    says(fine(), broke('fetch failed'))
    expect(await readMktBills()).toEqual({ ok: false, reason: 'It could not be read. Please try again.' })
  })
})
