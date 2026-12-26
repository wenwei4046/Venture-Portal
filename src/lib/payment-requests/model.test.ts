import { describe, expect, it } from 'vitest'
import {
  approveCards,
  approveHero,
  approveLede,
  orWords,
  parseApproval,
  routeWords,
  rowsOfApproveCard,
  waitsForMe,
  whereItIsNote,
  billBackAnswers,
  billBackWords,
  bulkGroups,
  canCancel,
  combineTag,
  canEdit,
  draftOf,
  draftPayload,
  emptyDraft,
  headcountBilled,
  parseHeadcount,
  openSplits,
  parseContext,
  parseRequest,
  parseRequests,
  payToWords,
  payeeOf,
  payeePatch,
  prContentType,
  prFileRefusal,
  prObjectPath,
  samePayeeOpen,
  staffCards,
  staffHero,
  submitProblem,
  voucherStart,
  whereItIs,
  whoPaysWords,
  type PaymentRequest,
  type RequestContext,
  type RequestDraft,
} from './model'

// Staff payment requests (2026-10-29, PR ②): what the database hands, the Claim page's cards and words, the New
// request window's checks and what it sends, and what Finance's Create PV starts from.

const raw = (over: Record<string, unknown> = {}) => ({
  id: 'r1', requestNo: 'PRQ-2610-0001', status: 'with_finance', kind: 'claim', mine: true, requesterName: 'KHO WEI JIE',
  departmentId: 'mk', departmentName: 'Marketing', pool: 'dept_pool_marketing', billingMode: 'marketing_project',
  payToSalary: true, payeeName: 'KHO WEI JIE', payeeBank: 'Hong Leong Bank', payeeAccount: '•••• 4821',
  description: 'Claude · Oct · Jian Ying', total: '779.58', submittedAt: '2026-10-29T02:00:00Z', createdAt: '2026-10-29T01:00:00Z',
  updatedAt: '2026-10-29T02:00:00Z', rejectedStage: null, rejectedAt: null, rejectReason: null, rejectedByName: null,
  pvId: null, pvNo: null, pvStatus: null,
  items: [{ id: 'i1', description: 'Claude · Oct', amount: 453.79 }, { id: 'i2', description: 'Jian Ying', amount: 325.79 }],
  shares: [],
  files: [{ id: 'f1', kind: 'receipt', name: 'Receipt-2932.pdf', contentType: 'application/pdf', size: 1200 }],
  ...over,
})
const req = (over: Record<string, unknown> = {}) => parseRequest(raw(over)) as PaymentRequest
const CTX: RequestContext = {
  staffId: 'kho',
  people: [],
  name: 'KHO WEI JIE', departmentId: 'mk', departmentName: 'Marketing', pool: 'dept_pool_marketing',
  salaryAccount: { bank: 'Hong Leong Bank', last4: '4821' },
  departments: [{ id: 'hr', name: 'HR', venture: false }], companies: [{ id: 'dc', name: 'Dream Crafter' }], reviewers: null,
}
const draft = (over: Partial<RequestDraft> = {}): RequestDraft => ({
  ...emptyDraft(), kind: 'claim', salary: true, items: [{ description: 'Claude · Oct', amount: '453.79' }], bears: 'own', ...over,
})

