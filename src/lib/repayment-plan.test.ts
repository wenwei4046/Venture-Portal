import { describe, expect, it } from 'vitest'
import { buildRepaymentPlan, type PlanPayment } from './repayment-plan'
import type { PositionTerms } from './treasury-terms'

// 2026-10-09 — the Repayment schedule on a fund source's and a loan's page
// (the user's Claude Design handoff: "the repayment schedule replaces the
// repayment history, with Balance / Outstanding / Remark columns"). One row
// per installment by the terms in force — a changed rate re-bases from the
// month it took effect — and the money received set against them oldest
// first: principal against principal, interest against interest (a penalty
// pays neither). A row reads Paid, Part paid, Overdue, Settled early, or
// nothing yet; Balance is what the plan still has to collect after it.

const flat = (over: Partial<PositionTerms['current']> = {}, history: PositionTerms['history'] = []): PositionTerms => ({
  principal: 120000,
  startYM: '2026-01',
  firstDueYM: '2026-02',
  current: { rate: 0.01, months: 12, compounding: false, effectiveFrom: null, ...over },
  history,
})
const pay = (date: string, type: string, amount: number, ref: string | null = null): PlanPayment => ({ date, type, amount, ref })
const isPrincipal = (t: string) => t === 'principal'

describe('a fixed-term plan', () => {
  it('lays out every installment and sets the money against them, oldest first', () => {
    const plan = buildRepaymentPlan({
      terms: flat(),
      payments: [
        pay('2026-02-15', 'principal', 10000, 'HV-OR-1'), pay('2026-02-15', 'interest', 1200, 'HV-OR-1'),
        pay('2026-03-15', 'principal', 10000, 'HV-OR-2'), pay('2026-03-15', 'interest', 1200, 'HV-OR-2'),
        pay('2026-04-20', 'principal', 10000, 'HV-OR-3'), pay('2026-04-20', 'interest', 600, 'HV-OR-3'),
        pay('2026-04-20', 'penalty', 50, 'HV-OR-3'),
      ],
      isPrincipal,
      today: '2026-06-20',
      dueDay: 15,
      status: 'active',
    })
    expect(plan.kind).toBe('fixed')
    expect(plan.rows).toHaveLength(12)
    expect(plan.rows.map((r) => [r.no, r.due, r.installment, r.principal, r.interest])).toContainEqual([1, '2026-02-15', 11200, 10000, 1200])
    expect(plan.rows[0]).toMatchObject({ balance: 123200, outstanding: 0, remark: 'Paid 15 Feb 2026 · HV-OR-1', tone: 'ledger' })
    expect(plan.rows[1]).toMatchObject({ outstanding: 0, remark: 'Paid 15 Mar 2026 · HV-OR-2', tone: 'ledger' })
    expect(plan.rows[2]).toMatchObject({ outstanding: 600, remark: 'Part paid RM 10,600.00 · short RM 600.00', tone: 'alert' })
    expect(plan.rows[3]).toMatchObject({ due: '2026-05-15', outstanding: 11200, remark: 'Overdue 36 days', tone: 'danger' })
    expect(plan.rows[4]).toMatchObject({ due: '2026-06-15', remark: 'Overdue 5 days', tone: 'danger' })
    expect(plan.rows[5]).toMatchObject({ due: '2026-07-15', outstanding: 11200, remark: '', tone: '' })
    expect(plan.rows[11]).toMatchObject({ due: '2027-01-15', balance: 0 })
    // The day each row was paid in full (2026-11-02 — the calendar leaves out a row paid before its month).
    expect(plan.rows.slice(0, 3).map((r) => r.paidOn)).toEqual(['2026-02-15', '2026-03-15', undefined])
    expect(plan).toMatchObject({
      months: 12, paidCount: 2, outstandingDue: 600 + 9 * 11200, firstDue: '2026-02-15', firstInstallment: 11200,
      totalInterest: 14400, principalPaid: 30000, interestPaid: 3000, principalOwed: 90000,
    })
    // 2026-10-26 — the schedule's fourth card: the next installment still to fall due.
    expect(plan.next).toEqual({ due: '2026-07-15', amount: 11200, principal: 10000, interest: 1200 })
  })

  it('puts the last cent of principal on the last installment', () => {
    const plan = buildRepaymentPlan({ terms: { ...flat({ months: 3 }), principal: 100000 }, payments: [], isPrincipal, today: '2026-01-20', dueDay: 1, status: 'active' })
    expect(plan.rows.map((r) => r.principal)).toEqual([33333.33, 33333.33, 33333.34])
  })

  it('reads a lump that clears the principal as the rest settled early', () => {
    const plan = buildRepaymentPlan({
      terms: flat(),
      payments: [
        pay('2026-02-15', 'principal', 10000, 'HV-OR-1'), pay('2026-02-15', 'interest', 1200, 'HV-OR-1'),
        pay('2026-03-10', 'principal', 110000, 'HV-OR-2'), pay('2026-03-10', 'interest', 1200, 'HV-OR-2'),
      ],
      isPrincipal,
      today: '2026-06-20',
      dueDay: 15,
      status: 'fully_repaid',
    })
    expect(plan.rows[1]).toMatchObject({ remark: 'Paid 10 Mar 2026 · HV-OR-2', tone: 'ledger', outstanding: 0 })
    expect(plan.rows[2]).toMatchObject({ remark: 'Settled early · 10 Mar 2026', tone: 'info', outstanding: 0 })
    expect(plan.rows[11]).toMatchObject({ tone: 'info', outstanding: 0 })
    // Settled early, a row is paid on the day the principal was all repaid — before its month.
    expect([plan.rows[1].paidOn, plan.rows[2].paidOn, plan.rows[11].paidOn]).toEqual(['2026-03-10', '2026-03-10', '2026-03-10'])
    expect(plan).toMatchObject({ paidCount: 2, outstandingDue: 0, principalOwed: 0 })
  })

  it('re-bases from the month a new rate took effect, and says so on that row', () => {
    const plan = buildRepaymentPlan({
      terms: flat({ rate: 0.015, months: 9, effectiveFrom: '2026-05' }, [{ validFrom: '2026-02', validTo: '2026-04', rate: 0.01, months: 12, compounding: false }]),
      payments: [
        pay('2026-02-15', 'principal', 10000), pay('2026-02-15', 'interest', 1200),
        pay('2026-03-15', 'principal', 10000), pay('2026-03-15', 'interest', 1200),
        pay('2026-04-15', 'principal', 10000), pay('2026-04-15', 'interest', 1200),
      ],
      isPrincipal,
      today: '2026-04-30',
      dueDay: 15,
      status: 'active',
    })
    expect(plan.rows).toHaveLength(12)
    expect(plan.rows[3]).toMatchObject({ due: '2026-05-15', principal: 10000, interest: 1350, installment: 11350, remark: 'Rate change from 2026-05: 1.500%', tone: 'alert' })
    expect(plan.rows[2]).toMatchObject({ remark: 'Paid 15 Apr 2026', tone: 'ledger' })
    expect(plan.totalInterest).toBe(3600 + 9 * 1350)
  })

  it('shows a pending deal’s plan with nothing overdue, and a cancelled one none at all', () => {
    const pending = buildRepaymentPlan({ terms: flat(), payments: [], isPrincipal, today: '2026-06-20', dueDay: 15, status: 'pending_approval' })
    expect(pending.rows).toHaveLength(12)
    expect(pending.rows.every((r) => r.tone === '' && r.remark === '')).toBe(true)
    const cancelled = buildRepaymentPlan({ terms: flat(), payments: [], isPrincipal, today: '2026-06-20', dueDay: 15, status: 'cancelled' })
    expect(cancelled).toMatchObject({ kind: 'none', rows: [] })
  })
})

