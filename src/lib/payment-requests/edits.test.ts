import { describe, expect, it } from 'vitest'
import { changesOf, changeWords, editedAt, editLines } from './edits'
import { mayEdit, parseRequest, versionsOf, voucherStart, whereItIsNote, type PaymentRequest } from './model'

// Edited after it was sent (2026-12-27, mig 20261227213000 — the user: "送出的 claim 可以按 edit，但是 of course 它会显示曾经被 edit
// 过了"): what an edit changed, old → new, as each reader may read it; who may still edit one; and that a voucher carries the
// version it was filled in from. The database's side is tests/member-sql/validate-payment-requests-edited.mjs.

const snap = (over: Record<string, unknown> = {}) => ({
  kind: 'direct_pay', departmentId: 'mk', departmentName: 'Marketing', total: 1425, payToSalary: false, payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: '8001234567',
  items: [{ description: 'Backdrop print, 50% deposit', amount: 1425 }], files: [{ name: 'BP-1182.pdf', path: 'u/1/BP-1182.pdf' }], byHeadcount: false, shares: [], unattached: true, attached: null, ...over,
})
const edit = (was: Record<string, unknown>, now: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
  id: 'e1', at: '2026-12-27T07:04:00.123456+00:00', byName: 'ALI HASSAN', approvedAt: null, approvedByName: null, accountChanged: false, was: snap(was), now: snap(now), ...over,
})
const request = (over: Record<string, unknown> = {}) => parseRequest({
  id: 'r1', requestNo: 'PRQ-2612-0018', status: 'pending_approval', kind: 'direct_pay', mine: true, requesterName: 'ALI HASSAN', departmentId: 'mk', departmentName: 'Marketing', payToSalary: false,
  payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: '8001234567', description: 'Backdrop print', total: 1710, submittedAt: '2026-12-24T01:40:00Z', updatedAt: '2026-12-27T07:04:00.123456+00:00',
  reviewers: ['SIA JOSIAH'], items: [], shares: [], files: [], ...over,
}) as PaymentRequest
const of = (was: Record<string, unknown>, now: Record<string, unknown>, over: Record<string, unknown> = {}, call?: (n: string) => string) =>
  changesOf(request({ edits: [edit(was, now, over)] }).edits![0], call).map(c => `${c.what}: ${c.was || '–'} → ${c.now || '–'}`)

