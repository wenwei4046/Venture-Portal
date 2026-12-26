import { describe, expect, it } from 'vitest'
import { claimId, sampleContext, sampleMine } from '@/test/mkt-sample-claims'
import { cleanPayload } from '../payment-requests/payload'
import { parseContext, parseRequests, type PaymentRequest, type RequestContext } from '../payment-requests/model'
import {
  addLine, bearing, blankPaper, claimAccount, cutLine, hasLines, isUsed, leftRm, missing, ownShare, paperOf, paperPayload, paperTotal, paperWords, setLine, sharedBy, turned, typedNo, typedPercent, typedRm,
  type Paper,
} from './claim-form'

// 2026-12-27 — what is typed in Submit claim and Submit payment (Marketing View v2, note 12): what it asks for, in which order,
// and what is handed to the database — the portal's own rules, asked again there.

const ctx = parseContext(sampleContext()) as RequestContext
const ID = claimId('PRQ-2612-0099')
const src = (path: string) => `/files/x/${path}`
const FILE = { key: 'f', name: 'Invoice.pdf', type: 'application/pdf', size: 10, src: 'blob:x', sent: { path: 'me/1/Invoice.pdf', name: 'Invoice.pdf', contentType: 'application/pdf', size: 10 } }
const put = (p: Paper, draft: Partial<Paper['draft']>, more: Partial<Paper> = {}): Paper => ({ ...p, ...more, draft: { ...p.draft, ...draft } })
const CLAIM = put(blankPaper('claim', ID), { items: [{ description: 'Props', amount: '268.90' }] }, { files: [FILE], attach: { kind: 'none' } })
const PAY = put(blankPaper('direct_pay', ID), { supplier: 'Bright Print', bank: 'CIMB Bank', accountNo: '8001 2345 67', items: [{ description: 'Backdrop', amount: '1,425.00' }] }, { files: [FILE], attach: { kind: 'none' } })

describe('what is missing, in the order the window asks', () => {
  const on = (p: Paper, c: RequestContext | null = ctx) => missing(p, c)?.on ?? 'whole'
  it('a claim: the invoice, the amount, what for, what it is attached to', () => {
    let p = blankPaper('claim', ID)
    expect([on(p), missing(p, ctx)?.says]).toEqual(['file', 'The invoice is missing'])
    p = { ...p, files: [FILE] }
    expect(on(p)).toBe('rm')
    p = put(p, { items: [{ description: '', amount: '0.00' }] })
    expect(on(p)).toBe('rm')
    p = put(p, { items: [{ description: '  ', amount: '5' }] })
    expect(on(p)).toBe('what')
    p = put(p, { items: [{ description: 'Tape', amount: '5' }] })
    expect([on(p), missing(p, ctx)?.says]).toEqual(['link', 'Task, campaign or none?'])
    expect(on({ ...p, attach: { kind: 'none' } })).toBe('whole')
  })
  it('a payment: the name, the bank and the account no. too', () => {
    expect([on(PAY), on(put(PAY, { supplier: ' ' })), on(put(PAY, { bank: '' })), on(put(PAY, { accountNo: '1234' }))]).toEqual(['whole', 'name', 'bank', 'no'])
  })
  it('of several lines the one that is not whole; an empty one is none', () => {
    const p = put(CLAIM, { items: [{ description: 'Tea set', amount: '89.90' }, { description: 'Covers', amount: '' }, { description: '', amount: '' }] })
    expect(missing(p, ctx)).toMatchObject({ on: 'rm', line: 1 })
    expect(missing(put(CLAIM, { items: [{ description: 'Tea set', amount: '89.90' }, { description: '', amount: '2' }] }), ctx)).toMatchObject({ on: 'what', line: 1 })
    expect(on(put(CLAIM, { items: [{ description: 'Tea set', amount: '89.90' }, { description: '', amount: '' }] }))).toBe('whole')
  })
  it('no salary account with HR: said, there is no other to type here', () => {
    expect(missing(CLAIM, { ...ctx, salaryAccount: null })).toEqual({ on: 'mine', says: 'HR has no salary account for you yet' })
  })
  it('who bears it: which department, whole shares, no more than there is', () => {
    expect(on(put(CLAIM, { bears: 'other' }))).toBe('dept')
    expect(on(put(CLAIM, { bears: 'other', other: 'dept-hr' }))).toBe('whole')
    const split = (amount: string, by: 'amount' | 'percent' = 'amount', partyId = 'co-HK') => put(CLAIM, { bears: 'split', by, shares: [{ party: 'company', partyId, amount }] })
    expect([on(split('')), on(split('10', 'amount', '')), on(split('300')), on(split('268.90')), on(split('33.33', 'percent')), on(put(CLAIM, { bears: 'headcount' }))]).toEqual(['share', 'share', 'over', 'whole', 'whole', 'whole'])
    const two = put(CLAIM, { bears: 'split', by: 'percent', shares: [{ party: 'company', partyId: 'co-HK', amount: '60' }, { party: 'department', partyId: 'dept-hr', amount: '60' }] })
    expect(missing(two, ctx)).toEqual({ on: 'over', says: 'The shares come to 120%' })
  })
})