describe('a deal with no fixed term', () => {
  it('runs month by month to date — interest on the base, principal as it comes', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 100000, startYM: '2026-03', firstDueYM: '2026-04', current: { rate: 0.01, months: null, compounding: false, effectiveFrom: null }, history: [] },
      payments: [
        pay('2026-04-01', 'interest', 1000, 'HV-OR-1'),
        pay('2026-05-01', 'interest', 1000, 'HV-OR-2'), pay('2026-05-01', 'principal', 20000, 'HV-OR-2'),
        pay('2026-07-01', 'interest', 800, 'HV-OR-3'),
      ],
      isPrincipal,
      today: '2026-07-10',
      dueDay: 1,
      status: 'active',
    })
    expect(plan.kind).toBe('open')
    expect(plan.rows.map((r) => [r.due, r.principal, r.interest, r.balance])).toEqual([
      ['2026-04-01', null, 1000, 100000],
      ['2026-05-01', 20000, 1000, 80000],
      ['2026-06-01', null, 1000, 80000],
      ['2026-07-01', null, 1000, 80000],
    ])
    expect(plan.rows[0]).toMatchObject({ remark: 'Paid 1 Apr 2026 · HV-OR-1', tone: 'ledger', outstanding: 0 })
    expect(plan.rows[1]).toMatchObject({ remark: 'Paid 1 May 2026 · HV-OR-2 · principal RM 20,000.00', tone: 'ledger' })
    expect(plan.rows[2]).toMatchObject({ remark: 'Part paid RM 800.00 · short RM 200.00', tone: 'alert', outstanding: 200 })
    expect(plan.rows[3]).toMatchObject({ remark: 'Overdue 9 days', tone: 'danger', outstanding: 1000 })
    expect(plan).toMatchObject({ paidCount: 2, outstandingDue: 1200, principalOwed: 80000, months: null })
  })

  // BI#7 (2026-10-24): 60,000 from 5 Apr 2025 at 0.5% × 60 (first due May), 1,000 + 300 paid every month from
  // the day the money came; turned no-fixed-term at 0.833% from Jan 2026 (51,000 owed then → 424.83).
  const BI7: PositionTerms = {
    principal: 60000,
    startYM: '2025-04',
    firstDueYM: '2025-05',
    current: { rate: 0.00833, months: null, compounding: false, effectiveFrom: '2026-01' },
    history: [{ validFrom: '2025-05', validTo: '2025-12', rate: 0.005, months: 60, compounding: false }],
  }
  const BI7_PAID = ['2025-04-05', '2025-05-05', '2025-06-05', '2025-07-05', '2025-08-05', '2025-09-05', '2025-10-05', '2025-11-05', '2025-12-05', '2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05', '2026-05-05', '2026-06-08', '2026-07-09', '2026-08-10', '2026-09-08', '2026-10-15']
  const bi7 = () =>
    buildRepaymentPlan({
      terms: BI7,
      payments: BI7_PAID.flatMap((d) => [pay(d, 'principal', 1000), pay(d, 'interest', 300)]),
      isPrincipal,
      today: '2026-10-24',
      dueDay: 5,
      status: 'active',
    })

  it('asks a fixed month’s principal still, once the deal turned no-fixed-term later — May–Dec 2025 read 1,300', () => {
    const plan = bi7()
    expect(plan.kind).toBe('open')
    expect(plan.rows.slice(0, 8).map((r) => [r.due, r.installment, r.principal, r.interest, r.outstanding])).toEqual(
      ['05', '06', '07', '08', '09', '10', '11', '12'].map((m) => [`2025-${m}-05`, 1300, 1000, 300, 0]),
    )
    expect(plan.rows[0].remark).toBe('Paid 5 Apr 2025')
    expect(plan.rows[7].remark).toBe('Paid 5 Nov 2025')
    // From January no principal falls due: the interest alone, the principal as it came in.
    expect(plan.rows[8]).toMatchObject({ due: '2026-01-05', installment: 424.83, principal: 1000, interest: 424.83, outstanding: 0, remark: 'Paid 5 Jan 2026 · principal RM 1,000.00' })
    expect(plan.rows[15]).toMatchObject({ due: '2026-08-05', installment: 424.83, outstanding: 98.64, remark: 'Part paid RM 326.19 · short RM 98.64 · principal RM 1,000.00', tone: 'alert' })
    expect(plan.rows[17]).toMatchObject({ due: '2026-10-05', installment: 424.83, outstanding: 424.83, remark: 'Overdue 19 days · principal RM 1,000.00', tone: 'danger' })
    expect(plan).toMatchObject({ firstInstallment: 1300, paidCount: 15, outstandingDue: 948.3 })
  })

  it('takes principal repaid before the first month off the balance — BI#7 owes 41,000, not 42,000', () => {
    const plan = bi7()
    expect(plan.rows[0].balance).toBe(58000) // 5 Apr and 5 May 2025 are in
    expect(plan.rows[7].balance).toBe(51000) // the base January re-bases on
    expect(plan.rows[17].balance).toBe(41000)
    expect(plan.principalOwed).toBe(41000)
    // No fixed term: the month after the last, its interest on the base it keeps, no principal asked.
    const last = plan.rows[plan.rows.length - 1]
    expect(plan.next).toMatchObject({ principal: 0, interest: last.interest, amount: last.interest })
    expect(plan.next!.due > last.due).toBe(true)

    const open = buildRepaymentPlan({
      terms: { principal: 100000, startYM: '2026-03', firstDueYM: '2026-04', current: { rate: 0.01, months: null, compounding: false, effectiveFrom: null }, history: [] },
      payments: [pay('2026-03-20', 'principal', 10000), pay('2026-04-01', 'interest', 1000)],
      isPrincipal,
      today: '2026-04-10',
      dueDay: 1,
      status: 'active',
    })
    expect(open.rows.map((r) => [r.due, r.installment, r.principal, r.balance, r.remark])).toEqual([['2026-04-01', 1000, null, 90000, 'Paid 1 Apr 2026']])
  })

  it('asks no principal of a fixed month past that schedule’s end, and an unpaid fixed month owes both', () => {
    const plan = buildRepaymentPlan({
      terms: {
        principal: 3000,
        startYM: '2026-01',
        firstDueYM: '2026-02',
        current: { rate: 0.01, months: null, compounding: false, effectiveFrom: '2026-06' },
        // 3 instalments Feb–Apr, the change filed from June: May sits in the old segment past its schedule.
        history: [{ validFrom: '2026-02', validTo: '2026-05', rate: 0.01, months: 3, compounding: false }],
      },
      payments: [pay('2026-02-01', 'principal', 1000), pay('2026-02-01', 'interest', 30), pay('2026-03-01', 'principal', 1000), pay('2026-03-01', 'interest', 30)],
      isPrincipal,
      today: '2026-06-10',
      dueDay: 1,
      status: 'active',
    })
    expect(plan.rows.map((r) => [r.due, r.installment, r.principal, r.outstanding, r.tone])).toEqual([
      ['2026-02-01', 1030, 1000, 0, 'ledger'],
      ['2026-03-01', 1030, 1000, 0, 'ledger'],
      ['2026-04-01', 1030, 1000, 1030, 'danger'], // nothing came in April: its principal and its interest are owed
      ['2026-05-01', 30, null, 30, 'danger'],
      ['2026-06-01', 10, null, 10, 'danger'], // 1,000 still owed at June × 1%
    ])
  })

  // A one-off 利滚利 deal (LO#12–15, LO#26: a fixed month, 一次还清) rolls a month's unpaid interest into the balance.
  it('compounds an unpaid month into the balance', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 10000, startYM: '2026-01', firstDueYM: '2026-02', current: { rate: 0.04, months: 1, compounding: true, effectiveFrom: null }, history: [] },
      payments: [pay('2026-02-20', 'interest', 400, 'HV-PV-9')],
      isPrincipal,
      today: '2026-04-15',
      dueDay: 20,
      status: 'active',
    })
    expect(plan.kind).toBe('open')
    // One instalment: its day (20 Feb) asks the 10,000 too — paid its interest only, the principal is overdue
    // (2026-12-09 — "本金到期没还也要算进overdue").
    expect(plan.rows.map((r) => [r.due, r.interest, r.balance, r.outstanding])).toEqual([
      ['2026-02-20', 400, 10000, 10000],
      ['2026-03-20', 400, 10400, 400],
      ['2026-04-20', 416, 10816, 416],
    ])
    expect(plan.rows[0]).toMatchObject({ remark: 'Paid 20 Feb 2026 · HV-PV-9 · principal 10,000.00 due · Overdue 54 days', tone: 'danger', paid: 400, toBalance: 0, installment: 10400 })
    // March's 400 rolled into the balance — and is still overdue (2026-12-09 — "overdue now不是包括全部了吗？").
    expect(plan.rows[1]).toMatchObject({ remark: 'Unpaid · 400.00 to balance · Overdue 26 days', tone: 'danger', paid: 0, toBalance: 400 })
    expect(plan.rows[2]).toMatchObject({ remark: '', tone: '' })
    // April's 416 is not past its day (20 Apr): owed, not overdue.
    expect(plan).toMatchObject({
      overdue: 10400,
      overdueSince: '2026-02-20',
      compound: { breaks: [], owedNow: 10816, paidToDate: 400, addedToBalance: 400, addedFrom: '2026-03', addedTo: '2026-03', interestFirst: false },
    })
  })

  // 2026-10-26 — the user (A): a 利滚利 deal with no fixed term paid month by month ("没有固定期数、每个月在还") is overdue
  // on all the interest it has not paid, the oldest first; nothing is rolled into the balance.
  it('sets a no-fixed-term deal’s money on the oldest interest first — a month not paid is overdue, not rolled in', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 10000, startYM: '2026-01', firstDueYM: '2026-02', current: { rate: 0.04, months: null, compounding: true, effectiveFrom: null }, history: [] },
      payments: [pay('2026-02-20', 'interest', 400, 'HV-PV-9')],
      isPrincipal,
      today: '2026-04-15',
      dueDay: 20,
      status: 'active',
    })
    // The balance rolls as before — 4% on what is owed, the unpaid interest in it; only what is overdue changes.
    expect(plan.rows.map((r) => [r.due, r.interest, r.paid, r.toBalance, r.balance, r.outstanding, r.tone, r.remark])).toEqual([
      ['2026-02-20', 400, 400, 0, 10000, 0, 'ledger', 'Paid 20 Feb 2026 · HV-PV-9'],
      ['2026-03-20', 400, 0, 0, 10400, 400, 'danger', 'Overdue 26 days'],
      ['2026-04-20', 416, 0, 0, 10816, 416, '', ''],
    ])
    expect(plan).toMatchObject({ overdue: 400, overdueSince: '2026-03-20', overdueDays: 26, principalPaid: 0, interestPaid: 400, principalOwed: 10000 })
    expect(plan.compound).toMatchObject({ interestFirst: true, owedNow: 10816, addedToBalance: 0, addedFrom: null })
    // The repayment calendar reads the day a row was cleared (paidOn, 2026-11-02) — the oldest-first rows carry it too.
    expect(plan.rows.map((r) => r.paidOn ?? null)).toEqual(['2026-02-20', null, null])
  })

  it('repays the principal with what is over every month’s interest so far', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 10000, startYM: '2026-01', firstDueYM: '2026-02', current: { rate: 0.04, months: null, compounding: true, effectiveFrom: null }, history: [] },
      payments: [pay('2026-02-20', 'interest', 400), pay('2026-03-25', 'principal', 1000, 'HV-OR-3')],
      isPrincipal,
      today: '2026-04-15',
      dueDay: 20,
      status: 'active',
    })
    // March's 1,000: its 400 interest, and 600 off the principal — April's 4% is on 9,400.
    expect(plan.rows.map((r) => [r.due, r.interest, r.principal, r.paid, r.balance, r.outstanding, r.remark])).toEqual([
      ['2026-02-20', 400, null, 400, 10000, 0, 'Paid 20 Feb 2026'],
      ['2026-03-20', 400, 600, 400, 9400, 0, 'Paid 25 Mar 2026 · HV-OR-3 · principal RM 600.00'],
      ['2026-04-20', 376, null, 0, 9776, 376, ''],
    ])
    expect(plan).toMatchObject({ overdue: 0, principalPaid: 600, interestPaid: 800, principalOwed: 9400 })
  })

  // LO#7 (2026-10-24): 60,000 from 5 Apr 2025 at 0.5% flat × 60 (1,000 + 300), then 4% compounding with no fixed term
  // from January 2026; 1,300 a month came in to September. The schedule read every month as compounding — 2025's
  // interest 300, 295, 289.98… and January's roll from 50,817.88 — where the Company Statement rolls from the 51,000
  // still owed in January (compoundRoll). Now the two agree. 2026-10-26 (the user's A): paid month by month with no
  // fixed term, its money goes on the oldest interest first — January–May paid, June in part, July–October overdue.
  it('keeps a deal’s flat months flat and rolls from the month it turned compounding, on the principal owed then', () => {
    const DATES = ['2025-04-05', '2025-05-05', '2025-06-05', '2025-07-05', '2025-08-05', '2025-09-05', '2025-10-05', '2025-11-05', '2025-12-05', '2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05', '2026-05-05', '2026-06-08', '2026-07-14', '2026-08-11', '2026-09-19']
    const plan = buildRepaymentPlan({
      terms: {
        principal: 60000,
        startYM: '2025-04',
        firstDueYM: '2025-04',
        current: { rate: 0.04, months: null, compounding: true, effectiveFrom: '2026-01' },
        history: [{ validFrom: '2025-04', validTo: '2025-12', rate: 0.005, months: 60, compounding: false }],
      },
      payments: DATES.flatMap((d) => [pay(d, 'principal', 1000), pay(d, 'interest', 300)]),
      isPrincipal,
      today: '2026-10-24',
      dueDay: 5,
      status: 'active',
    })
    expect(plan.rows).toHaveLength(19)
    // Apr–Dec 2025: as their flat terms asked, 1,000 + 300 paid each, the principal owed after each.
    expect(plan.rows.slice(0, 9).map((r) => [r.installment, r.principal, r.interest, r.paid, r.balance, r.outstanding, r.tone])).toEqual(
      [59000, 58000, 57000, 56000, 55000, 54000, 53000, 52000, 51000].map((b) => [1300, 1000, 300, 1300, b, 0, 'ledger']),
    )
    expect(plan.rows[0].remark).toBe('Paid 5 Apr 2025')
    // January on: 4% on the rolled balance from the 51,000 owed. The 11,700 that came in pays January–May's interest
    // and 1,191.92 of June's, the day the money first reached each — none of it the principal (each month asks more
    // than 1,300). The rest is overdue.
    expect(plan.rows.slice(9).map((r) => [r.due, r.installment, r.paid, r.toBalance, r.balance, r.outstanding, r.remark])).toEqual([
      ['2026-01-05', 2040, 2040, 0, 51740, 0, 'Paid 5 Feb 2026'],
      ['2026-02-05', 2069.6, 2069.6, 0, 52509.6, 0, 'Paid 5 Apr 2026'],
      ['2026-03-05', 2100.38, 2100.38, 0, 53309.98, 0, 'Paid 5 May 2026'],
      ['2026-04-05', 2132.4, 2132.4, 0, 54142.38, 0, 'Paid 14 Jul 2026'],
      ['2026-05-05', 2165.7, 2165.7, 0, 55008.08, 0, 'Paid 19 Sep 2026'],
      ['2026-06-05', 2200.32, 1191.92, 0, 55908.4, 1008.4, 'Part paid 1,191.92 · short 1,008.40 · 141 days'],
      ['2026-07-05', 2236.34, 0, 0, 56844.74, 2236.34, 'Overdue 111 days'],
      ['2026-08-05', 2273.79, 0, 0, 57818.53, 2273.79, 'Overdue 80 days'],
      ['2026-09-05', 2312.74, 0, 0, 58831.27, 2312.74, 'Overdue 49 days'],
      ['2026-10-05', 2353.25, 0, 0, 61184.52, 2353.25, 'Overdue 19 days'],
    ])
    expect(plan.rows.slice(14).every((r) => r.late && r.tone === 'danger')).toBe(true)
    expect(plan).toMatchObject({ overdue: 10184.52, overdueSince: '2026-06-05', overdueDays: 141 })
    // Paid as it was set: 2025's principal 9,000 + interest 2,700, then 11,700 all interest — 51,000 still owed.
    expect(plan).toMatchObject({ principalPaid: 9000, interestPaid: 14400, principalOwed: 51000 })
    expect(plan.compound).toEqual({
      breaks: [
        { no: 1, head: 'Apr 2025 – Dec 2025', rest: '0.500% /mo flat · RM 1,000.00 + 300.00 a month' },
        {
          no: 10,
          head: 'From Jan 2026',
          rest: '4.000% /mo compounding · no fixed term · rolls from RM 51,000.00 owed · payments set against the oldest interest first',
        },
      ],
      owedNow: 61184.52,
      paidToDate: 23400,
      addedToBalance: 0,
      addedFrom: null,
      addedTo: null,
      interestFirst: true,
    })
    // The table's total adds up: what was due = what was paid + what is overdue.
    const due = Math.round(plan.rows.reduce((s, r) => s + r.installment, 0) * 100) / 100
    const paid = Math.round(plan.rows.reduce((s, r) => s + (r.paid ?? 0), 0) * 100) / 100
    expect([due, paid, Math.round((paid + plan.overdue) * 100) / 100]).toEqual([33584.52, 23400, 33584.52])
    // The next installment: November's 4% on the whole balance owed after October.
    expect(plan.next).toEqual({ due: '2026-11-05', amount: 2447.38, principal: 0, interest: 2447.38 })
  })

  it('says what is overdue on a no-fixed-term plan’s head, and on a fixed plan’s nothing changes', () => {
    const open = buildRepaymentPlan({
      terms: { principal: 100000, startYM: '2026-03', firstDueYM: '2026-04', current: { rate: 0.01, months: null, compounding: false, effectiveFrom: null }, history: [] },
      payments: [pay('2026-04-10', 'interest', 1000)],
      isPrincipal,
      today: '2026-06-15',
      dueDay: 10,
      status: 'active',
    })
    expect([open.overdue, open.overdueSince, open.overdueDays, open.compound]).toEqual([2000, '2026-05-10', 36, null])
  })
})