describe('what the database hands', () => {
  it('reads a request whole — figures as numbers — and drops what is not one', () => {
    const r = req()
    expect([r.requestNo, r.total, r.items.map((i) => i.amount), r.files[0].name, r.payToSalary]).toEqual(['PRQ-2610-0001', 779.58, [453.79, 325.79], 'Receipt-2932.pdf', true])
    expect(parseRequests([raw(), { id: 'x', status: 'nonsense' }, null]).map((x) => x.id)).toEqual(['r1'])
  })

  it('reads what it is for (2026-12-27): a task with its step, its day and its campaign; a campaign with its days; nothing from an answer that does not say', () => {
    const co = { code: 'HC', name: 'Houzs Century', dot: '#2c68c4' }
    const task = { kind: 'task', id: 't1', code: 'TSK-HC-2612-021', name: 'Booth backdrop', co, gone: false, status: 'active', step: 'Brief', due: '2026-12-28', campaign: { id: 'c1', code: 'CMP-HC-2612-001', name: 'Mid Valley fair', co } }
    expect(req({ attached: task, requesterStaffId: 's1', paidOn: '2026-12-28', accountMoved: true, unattached: false })).toMatchObject({ attached: task, requesterStaffId: 's1', paidOn: '2026-12-28', accountMoved: true, unattached: false })
    expect(req({ attached: { kind: 'campaign', id: 'c1', code: 'CMP-HC-2612-001', name: 'Mid Valley fair', co, gone: true, from: '2027-01-07', until: '2027-01-11' } }).attached)
      .toMatchObject({ kind: 'campaign', gone: true, from: '2027-01-07', until: '2027-01-11', campaign: null, step: '' })
    expect(req()).toMatchObject({ attached: null, unattached: false, requesterStaffId: null, paidOn: null, accountMoved: false })
    expect([req({ attached: { kind: 'project', id: 'x' } }).attached, req({ attached: { kind: 'task' } }).attached, req({ unattached: true }).unattached]).toEqual([null, null, true])
  })

  it('reads the window’s lists, the salary account only when HR has one', () => {
    expect(parseContext({ ...CTX, salaryAccount: null })?.salaryAccount).toBeNull()
    expect(parseContext(CTX)?.salaryAccount).toEqual({ bank: 'Hong Leong Bank', last4: '4821' })
    expect(parseContext({})).toBeNull()
  })
})

describe('the Claim page', () => {
  it('cards: All · Draft · With Finance · Rejected · Paid — a request in its voucher is still with Finance, a cancelled one only under All', () => {
    const rows = [req(), req({ id: 'r2', status: 'draft', total: 10 }), req({ id: 'r3', status: 'in_pv', pvId: 'v', pvNo: 'HV-PV-202610-0700', total: 20 }), req({ id: 'r4', status: 'cancelled', total: 5 })]
    expect(staffCards(rows).map((c) => [c.label, c.sub, c.value])).toEqual([
      ['All requests', '4 requests', 'RM 814.58'],
      ['Draft', '1 request', 'RM 10.00'],
      ['With Finance', '2 requests', 'RM 799.58'],
      ['Rejected', '0 requests', 'RM 0.00'],
      ['Paid', '0 requests', 'RM 0.00'],
    ])
    expect(staffHero(rows)).toEqual({ label: 'Waiting to be paid · 2 requests', value: 'RM 799.58' })
  })

  it('says where it is, in the requester’s words', () => {
    expect(whereItIs(req()).text).toBe('With Finance')
    expect(whereItIs(req({ status: 'rejected' })).text).toBe('Rejected — fix and send again')
    expect(whereItIs(req({ status: 'in_pv', pvNo: 'HV-PV-202610-0700', pvStatus: 'pending_approval' })).text).toBe('HV-PV-202610-0700 · waiting for approval')
    expect(whereItIs(req({ status: 'paid' }))).toEqual({ text: 'Paid', tone: 'ledger' })
  })

  it('is the requester’s to change while a draft or sent back; to withdraw until Finance has a voucher', () => {
    expect([canEdit(req({ status: 'draft' })), canEdit(req({ status: 'rejected' })), canEdit(req())]).toEqual([true, true, false])
    expect([canCancel(req()), canCancel(req({ status: 'in_pv', pvId: 'v' })), canCancel(req({ mine: false }))]).toEqual([true, false, false])
  })

  it('names who is paid and who pays', () => {
    expect(payToWords(req())).toBe('Salary account · Hong Leong Bank •••• 4821')
    // Someone else's: named, and the requester reads no account of theirs.
    expect(payToWords(req({ payeeName: 'CHIN YEE RU', payeeBank: null, payeeAccount: null }))).toBe('CHIN YEE RU · Salary account')
    expect(payeeOf(req({ payeeName: null }))).toBe('KHO WEI JIE')
    expect(payToWords(req({ kind: 'direct_pay', payToSalary: false, payeeName: 'Canva', payeeBank: 'CIMB', payeeAccount: '8001234' }))).toBe('Canva · CIMB 8001234')
    expect(whoPaysWords(req({ shares: [{ id: 's', party: 'company', companyName: 'Dream Crafter', amount: 100, billBack: null }] }))).toBe('Marketing · Dream Crafter RM 100.00')
  })
})

