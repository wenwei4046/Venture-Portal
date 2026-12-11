import { describe, expect, it } from 'vitest'
import type { MemberRequest } from '@/lib/member/types'
import {
  RELEASE_SEAT,
  approveLabel,
  approvedText,
  arrangementOf,
  choosesReplacement,
  defaultEffective,
  defaultSeat,
  effectiveWhen,
  filterByStatus,
  searchRequests,
  filterRequests,
  statusGroup,
  foodDaysLine,
  hasSignedForm,
  isOpen,
  memoLine,
  memoReadsFromRow,
  memoRefusal,
  replacementRefusal,
  requestCaption,
  requestFacts,
  requestFactsFromRow,
  requestHistory,
  requestMeta,
  requestStatus,
  requestStep,
  requestTitle,
  runFailure,
  scheduledNotice,
  seatOptions,
  weekBrand,
} from './member-services'

const FAIR = '71709f7e-9f7c-4e28-80cf-ce21be336995'
const departments = [{ id: FAIR, name: 'Fair', capacity: 28, occupied: 28, reserved: 0 }]
const req = (over: Partial<MemberRequest>): MemberRequest => ({
  id: 'r1', kind: 'waiting', title: 't', status: 'submitted', createdAt: '2026-10-01T00:00:00Z', requestNo: 'RQ-2610-004',
  detail: { subDepartmentId: FAIR, department: 'Fair' }, ...over,
})