// Cases from the live book (2026-10-09), cut down.
describe('the live book’s rounding', () => {
  it('takes a stored rate’s rounding in its stride — a few sen short each month is still paid', () => {
    // 300,000 at 0.5556% — interest by the terms 1,666.80, paid 1,666.67 a month.
    const terms: PositionTerms = { principal: 300000, startYM: '2025-01', firstDueYM: '2025-01', current: { rate: 0.005556, months: 36, compounding: false, effectiveFrom: null }, history: [] }
    const payments: PlanPayment[] = []
    for (let k = 0; k < 13; k++) {
      const d = `${k < 12 ? '2025' : '2026'}-${String((k % 12) + 1).padStart(2, '0')}-01`
      payments.push(pay(d, 'principal', k === 12 ? 8333.37 : 8333.33), pay(d, 'interest', 1666.67))
    }
    payments.push(pay('2026-08-05', 'principal', 183333.34, 'HV-PV-202608-0251'), pay('2026-08-05', 'interest', 36666.66, 'HV-PV-202608-0251'))
    const plan = buildRepaymentPlan({ terms, payments, isPrincipal, today: '2026-10-09', dueDay: 1, status: 'active' })
    expect(plan.paidCount).toBe(35)
    expect(plan.rows[34]).toMatchObject({ outstanding: 0, tone: 'ledger', remark: 'Paid 5 Aug 2026 · HV-PV-202608-0251' })
    expect(plan.rows[35]).toMatchObject({ due: '2027-12-01', tone: '', remark: '' })
    expect(plan.rows.filter((r) => r.tone === 'alert')).toHaveLength(0)
  })

  it('leaves a few sen over on the next installment unremarked', () => {
    // 80,000 over 60 at 0.5%: twelve installments and RM 4.04 over.
    const terms: PositionTerms = { principal: 80000, startYM: '2025-05', firstDueYM: '2025-07', current: { rate: 0.005, months: 60, compounding: false, effectiveFrom: null }, history: [] }
    const plan = buildRepaymentPlan({
      terms,
      payments: [pay('2026-06-05', 'principal', 16004), pay('2026-06-05', 'interest', 4800)],
      isPrincipal,
      today: '2026-10-09',
      dueDay: 31,
      status: 'active',
    })
    expect(plan.paidCount).toBe(12)
    expect(plan.rows[12]).toMatchObject({ due: '2026-07-31', remark: 'Overdue 70 days', tone: 'danger' })
    expect(plan.rows[7].due).toBe('2026-02-28')
  })

  it('reads a month with no interest as no installment, only the principal that came in', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 52500, startYM: '2026-03', firstDueYM: '2026-04', current: { rate: 0, months: null, compounding: false, effectiveFrom: null }, history: [] },
      payments: [pay('2026-05-10', 'principal', 10000, 'HV-OR-7')],
      isPrincipal,
      today: '2026-06-09',
      dueDay: 26,
      status: 'active',
    })
    expect(plan.rows.map((r) => [r.due, r.principal, r.outstanding, r.remark, r.tone])).toEqual([
      ['2026-04-26', null, 0, '', ''],
      ['2026-05-26', 10000, 0, 'Principal RM 10,000.00 repaid', ''],
      ['2026-06-26', null, 0, '', ''],
    ])
    expect(plan.paidCount).toBe(0)
  })

  it('stops a repaid compounding deal at the month it was repaid', () => {
    const plan = buildRepaymentPlan({
      terms: { principal: 22873.5, startYM: '2025-12', firstDueYM: '2026-01', current: { rate: 0.02, months: null, compounding: true, effectiveFrom: null }, history: [] },
      payments: [pay('2026-08-20', 'principal', 22873.5, 'HV-PV-202608-0297'), pay('2026-08-20', 'interest', 3926.45, 'HV-PV-202608-0297')],
      isPrincipal,
      today: '2026-10-09',
      dueDay: 1,
      status: 'repaid',
    })
    expect(plan.rows).toHaveLength(8)
    expect(plan.rows[7]).toMatchObject({ ym: '2026-08', interest: 525.49, balance: 0, tone: 'ledger', remark: 'Paid 20 Aug 2026 · HV-PV-202608-0297', paid: 26799.95 })
    expect(plan.next).toBeNull()
    // Paid off in one sum (一次还清), not along the way: its months still rolled into the balance.
    expect(plan.rows[0]).toMatchObject({ interest: 457.47, balance: 23330.97, remark: 'Unpaid · 457.47 to balance' })
    expect(plan.compound!.interestFirst).toBe(false)
  })
})