describe('the New request window', () => {
  it('asks for what is still missing, in one sentence', () => {
    expect(submitProblem(emptyDraft(), 0, CTX)).toBe('Pick what it is first.')
    expect(submitProblem(draft(), 0, CTX)).toBe('Add the receipts or invoices.')
    expect(submitProblem(draft({ salary: null, bears: null, items: [{ description: '', amount: '5' }] }), 1, CTX)).toBe(
      'Add where to pay you, each item’s words and amount and who bears it.',
    )
    expect(submitProblem(draft({ kind: 'direct_pay', salary: null }), 1, CTX)).toBe('Add the supplier’s name, the bank and the account number.')
    expect(submitProblem(draft(), 1, CTX)).toBeNull()
  })

  it('a claim into a salary account HR does not have is refused before it is sent', () => {
    expect(submitProblem(draft(), 1, { ...CTX, salaryAccount: null })).toMatch(/HR has no salary account for you/)
    expect(submitProblem(draft({ salary: false, bank: 'Public Bank', accountNo: '3-1874502-10' }), 1, { ...CTX, salaryAccount: null })).toBeNull()
  })

  it('a split asks how first, then each share’s who and how much — never more than the total', () => {
    expect(submitProblem(draft({ bears: 'split', shares: [{ party: 'company', partyId: 'dc', amount: '10' }] }), 1, CTX)).toBe('Add how to split it — by amount or by percent.')
    expect(submitProblem(draft({ bears: 'split', by: 'amount', shares: [{ party: 'company', partyId: '', amount: '10' }] }), 1, CTX)).toBe('Add each share’s who and amount.')
    expect(submitProblem(draft({ bears: 'split', by: 'amount', shares: [{ party: 'company', partyId: 'dc', amount: '453.79' }] }), 1, CTX)).toBeNull()
    expect(submitProblem(draft({ bears: 'split', by: 'amount', shares: [{ party: 'company', partyId: 'dc', amount: '453.80' }] }), 1, CTX)).toMatch(/more than the RM 453.79 total/)
    expect(submitProblem(draft({ bears: 'split', by: 'percent', shares: [{ party: 'venture', partyId: 'vo', amount: '' }] }), 1, CTX)).toBe('Add each share’s who and percent.')
    expect(submitProblem(draft({ bears: 'split', by: 'percent', shares: [{ party: 'venture', partyId: 'vo', amount: '60' }, { party: 'department', partyId: 'hr', amount: '50' }] }), 1, CTX)).toBe('The shares come to 110% — more than 100%.')
    expect(submitProblem(draft({ bears: 'split', by: 'percent', shares: [{ party: 'venture', partyId: 'vo', amount: '120' }] }), 1, CTX)).toMatch(/is not a percent/)
    expect(submitProblem(draft({ bears: 'other' }), 1, CTX)).toBe('Add which department bears it.')
    expect(submitProblem(draft({ bears: 'other', other: 'hr' }), 1, CTX)).toBeNull()
    expect(submitProblem(draft({ items: [{ description: 'x', amount: 'RM12' }] }), 1, CTX)).toMatch(/is not an amount/)
  })

  it('sends what the database files — the account’s digits, no empty rows, the shares only when split', () => {
    const files = [{ path: 'u/k/a.pdf', name: 'a.pdf', contentType: 'application/pdf', size: 3 }]
    expect(draftPayload(draft({ salary: false, bank: ' Public Bank ', accountNo: '3-1874502 10', items: [{ description: ' Canva ', amount: '250' }, { description: '', amount: '' }], shares: [{ party: 'department', partyId: 'hr', amount: '80' }] }), files, ['f9'])).toEqual({
      kind: 'claim',
      payTo: { salary: false, bank: 'Public Bank', accountNo: '3187450210' },
      items: [{ description: 'Canva', amount: '250' }],
      shares: [],
      files,
      removeFiles: ['f9'],
    })
    expect(draftPayload(draft({ bears: 'split', by: 'amount', shares: [{ party: 'company', partyId: 'dc', amount: '1,000.50' }] }), [], [])?.shares).toEqual([{ party: 'company', companyId: 'dc', amount: '1000.50' }])
    // By percent: the percent goes, the database works out the ringgit; Venture is a department (Venture Office).
    expect(draftPayload(draft({ bears: 'split', by: 'percent', shares: [{ party: 'venture', partyId: 'vo', amount: '33.33%' }] }), [], [])?.shares).toEqual([
      { party: 'department', departmentId: 'vo', amount: '', percent: '33.33' },
    ])
    // Another department bears all of it: its share is the whole total.
    expect(draftPayload(draft({ bears: 'other', other: 'hr' }), [], [])?.shares).toEqual([{ party: 'department', departmentId: 'hr', amount: '453.79' }])
    expect(draftPayload(emptyDraft(), [], [])).toBeNull()
  })

  it('a saved request comes back into the window as it was sent', () => {
    const d = draftOf(req({ kind: 'direct_pay', payToSalary: false, payeeName: 'Canva', payeeBank: 'CIMB', payeeAccount: '8001234', shares: [{ id: 's', party: 'company', companyId: 'dc', amount: 100 }] }))
    expect([d.kind, d.supplier, d.bank, d.accountNo, d.items.length, d.bears, d.by, d.shares]).toEqual(['direct_pay', 'Canva', 'CIMB', '8001234', 2, 'split', 'amount', [{ party: 'company', partyId: 'dc', amount: '100.00' }]])
    const whole = draftOf(req({ shares: [{ id: 's', party: 'department', departmentId: 'hr', amount: 779.58 }] }))
    expect([whole.bears, whole.other, whole.shares]).toEqual(['other', 'hr', []])
    const pct = draftOf(req({ shares: [{ id: 's', party: 'department', departmentId: 'vo', venture: true, amount: 259.83, percent: 33.33 }] }))
    expect([pct.bears, pct.by, pct.shares]).toEqual(['split', 'percent', [{ party: 'venture', partyId: 'vo', amount: '33.33' }]])
    expect(draftOf(req({ shares: [] })).bears).toBe('own')
  })

  it('files: what a voucher takes, up to 25 MB, into the uploader’s own folder', () => {
    expect([prContentType('Receipt.JPG'), prContentType('scan.heic')]).toEqual(['image/jpeg', null])
    expect(prFileRefusal({ name: 'big.pdf', size: 26 * 1024 * 1024 })).toBe('big.pdf is over 25 MB.')
    expect(prFileRefusal({ name: 'clip.mov', size: 10 })).toMatch(/a PDF, a photo/)
    expect(prObjectPath('u1', 'Resit Grab (Oct).pdf', 'k')).toBe('u1/k/Resit_Grab_Oct_.pdf')
  })
})

