import dayjs from 'dayjs'
import { officeDayStart, officeTime } from '@/lib/office-time'
import { foldPayrollPoolRows, isPayrollReference, lockPayrollBatches, poolRowVoucherNo, type PayrollVoucherLike } from '@/lib/payroll-vouchers'
import type { createClient } from '@/lib/supabase/server'

// What one department's own pool page reads: its balance, the month's in and out, its P&L and its history. The pages
// under Dept Pool and the AI connector's department_pool (lib/mcp/toolkit/finance.ts) say the same figures.

type Client = Awaited<ReturnType<typeof createClient>>

/** Balance from the view. */
export async function readPoolBalance(supabase: Client, deptId: string): Promise<number> {
  const { data: balanceRow } = await supabase
    .from('dept_pool_balances')
    .select('balance')
    .eq('department_id', deptId)
    .maybeSingle()
  return Number(balanceRow?.balance ?? 0)
}

/** What came into the pool and went out of it in `period`'s month (YYYY-MM-01). */
export async function readPoolMonth(supabase: Client, deptId: string, period: string) {
  let monthIn = 0
  let monthOut = 0
  const periodStart = dayjs(period).startOf('month').format('YYYY-MM-DD')
  const nextMonthStart = dayjs(period).add(1, 'month').startOf('month').format('YYYY-MM-DD')
  const { data: monthRows } = await supabase
    .from('dept_pools')
    .select('transaction_type, amount')
    .eq('department_id', deptId)
    // By the office's calendar: a bare date is UTC midnight to the database.
    .gte('created_at', officeDayStart(periodStart))
    .lt('created_at', officeDayStart(nextMonthStart))
  for (const r of monthRows ?? []) {
    if (r.transaction_type === 'np_in') monthIn += Number(r.amount)
    else if (r.transaction_type === 'expense_out' || r.transaction_type === 'inter_billing_out') {
      // 'inter_billing_out' (mig 255) is the paying-side mirror of an
      // inter-billing settlement — folded into Out alongside expense_out.
      monthOut += Number(r.amount)
    }
  }
  return { monthIn, monthOut }
}

/** Marketing's net profit of the month (calculate_dept_np returns a single-row set). */
export async function readDeptNp(supabase: Client, deptId: string, period: string) {
  const { data: npData } = await supabase.rpc('calculate_dept_np', {
    p_dept_id: deptId,
    p_period: period,
  })
  const npRow = ((npData ?? []) as unknown as Array<{
    out_revenue: number | string
    out_staff_cost: number | string
    out_expenses: number | string
    out_net_profit: number | string
  }>)[0]
  return {
    revenue: Number(npRow?.out_revenue ?? 0),
    staff_cost: Number(npRow?.out_staff_cost ?? 0),
    expenses: Number(npRow?.out_expenses ?? 0),
    net_profit: Number(npRow?.out_net_profit ?? 0),
  }
}

export type PoolHistoryFilter = 'all' | 'in' | 'out'

/** A movement's side: *_in adds to the balance, *_out subtracts. */
export const isPoolIn = (type: string): boolean => ['np_in', 'void_in', 'jv_in'].includes(type)

/**
 * The pool's latest 200 movements, newest first. `seesPayroll` false = the viewer may not see one person's pay, or reads
 * the Finance view (lib/roles.ts listsPayrollByPerson): the rows payroll vouchers wrote fold into one line per batch per day.
 */