// 2026-11-04 — compound on a deal WITH a fixed term, the user's rules (60,000 · 4% · 12 instalments): each
// instalment asks its principal (5,000) and the flat interest on the principal it started from (2,400), "无论换到怎样
// 都是用60000*4%"; whatever falls due and is left unpaid compounds at the deal's rate the next month ("叠加利息");
// past the last instalment, the rate runs on everything still owed. Minimum pay (both switches ticked): a month
// whose flat interest is paid is not late, but its principal still shows owed and still compounds. A payment
// counts as the type it was recorded as.
describe('a fixed-term plan that compounds', () => {
  const terms = (): PositionTerms => ({
    principal: 60000,
    startYM: '2026-01',
    firstDueYM: '2026-02',
    current: { rate: 0.04, months: 12, compounding: true, effectiveFrom: null },
    history: [],
  })
  const interestOnly = [pay('2026-02-05', 'interest', 2400), pay('2026-03-05', 'interest', 2400), pay('2026-04-05', 'interest', 1000)]

  it('asks every instalment its principal and the flat interest, and compounds what was left unpaid', () => {
    const plan = buildRepaymentPlan({ terms: terms(), payments: interestOnly, isPrincipal, today: '2026-07-20', dueDay: 5, status: 'active' })
    expect(plan.rows).toHaveLength(12)
    expect(plan.months).toBe(12)
    expect(plan.rows.map((r) => r.principal)).toEqual(Array(12).fill(5000))
    // Feb: nothing owed before it. Mar: 4% on Feb's 5,000. Apr: 4% on 10,000 (Mar's 200 paid by its 2,400 first).
    expect(plan.rows.slice(0, 6).map((r) => r.interest)).toEqual([2400, 2600, 2800, 3080, 3403.2, 3739.33])
    // Owed today: the principal (none of it repaid) and the interest still unpaid.
    expect(plan.compound!.owedNow).toBe(72222.53)
    expect(plan.rows[11]).toMatchObject({ ym: '2027-01', installment: 7400, tone: '' })
    // Without minimum pay every month short of its instalment is late.
    expect(plan.rows[0].late).toBe(true)
    expect(plan.overdue).toBe(r2(5000 + 5000 + 5000 + 5000 + 5000 + 5000 + 2400 * 6 + 200 + 400 + 680 + 1003.2 + 1339.33 - 5800))
  })

  it('a principal repayment does not lower the flat interest', () => {
    const plan = buildRepaymentPlan({
      terms: terms(),
      payments: [pay('2026-02-05', 'principal', 5000), pay('2026-02-05', 'interest', 2400), pay('2026-03-05', 'principal', 5000), pay('2026-03-05', 'interest', 2400)],
      isPrincipal, today: '2026-03-20', dueDay: 5, status: 'active',
    })
    expect(plan.rows.slice(0, 3).map((r) => r.interest)).toEqual([2400, 2400, 2400])
    expect(plan.rows.slice(0, 2).map((r) => r.remark)).toEqual(['Paid 5 Feb 2026', 'Paid 5 Mar 2026'])
    expect(plan.overdue).toBe(0)
    expect(plan.compound!.owedNow).toBe(50000)
  })

  it('with minimum pay, a month whose interest is paid is still late by what is unpaid of its instalment', () => {
    const plan = buildRepaymentPlan({ terms: terms(), payments: interestOnly, isPrincipal, today: '2026-04-20', dueDay: 5, status: 'active', minPayFromYM: '2026-02' })
    // The principal left unpaid still compounds.
    expect(plan.rows.slice(0, 3).map((r) => r.interest)).toEqual([2400, 2600, 2800])
    // 2026-12-02 — the user ("要，算进去"): a month whose interest came in is late by what is unpaid of it; the 5,800
    // in clears the oldest instalment first (7,400 asked, 1,600 short), then nothing reaches March's or April's.
    expect(plan.rows[0]).toMatchObject({ outstanding: 1600, tone: 'danger', remark: 'Interest paid · short 1,600.00 · 74 days' })
    expect(plan.rows[0].late).toBe(true)
    expect(plan.rows[1]).toMatchObject({ outstanding: 7600, remark: 'Interest paid · short 7,600.00 · 46 days' })
    // April's 1,000 is short of the 2,400: late, by all of the instalment still unpaid.
    expect(plan.rows[2]).toMatchObject({ outstanding: 7800, remark: 'Overdue 15 days' })
    // Everything due and unpaid: 15,000 principal and the 2,000 of interest not paid.
    expect(plan.overdue).toBe(17000)
    expect(plan.compound!.owedNow).toBe(plan.overdue + 45000)
  })

  // 2026-12-02 — the user (LO#13, 9,000 · 4% · 60 · minimum pay, nothing paid): overdue is every instalment past its
  // day, principal, interest and the compounding on it — "overdue 包括compound interest的，而不是单单due的".
  it('with minimum pay and nothing paid, overdue is every past instalment in full', () => {
    const lo13: PositionTerms = { principal: 9000, startYM: '2026-02', firstDueYM: '2026-03', current: { rate: 0.04, months: 60, compounding: true, effectiveFrom: null }, history: [] }
    const plan = buildRepaymentPlan({ terms: lo13, payments: [], isPrincipal, today: '2026-12-02', dueDay: 26, status: 'active', minPayFromYM: '2026-03' })
    expect(plan.rows.slice(0, 2).map((r) => r.installment)).toEqual([510, 530.4])
    expect(plan.overdue).toBe(5397.23)
    expect(plan.rows[8]).toMatchObject({ ym: '2026-11', outstanding: 697.97 })
    // December's has not fallen due: not late, and nothing compounds on it yet.
    expect(plan.rows[9]).toMatchObject({ ym: '2026-12', installment: 510 })
    expect(plan.rows[9].late).toBeUndefined()
    expect(plan.compound!.owedNow).toBe(13047.23)
  })

  // The user: "就让他先clear 之前的installment" — money paid after a day clears the oldest instalment still unpaid, and
  // that row says so, not the next one whose day it came before.
  it('a late payment clears the oldest instalment still unpaid', () => {
    const plan = buildRepaymentPlan({
      terms: terms(),
      payments: [pay('2026-02-05', 'principal', 5000), pay('2026-02-05', 'interest', 2400), pay('2026-03-08', 'principal', 5000), pay('2026-03-08', 'interest', 2400)],
      isPrincipal, today: '2026-03-20', dueDay: 5, status: 'active',
    })
    expect(plan.rows[1]).toMatchObject({ paid: 7400, outstanding: 0, remark: 'Paid 8 Mar 2026' })
    expect(plan.rows[2]).toMatchObject({ paid: 0, outstanding: 7400 })
    expect(plan.overdue).toBe(0)
  })

  it('past the last instalment, interest runs on everything still owed', () => {
    const one: PositionTerms = { principal: 35000, startYM: '2026-01', firstDueYM: '2026-02', current: { rate: 0.02, months: 1, compounding: true, effectiveFrom: null }, history: [] }
    const plan = buildRepaymentPlan({ terms: one, payments: [], isPrincipal, today: '2026-04-20', dueDay: 2, status: 'active' })
    expect(plan.rows.map((r) => [r.ym, r.interest])).toEqual([['2026-02', 700], ['2026-03', 714], ['2026-04', 728.28]])
    expect(plan.compound!.owedNow).toBe(37142.28)
  })
})
const r2 = (n: number) => Math.round(n * 100) / 100