describe('Create PV', () => {
  it('combines the same payee’s requests with no PV yet — one payee into one account', () => {
    const a = req()
    const b = req({ id: 'r2', submittedAt: '2026-10-29T03:00:00Z' })
    const other = req({ id: 'r3', payeeAccount: '•••• 0210' })
    const paid = req({ id: 'r4', status: 'in_pv', pvId: 'v' })
    expect(samePayeeOpen([a, b, other, paid], b).map((r) => r.id)).toEqual(['r1', 'r2'])
  })

  it('starts the voucher from them: a line per item on the department’s pool, the account under Pay to, the notes, the files, every split to answer', () => {
    const a = req({ shares: [{ id: 's1', party: 'company', companyId: 'dc', companyName: 'Dream Crafter', amount: 100, billBack: null }, { id: 's2', party: 'department', departmentId: 'hr', departmentName: 'HR', pool: 'dept_pool_hr', amount: 20, billBack: null }] })
    const b = req({ id: 'r2', requestNo: 'PRQ-2610-0002', submittedAt: '2026-10-29T03:00:00Z', items: [{ id: 'i3', description: 'Canva', amount: 50 }], files: [] })
    const start = voucherStart([b, a])
    expect(start.requestIds).toEqual(['r1', 'r2'])
    expect([start.payee, start.payInto, start.description, start.notes, start.department]).toEqual([
      'KHO WEI JIE', 'Pay into Hong Leong Bank •••• 4821 · salary account', '2 requests · KHO WEI JIE', 'From Payment request · PRQ-2610-0001, PRQ-2610-0002', 'Marketing',
    ])
    // HR bears 20 of r1 on its own line (its pool, no invoice); the rest of r1 is Marketing's; Dream Crafter's stays in it.
    expect(start.lines.map((l) => [l.requestId, l.description, l.pool, l.amount])).toEqual([
      ['r1', 'Claude · Oct · Jian Ying', 'dept_pool_marketing', 759.58], ['r1', 'Claude · Oct · Jian Ying · HR’s share', 'dept_pool_hr', 20],
      ['r2', 'Canva', 'dept_pool_marketing', 50],
    ])
    expect(start.splits.map((s) => [s.shareId, s.requestNo, s.who, s.amount, s.invoiceNo])).toEqual([['s1', 'PRQ-2610-0001', 'Dream Crafter', 100, null]])
    expect(start.files.map((f) => f.name)).toEqual(['Receipt-2932.pdf'])
  })

  // 2026-10-29 — the user: "我开pv 时就要确定是不是要开单了" — each split's Bill back? is answered in the Create PV window.
  it('sends each split’s answer with the voucher; a Yes carries the category of its request’s first line', () => {
    const start = voucherStart([req({ shares: [
      { id: 's1', party: 'company', companyId: 'dc', companyName: 'Dream Crafter', amount: 100, billBack: null },
      { id: 's2', party: 'department', departmentId: 'hr', departmentName: 'HR', amount: 20, billBack: null },
    ] })])
    const lines = [{ requestId: 'r1', account: '' }, { requestId: 'r1', account: '9087' }]
    expect(billBackAnswers(start.splits, { s1: true, s2: false }, lines)).toEqual([{ share: 's1', billBack: true, category: '9087' }])
    // Not answered yet: nothing sent for it (the window asks first).
    expect(billBackAnswers(start.splits, { s1: false }, lines)).toEqual([{ share: 's1', billBack: false }])
    expect(billBackAnswers(start.splits, {}, lines)).toEqual([])
    // A Yes whose request has no line left has no category (the window says so first).
    expect(billBackAnswers(start.splits, { s1: true }, [])).toEqual([{ share: 's1', billBack: true, category: '' }])
  })

  it('a split whose invoice is drafted already is not asked again — unless that invoice was voided', () => {
    const drafted = voucherStart([req({ shares: [{ id: 's1', party: 'company', companyId: 'dc', amount: 100, billBack: true, invoiceNo: 'HV-INV-202610-0091', invoiceStatus: 'draft' }] })])
    expect([drafted.splits[0].invoiceNo, openSplits(drafted.splits)]).toEqual(['HV-INV-202610-0091', []])
    const voided = voucherStart([req({ shares: [{ id: 's1', party: 'company', companyId: 'dc', amount: 100, billBack: true, invoiceNo: 'HV-INV-202610-0091', invoiceStatus: 'voided' }] })])
    expect(openSplits(voided.splits).map((s) => s.shareId)).toEqual(['s1'])
  })

  it('says each split’s Bill back as Finance reads it', () => {
    const share = { id: 's', party: 'company' as 'company' | 'department', departmentId: null, departmentName: null, companyId: 'dc', companyName: 'Dream Crafter', amount: 10, percent: null, heads: null, pool: null, venture: false, invoiceId: null }
    expect(billBackWords({ ...share, billBack: null, invoiceNo: null, invoiceStatus: null })).toBe('Decided when the PV is made')
    expect(billBackWords({ ...share, billBack: false, invoiceNo: null, invoiceStatus: null })).toBe('No — the department pays it')
    expect(billBackWords({ ...share, billBack: true, invoiceNo: 'HV-INV-202610-0091', invoiceStatus: 'draft' })).toBe('Yes · HV-INV-202610-0091 (draft)')
    expect(billBackWords({ ...share, party: 'department', billBack: null, invoiceNo: null, invoiceStatus: null })).toBe('No — borne by its pool')
  })
})