export async function readPoolHistory(supabase: Client, { deptId, filter = 'all', seesPayroll }: { deptId: string; filter?: PoolHistoryFilter; seesPayroll: boolean }) {
  let query = supabase
    .from('dept_pools')
    .select('id, transaction_type, amount, description, created_at, period_month')
    .eq('department_id', deptId)
    .order('created_at', { ascending: false })
    .limit(200)

  // *_in adds to the balance, *_out subtracts (void_* = void reversals,
  // jv_* = manual-JV bank movements; both balance-only, see mig 20260612060000).
  // Cast: void_*/jv_* (migs 20260611010000/20260612060000) are not yet in the
  // generated database.types.ts enum union.
  if (filter === 'in') query = query.in('transaction_type', ['np_in', 'void_in', 'jv_in'] as never[])
  if (filter === 'out') query = query.in('transaction_type', ['expense_out', 'inter_billing_out', 'void_out', 'jv_out'] as never[])

  const { data } = await query
  const rows = data ?? []

  // Without Payroll payouts (2026-10-05): the HR pool's ledger names each
  // person paid — "PV HV-PV-…: Payroll disbursement Aug 2026 — <person>". The
  // voucher behind each row says whether it is payroll's; those rows fold here,
  // on the server, into one line per batch per day. Nothing per person is sent.
  let shown: ReturnType<typeof foldPayrollPoolRows<(typeof rows)[number]>> = rows
  if (!seesPayroll && rows.length > 0) {
    const numbers = [...new Set(rows.map((r) => poolRowVoucherNo(r.description)).filter((n): n is string => n !== null))]
    const { data: vouchers } = numbers.length > 0
      ? await supabase
          .from('payment_vouchers')
          .select('voucher_no, reference_type, description, status, amount, payment_date, created_at')
          .in('voucher_no', numbers)
      : { data: [] as Array<PayrollVoucherLike & { voucher_no: string | null }> }
    const byNo = new Map<string, PayrollVoucherLike>()
    for (const v of (vouchers ?? []) as Array<PayrollVoucherLike & { voucher_no: string | null }>) {
      if (v.voucher_no) byNo.set(v.voucher_no, v)
    }
    shown = foldPayrollPoolRows(rows, byNo)
  }
  return shown
}

// Each dept has one canonical billing_mode for revenue it issues outward.
const BILLING_MODE: Record<string, string> = {
  HR: 'hr_attribution',
  Finance: 'finance_attribution',
  'Director Office': 'director_office_attribution',
}