describe('what is handed over', () => {
  it('its own id, what it is for, the files that have arrived; a claim goes to the salary account', () => {
    const p = { ...CLAIM, files: [FILE, { ...FILE, key: 'g', sent: undefined }, { ...FILE, key: 'h', filed: 'h' }], attach: { kind: 'task' as const, id: claimId('PRQ-2612-0001'), name: 'x', co: null, sub: '' } }
    const said = paperPayload(p)
    expect(said).toMatchObject({ kind: 'claim', payTo: { salary: true }, items: [{ description: 'Props', amount: '268.90' }], id: ID, attach: { kind: 'task', id: claimId('PRQ-2612-0001') }, files: [FILE.sent] })
    expect(said).not.toHaveProperty('seen')
    // …and the server's own sieve lets all of it through.
    expect(cleanPayload(said)).toEqual(said)
  })
  it('not chosen yet is said as such, and which version it was changed on', () => {
    expect(paperPayload({ ...CLAIM, attach: null, seen: '2026-12-24T10:00:00.123+00:00' })).toMatchObject({ attach: null, seen: '2026-12-24T10:00:00.123+00:00' })
  })
  it('a payment: digits alone, the thousands’ comma gone', () => {
    expect(paperPayload(PAY)).toMatchObject({ kind: 'direct_pay', supplier: { name: 'Bright Print', bank: 'CIMB Bank', accountNo: '8001234567' }, items: [{ amount: '1425.00' }] })
  })
  // #1176: a split by percent was once saved at RM 0.
  it('a split by percent keeps its percents', () => {
    const p = put(CLAIM, { bears: 'split', by: 'percent', shares: [{ party: 'company', partyId: 'co-HK', amount: '33.33' }] })
    expect(paperPayload(p)?.shares).toEqual([{ party: 'company', companyId: 'co-HK', amount: '', percent: '33.33' }])
    expect(cleanPayload(paperPayload(p))?.shares[0]).toMatchObject({ percent: '33.33' })
    // Rounded down to the sen: 33.33 % of 268.90 is 89.62.
    expect(ownShare(p.draft)).toBe(179.28)
  })
})