// PR ④ (2026-10-29): several at once — the tag a payee's open requests carry, and the PVs a selection makes.
describe('several at once', () => {
  const kho1 = req()
  const kho2 = req({ id: 'r2', requestNo: 'PRQ-2610-0002', submittedAt: '2026-10-29T03:00:00Z' })
  const sia = req({ id: 'r3', requestNo: 'PRQ-2610-0003', requesterName: 'SIA JOSIAH', payeeName: 'SIA JOSIAH', payeeAccount: '•••• 3307', submittedAt: '2026-10-28T09:00:00Z' })
  const lens = req({ id: 'r4', requestNo: 'PRQ-2610-0004', kind: 'direct_pay', requesterName: 'SIA JOSIAH', payeeName: 'Lens & Light Studio', payeeAccount: '•••• 4410', submittedAt: '2026-10-29T04:00:00Z' })
  const inPv = req({ id: 'r5', requestNo: 'PRQ-2610-0005', status: 'in_pv', pvId: 'v1', submittedAt: '2026-10-27T01:00:00Z' })
  const all = [kho1, kho2, sia, lens, inPv]

  it('tags a payee’s open requests while they go into one PV — not one alone, not one in a PV', () => {
    expect([kho1, kho2, sia, inPv].map((r) => combineTag(all, r))).toEqual(['2 → 1 PV', '2 → 1 PV', null, null])
  })

  it('one PV a payee — their other open request too, the oldest first; one in a PV left out', () => {
    expect(bulkGroups([lens, kho2, sia, inPv], all, true).map((g) => g.map((r) => r.id))).toEqual([['r3'], ['r1', 'r2'], ['r4']])
  })

  it('One PV a person unticked: a PV for each ticked request, none added', () => {
    expect(bulkGroups([kho2, sia], all, false).map((g) => g.map((r) => r.id))).toEqual([['r3'], ['r2']])
  })
})