/** The P&L tab of HR's, Finance's and the Director Office's pool: what it billed out, what was billed to it, what it spent. */
export async function readDeptPnl(supabase: Client, { deptId, deptName, period }: { deptId: string; deptName: string; period: string }) {
  const monthStart = dayjs(period).startOf('month').format('YYYY-MM-DD')
  const nextMonth = dayjs(period).add(1, 'month').startOf('month').format('YYYY-MM-DD')

  const billingMode = BILLING_MODE[deptName]

  const [
    { data: revenueRows },
    { data: settledExpenseRows },
    { data: pendingInvoiceRows },
    { data: directExpenseRows },
  ] = await Promise.all([
    // Revenue: invoices this dept issued this period (any billable_to_type).
    billingMode
      ? supabase
          .from('invoices')
          .select('total_amount')
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .eq('billing_mode', billingMode as any)
          .eq('period_month', period)
          .in('status', ['issued', 'paid'])
      : Promise.resolve({ data: [] as { total_amount: string | number }[], error: null }),

    // Settled inter-billing (already in dept_pools after netting settlement).
    supabase
      .from('dept_pools')
      .select('amount, description, created_at')
      .eq('department_id', deptId)
      .eq('transaction_type', 'inter_billing_out')
      .gte('created_at', officeDayStart(monthStart))
      .lt('created_at', officeDayStart(nextMonth))
      .order('created_at', { ascending: false }),

    // Pending inter-billing: invoices billed TO this dept that haven't been
    // settled yet (status='issued'). These represent accrued obligations —
    // show them so the dept sees the full picture before Finance settles.
    supabase
      .from('invoices')
      .select('id, invoice_no, billing_mode, total_amount, period_month, created_at')
      .eq('billable_to_department_id', deptId)
      .eq('billable_to_type', 'dept_pool')
      .eq('period_month', period)
      .eq('status', 'issued')
      .order('created_at', { ascending: false }),

    // Direct expenses (expense_out rows, e.g. vendor payments from this pool).
    supabase
      .from('dept_pools')
      .select('amount')
      .eq('department_id', deptId)
      .eq('transaction_type', 'expense_out')
      .gte('created_at', officeDayStart(monthStart))
      .lt('created_at', officeDayStart(nextMonth)),
  ])

  const revenue = (revenueRows ?? []).reduce((s, r) => s + Number(r.total_amount), 0)
  const settledIb = (settledExpenseRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
  const pendingIb = (pendingInvoiceRows ?? []).reduce((s, r) => s + Number(r.total_amount), 0)
  const directExp = (directExpenseRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
  const totalExpenses = settledIb + pendingIb + directExp
  const net = revenue - totalExpenses

  return { revenue, settledIb, pendingIb, directExp, net, pendingInvoiceRows: pendingInvoiceRows ?? [], settledExpenseRows: settledExpenseRows ?? [] }
}

/** Whose billing an invoice to a department is, in words. */
export const BILLING_LABEL: Record<string, string> = {
  marketing_project: 'Marketing',
  hr_attribution: 'HR',
  finance_attribution: 'Finance',
  director_office_attribution: 'Director Office',
}

/** A row of Marketing's voucher history: a voucher, or the total of a payroll batch. */
export interface MarketingVoucherRow {
  id: string
  voucher_no: string | null
  direction: string
  amount: number
  payee_name: string | null
  description: string | null
  created_at: string
  locked?: boolean
}

/** The month's figures of Marketing's P&L tab: what it billed, what left its pool, and how much of that was its staff. */
export async function readMarketingMonth(supabase: Client, { deptId, period }: { deptId: string; period: string }) {
  const monthStart = dayjs(period).startOf('month').format('YYYY-MM-DD')
  const nextMonth = dayjs(period).add(1, 'month').startOf('month').format('YYYY-MM-DD')

  // Revenue: marketing_project invoices for this dept this period.
  // Pool out: ALL expense_out rows (filter by created_at not period_month —
  // payroll bank transfer rows have period_month=null but should still count).
  // Matches the dashboard /dept-pool list aggregate.
  const [{ data: invoiceRows }, { data: expenseRows }] = await Promise.all([
    supabase
      .from('invoices')
      .select('total_amount')
      .eq('period_month', period)
      .eq('billing_mode', 'marketing_project')
      .neq('status', 'voided'),
    supabase
      .from('dept_pools')
      .select('amount')
      .eq('department_id', deptId)
      .in('transaction_type', ['expense_out', 'inter_billing_out'])
      .gte('created_at', officeDayStart(monthStart))
      .lt('created_at', officeDayStart(nextMonth)),
  ])

  const revenue = (invoiceRows ?? []).reduce((s, r) => s + Number(r.total_amount), 0)
  const expenses = (expenseRows ?? []).reduce((s, r) => s + Number(r.amount), 0)

  // OPEX = full Cost-To-Company for Marketing employees this month, from the
  // payroll grid. CTC = gross + employer statutory (epf/socso/eis ER).
  // calculate_dept_np's staff_cost only counts basic_salary so it under-reports
  // OPEX — this view shows the real number.
  const { data: payRows } = await supabase
    .from('hr_monthly_payroll')
    .select('gross, epf_er, socso_er, eis_er, hr_staff_costs!inner(department_id)')
    .eq('period_month', period)
    .eq('hr_staff_costs.department_id', deptId)

  const opex = (payRows ?? []).reduce(
    (sum, r) =>
      sum + Number(r.gross) + Number(r.epf_er) + Number(r.socso_er) + Number(r.eis_er),
    0,
  )

  // Pool Out already includes payroll consolidation entries written by the
  // payroll → HR Pool flow, so OPEX is a subset of expenses, not an additional
  // line to subtract. Net Profit = Revenue − Pool Out (single source of truth).
  const netProfit = revenue - expenses
  const headcount = (payRows ?? []).length
  const otherExpenses = Math.max(expenses - opex, 0)

  return { revenue, expenses, opex, netProfit, headcount, otherExpenses }
}

/**
 * Marketing's P&L tab. `seesPayroll` false = the viewer may not see one person's pay, or reads the Finance view
 * (lib/roles.ts listsPayrollByPerson): payroll vouchers in the history show as one total per batch.
 */
export async function readMarketingPnl(supabase: Client, { deptId, period, seesPayroll }: { deptId: string; period: string; seesPayroll: boolean }) {
  const month = await readMarketingMonth(supabase, { deptId, period })
  const trendStart = dayjs(period).subtract(11, 'month').startOf('month').format('YYYY-MM-DD')

  // 12-month trend: revenue from invoices + cost (= expense_out from pool,
  // which already includes payroll consolidation). Bucket by created_at month
  // since payroll bank-transfer rows have null period_month.
  const [{ data: trendInvoices }, { data: trendExpenses }] = await Promise.all([
    supabase
      .from('invoices')
      .select('total_amount, period_month')
      .gte('period_month', trendStart)
      .lte('period_month', period)
      .eq('billing_mode', 'marketing_project')
      .neq('status', 'voided'),
    supabase
      .from('dept_pools')
      .select('amount, created_at')
      .eq('department_id', deptId)
      .in('transaction_type', ['expense_out', 'inter_billing_out'])
      .gte('created_at', officeDayStart(trendStart)),
  ])

  const trendMap = new Map<string, { revenue: number; cost: number }>()
  // Seed all 12 months so empty months show as 0
  for (let i = 0; i < 12; i++) {
    const m = dayjs(period).subtract(11 - i, 'month').format('YYYY-MM-01')
    trendMap.set(m, { revenue: 0, cost: 0 })
  }
  for (const inv of trendInvoices ?? []) {
    const k = inv.period_month as string
    const row = trendMap.get(k)
    if (row) row.revenue += Number(inv.total_amount)
  }
  for (const e of trendExpenses ?? []) {
    const k = officeTime(e.created_at).format('YYYY-MM-01') // the office's month
    const row = trendMap.get(k)
    if (row) row.cost += Number(e.amount)
  }

  // Payment Voucher history — anything touching the Marketing dept pool.
  // Pool name convention is `dept_pool_<lowercase>` (see migrations).
  const { data: pvRows } = await supabase
    .from('payment_vouchers')
    .select('id, voucher_no, direction, amount, payee_name, description, status, created_at, reference_type, voucher_type, payment_date')
    .or('source_pool.eq.dept_pool_marketing,target_pool.eq.dept_pool_marketing')
    .order('created_at', { ascending: false })
    .limit(50)

  // Without Payroll payouts (2026-10-05) a payroll voucher — a department's
  // statutory contribution, a salary — is one total per batch here, as on
  // Payments, folded on the server. The viewer is never sent the voucher.
  const vouchers = pvRows ?? []
  const history: MarketingVoucherRow[] = seesPayroll
    ? vouchers.map((v) => ({ ...v, amount: Number(v.amount) }))
    : [
        ...vouchers.filter((v) => !isPayrollReference(v.reference_type)).map((v) => ({ ...v, amount: Number(v.amount) })),
        ...lockPayrollBatches(vouchers.filter((v) => isPayrollReference(v.reference_type))).map((b) => ({
          id: `locked-${b.label}`,
          voucher_no: null,
          direction: 'debit',
          amount: b.total,
          payee_name: b.label,
          description: `${b.count} 张 · ${b.statusText} · 只显示总数`,
          created_at: b.lastCreated,
          locked: true,
        })),
      ].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))

  return { ...month, trend: Array.from(trendMap.entries()), history }
}

interface DeptSummaryRow {
  department_id?: string
  staff_count?: number
  total_basic?: number
  total_statutory?: number
  total_allowance?: number
  total_ctc?: number
}

export interface SubmissionRow {
  id: string
  period_month: string
  submitted_at: string
  submitted_by_name: string | null
  execution_state: string
  dept_summaries: Record<string, DeptSummaryRow> | null
}

/** HR's monthly cost submissions, newest month first, with what each department's staff cost. */
export async function readHrSubmissions(supabase: Client): Promise<SubmissionRow[]> {
  const { data: raw } = await supabase.rpc('get_hr_cost_submissions_list')
  return ((raw ?? []) as unknown) as SubmissionRow[]
}