describe('a paper', () => {
  const rows = parseRequests(sampleMine())
  const hall = rows.find(r => r.requestNo === 'PRQ-2612-0011') as PaymentRequest
  it('from a request that was sent back: as it stood, its files, who and why', () => {
    const p = paperOf({ ...hall, status: 'rejected', rejectedStage: 'finance', rejectReason: 'Wrong invoice' }, src)
    expect(p).toMatchObject({ id: hall.id, no: 'PRQ-2612-0011', seen: hall.updatedAt, back: { by: 'Finance', why: 'Wrong invoice' }, attach: { kind: 'campaign', name: 'Mid Valley fair' } })
    expect(p.draft).toMatchObject({ supplier: 'Grand Hall Events', accountNo: '2126 4500 1188', bears: 'own', items: [{ description: 'Booth space, second half', amount: '3800.00' }] })
    expect(p.files[0]).toMatchObject({ filed: 'PRQ-2612-0011-f0', src: '/files/x/sample/PRQ-2612-0011/Invoice GH-2611-07B.pdf' })
    expect(missing(p, ctx)).toBeNull()
  })
  it('None is told from not chosen yet', () => {
    expect([paperOf({ ...hall, attached: null, unattached: true }, src).attach, paperOf({ ...hall, attached: null, unattached: false }, src).attach]).toEqual([{ kind: 'none' }, null])
  })
  it('turned into the other kind it keeps what was typed; blank it is not worth keeping', () => {
    const p = turned(PAY, 'claim')
    expect([p.draft.kind, p.draft.salary, p.draft.supplier, p.draft.items]).toEqual(['claim', true, 'Bright Print', PAY.draft.items])
    expect(turned(p, 'direct_pay').draft).toMatchObject({ kind: 'direct_pay', accountNo: '8001 2345 67' })
    expect([isUsed(blankPaper('claim', ID)), isUsed({ ...blankPaper('claim', ID), attach: { kind: 'none' } }), isUsed(CLAIM)]).toEqual([false, true, true])
  })
  it('is changed by a word, a file, what it is attached to; not by a file that was filed since', () => {
    const was = paperWords(CLAIM)
    expect(paperWords({ ...CLAIM, files: [{ ...FILE, sent: undefined, filed: 'f' }], seen: 'v1' })).toBe(was)
    for (const p of [put(CLAIM, { items: [{ description: 'Prop', amount: '268.90' }] }), { ...CLAIM, files: [] }, { ...CLAIM, attach: null }, put(CLAIM, { bears: 'headcount' })]) expect(paperWords(p)).not.toBe(was)
  })
  it('its lines: added, set, taken off — one always stays', () => {
    const d = setLine(addLine(CLAIM.draft), 1, { description: 'Tape', amount: '12.30' })
    expect([hasLines(put(CLAIM, d)), paperTotal(put(CLAIM, d))]).toEqual([true, 281.2])
    expect(cutLine(d, 0).items).toEqual([{ description: 'Tape', amount: '12.30' }])
    expect(cutLine(cutLine(d, 0), 0).items).toEqual([{ description: '', amount: '' }])
  })
  it('where a claim goes: my account, or whoever it was made for elsewhere', () => {
    expect(claimAccount(CLAIM.draft, ctx)).toEqual({ name: 'My account', account: 'Maybank •••• 4821' })
    expect(claimAccount(CLAIM.draft, { ...ctx, salaryAccount: null })).toEqual({ name: 'My account', account: 'None with HR yet' })
    expect(claimAccount({ ...CLAIM.draft, payToName: 'LOKE KAI YEE', salary: false, bank: 'RHB Bank', accountNo: '123456789' }, ctx)).toEqual({ name: 'LOKE KAI YEE', account: 'RHB Bank •••• 6789' })
  })
})

describe('as it is typed', () => {
  it('ringgit, percents, an account number', () => {
    expect(['1425.505', 'RM 12', '1.2.3', '123456789', '.5'].map(typedRm)).toEqual(['1425.50', '12', '1.2', '1234567', '.5'])
    expect(['1425.5', '1,425.50', '0', '', 'x'].map(leftRm)).toEqual(['1,425.50', '1,425.50', '', '', ''])
    expect(['33.333', '1000', '5%'].map(typedPercent)).toEqual(['33.33', '100', '5'])
    expect(typedNo('8001-2345 67a')).toBe('80012345 67')
  })
  it('a split starts with one share, in ringgit; another way of splitting keeps who, not how much', () => {
    const d = bearing(CLAIM.draft, 'split')
    expect([d.by, d.shares.length]).toEqual(['amount', 1])
    const typed = { ...d, shares: [{ party: 'company' as const, partyId: 'co-HK', amount: '10' }] }
    expect([sharedBy(typed, 'percent').shares, sharedBy(typed, 'amount')]).toEqual([[{ party: 'company', partyId: 'co-HK', amount: '' }], typed])
    expect(bearing(typed, 'own').shares).toEqual(typed.shares)
  })
})