// PR ③ (2026-10-29): a department's approval before Finance — who approves, who approved, who sent it back, the New
// request window's last line, and Claim & approve's cards.
describe('a department’s approval first', () => {
  it('reads who approves it, who approved it, and whether it was sent for approval', () => {
    const waiting = req({ status: 'pending_approval', needsApproval: true, reviewers: ['SIA JOSIAH', 'KHO WEI JIE'] })
    expect([waiting.needsApproval, waiting.reviewers, waiting.approvedByName]).toEqual([true, ['SIA JOSIAH', 'KHO WEI JIE'], null])
    const approved = req({ needsApproval: true, approvedByName: 'SIA JOSIAH', approvedAt: '2026-10-29T03:00:00Z', reviewers: null })
    expect([approved.approvedByName, approved.approvedAt, approved.reviewers]).toEqual(['SIA JOSIAH', '2026-10-29T03:00:00Z', null])
    expect(req().needsApproval).toBe(false)
  })

  it('says by whom, under the chip', () => {
    expect(orWords(['A'])).toBe('A')
    expect(orWords(['A', 'B', 'C'])).toBe('A, B or C')
    expect(whereItIsNote(req({ status: 'pending_approval', reviewers: ['SIA JOSIAH'] }))).toBe('SIA JOSIAH approves it')
    expect(whereItIsNote(req({ status: 'pending_approval', reviewers: [] }))).toBe('Waiting for its approver')
    expect(whereItIsNote(req({ approvedByName: 'SIA JOSIAH' }))).toBe('Approved by SIA JOSIAH')
    expect(whereItIsNote(req({ status: 'rejected', rejectedStage: 'approval', rejectedByName: 'SIA JOSIAH' }))).toBe('Sent back by SIA JOSIAH')
    expect(whereItIsNote(req({ status: 'rejected', rejectedStage: 'finance', rejectedByName: 'Finance Manager' }))).toBe('Rejected by Finance')
    expect(whereItIsNote(req())).toBeNull()
  })

  it('the New request window says who approves it first, or that it goes straight to Finance', () => {
    expect(parseContext({ ...CTX, reviewers: ['SIA JOSIAH'] })?.reviewers).toEqual(['SIA JOSIAH'])
    expect(parseContext({ ...CTX, reviewers: [] })?.reviewers).toBeNull()
    expect(routeWords(CTX)).toBe('After you submit: it goes straight to Finance.')
    expect(routeWords({ reviewers: ['SIA JOSIAH'] })).toBe('After you submit: SIA JOSIAH approves it first, then it goes to Finance.')
    expect(routeWords({ reviewers: ['KHO WEI JIE', 'SIA JOSIAH'] })).toBe(
      'After you submit: KHO WEI JIE or SIA JOSIAH approves it first — one approval is enough — then it goes to Finance.',
    )
  })

  it('Claim & approve: To approve (the team’s, never one’s own) · All {department} · Mine', () => {
    const read = parseApproval({
      departmentName: 'Marketing', canApprove: true,
      approvers: [{ id: 'u1', name: 'SIA JOSIAH' }, { id: 'u2', name: 'KHO WEI JIE' }],
      requests: [
        raw({ id: 'a', status: 'pending_approval', mine: false, requesterName: 'CHIN YEE RU', total: 24.4 }),
        raw({ id: 'b', status: 'pending_approval', mine: true, total: 80 }),
        raw({ id: 'c', status: 'with_finance', mine: false, requesterName: 'WONG JOEY', total: 50 }),
      ],
    })!
    expect(parseApproval({ requests: [] })).toBeNull()
    expect(waitsForMe(read.requests[0])).toBe(true)
    expect(waitsForMe(read.requests[1])).toBe(false)
    const mine = [req({ id: 'd', status: 'draft' })]
    expect(approveCards(read, mine).map((c) => [c.label, c.sub])).toEqual([
      ['To approve', '1 request'], ['All Marketing', '3 requests'], ['Mine', '1 request'],
    ])
    expect(rowsOfApproveCard(read, mine, 'to_approve').map((r) => r.id)).toEqual(['a'])
    expect(rowsOfApproveCard(read, mine, 'mine').map((r) => r.id)).toEqual(['d'])
    expect(approveHero(read)).toEqual({ label: 'Waiting for you · 1 request', value: 'RM 24.40' })
    expect(approveLede(read, 'SIA JOSIAH')).toBe(
      'Marketing’s requests. Your team’s wait here for you or KHO WEI JIE — one approval is enough. Yours go straight to Finance.',
    )
    expect(approveLede({ ...read, approvers: [{ id: 'u1', name: 'SIA JOSIAH' }] }, 'SIA JOSIAH')).toBe(
      'Marketing’s requests. Your team’s wait here for you. Yours go straight to Finance.',
    )
  })
})

