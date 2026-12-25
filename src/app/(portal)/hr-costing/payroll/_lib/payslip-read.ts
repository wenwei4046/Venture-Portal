import type { createClient } from '@/lib/supabase/server'
import { calculateRevenuePayrollSplit } from '@/lib/revenue-payroll'
import { normalisePayLine, payLineKind, payLineLabel } from '@/lib/revenue-pay-lines'
import { round2 } from '@/lib/payroll-funding'
import { noPayAmount } from '@/lib/payroll-grid'

// One person's payslip as its page prints it (2026-12-25 — moved out of the page, so the AI connector's tool reads
// exactly what the page reads). Every caller asks HR Costing first.

type Client = Awaited<ReturnType<typeof createClient>>

/** A line above Gross Pay: an amount taken off is negative; `muted` is there for the record alone, at 0.00. */
interface SlipLine {
  key: string
  label: string
  value: number | string | null
  muted?: boolean
}

function roundProrataRatio(ratio: number): number {
  return Math.round(ratio * 1_000_000) / 1_000_000
}

/** Their slip for a payroll month (`2026-11-01`); null when they have no row in it. */
export async function readPayslip(supabase: Client, period: string, staffId: string) {
  const { data: row } = await supabase
    .from('hr_monthly_payroll')
    .select(`
      id, staff_id, period_month, source,
      basic_salary, statutory_allowance, non_statutory_allowance,
      ot_hours, ot_amount, commission_amount, commission_balance, payout_split_version, basic_pay_net, pcb_override_amount, unpaid_leave_days,
      commission_synced_amount, commission_adjustment_amount, commission_adjustment_reason,
      deduction_amount, skbbk_amount, pay_line_earnings, pay_line_deductions,
      prorata_days_worked, prorata_days_in_month,
      epf_er, epf_ee, socso_er, socso_ee, eis_er, eis_ee, pcb, withholding_tax,
      gross, net, status, statutory_overridden_at,
      hr_staff_costs (
        employee_name, employee_code, epf_category, socso_category, pcb_category,
        departments(name)
      )
    `)
    .eq('staff_id', staffId)
    .eq('period_month', period)
    .maybeSingle()

  if (!row) return null

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staff = (row as any).hr_staff_costs
  const deptName = staff?.departments?.name ?? '—'
  const ratio = row.prorata_days_in_month > 0 ? roundProrataRatio(row.prorata_days_worked / row.prorata_days_in_month) : 0
  const split = row.source === 'commission' && row.commission_balance != null ? calculateRevenuePayrollSplit(row) : null
  const noPay = noPayAmount({
    source: row.source,
    unpaid_leave_days: Number(row.unpaid_leave_days),
    basic_salary: Number(row.basic_salary),
    statutory_allowance: Number(row.statutory_allowance),
    non_statutory_allowance: Number(row.non_statutory_allowance),
    ot_amount: Number(row.ot_amount),
    commission_amount: Number(row.commission_amount),
    deduction_amount: Number(row.deduction_amount),
    gross: Number(row.gross),
    prorata_days_in_month: row.prorata_days_in_month,
  })
  const netBasicSplit = row.payout_split_version === 2

  // A Revenue row's pay lines (2026-09-27) — a special claim, an allowance, an
  // incentive, a deduction, typed on the salesperson's ledger on Comm Cal. The
  // row carries only their totals; the slip names each one.
  const payLineEarnings = Number(row.pay_line_earnings ?? 0)
  const payLineDeductions = Number(row.pay_line_deductions ?? 0)
  const { data: lineRows, error: lineError } = row.source === 'commission' && (payLineEarnings > 0 || payLineDeductions > 0)
    ? await supabase
        .from('revenue_pay_lines')
        .select('id, staff_id, kind, description, amount, version, claim_id')
        .eq('staff_id', staffId)
        .eq('period_month', period)
        .order('sort_order')
        .order('created_at')
    : { data: [], error: null }
  if (lineError) throw new Error(`Could not load the pay lines: ${lineError.message}`)
  const payLines = (lineRows ?? []).map(normalisePayLine)
  const earningLines = payLines.filter(line => !payLineKind(line.kind).deduction)
  const deductionLines = payLines.filter(line => payLineKind(line.kind).deduction)

  // PCB and Withholding Tax are mutually exclusive — whichever the staff record
  // selects applies and the other is 0 — but both belong in the total, or a
  // Revenue salesperson's payslip would show a Net Pay that does not equal
  // Gross minus Total Deductions. Deduction pay lines come off net the same way.
  const withholding = Number(row.withholding_tax ?? 0)
  const totalDeductions =
    Number(row.epf_ee) + Number(row.socso_ee) + Number(row.eis_ee) + Number(row.pcb) +
    withholding + Number(row.skbbk_amount ?? 0) + payLineDeductions
  const totalEr = Number(row.epf_er) + Number(row.socso_er) + Number(row.eis_er)

  const prorated = `${row.prorata_days_worked}/${row.prorata_days_in_month} days`

  const earnings: SlipLine[] = [
    { key: 'basic', label: 'Basic Salary', value: split ? split.basicGross : row.basic_salary },
    { key: 'statutory', label: 'Statutory Allowance', value: split ? round2(Number(row.statutory_allowance) * ratio) : row.statutory_allowance },
    { key: 'non_statutory', label: 'Non-Statutory Allowance', value: row.non_statutory_allowance },
    { key: 'ot', label: `OT (${row.ot_hours} hrs)`, value: split ? round2(Number(row.ot_amount) * ratio) : row.ot_amount },
    {
      key: 'commission',
      label: netBasicSplit ? 'Commission after basic and employer statutory' : split ? 'Commission after basic and employer EPF' : 'Commission',
      value: netBasicSplit && split
        ? round2(Number(row.commission_amount) - split.basicGross - totalEr)
        : split ? round2(split.commissionBalance + Number(row.epf_ee)) : row.commission_amount,
    },
    ...earningLines.map(line => ({ key: line.id, label: payLineLabel(line), value: line.amount })),
    ...(Number(row.unpaid_leave_days) > 0
      ? [noPay > 0
          ? { key: 'no_pay', label: `No Pay (${row.unpaid_leave_days} days)`, value: -noPay }
          : { key: 'unpaid', label: `Unpaid Leave (${row.unpaid_leave_days} days)`, value: 0, muted: true }]
      : []),
    ...(Number(row.deduction_amount) > 0 ? [{ key: 'deduction', label: 'Deduction', value: -Number(row.deduction_amount) }] : []),
  ]

  return { row, staff, deptName, split, netBasicSplit, earnings, deductionLines, withholding, totalDeductions, totalEr, prorated }
}