// 2026-12-09 — the user: "overdue now不是包括全部了吗？就是目前为此到期还没还的钱" (2990's 40,000 · 4% 利滚利挂账, first due 9 Nov).
describe('a 利滚利 month rolled into the balance is still overdue', () => {
  const run = (today: string, payments: PlanPayment[] = []) =>
    buildRepaymentPlan({
      terms: { principal: 40000, startYM: '2026-10', firstDueYM: '2026-11', current: { rate: 0.04, months: null, compounding: true, effectiveFrom: null }, history: [] },
      payments,
      isPrincipal,
      today,
      dueDay: 9,
      status: 'active',
    })

  it('counts every month past its day and unpaid in Overdue now, rolled in or not', () => {
    expect(run('2026-12-09')).toMatchObject({ overdue: 1600, overdueSince: '2026-11-09', overdueDays: 30, compound: { owedNow: 43264 } })
    expect(run('2026-12-09').rows[0]).toMatchObject({ toBalance: 1600, outstanding: 1600, remark: 'Unpaid · 1,600.00 to balance · Overdue 30 days' })
    expect(run('2026-12-10').overdue).toBe(3264)
  })

  it('money over the month’s own interest clears the rolled months, oldest first', () => {
    const p = run('2026-12-20', [pay('2026-12-15', 'interest', 2664, 'HV-PV-1')])
    expect(p.rows.map((r) => r.outstanding)).toEqual([600, 0])
    expect(p.overdue).toBe(600)
  })
})