describe('a claim’s Pay to', () => {
  const ctx = {
    name: 'KHO WEI JIE', staffId: 'kho', departmentId: 'mk', departmentName: 'Marketing', pool: null, salaryAccount: null,
    departments: [], companies: [], reviewers: null,
    people: [
      { id: 'kho', name: 'KHO WEI JIE', department: 'Marketing', hasSalary: false },
      { id: 'chin', name: 'CHIN YEE RU', department: 'Marketing', hasSalary: true },
      { id: 'li', name: 'LI SEAN', department: 'HR', hasSalary: false },
    ],
  } as RequestContext
  const claim = (over: Partial<RequestDraft> = {}): RequestDraft => ({ ...emptyDraft(), kind: 'claim', bears: 'own', items: [{ description: 'Grab', amount: '10' }], ...over })

  it('oneself until changed: the payload names nobody, as the code before it did', () => {
    expect(draftPayload(claim({ salary: true }), [], [])?.payTo).toEqual({ salary: true })
    expect(draftOf(req()).payToName).toBeNull()
  })

  it('a person is sent by id, a typed name by name', () => {
    expect(draftPayload(claim({ payToName: 'CHIN YEE RU', payToStaffId: 'chin', salary: true }), [], [])?.payTo).toEqual({ staffId: 'chin', salary: true })
    expect(draftPayload(claim({ payToName: ' Ahmad ', salary: false, bank: 'CIMB', accountNo: '123-456' }), [], [])?.payTo).toEqual({ name: 'Ahmad', salary: false, bank: 'CIMB', accountNo: '123456' })
  })

  it('a saved request comes back with who it pays', () => {
    const d = draftOf(req({ payeeName: 'CHIN YEE RU', payeeStaffId: 'chin' }))
    expect([d.payToName, d.payToStaffId, d.salary]).toEqual(['CHIN YEE RU', 'chin', true])
    const typed = draftOf(req({ payeeName: 'Ahmad', payeeStaffId: null, payToSalary: false, payeeBank: 'CIMB', payeeAccount: '123456' }))
    expect([typed.payToName, typed.payToStaffId, typed.bank, typed.accountNo]).toEqual(['Ahmad', null, 'CIMB', '123456'])
  })

  it('a person starts again at where to pay them; a typed name keeps its account while it is typed; its exact name is the person', () => {
    const typed = claim({ payToName: 'Ah', salary: false, bank: 'CIMB', accountNo: '123456' })
    expect(payeePatch(typed, 'Ahm', '', ctx)).toMatchObject({ payToName: 'Ahm', payToStaffId: null, salary: false, bank: 'CIMB', accountNo: '123456' })
    expect(payeePatch(typed, 'li sean', '', ctx)).toMatchObject({ payToName: 'LI SEAN', payToStaffId: 'li', salary: null, bank: '', accountNo: '' })
    expect(payeePatch(claim({ payToName: 'LI SEAN', payToStaffId: 'li', salary: true }), 'LI SEA', '', ctx)).toMatchObject({ payToStaffId: null, salary: false, bank: '' })
  })

  it('Submit waits for who and where, in words', () => {
    expect(submitProblem(claim({ payToName: '  ', salary: false }), 1, ctx)).toContain('who to pay')
    expect(submitProblem(claim({ payToName: 'CHIN YEE RU', payToStaffId: 'chin' }), 1, ctx)).toContain('where to pay them')
    expect(submitProblem(claim({ payToName: 'LI SEAN', payToStaffId: 'li', salary: true }), 1, ctx)).toContain('HR has no salary account for LI SEAN')
    expect(submitProblem(claim({ salary: true }), 1, ctx)).toContain('HR has no salary account for you')
    expect(submitProblem(claim({ payToName: 'Ahmad', salary: false }), 1, ctx)).toBe('Add the bank and the account number.')
    expect(submitProblem(claim({ payToName: 'CHIN YEE RU', payToStaffId: 'chin', salary: true }), 1, ctx)).toBeNull()
  })

  it('Create PV starts from the payee, not the sender', () => {
    const start = voucherStart([req({ mine: false, payeeName: 'CHIN YEE RU', payeeStaffId: 'chin' })])
    expect(start.payee).toBe('CHIN YEE RU')
  })
})