describe('what an edit changed', () => {
  it('the amount, the payee, the account — whole, in fours —, what for, the invoice, the split, what it is attached to', () => {
    expect(of({}, {
      total: 1710, payeeName: 'Kapas Props', payeeBank: 'Maybank', payeeAccount: '514298779877', items: [{ description: 'Props', amount: 1710 }], files: [{ name: 'KP-7.pdf', path: 'u/2/KP-7.pdf' }],
      shares: [{ who: 'HR', amount: 569.94, percent: 33.33 }, { who: 'Venture', amount: 10, percent: null }], unattached: false, attached: { kind: 'campaign', id: 'c', code: 'CMP-1', name: 'CNY sofa' },
    }, { accountChanged: true })).toEqual([
      'Amount: RM 1,425.00 → RM 1,710.00', 'Paid to: Bright Print → Kapas Props', 'Account: CIMB Bank 8001 2345 67 → Maybank 5142 9877 9877', 'What for: Backdrop print, 50% deposit → Props',
      'Invoice: BP-1182.pdf → KP-7.pdf', 'Who bears it: No split → HR 33.33% · Venture 10.00', 'Attached to: None → CNY sofa',
    ])
    expect(of({}, {})).toEqual([])
  })
  it('an account of which only the last four are read is still said to be another one', () => {
    const four = { payeeAccount: '•••• 4567' }
    expect(of(four, four, { accountChanged: true })).toEqual(['Account: CIMB Bank •••• 4567 → CIMB Bank •••• 4567, another one'])
    expect(of(four, { ...four, total: 5 })).toEqual(['Amount: RM 1,425.00 → RM 5.00'])
  })
  it('a claim: into the salary account, a colleague’s of which nothing is read; people as the page calls them', () => {
    const own = { kind: 'claim', payToSalary: true, payeeName: 'ALI HASSAN', payeeBank: 'Maybank', payeeAccount: '514012340009' }
    const theirs = { ...own, payeeName: 'SIA JOSIAH', payeeBank: null, payeeAccount: null }
    expect(of(own, theirs, { accountChanged: true }, n => n.split(' ')[0])).toEqual(['Paid to: ALI → SIA', 'Account: Salary account · Maybank 5140 1234 0009 → Salary account'])
    expect(of(own, { kind: 'direct_pay' }, { accountChanged: true })).toContain('Kind: Claim → Payment')
  })
  it('several lines each with its own amount; files put on and taken off, the ones that are gone still named by their place', () => {
    const [a, b] = [{ description: 'Taxi', amount: 12.5 }, { description: 'Parking', amount: 8 }]
    expect(of({ items: [a, b], total: 20.5 }, { items: [a, { ...b, amount: 9 }], total: 21.5 })).toEqual(['Amount: RM 20.50 → RM 21.50', 'What for: Taxi 12.50 · Parking 8.00 → Taxi 12.50 · Parking 9.00'])
    const [one, two] = [{ name: 'One.pdf', path: 'u/1/One.pdf' }, { name: 'Two.pdf', path: 'u/2/Two.pdf' }]
    expect([of({ files: [one] }, { files: [one, two] }), of({ files: [one, two] }, { files: [two] })]).toEqual([['Invoice: – → Two.pdf'], ['Invoice: One.pdf → –']])
    // Another file of the same name is another file.
    const again = changesOf(request({ edits: [edit({ files: [one] }, { files: [{ ...one, path: 'u/9/One.pdf' }] })] }).edits![0])
    expect(again).toEqual([{ what: 'Invoice', was: 'One.pdf', now: 'One.pdf, another one', off: [one] }])
  })
  it('by headcount; not asked what it is for; another department', () => {
    expect(of({}, { byHeadcount: true, unattached: false, departmentId: 'hr', departmentName: 'HR' })).toEqual(['Who bears it: No split → By headcount', 'Attached to: None → –', 'Department: Marketing → HR'])
  })
})

// 2026-12-27, the second look at #1378: a rename between a fix that was kept and its sending was listed as the sender's own change.
describe('a name that somebody else changed', () => {
  const share = { party: 'department', partyId: 'hr', who: 'HR', amount: 300, percent: null }
  const at = { unattached: false, attached: { kind: 'campaign', id: 'c', code: 'CMP-1', name: 'CNY sofa' } }
  const [was, now] = [{ ...at, shares: [share] }, { attached: { ...at.attached, name: 'Raya sofa' }, unattached: false, shares: [{ ...share, who: 'People' }], departmentName: 'Brand' }]
  it('is no change of the request: beside what was changed it is not said', () => {
    expect(of(was, now)).toEqual([])
    expect(of(was, { ...now, total: 5 })).toEqual(['Amount: RM 1,425.00 → RM 5.00'])
    expect(of(was, { ...now, shares: [{ ...share, who: 'People', amount: 200 }] })).toEqual(['Who bears it: People 300.00 → People 200.00'])
  })
  it('of a person HR has on its list: the same one; without that, another', () => {
    const [ali, bin] = [{ kind: 'claim', payeeName: 'ALI HASSAN' }, { kind: 'claim', payeeName: 'ALI BIN HASSAN' }]
    expect([of(ali, bin, { samePerson: true }), of(ali, bin)]).toEqual([[], ['Paid to: ALI HASSAN → ALI BIN HASSAN']])
  })
  it('another one of the same name is another one', () => {
    expect(of(was, { ...was, shares: [{ ...share, partyId: 'x' }] })).toEqual(['Who bears it: HR 300.00 → HR 300.00, another one'])
    expect(changesOf(request({ edits: [edit(was, { ...was, attached: { ...at.attached, id: 'd' } }, { attachedChanged: true })] }).edits![0]).map(changeWords)).toEqual(['Something else'])
  })
})

