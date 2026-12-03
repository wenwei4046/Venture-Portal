import { describe, expect, it } from 'vitest'
import { invoiceSummary, payrollBasisSummary, payrollBillingLines, statementMonths, statementsMonth, statementsSummary } from './billing-sheet'

// 2026-10-07 — Service Billing and the monthly Statements on the sheet (the
// user approved the Invoice / Statements sample, v6). The figures behind the
// summary cards and the folded "Payroll basis" line, worked out here so the
// pages only draw them.

const inv = (id: string, status: string, total: number, mode = 'venture_attribution') => ({ id, status, total_amount: total, billing_mode: mode })

describe('invoiceSummary', () => {
  const invoices = [
    inv('a', 'issued', 11316.05, 'director_attribution'),
    inv('b', 'issued', 25768.1, 'director_attribution'),
    inv('c', 'paid', 2850, 'marketing_project'),
    inv('d', 'paid_via_netting', 860.4),
    inv('e', 'voided', 2166.62),
    inv('f', 'draft', 500),
  ]

  it('counts what was invoiced without the voided, what is still out, and what came in', () => {
    const s = invoiceSummary(invoices)
    expect(s).toEqual({
      invoiced: 41294.55,
      invoicedCount: 5,
      voidedCount: 1,
      draftCount: 1,
      outstanding: 37084.15,
      issuedCount: 2,
      partPaidCount: 0,
      received: 3710.4,
      paidCount: 2,
    })
  })

  it('a part-payment on an issued invoice counts as received and leaves the balance outstanding', () => {
    const s = invoiceSummary(invoices, { a: 1316.05 }, { b: 768.1 })
    expect(s.outstanding).toBe(35000) // 11,316.05 − 1,316.05 + 25,768.10 − 768.10
    expect(s.received).toBe(5026.45) // 3,710.40 + 1,316.05
    expect(s.partPaidCount).toBe(1)
  })

  it('is empty-safe', () => {
    expect(invoiceSummary([])).toMatchObject({ invoiced: 0, invoicedCount: 0, outstanding: 0, received: 0 })
  })
})

describe('payrollBillingLines', () => {
  // September 2026: HR, Finance, Director Office and IT are billed through the
  // consolidated payroll invoices (one per subsidiary, lines by segment);
  // Director through director_attribution; Marketing through its projects.
  const invoices = [
    inv('c1', 'issued', 8641.63, 'payroll_consolidated'),
    inv('c2', 'paid', 10666.79, 'payroll_consolidated'),
    inv('d1', 'issued', 9642.13, 'director_attribution'),
    inv('d2', 'issued', 15817.92, 'director_attribution'),
    inv('m1', 'paid', 2850, 'marketing_project'),
    inv('h0', 'voided', 1500, 'hr_attribution'), // voided: not billed
    inv('v1', 'issued', 742.32), // office rental: not payroll
  ]
  const lines = [
    { invoice_id: 'c1', amount: 1352.45, segment: 'hr' },
    { invoice_id: 'c1', amount: 2128.67, segment: 'finance' },
    { invoice_id: 'c1', amount: 2174.63, segment: 'director_office' },
    { invoice_id: 'c1', amount: 2985.88, segment: 'it' },
    { invoice_id: 'c2', amount: 1352.45, segment: 'hr' },
    { invoice_id: 'c2', amount: 4153.83, segment: 'finance' },
    { invoice_id: 'c2', amount: 2174.63, segment: 'director_office' },
    { invoice_id: 'c2', amount: 2985.88, segment: 'it' },
    { invoice_id: 'v1', amount: 742.32, segment: null },
  ]
  const fromPayroll = { hr: 5797.05, finance: 26636.73, director_office: 7415.8, it: 5971.75, revenue: 0, director: 76996.25, marketing: 59697.96 }

  it('pairs each department’s payroll cost with what its invoices bill, counting the consolidated lines by segment', () => {
    const rows = payrollBillingLines({ fromPayroll, invoices, lines })
    expect(rows).toEqual([
      { key: 'hr', label: 'HR', required: 5797.05, billed: 2704.9, invoices: 2 },
      { key: 'finance', label: 'Finance', required: 26636.73, billed: 6282.5, invoices: 2 },
      { key: 'director_office', label: 'Director Office', required: 7415.8, billed: 4349.26, invoices: 2 },
      { key: 'it', label: 'IT', required: 5971.75, billed: 5971.76, invoices: 2 },
      { key: 'director', label: 'Director', required: 76996.25, billed: 25460.05, invoices: 2 },
      { key: 'marketing', label: 'Marketing', required: 59697.96, billed: 2850, invoices: 1 },
    ])
  })

  // Payroll moved between departments (2026-11-03, method B): Vivian's RM 3,000 of Director Office's cost goes to HR on
  // an internal invoice. Director Office's lines on it are billed; HR must now bill that 3,000 too.
  it('the payroll basis reads Director Office fully billed and HR’s required including 3,000', () => {
    const rows = payrollBillingLines({
      fromPayroll: { hr: 5000, director_office: 6000 },
      movedIn: { hr: 3000 },
      invoices: [inv('c1', 'issued', 4500, 'payroll_consolidated'), inv('dpm', 'issued', 3000, 'payroll_consolidated')],
      lines: [
        { invoice_id: 'c1', amount: 3000, segment: 'director_office' },
        { invoice_id: 'c1', amount: 1500, segment: 'hr' },
        { invoice_id: 'dpm', amount: 3000, segment: 'director_office' },
      ],
    })
    expect(rows).toEqual([
      { key: 'hr', label: 'HR', required: 8000, billed: 1500, invoices: 1 },
      { key: 'director_office', label: 'Director Office', required: 6000, billed: 6000, invoices: 2 },
    ])
  })

  it('leaves out a department with nothing from payroll and nothing billed', () => {
    const rows = payrollBillingLines({ fromPayroll: { ...fromPayroll, it: 0 }, invoices: invoices.filter((i) => i.billing_mode !== 'payroll_consolidated'), lines: [] })
    expect(rows.map((r) => r.key)).toEqual(['hr', 'finance', 'director_office', 'director', 'marketing'])
  })

  // 2026-12-03: a department provisioned later (Lead Department, and any after it) has a line of its own.
  it('lists the provisioned departments after the fixed ones, by their segment and billing mode', () => {
    const rows = payrollBillingLines({
      fromPayroll: { hr: 100, lead_department: 4252.15 },
      extra: [
        { key: 'it', label: 'IT', mode: 'it_attribution' }, // already a fixed one
        { key: 'lead_department', label: 'Lead Department', mode: 'lead_department_attribution' },
        { key: 'sales_department', label: 'Sales Department', mode: 'sales_department_attribution' }, // nothing yet
      ],
      invoices: [inv('c1', 'issued', 2226.08, 'payroll_consolidated'), inv('a1', 'issued', 500, 'lead_department_attribution')],
      lines: [
        { invoice_id: 'c1', amount: 100, segment: 'hr' },
        { invoice_id: 'c1', amount: 2126.08, segment: 'lead_department' },
      ],
    })
    expect(rows).toEqual([
      { key: 'hr', label: 'HR', required: 100, billed: 100, invoices: 1 },
      { key: 'lead_department', label: 'Lead Department', required: 4252.15, billed: 2626.08, invoices: 2 },
    ])
  })

  it('sums the line in words, whole ringgit, a tick where it matches', () => {
    expect(payrollBasisSummary([
      { key: 'hr', label: 'HR', required: 5797.05, billed: 4057.35, invoices: 3 },
      { key: 'director', label: 'Director', required: 76996.25, billed: 76996.25, invoices: 5 },
      { key: 'it', label: 'IT', required: 5971.75, billed: 5971.76, invoices: 2 },
    ])).toBe('HR 4,057 / 5,797 · Director 76,996 ✓ · IT 5,972 ✓')
    expect(payrollBasisSummary([])).toBe('')
  })
})