describe('by headcount (2026-12-04)', () => {
  it('the sender picks By headcount: no shares sent, Finance splits it', () => {
    const d: RequestDraft = { ...emptyDraft(), kind: 'claim', salary: true, items: [{ description: 'Team lunch', amount: '100' }], bears: 'headcount' }
    const p = draftPayload(d, [], [])!
    expect(p.byHeadcount).toBe(true)
    expect(p.shares).toEqual([])
    expect(draftPayload({ ...d, bears: 'own' }, [], [])!.byHeadcount).toBeUndefined()
    expect(submitProblem(d, 1, CTX)).toBeNull()
  })

  it('a saved one opens again on By headcount, and says who splits it', () => {
    const r = req({ byHeadcount: true })
    expect(r.byHeadcount).toBe(true)
    expect(draftOf(r).bears).toBe('headcount')
    expect(whoPaysWords(r)).toBe('By headcount — Finance splits it')
    expect(req().byHeadcount).toBe(false)
  })

  it('Create PV pays it from the requester’s pool and asks for the headcount, not a split', () => {
    const start = voucherStart([req({ byHeadcount: true, shares: [{ id: 's1', party: 'department', departmentId: 'hr', departmentName: 'HR', amount: 50, heads: 0.5, pool: 'dept_pool_hr' }] })])
    expect(start.headcount).toEqual([{ requestId: 'r1', requestNo: 'PRQ-2610-0001', total: 779.58 }])
    expect(start.splits).toEqual([])
    expect(start.lines.every((l) => l.pool === 'dept_pool_marketing')).toBe(true)
    expect(voucherStart([req()]).headcount).toEqual([])
  })

  it('reads the parts, and bills every one but a No and a department paying for itself', () => {
    const read = parseHeadcount({
      source: '2026-11', totalHeads: '4', stays: '50', months: ['2026-11', 'bad'],
      lines: [{ key: 'co:a', name: 'Arena Co', pool: null, heads: '0.5', amount: '12.5' }, { key: 'dept:h', name: 'HR', pool: 'dept_pool_hr', heads: 0.5, amount: 12.5 }, { name: 'no key' }],
    })!
    expect(read.months).toEqual(['2026-11'])
    expect(read.lines.map((l) => [l.key, l.heads, l.amount])).toEqual([['co:a', 0.5, 12.5], ['dept:h', 0.5, 12.5]])
    expect(headcountBilled(read.lines, [], 'dept_pool_hr').map((l) => l.key)).toEqual(['co:a'])
    expect(headcountBilled(read.lines, ['co:a'], 'venture_pool').map((l) => l.key)).toEqual(['dept:h'])
    expect(parseHeadcount(null)).toBeNull()
  })
})