// 2026-12-27, the review of #1378: attached to another task alone, Finance read "Edited" and nothing under it.
describe('what it is attached to, to whoever is not told what', () => {
  const none = { attached: null, unattached: false }
  it('is something else: in the drawer, in a line, and beside what else was changed', () => {
    expect(changesOf(request({ edits: [edit(none, none, { attachedChanged: true })] }).edits![0])).toEqual([{ what: 'Attached to', was: '', now: '', said: 'Something else' }])
    expect(editLines(request({ edits: [edit(none, none, { attachedChanged: true, approvedByName: 'Sia Josiah' })] }))).toEqual(['27 Dec 2026, 15:04, ALI HASSAN: attached to something else (Sia Josiah had approved it)'])
    expect(changesOf(request({ edits: [edit(none, { ...none, total: 5 }, { attachedChanged: true })] }).edits![0]).map(changeWords)).toEqual(['RM 1,425.00 → RM 5.00', 'Something else'])
  })
  it('is said by its name to whoever reads it, and not at all where it is the same', () => {
    expect(of({}, { unattached: false, attached: { kind: 'task', id: 't', code: 'T', name: 'Booth' } }, { attachedChanged: true })).toEqual(['Attached to: None → Booth'])
    expect(of(none, { ...none, total: 5 })).toEqual(['Amount: RM 1,425.00 → RM 5.00'])
  })
})

describe('said wherever a request is', () => {
  const edited = [edit({}, { total: 1710, payeeAccount: '111122223333' }, { accountChanged: true, approvedAt: '2026-12-26T01:00:00Z', approvedByName: 'Sia Josiah' })]
  it('in the note under it: with who approves it, or by itself', () => {
    expect([whereItIsNote(request()), whereItIsNote(request({ edits: edited }))]).toEqual(['SIA JOSIAH approves it', 'SIA JOSIAH approves it · edited'])
    expect([whereItIsNote(request({ status: 'with_finance' })), whereItIsNote(request({ status: 'with_finance', edits: edited }))]).toEqual([null, 'Edited'])
  })
  it('in a line for whoever reads no page, on the office’s clock — and never an account number', () => {
    expect(editedAt('2026-12-27T17:30:00Z')).toBe('28 Dec 2026, 01:30')
    const [line] = editLines(request({ edits: edited }))
    expect(line).toBe('27 Dec 2026, 15:04, ALI HASSAN: amount RM 1,425.00 → RM 1,710.00; another account (Sia Josiah had approved it)')
    expect(editLines(request())).toEqual([])
  })
  it('an answer from before it says none', () => expect(request().edits).toEqual([]))
})

describe('who may edit one that was sent', () => {
  it('whoever sent it, while it waits for a yes or for Finance; not in a voucher, paid, cancelled, nor with a share billed back', () => {
    const can = (over: Record<string, unknown>) => mayEdit(request(over))
    expect([can({}), can({ status: 'with_finance' }), can({ mine: false })]).toEqual([true, true, false])
    expect(['draft', 'rejected', 'in_pv', 'paid', 'cancelled'].map(status => can({ status }))).toEqual([false, false, false, false, false])
    expect(can({ status: 'with_finance', pvId: 'pv' })).toBe(false)
    const share = { id: 's', party: 'company', companyName: 'Carres', amount: 10, invoiceId: 'i', invoiceNo: 'HV-INV-1' }
    expect([can({ status: 'with_finance', shares: [{ ...share, invoiceStatus: 'draft' }] }), can({ status: 'with_finance', shares: [{ ...share, invoiceStatus: 'voided' }] })]).toEqual([false, true])
  })
  it('a voucher carries the version of each request it was filled in from', () => {
    const [a, b] = [request({ status: 'with_finance' }), request({ id: 'r2', status: 'with_finance', updatedAt: '2026-12-25T00:00:00Z' })]
    expect(voucherStart([a, b]).seen).toEqual(versionsOf([a, b]))
    expect(versionsOf([a, b])).toEqual({ r1: '2026-12-27T07:04:00.123456+00:00', r2: '2026-12-25T00:00:00Z' })
  })
})