// 2026-12-09 — the user: "本金到期没还也要算进overdue" (2990's 40,000 · 4% 利滚利, one instalment, 9 Nov 2026).
describe('a 利滚利 one-off asks its principal on its day', () => {
  const run = (today: string, payments: PlanPayment[] = [], months: number | null = 1) =>
    buildRepaymentPlan({
      terms: { principal: 40000, startYM: '2026-10', firstDueYM: '2026-11', current: { rate: 0.04, months, compounding: true, effectiveFrom: null }, history: [] },
      payments,
      isPrincipal,
      today,
      dueDay: 9,
      status: 'active',
    })

  it('before its day: the principal and the interest are the next instalment, owed, not overdue', () => {
    const p = run('2026-11-01')
    expect(p.rows[0]).toMatchObject({ due: '2026-11-09', installment: 41600, principal: 40000, outstanding: 41600 })
    expect(p.overdue).toBe(0)
    expect(p.next).toMatchObject({ due: '2026-11-09', amount: 41600, principal: 40000, interest: 1600 })
  })

  it('past its day unpaid: the principal is overdue with the interest, and still compounds', () => {
    const p = run('2026-12-09')
    expect(p.rows[0]).toMatchObject({
      installment: 41600,
      toBalance: 1600,
      outstanding: 41600,
      tone: 'danger',
      remark: 'Unpaid · 1,600.00 to balance · principal 40,000.00 due · Overdue 30 days',
    })
    expect(p).toMatchObject({ overdue: 41600, overdueSince: '2026-11-09', compound: { owedNow: 43264 } })
    expect(run('2026-12-10').overdue).toBe(43264)
  })

  it('money over a month’s interest clears the rolled interest first, then the principal', () => {
    const p = run('2026-12-20', [pay('2026-12-15', 'principal', 11664, 'HV-PV-2')])
    expect(p.rows.map((r) => r.outstanding)).toEqual([31600, 0])
    expect(p.overdue).toBe(31600)
  })

  it('paid off: nothing overdue', () => {
    const p = run('2026-12-20', [pay('2026-12-15', 'principal', 43264, 'HV-PV-3')])
    expect(p.overdue).toBe(0)
  })

  it('no fixed term asks no principal', () => {
    const p = run('2026-12-09', [], null)
    expect(p.rows[0]).toMatchObject({ installment: 1600, outstanding: 1600 })
    expect(p.overdue).toBe(1600)
  })
})
