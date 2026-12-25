import type { createClient } from '@/lib/supabase/server'
import { comparePayrollOrder } from '@/lib/payroll-grid'
import { isTopupKind, type RowStatus } from '@/lib/payroll-lifecycle'
import { HV_BILL_TO, allocationRoster, moveParts, movePreview, splitLock, type DeptMoveRow } from '@/lib/staff-allocation'
import { costModelOf } from '@/lib/department-mode'
import { loadDepartmentModes } from '@/lib/department-mode-server'
import type { StaffAllocationData } from '../_components/AllocationEditor'
import type { MovedIn } from '../_components/MovedIntoCard'

// Billing Allocation's month as its page draws it (2026-12-25 — moved out of the page word for word, so the AI
// connector's tool reads exactly what the page reads): each person's employer cost, split over the companies and moved
// to other departments; the rest is HOUZS Venture's own. Every caller asks HR Costing first.

type Client = Awaited<ReturnType<typeof createClient>>

/** One payroll month (`2026-11-01`): who is split, what is billed, what moved into which department. */
export async function readAllocationMonth(supabase: Client, period: string) {
  const prevPeriod = new Date(period + 'T00:00:00Z')
  prevPeriod.setUTCMonth(prevPeriod.getUTCMonth() - 1)
  const lastMonth = prevPeriod.toISOString().slice(0, 10)

  const [
    { data: payrollRows, error: payrollError },
    { data: allocRows, error: allocError },
    { data: companies },
    { data: monthClosed, error: closedError },
    { data: moveRows, error: movesError },
    { data: billToRows, error: billToError },
    departments,
  ] = await Promise.all([
    supabase
      .from('hr_monthly_payroll')
      .select(
        'staff_id, status, source, completed_at, topup_opened_at, topup_kind, gross, epf_er, socso_er, eis_er, basic_salary, prorata_days_worked, prorata_days_in_month, deduction_amount, hr_staff_costs (employee_name, department_id, departments (name, payroll_source, cost_model))',
      )
      .eq('period_month', period),
    supabase
      .from('hr_staff_allocation')
      .select('staff_id, company_id, allocation_pct')
      .eq('period_month', period)
      .gt('allocation_pct', 0),
    supabase.from('companies').select('id, name, short_code').order('short_code'),
    supabase.rpc('payroll_month_closed', { p_period: period }),
    supabase.from('hr_staff_dept_moves').select('staff_id, department_id, amount, pct').eq('period_month', period),
    supabase
      .from('hr_pool_allocation')
      .select('department_id, company_id, split_pct, period_month')
      .in('period_month', [period, lastMonth])
      .gt('split_pct', 0),
    loadDepartmentModes(),
  ])
  if (payrollError) throw new Error(`Could not load payroll: ${payrollError.message}`)
  if (allocError) throw new Error(`Could not load the splits: ${allocError.message}`)
  if (closedError) throw new Error(`Could not read whether the month is closed: ${closedError.message}`)
  if (movesError) throw new Error(`Could not load the department lines: ${movesError.message}`)
  if (billToError) throw new Error(`Could not load the Bill to %: ${billToError.message}`)

  // DB stores 0–1 fractions at 6dp; the form works in 0–100 percentages.
  const asPct = (fraction: unknown) => Math.round(Number(fraction) * 10000) / 100
  const movesByStaff = new Map<string, DeptMoveRow[]>()
  for (const m of moveRows ?? []) {
    const line: DeptMoveRow =
      m.pct != null
        ? { departmentId: m.department_id, kind: 'pct', value: asPct(m.pct) }
        : { departmentId: m.department_id, kind: 'amount', value: Number(m.amount) }
    movesByStaff.set(m.staff_id, [...(movesByStaff.get(m.staff_id) ?? []), line])
  }
  const billToOf = (deptId: string, month: string) =>
    (billToRows ?? [])
      .filter((r) => r.department_id === deptId && r.period_month === month)
      .map((r) => ({ companyId: (r.company_id as string | null) ?? HV_BILL_TO, pct: asPct(r.split_pct) }))

  const allocByStaff = new Map<string, Array<{ companyId: string; pct: number }>>()
  for (const r of allocRows ?? []) {
    const list = allocByStaff.get(r.staff_id) ?? []
    // DB stores 0–1 fractions at 6dp; the form works in 0–100 percentages.
    list.push({ companyId: r.company_id, pct: Math.round(Number(r.allocation_pct) * 10000) / 100 })
    allocByStaff.set(r.staff_id, list)
  }

  const everyone = (payrollRows ?? []).map((r) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sc = (r as any).hr_staff_costs
    const cost =
      Number(r.gross) + Number(r.epf_er) + Number(r.socso_er) + Number(r.eis_er)
    const rows = allocByStaff.get(r.staff_id) ?? []
    // get_staff_billing_allocation's salary rule, so a move's items read as its invoice will.
    const basic = Number(r.basic_salary ?? 0)
    const daysIn = Number(r.prorata_days_in_month ?? 0)
    const earned = r.source === 'imported' ? basic : daysIn === 0 ? 0 : (basic * Number(r.prorata_days_worked ?? 0)) / daysIn
    const salaryComp = Math.max(Math.min(earned - Number(r.deduction_amount ?? 0), Number(r.gross)), 0)
    return {
      staffId: r.staff_id,
      name: (sc?.employee_name as string | undefined) ?? '—',
      dept: (sc?.departments?.name as string | undefined) ?? '—',
      departmentId: (sc?.department_id as string | undefined) ?? '',
      employerCost: Math.round(cost * 100) / 100,
      rows,
      moves: movesByStaff.get(r.staff_id) ?? [],
      pay: { gross: Number(r.gross), salaryComp, epfEr: Number(r.epf_er), socsoEr: Number(r.socso_er), eisEr: Number(r.eis_er) },
      hasSplit: rows.length > 0,
      centralized: costModelOf(sc?.departments?.cost_model) === 'centralized',
      lock: splitLock({
        status: r.status as RowStatus,
        revenue: r.source === 'commission' || sc?.departments?.payroll_source === 'commission',
        completedAt: r.completed_at,
        topupOpenedAt: r.topup_opened_at,
        topupKind: isTopupKind(r.topup_kind) ? r.topup_kind : null,
        monthClosed: monthClosed === true,
      }),
    }
  })
  // The cost centers' people as the roster lists them (a centralized one with a
  // split left from before among them); every other centralized person after,
  // for + Department (2026-11-03), folded by department in the editor.
  const { listed } = allocationRoster(everyone)
  const listedIds = new Set(listed.map((s) => s.staffId))
  const byPayrollOrder = (a: { dept: string; name: string }, b: { dept: string; name: string }) =>
    comparePayrollOrder({ dept_name: a.dept, staff_name: a.name }, { dept_name: b.dept, staff_name: b.name })
  const staff: StaffAllocationData[] = [
    ...listed.sort(byPayrollOrder),
    ...everyone.filter((s) => !listedIds.has(s.staffId)).sort(byPayrollOrder),
  ]
  const costCenterStaff = staff.filter((s) => !s.centralized)

  const staffWithAlloc = costCenterStaff.filter((s) => s.rows.length > 0 || s.moves.length > 0).length
  const lockedCount = costCenterStaff.filter((s) => s.lock.locked).length
  // Copy fills department lines for a centralized person too.
  const openCount = staff.filter((s) => !s.lock.locked).length

  // The cost centers' figures: what goes to the companies, to departments, and HV's what is left.
  const previews = costCenterStaff.map((s) => movePreview(s.employerCost, s.rows, s.moves))
  const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100
  const totalCost = sum(costCenterStaff.map((s) => s.employerCost))
  const billedTotal = sum(previews.map((p) => p.billedTotal))
  const movedTotal = sum(previews.map((p) => p.movedTotal))
  const hvTotal = sum(previews.map((p) => p.hvAmount))

  // One "Moved into" card per receiving COST CENTER with something moved in:
  // a centralized receiver bears it as its own cost, with no Bill to.
  const receivers = departments.filter((d) => d.costModel === 'cost_center' && !d.isInternal && d.segmentKey)
  const movedInto = receivers
    .map((d) => {
      const incoming: MovedIn[] = []
      for (const s of everyone) {
        if (s.departmentId === d.id) continue
        const p = movePreview(s.employerCost, s.centralized ? [] : s.rows, s.moves)
        const line = p.moves.find((m) => m.departmentId === d.id)
        const typed = s.moves.find((m) => m.departmentId === d.id)
        if (line && line.amount > 0) {
          const pct = typed?.kind === 'pct' ? typed.value : undefined
          incoming.push({ name: s.name, fromDept: s.dept, amount: line.amount, parts: moveParts(s.pay, line.amount, pct) })
        }
      }
      return { department: d, incoming }
    })
    .filter((r) => r.incoming.length > 0)

  return {
    lastMonth, monthClosed, companies, departments, billToOf, everyone, staff, costCenterStaff, staffWithAlloc, lockedCount, openCount,
    previews, totalCost, billedTotal, movedTotal, hvTotal, movedInto,
  }
}