describe('Request reviews · words and facts', () => {
  it('reads member_admin_request_facts()', () => {
    const facts = requestFactsFromRow({
      r1: { submittedBy: 'CHEA HUAN', original: null, successor: null, target: null, acceptedAt: '2026-10-10T13:16:34Z',
        events: [{ to: 'submitted', at: '2026-10-09T01:00:00Z', by: 'CHEA HUAN' }, { to: 'waiting', at: '2026-10-10T13:16:34Z', note: 'Accepted onto the waiting list.', by: 'HR' }, { bad: true }] },
    })
    expect(facts.r1.submittedBy).toBe('CHEA HUAN')
    expect(facts.r1.events).toHaveLength(2)
    expect(requestHistory(facts.r1).map(e => [e.what, e.by])).toEqual([['Submitted', 'CHEA HUAN'], ['Accepted onto the waiting list', 'HR']])
    expect(requestFactsFromRow(null)).toEqual({})
  })

  it('titles each kind as the handoff does', () => {
    expect(requestTitle(req({ detail: { newPerson: 'Amelia Tan' } }), undefined)).toBe('Amelia Tan · Waiting List')
    expect(requestTitle(req({ kind: 'replacement' }), { submittedBy: null, original: 'MARCUS', successor: null, target: null, acceptedAt: null, events: [] })).toBe('MARCUS · Replacement')
    expect(requestTitle(req({ kind: 'claim', title: 'Outstation claim · Penang' }), undefined)).toBe('Outstation claim · Penang')
    expect(requestMeta(req({}))).toBe('Waiting list · RQ-2610-004')
  })

  it('lists a waiting-list applicant’s facts, blank ones left out', () => {
    const rows = requestFacts(req({ detail: { subDepartmentId: FAIR, newPerson: 'Amelia Tan', contact: '012-345 6789', start: '2026-10-20', signature: 'Amelia Tan' } }),
      { submittedBy: 'CHEA HUAN', original: null, successor: null, target: null, acceptedAt: null, events: [] }, { departments })
    expect(rows.map(r => `${r.l}: ${r.v}`)).toEqual([
      'Applicant: Amelia Tan', 'Mobile number: 012-345 6789', 'Joining date: 20 Oct 2026', 'Signed by: Amelia Tan',
      'Request department: Revenue · Fair', 'Submitted by: CHEA HUAN', 'Signed form: Paper form on file',
    ])
  })

  it('says Any time ready for an applicant ready whenever HR calls them (2026-10-14)', () => {
    const rows = requestFacts(req({ detail: { subDepartmentId: FAIR, newPerson: 'Joan Quek', contact: '018-776 0020', start: 'anytime', signature: 'Joan Quek' } }),
      { submittedBy: 'SHAWN', original: null, successor: null, target: null, acceptedAt: null, events: [] }, { departments })
    expect(rows.find(r => r.l === 'Joining date')?.v).toBe('Any time ready')
  })

  // HR revamp 7a (2026-10-10): the answers to HR's own questions, the signed form and the form's version.
  it('lists what the waiting-list form asked, the signed form it came with and its version', () => {
    const hash = 'b'.repeat(64)
    const r = req({ detail: { subDepartmentId: FAIR, newPerson: 'Amelia Tan', contact: '012', start: '2026-10-20', signature: 'Jia En', formVersion: 3,
      answers: [{ id: 'ic', label: 'IC number', value: '900101-14-5678' }, { id: 'heard', label: 'How did they hear about us', value: '' }, { id: 'x' }],
      signedFormName: 'amelia-form.jpg', signedFormHash: hash } })
    expect(requestFacts(r, undefined, { departments }).map(f => `${f.l}: ${f.v}`).slice(-4)).toEqual([
      'Request department: Revenue · Fair', 'IC number: 900101-14-5678', 'Signed form: amelia-form.jpg · black & white record', 'Form version: v3',
    ])
    expect(hasSignedForm(r)).toBe(true)
    expect(hasSignedForm(req({ detail: { signedFormName: 'x.jpg', signedFormHash: 'nope' } }))).toBe(false)
    expect(hasSignedForm(req({ kind: 'claim', detail: { signedFormName: 'x.jpg', signedFormHash: hash } }))).toBe(false)
    const facts = requestFactsFromRow({ r1: { submittedBy: 'KAR JUN', events: [
      { to: 'submitted', at: '2026-10-09T01:00:00Z', by: 'KAR JUN' }, { to: 'needs_info', at: '2026-10-09T02:00:00Z', note: 'Which IC?', by: 'HR' },
      { to: 'submitted', at: '2026-10-09T03:00:00Z', by: 'KAR JUN' }] } }).r1
    expect(requestHistory(facts, 'waiting', r.detail).map(e => e.note)).toEqual([null, 'Which IC?', 'Signed form attached: amelia-form.jpg'])
    expect(requestHistory(facts, 'waiting', { signedFormName: '' }).map(e => e.note)).toEqual([null, 'Which IC?', null])
  })

  // Round 2's README 18.5 (2026-10-11): a replacement sent on the Replacement list's own form.
  it('lists what the replacement form asked, the signed form it came with and its version — and opens it', () => {
    const hash = 'e'.repeat(64)
    const r = req({ kind: 'replacement', detail: { subDepartmentId: FAIR, destination: 'member_exit', replacementSource: 'new', newPerson: 'Ryan Tan',
      effective: '2026-10-31', reason: 'Moving to Penang', formVersion: 2, answers: [{ id: 'q_handover', label: 'Handover done?', value: 'Yes' }],
      signedFormName: 'handover.pdf', signedFormHash: hash } })
    expect(requestFacts(r, undefined, { departments }).map(f => `${f.l}: ${f.v}`).slice(-3)).toEqual([
      'Handover done?: Yes', 'Signed form: handover.pdf · black & white record', 'Form version: v2',
    ])
    expect(hasSignedForm(r)).toBe(true)
    const facts = requestFactsFromRow({ r1: { submittedBy: 'KAR JUN', events: [{ to: 'submitted', at: '2026-10-09T01:00:00Z', by: 'KAR JUN' }] } }).r1
    expect(requestHistory(facts, 'replacement', r.detail).map(e => e.note)).toEqual(['Signed form attached: handover.pdf'])
    // One sent before the form, or with no file: no form rows, nothing to open.
    const before = req({ kind: 'replacement', detail: { subDepartmentId: FAIR, destination: 'member_exit', replacementSource: 'vacancy', effective: '2026-10-31', reason: 'Leaving' } })
    expect(requestFacts(before, undefined, { departments }).map(f => f.l)).not.toContain('Signed form')
    expect(hasSignedForm(before)).toBe(false)
  })

  it('words a replacement’s arrangement and a claim’s money', () => {
    const repl = requestFacts(req({ kind: 'replacement', detail: { subDepartmentId: FAIR, destination: 'member_exit', replacementSource: 'vacancy', effective: '2026-10-31', reason: 'Leaving' } }),
      { submittedBy: 'KAR JUN', original: 'LOUIS', successor: null, target: null, acceptedAt: null, events: [] }, { departments })
    expect(repl.map(r => r.l)).toEqual(['Original member', 'Original member arrangement', 'Proposed replacement', 'Planned effective date', 'Reason and notes', 'Request department', 'Submitted by'])
    expect(repl[1].v).toBe('Leave this department only')
    expect(repl[2].v).toBe('Release the position without a replacement')
    const claim = requestFacts(req({ kind: 'claim', detail: { category: 'Outstation 住宿', amount: 480, location: 'Kuantan', start: '2026-10-02', end: '2026-10-05' } }), undefined, { departments })
    expect(claim.map(r => `${r.l}: ${r.v}`)).toEqual(['Claim category: Outstation accommodation', 'Claim amount: RM 480.00', 'Location: Kuantan', 'Stay: 2 Oct 2026 — 5 Oct 2026'])
    // User 2026-10-12: an Airbnb stay is its invoice up to a limit by head count — HR reads both.
    const airbnb = (detail: Record<string, unknown>) => requestFacts(req({ kind: 'claim', detail: {
      claimType: 'airbnb', category: 'Airbnb accommodation', location: 'PENANG WATERFRONT', start: '2026-09-24', end: '2026-09-26', nights: 2, ...detail,
    } }), undefined, { departments }).map(r => `${r.l}: ${r.v}`).slice(1, 4)
    expect(airbnb({ pax: 4, group: false, rate: 65, cap: 520, invoiceAmount: 600, amount: 520 }))
      .toEqual(['Claim amount: RM 520.00', 'Invoice total: RM 600.00', 'Most for the stay: RM 520.00 · 4 pax × RM 65.00 × 2 nights'])
    expect(airbnb({ pax: 2, group: true, rate: 220, cap: 440, invoiceAmount: 380.5, amount: 380.5 }))
      .toEqual(['Claim amount: RM 380.50', 'Invoice total: RM 380.50', 'Most for the stay: RM 440.00 · RM 220.00 a night × 2 nights'])
    // One stored before the limit (a fixed RM 65 × people × nights) has neither.
    expect(airbnb({ pax: 4, group: false, rate: 65, amount: 520 })).toEqual(['Claim amount: RM 520.00', 'Location: PENANG WATERFRONT', 'Stay: 24 Sep 2026 — 26 Sep 2026'])
    // A food claim (2026-10-13): a month — its days, the fair of each weekend — at HR's rate a day.
    const food = requestFacts(req({ kind: 'claim', detail: {
      claimType: 'food', category: 'Food', month: '2026-09', monthLabel: 'Sep 2026',
      weeks: [{ week: '2026-09-11', location: 'MID VALLEY', days: ['2026-09-11', '2026-09-12'] }, { week: '2026-09-18', location: 'IOI GECC', days: ['2026-09-20'] }],
      days: ['2026-09-20', '2026-09-11', '2026-09-12'], dayCount: 3, rate: 20, amount: 60,
    } }), { submittedBy: 'ANTHONY', original: null, successor: null, target: null, acceptedAt: null, events: [] }, { departments })
    expect(food.map(r => `${r.l}: ${r.v}`)).toEqual([
      'Claim category: Food', 'Claim amount: RM 60.00', 'Month: Sep 2026', 'Days: 11, 12, 20 Sep', 'Fairs: MID VALLEY 11, 12 Sep · IOI GECC 20 Sep',
      'Rate a day: RM 20.00 × 3 days', 'Submitted by: ANTHONY',
    ])
    expect(foodDaysLine({ days: ['2026-11-01', '2026-10-30', '2026-10-31', 'x'] })).toBe('30, 31 Oct, 1 Nov')
    // An Other claim (2026-11-07): what it is for in the member's words, the amount theirs — HR checks it against the invoice.
    const other = requestFacts(req({ kind: 'claim', detail: {
      claimType: 'other', category: 'Other claim', subject: 'Parking at MITEC', remarks: 'Three days of the fair', amount: 45.5,
      invoiceName: 'parking.pdf', invoiceHash: 'a'.repeat(64),
    } }), { submittedBy: 'ANTHONY', original: null, successor: null, target: null, acceptedAt: null, events: [] }, { departments })
    expect(other.map(r => `${r.l}: ${r.v}`)).toEqual([
      'Claim category: Other claim', 'Subject: Parking at MITEC', 'Remarks: Three days of the fair', 'Claim amount: RM 45.50', 'Submitted by: ANTHONY',
    ])
    // A subject on another kind of claim is not one of its facts.
    expect(requestFacts(req({ kind: 'claim', detail: { claimType: 'airbnb', subject: 'x', remarks: 'y', amount: 1 } }), undefined, { departments }).map(r => r.l))
      .not.toContain('Subject')
  })

  it('says what HR does next', () => {
    expect(isOpen(req({}))).toBe(true)
    expect(isOpen(req({ status: 'expired' }))).toBe(true)
    expect(isOpen(req({ kind: 'claim', status: 'expired' }))).toBe(false)
    expect(requestStep(req({}))).toBe('Accept onto the waiting list')
    expect(requestStep(req({ status: 'waiting' }))).toBe('On the waiting list')
    expect(requestStep(req({ kind: 'claim' }))).toBe('Decide the claim')
    expect(requestStep(req({ kind: 'replacement' }))).toBe('Approve and choose the replacement')
    expect(requestStep(req({ kind: 'replacement', status: 'approved' }))).toBe('Approve and choose the replacement')
    expect(requestStep(req({ kind: 'replacement', status: 'scheduled' }))).toBe('Scheduled')
    expect(requestStep(req({ kind: 'replacement', status: 'executed' }))).toBe('Completed')
    expect(requestCaption(req({}), 'Fair')).toBe("Accepting puts the applicant at the end of Fair's waiting list. The department was chosen when the request was submitted.")
    expect(requestStatus('paid')).toEqual({ name: 'Paid', tone: 'info' })
    expect(requestStatus('failed').name).toBe('Failed · removed')
  })

  it('filters by kind', () => {
    const all = [req({ id: 'a' }), req({ id: 'b', kind: 'claim' }), req({ id: 'c', kind: 'replacement' })]
    expect(filterRequests(all, 'all').map(r => r.id)).toEqual(['a', 'b', 'c'])
    expect(filterRequests(all, 'claim').map(r => r.id)).toEqual(['b'])
  })

  it('filters by status: pending, approved, withdrawn, rejected (2026-11-12)', () => {
    const all = [
      req({ id: 'p1', status: 'submitted' }),
      req({ id: 'p2', kind: 'claim', status: 'needs_info' }),
      req({ id: 'a1', kind: 'claim', status: 'approved' }),
      req({ id: 'a2', kind: 'claim', status: 'paid' }),
      req({ id: 'a3', status: 'waiting' }),
      req({ id: 'a4', kind: 'replacement', status: 'scheduled' }),
      req({ id: 'a5', kind: 'replacement', status: 'executed' }),
      req({ id: 'w1', status: 'withdrawn' }),
      req({ id: 'r1', kind: 'claim', status: 'rejected' }),
      req({ id: 'f1', status: 'failed' }),
    ]
    expect(filterByStatus(all, 'all')).toHaveLength(10)
    expect(filterByStatus(all, 'pending').map(r => r.id)).toEqual(['p1', 'p2'])
    expect(filterByStatus(all, 'approved').map(r => r.id)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(filterByStatus(all, 'withdrawn').map(r => r.id)).toEqual(['w1'])
    expect(filterByStatus(all, 'rejected').map(r => r.id)).toEqual(['r1'])
    expect(statusGroup(req({ status: 'failed' }))).toBeNull()
    // The two filters stack: kind first, then status.
    expect(filterByStatus(filterRequests(all, 'claim'), 'approved').map(r => r.id)).toEqual(['a1', 'a2'])
  })
})

describe('A replacement: who takes the seat, and when (HR revamp 4b)', () => {
  const REV = 'dep-revenue'
  const KAR = '727f336a-e761-4cec-8ef0-390e7626348d'
  const ADRIAN = '61b4c495-6b7d-442d-a391-31fe4cbe2d6a'
  const data = {
    candidates: [
      { id: 'z', name: 'ZACK', departmentId: REV, titleId: 't-rs' },
      { id: KAR, name: 'KAR JUN', departmentId: REV, titleId: 't-ta' },
      { id: ADRIAN, name: 'ADRIAN', departmentId: REV, titleId: 't-srs' },
      { id: 'm', name: 'MARKETING ONE', departmentId: 'dep-marketing', titleId: null },
      { id: 'y', name: 'YUNY', departmentId: REV, titleId: 't-tl' },
      { id: 'b', name: 'BOBBY', departmentId: REV, titleId: 't-tl' },
    ],
    titles: [
      { id: 't-rs', name: 'Revenue Specialist', departmentId: REV, subDepartmentIds: [] },
      { id: 't-ta', name: 'Team Assistant', departmentId: REV, subDepartmentIds: [] },
      { id: 't-srs', name: 'Senior Revenue Specialist', departmentId: REV, subDepartmentIds: [] },
      { id: 't-tl', name: 'Team Leader', departmentId: REV, subDepartmentIds: [] },
    ],
    // Who leads where: YUNY in Fair (first), BOBBY only in IR (with the rest).
    uplines: [
      { id: 'y', name: 'YUNY', subDepartmentId: FAIR, titleId: 't-tl' },
      { id: 'b', name: 'BOBBY', subDepartmentId: 'ir', titleId: 't-tl' },
    ],
  }
  const repl = (detail: Record<string, unknown>, status = 'submitted') =>
    req({ kind: 'replacement', status, detail: { subDepartmentId: FAIR, originalStaffId: KAR, destination: 'resignation', replacementSource: 'new', ...detail } })
  const facts = (over: Record<string, unknown> = {}) => ({ submittedBy: 'STANLEY', original: 'KAR JUN', successor: null, target: null, acceptedAt: null, events: [], ...over })

  it('offers releasing the seat, then everybody in the original member’s department but them — this sub-department’s leaders first — with their title', () => {
    const options = seatOptions(repl({}), data)
    expect(options.map(o => [o.label, o.meta])).toEqual([
      ['No replacement · release the seat', ''],
      ['YUNY', 'Team Leader'],
      ['ADRIAN', 'Senior Revenue Specialist'],
      ['BOBBY', 'Team Leader'],
      ['ZACK', 'Revenue Specialist'],
    ])
    expect(options[0]).toBe(RELEASE_SEAT)
  })

  it('starts on the person the member named, else the seat released', () => {
    const options = seatOptions(repl({}), data)
    expect(defaultSeat(repl({ newPerson: ' adrian ' }), options)).toBe(ADRIAN)
    expect(defaultSeat(repl({ newPerson: 'Somebody New' }), options)).toBe('')
    expect(defaultSeat(repl({ newPerson: 'ADRIAN', replacementSource: 'vacancy' }), options)).toBe('')
  })

  it('starts on the planned date, and says when the change happens', () => {
    expect(defaultEffective(repl({ effective: '2026-10-31' }), '2026-10-10')).toBe('2026-10-31')
    expect(defaultEffective(repl({ effective: '' }), '2026-10-10')).toBe('2026-10-10')
    expect(effectiveWhen('2026-10-10', '2026-10-10')).toBe('That date has come, so the change happens as soon as you approve.')
    expect(effectiveWhen('2026-10-31', '2026-10-10')).toBe('Scheduled — the system replaces them on 31 Oct 2026.')
    expect(approveLabel('2026-10-31')).toBe('Approve · replace on 31 Oct 2026')
  })

  it('folds the older arrangement words into the three the system runs', () => {
    expect(arrangementOf(repl({ destination: 'resignation' }))).toBe('resignation')
    expect(arrangementOf(repl({ destination: 'company_exit' }))).toBe('resignation')
    expect(arrangementOf(repl({ destination: 'department_exit' }))).toBe('member_exit')
    expect(arrangementOf(repl({ destination: 'transfer' }))).toBe('transfer')
    expect(choosesReplacement(repl({}))).toBe(true)
    expect(choosesReplacement(repl({}, 'approved'))).toBe(true)
    expect(choosesReplacement(repl({}, 'scheduled'))).toBe(false)
  })

  it('says what the system will do, in each arrangement', () => {
    expect(requestCaption(repl({}), 'Fair', facts())).toBe(
      'Pick who takes the seat from People Management (Revenue · Fair), and the date. On that date the system replaces them: KAR JUN is deactivated and the new person is added.')
    expect(requestCaption(repl({ destination: 'member_exit' }), 'Fair', facts())).toContain('KAR JUN leaves Fair and the new person is added.')
    expect(requestCaption(repl({ destination: 'transfer' }), 'Fair', facts({ target: 'IR' }))).toContain('KAR JUN moves to IR and the new person is added.')
    expect(scheduledNotice(repl({}, 'scheduled'), facts({ successor: 'ADRIAN', effectiveOn: '2026-10-31' }), 'Fair'))
      .toBe('On 31 Oct 2026 the system deactivates KAR JUN and adds ADRIAN to Fair.')
    expect(scheduledNotice(repl({ destination: 'member_exit' }, 'scheduled'), facts({ effectiveOn: '2026-10-31' }), 'Fair'))
      .toBe('On 31 Oct 2026 the system takes KAR JUN off Fair and releases the seat.')
    expect(scheduledNotice(repl({ destination: 'transfer' }, 'scheduled'), facts({ target: 'IR', successor: 'ZACK', effectiveOn: '2026-11-01' }), 'Fair'))
      .toBe('On 1 Nov 2026 the system moves KAR JUN to IR and adds ZACK to Fair.')
  })

  it('says what an approval did', () => {
    expect(approvedText(repl({}), facts(), 'ADRIAN', 'Fair', '2026-10-10', true)).toBe('Replaced — KAR JUN deactivated, ADRIAN added to Fair')
    expect(approvedText(repl({}), facts(), null, 'Fair', '2026-10-10', true)).toBe('Replaced — KAR JUN deactivated')
    expect(approvedText(repl({ destination: 'member_exit' }), facts(), 'ZACK', 'Fair', '2026-10-10', true)).toBe('Replaced — KAR JUN left Fair, ZACK added to Fair')
    expect(approvedText(repl({}), facts(), 'ADRIAN', 'Fair', '2026-10-31', false)).toBe('Scheduled for 31 Oct 2026 — the system replaces them then')
  })

  it('shows the hourly run’s refusal, and nothing else, as a failure', () => {
    expect(runFailure('Could not run on 11 Oct 2026: Fair is full: 28 places, and this replacement would make 29.')).toMatch(/^Could not run on 11 Oct 2026: Fair is full/)
    expect(runFailure('Approved to run on 31 Oct 2026.')).toBeNull()
    expect(runFailure(undefined)).toBeNull()
  })

  it('refuses to send a bad request, successor or date', () => {
    const ok = { requestId: KAR, successorId: ADRIAN, effective: '2026-10-31' }
    expect(replacementRefusal(ok)).toBeNull()
    expect(replacementRefusal({ ...ok, successorId: null })).toBeNull()
    expect(replacementRefusal({ ...ok, requestId: 'nope' })).toBe('This request could not be found. Reload the page.')
    expect(replacementRefusal({ ...ok, successorId: 'nope' })).toBe('Choose who takes the seat again.')
    expect(replacementRefusal({ ...ok, effective: '' })).toBe('Choose the effective date.')
    expect(replacementRefusal({ ...ok, effective: '31/10/2026' })).toBe('Choose the effective date.')
  })

  it('tells a replacement’s history in the handoff’s words, the same-instant moves in order', () => {
    const at = '2026-10-10T08:00:00.000000+00:00'
    const steps = requestHistory(facts({
      successor: 'ADRIAN', effectiveOn: '2026-10-10',
      events: [
        { to: 'submitted', at: '2026-10-09T01:00:00Z', note: null, by: 'STANLEY' },
        { to: 'scheduled', at: '2026-10-09T05:00:00Z', note: 'Approved to run on 31 Oct 2026.', by: 'HR' },
        { to: 'submitted', at: '2026-10-09T06:00:00Z', note: 'Taken off the schedule.', by: 'HR' },
        // Approved for a date that has come: both moves at one instant, read back in either order.
        { to: 'executed', at, note: 'Replaced on 10 Oct 2026: KAR JUN left the company, ADRIAN took the seat.', by: null },
        { to: 'scheduled', at, note: 'Seat agreed with Stanley.', by: 'HR' },
      ],
    }), 'replacement')
    expect(steps.map(e => [e.what, e.by, e.note])).toEqual([
      ['Submitted', 'STANLEY', null],
      ['Approved · scheduled', 'HR', null],
      ['Taken off the schedule', 'HR', null],
      ['Approved · replaced by ADRIAN on 10 Oct 2026', 'HR', 'Seat agreed with Stanley.'],
      ['Replaced automatically', 'System', 'Replaced on 10 Oct 2026: KAR JUN left the company, ADRIAN took the seat.'],
    ])
  })
})

describe('Publish memo', () => {
  it('says who it went to and how many read it', () => {
    const reads = memoReadsFromRow({ m1: { read: 18, acknowledged: 12 } })
    expect(memoLine({ id: 'm1', departments: ['Fair', 'IR'] }, reads)).toBe('Fair, IR · read by 18')
    expect(memoLine({ id: 'm2', departments: ['Fair'] }, reads)).toBe('Fair · read by 0')
    expect(memoLine({ id: 'm2', departments: ['Fair'] }, null)).toBe('Fair')
  })

  it('needs a title, a body and a department', () => {
    expect(memoRefusal('Hi', 'Body', ['fair'])).toBeNull()
    expect(memoRefusal(' ', 'Body', ['fair'])).toBe('Add a title, a body and at least one department.')
    expect(memoRefusal('Hi', 'Body', [])).toBe('Add a title, a body and at least one department.')
  })
})

describe('Brand weeks', () => {
  it('names each brand and gives it its chip colours', () => {
    expect(weekBrand('DUNLOP')?.name).toBe('Dunlopillo')
    expect(weekBrand('AKEMI')).toMatchObject({ fg: '189 74 25', bg: '255 240 228' })
    expect(weekBrand('AKEMI FRAGRANCE')).toBeNull()
  })
})

describe('Request reviews · the search box', () => {
  const all = [
    req({ id: 'c1', kind: 'claim', title: 'Other claim · Penang Outstation', requestNo: 'RQ-2612-029' }),
    req({ id: 'c2', kind: 'claim', title: 'Food claim · Nov 2026', requestNo: 'RQ-2612-030' }),
    req({ id: 'w1', kind: 'waiting', requestNo: 'RQ-2610-004', detail: { newPerson: 'Amelia Tan' } }),
    req({ id: 'p1', kind: 'replacement', requestNo: 'RQ-2611-001' }),
  ]
  const facts = requestFactsFromRow({
    c1: { submittedBy: 'JASON', events: [] },
    c2: { submittedBy: 'LOUIS', events: [] },
    p1: { submittedBy: 'ANTHONY', original: 'DARREN ONG', successor: 'RYAN TAN', events: [] },
  })
  const ids = (q: string) => searchRequests(all, q, facts).map(r => r.id)

  it('finds by number, title, sender, the people of a replacement and the applicant', () => {
    expect(ids('')).toEqual(['c1', 'c2', 'w1', 'p1'])
    expect(ids('   ')).toHaveLength(4)
    expect(ids('rq-2612-029')).toEqual(['c1'])
    expect(ids('2612')).toEqual(['c1', 'c2'])
    expect(ids('penang')).toEqual(['c1'])
    expect(ids('jason')).toEqual(['c1'])
    expect(ids('ryan')).toEqual(['p1'])
    expect(ids('darren')).toEqual(['p1'])
    expect(ids('amelia')).toEqual(['w1'])
  })

  it('needs every word, in any order', () => {
    expect(ids('food louis')).toEqual(['c2'])
    expect(ids('louis food')).toEqual(['c2'])
    expect(ids('food jason')).toEqual([])
  })

  it('works without facts', () => {
    expect(searchRequests(all, 'penang', null).map(r => r.id)).toEqual(['c1'])
  })
})
