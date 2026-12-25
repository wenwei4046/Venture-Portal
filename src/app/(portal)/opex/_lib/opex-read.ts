import dayjs from 'dayjs'
import type { createClient } from '@/lib/supabase/server'

// OPEX, read: what a department's payroll costs, a month person by person and the year up to it. The page and the AI
// connector's opex (lib/mcp/toolkit/finance.ts) say the same figures.

type Client = Awaited<ReturnType<typeof createClient>>

interface PayrollRow {
  basic_salary: number | string
  statutory_allowance: number | string
  non_statutory_allowance: number | string
  commission_amount: number | string
  epf_er: number | string
  socso_er: number | string
  eis_er: number | string
  period_month: string
  employee_name: string | null
}

/** The departments to pick from. Venture Office is the internal pool dept — no payroll, excluded like the dashboard does. */
export async function readOpexDepartments(supabase: Client) {
  const { data: deptRows } = await supabase
    .from('departments')
    .select('id, name')
    .neq('name', 'Venture Office')
    .order('name')
  return (deptRows ?? []) as { id: string; name: string }[]
}

/** `period` is a month as the database writes it, YYYY-MM-01; the trend is the `months` up to it, oldest first. */
export async function readDeptOpex(supabase: Client, deptId: string, period: string, months = 12) {
  const trendStart = dayjs(period).subtract(months - 1, 'month').startOf('month').format('YYYY-MM-DD')

  // RPC bypasses RLS with its own check (Opex · View).
  // See migration 20260101000172_get_dept_opex_rows.sql.
  const { data: rowsRaw } = await supabase.rpc('get_dept_opex_rows', {
    p_dept_id: deptId,
    p_period_start: trendStart,
    p_period_end: period,
  })

  const rows = (rowsRaw ?? []) as unknown as PayrollRow[]

  const trendMap = new Map<string, number>()
  for (let i = 0; i < months; i++) {
    const m = dayjs(period).subtract(months - 1 - i, 'month').format('YYYY-MM-01')
    trendMap.set(m, 0)
  }
  for (const r of rows) {
    const total =
      Number(r.basic_salary) +
      Number(r.statutory_allowance) +
      Number(r.non_statutory_allowance) +
      Number(r.commission_amount) +
      Number(r.epf_er) +
      Number(r.socso_er) +
      Number(r.eis_er)
    const k = r.period_month
    if (trendMap.has(k)) trendMap.set(k, (trendMap.get(k) ?? 0) + total)
  }

  // Current month per-employee table
  const currentRows = rows
    .filter((r) => r.period_month === period)
    .map((r) => {
      const basic = Number(r.basic_salary)
      const kpi = Number(r.commission_amount)
      const allowance = Number(r.statutory_allowance) + Number(r.non_statutory_allowance)
      const erStat = Number(r.epf_er) + Number(r.socso_er) + Number(r.eis_er)
      return {
        name: r.employee_name ?? '—',
        basic,
        kpi,
        allowance,
        erStat,
        total: basic + kpi + allowance + erStat,
      }
    })
    .sort((a, b) => b.total - a.total)

  const monthOpex = currentRows.reduce((s, r) => s + r.total, 0)

  return { trend: Array.from(trendMap.entries()), currentRows, monthOpex }
}