// 2026-10-14 — the Statements page shows one month at a time (user: 在上面能够
// 选择月份。我不要它把全部月份的 statement 都挤在一个 tab).
describe('statementsSummary', () => {
  const statements = [
    { period_month: '2026-09-01', status: 'draft', total_invoice: 22507.9, total_contra: 600, net_amount: 21907.9 },
    { period_month: '2026-09-01', status: 'draft', total_invoice: 0, total_contra: 4400, net_amount: -4400 },
    { period_month: '2026-05-01', status: 'issued', total_invoice: 31225.39, total_contra: 0, net_amount: 31225.39 },
    { period_month: '2026-05-01', status: 'paid', total_invoice: 100, total_contra: 0, net_amount: 100 },
  ]
  it('totals the month on show, and counts every month’s statements by status', () => {
    expect(statementsSummary(statements, '2026-09')).toEqual({
      count: 2,
      invoice: 22507.9,
      contra: 5000,
      net: 17507.9,
      draft: 2,
      draftMonths: 1,
      issued: 1,
      paid: 1,
      total: 4,
    })
    expect(statementsSummary(statements, '2026-05')).toMatchObject({ count: 2, invoice: 31325.39, contra: 0, net: 31325.39, draft: 2, total: 4 })
  })
  it('counts the months a draft is left in', () => {
    expect(statementsSummary([...statements, { ...statements[0], period_month: '2026-04-01' }], '2026-09')).toMatchObject({ draft: 3, draftMonths: 2 })
  })
  it('is empty-safe, and a month with none is all zeros', () => {
    expect(statementsSummary([], '2026-10')).toMatchObject({ count: 0, net: 0, draft: 0, draftMonths: 0, total: 0 })
    expect(statementsSummary(statements, '2026-08')).toMatchObject({ count: 0, invoice: 0, contra: 0, net: 0, total: 4 })
  })
})

describe('the month the Statements page shows', () => {
  const statements = [{ period_month: '2026-05-01' }, { period_month: '2026-09-01' }, { period_month: '2026-09-01' }]
  it('lists the months that have statements, newest first', () => {
    expect(statementMonths(statements)).toEqual(['2026-09', '2026-05'])
    expect(statementMonths([])).toEqual([])
  })
  it('is the month asked for, else the newest with statements, else the fallback', () => {
    const months = statementMonths(statements)
    expect(statementsMonth('2026-05', months, '2026-10')).toBe('2026-05')
    // A month with none is still the one asked for — the page says it has none.
    expect(statementsMonth('2026-08', months, '2026-10')).toBe('2026-08')
    expect(statementsMonth('2026-05-01', months, '2026-10')).toBe('2026-05')
    expect(statementsMonth(undefined, months, '2026-10')).toBe('2026-09')
    expect(statementsMonth(undefined, [], '2026-10')).toBe('2026-10')
  })
  it('takes no month that is not one', () => {
    const months = statementMonths(statements)
    for (const bad of ['2026-13', '2026-00', 'May', '26-05', '2026-5', '']) expect(statementsMonth(bad, months, '2026-10'), bad).toBe('2026-09')
  })
})
