import type { createClient } from '@/lib/supabase/server'

// HR Costing's reads (2026-12-25 — moved out of the page word for word, so the AI connector's tool reads exactly what
// the page reads): what each department costs the company now, and the months already sent. Every caller asks HR
// Costing first — department lump sums, never one person.

type Client = Awaited<ReturnType<typeof createClient>>

export interface DeptSummary {
  department_id: string
  staff_count: number
  total_basic: number
  total_statutory: number
  total_allowance: number
  total_ctc: number
}

interface LiveDeptRow {
  department_id: string | null
  department_name: string | null
  staff_count: number | null
  total_basic: number | null
  total_statutory: number | null
  total_allowance: number | null
  total_ctc: number | null
}

/** `currentPeriod`: the month in hand, its first day — whether it was sent already. */
export async function readHrCosting(supabase: Client, currentPeriod: string) {
  // Live aggregate via Phase 1 RPC — shows what WOULD be snapshotted right now
  const { data: liveRows } = await supabase.rpc('get_hr_cost_summary')

  // Submission history (last 12 periods)
  const { data: submissions } = await supabase
    .from('hr_cost_submissions')
    .select('id, period_month, submitted_at, submitted_by, dept_summaries, execution_state')
    .order('period_month', { ascending: false })
    .limit(12)

  const submissionList = submissions ?? []
  const currentSubmission = submissionList.find(
    (s) => s.period_month === currentPeriod
  )

  // Submitter name lookup
  const submitterIds = Array.from(new Set(submissionList.map((s) => s.submitted_by)))
  const { data: submitterUsers } = submitterIds.length
    ? await supabase.from('users').select('id, name').in('id', submitterIds)
    : { data: [] }
  const submitterName = new Map(
    (submitterUsers ?? []).map((u) => [u.id, u.name as string])
  )

  const liveRowList = (liveRows ?? []) as LiveDeptRow[]

  const liveTotals = liveRowList.reduce(
    (acc, row) => {
      acc.staff_count += Number(row.staff_count ?? 0)
      acc.total_basic += Number(row.total_basic ?? 0)
      acc.total_statutory += Number(row.total_statutory ?? 0)
      acc.total_allowance += Number(row.total_allowance ?? 0)
      acc.total_ctc += Number(row.total_ctc ?? 0)
      return acc
    },
    {
      staff_count: 0,
      total_basic: 0,
      total_statutory: 0,
      total_allowance: 0,
      total_ctc: 0,
    }
  )
  return { liveRowList, liveTotals, submissionList, currentSubmission, submitterName }
}

/** What one submission came to: its departments' snapshots added up. */
export function submissionTotals(summaries: Record<string, DeptSummary>) {
  const totalBasic = Object.values(summaries).reduce(
    (acc, d) => acc + Number(d.total_basic ?? 0),
    0
  )
  const totalCtc = Object.values(summaries).reduce(
    (acc, d) => acc + Number(d.total_ctc ?? 0),
    0
  )
  return { totalBasic, totalCtc }
}
