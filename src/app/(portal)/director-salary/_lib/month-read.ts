import type { createClient } from '@/lib/supabase/server'
import { calculateDirectorGap } from '@/lib/director-gap'
import { readHvDepartments, readHvShare } from '@/lib/director-hv-share'
import { officeTime } from '@/lib/office-time'
import type { DirectorPayrollRowData } from '../_components/DirectorPayrollActualGrid'

// Director Salary's month as its page draws it (2026-12-25 — moved out of the page word for word, so the AI connector's
// tool reads exactly what the page reads). Every caller asks Director Salary first.

type Client = Awaited<ReturnType<typeof createClient>>

export interface ByCompanyRow {
  company_id: string
  company_name: string
  company_short_code: string
  // Component breakdown (2026-07-13). Optional: submissions snapshotted
  // before the breakdown existed only carry total_ctc — render '—' then.
  basic?: number | null
  kpi?: number | null
  allowance?: number | null
  epf_er?: number | null
  socso_er?: number | null
  eis_er?: number | null
  total_ctc: number
}

export interface SubmissionTotals {
  gross: number
  payrollGross: number
  payrollNet: number
  statutoryEr: number
  invoice: number
  saving: number
  directors: number
}

export interface DirectorPayrollState {
  draft: number
  completed: number
  submitted: number
  paid: number
  withFinance: number
  heading: string
  detail: string
  chip: { label: string; tone: string } | null
}

/**
 * Where the month's directors stand (unified Payroll, 2026-09-27): Complete
 * here, then HR › Payroll's Submit to Finance sends them with a batch.
 */
function directorPayrollState(rows: Array<{ status: string; completed_at: string | null }>): DirectorPayrollState {
  const count = (s: string) => rows.filter(r => r.status === s).length
  const draft = count('draft')
  const completed = count('completed')
  const submitted = count('submitted')
  const paid = count('paid')
  const withFinance = submitted + paid
  const last = rows.map(r => r.completed_at).filter((x): x is string => !!x).sort().pop()
  const when = last ? officeTime(last).format('D MMM YYYY HH:mm') : ''
  if (rows.length === 0 || (draft === rows.length)) {
    return { draft, completed, submitted, paid, withFinance, heading: 'Not completed yet', detail: '', chip: null }
  }
  if (withFinance === 0) {
    return {
      draft, completed, submitted, paid, withFinance,
      heading: when ? `Completed ${when}` : 'Completed',
      detail: `${completed} director${completed === 1 ? '' : 's'} waiting to go to Finance — Submit to Finance on`,
      chip: { label: 'completed', tone: 'accent' },
    }
  }
  const allPaid = paid === rows.length
  return {
    draft, completed, submitted, paid, withFinance,
    heading: allPaid ? 'Paid' : 'With Finance',
    detail: [
      `${withFinance} of ${rows.length} with Finance${paid ? ` (${paid} paid)` : ''}`,
      completed ? `${completed} completed and waiting` : '',
      draft ? `${draft} open for a resubmit or second payroll` : '',
    ].filter(Boolean).join(' · ') + ' — batches, resubmits and second payrolls live on',
    chip: { label: allPaid ? 'paid' : 'with Finance', tone: allPaid ? 'ledger' : 'alert' },
  }
}

/** One payroll month (`2026-11-01`): what each subsidiary is billed, what InfoTech paid each director, and what went to Finance. */
export async function readDirectorSalaryMonth(supabase: Client, period: string) {
  const [
    { data: directors },
    { data: companies },
    { data: ctcRows },
    { data: submission },
    { data: liveByCompany },
    { data: actualPayrollRows },
    { data: fundingRequest },
    { data: dpSettings },
    { data: hvRaw, error: hvError },
  ] = await Promise.all([
    supabase.from('directors').select('id, name, code, weightage, min_payout').eq('status', 'active').order('code'),
    supabase.from('companies').select('id, name, short_code, director_heads').eq('is_active', true).order('name'),
    supabase.from('director_ctc').select('*').eq('period_month', period),
    supabase
      .from('director_salary_submissions')
      .select('*')
      .eq('period_month', period)
      .maybeSingle(),
    supabase.rpc('get_director_ctc_by_company', { p_period_month: period }),
    supabase
      .from('director_monthly_payroll')
      .select('*')
      .eq('period_month', period)
      .order('employee_name'),
    // Auto-filed at submit (mig 20260727100000) — run-less director request.
    supabase
      .from('payroll_payment_requests')
      .select('id, amount, status')
      .is('payroll_run_id', null)
      .eq('period_month', period)
      .in('status', ['submitted', 'pv_generated', 'completed'])
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Saving / 75-25 split rates for the billing-vs-payroll reconciliation.
    // Same source the /director-pool calculator reads — never hardcoded here.
    supabase.from('dp_settings').select('saving_pct, gb_pct').eq('id', 1).maybeSingle(),
    // HOUZS Venture's own share (2026-10-13) and every department that may pay it.
    supabase.rpc('director_hv_share_of', { p_period: period }),
  ])

  // Unreadable (an older database, a refused read) → the grid is the subsidiaries' alone.
  // The share rides the directors' payroll batch: once they are with Finance it is fixed.
  const hvRead = hvError ? null : (hvRaw as { departments?: unknown; share?: unknown } | null)
  const hv = hvRead
    ? {
        departments: readHvDepartments(hvRead.departments),
        share: readHvShare(hvRead.share),
        directorsSent: (actualPayrollRows ?? []).some(r => r.status === 'submitted' || r.status === 'paid'),
      }
    : undefined
  const hvShare = hv?.share ?? null

  // Director actual payroll (InfoTech import) — verbatim rows + director code.
  const actualRows: DirectorPayrollRowData[] = (actualPayrollRows ?? []).map(r => ({
    id: r.id,
    director_id: r.director_id,
    director_code: directors?.find(d => d.id === r.director_id)?.code ?? null,
    employee_code: r.employee_code,
    employee_name: r.employee_name,
    dept_name: r.dept_name,
    basic_salary: Number(r.basic_salary),
    statutory_allowance: Number(r.statutory_allowance),
    non_statutory_allowance: Number(r.non_statutory_allowance),
    ot_amount: Number(r.ot_amount),
    commission_amount: Number(r.commission_amount),
    no_pay_amount: Number(r.no_pay_amount),
    deduction_amount: Number(r.deduction_amount),
    skbbk_amount: Number(r.skbbk_amount),
    epf_er: Number(r.epf_er),
    epf_ee: Number(r.epf_ee),
    socso_er: Number(r.socso_er),
    socso_ee: Number(r.socso_ee),
    eis_er: Number(r.eis_er),
    eis_ee: Number(r.eis_ee),
    pcb: Number(r.pcb),
    gross: Number(r.gross),
    net: Number(r.net),
    source: r.source,
    status: r.status,
  }))
  const hasActualPayroll = actualRows.length > 0
  const directorState = directorPayrollState(
    (actualPayrollRows ?? []).map(r => ({ status: String(r.status), completed_at: r.completed_at })),
  )
  const hasCtc = (ctcRows?.length ?? 0) > 0

  // Live preview totals for the Submission tab — computed from the InfoTech
  // table EXACTLY the way submit_director_salary_to_finance v2 computes the
  // snapshot, so what HR previews is what Finance receives.
  const liveTotals = hasActualPayroll
    ? actualRows.reduce(
        (acc, r) => ({
          gross: acc.gross + r.gross,
          payrollGross: acc.payrollGross + r.gross,
          payrollNet: acc.payrollNet + r.net,
          statutoryEr: acc.statutoryEr + r.epf_er + r.socso_er + r.eis_er,
          invoice: 0,
          saving: 0,
          directors: acc.directors + 1,
        }),
        { gross: 0, payrollGross: 0, payrollNet: 0, statutoryEr: 0, invoice: 0, saving: 0, directors: 0 },
      )
    : null

  return {
    directors, companies, ctcRows, submission, fundingRequest, hv, hvShare, actualRows, hasActualPayroll, directorState, hasCtc, liveTotals,
    gapSettings: {
      savingPct: Number(dpSettings?.saving_pct ?? 0),
      gbPct: Number(dpSettings?.gb_pct ?? 0),
    },
    gapDirectors: (directors ?? []).map(d => ({
      code: d.code,
      weightage: Number(d.weightage),
      minPayout: Number(d.min_payout),
    })),
    liveByCompany: ((liveByCompany as ByCompanyRow[] | null) ?? []).map(r => ({
      ...r,
      basic: r.basic == null ? null : Number(r.basic),
      kpi: r.kpi == null ? null : Number(r.kpi),
      allowance: r.allowance == null ? null : Number(r.allowance),
      epf_er: r.epf_er == null ? null : Number(r.epf_er),
      socso_er: r.socso_er == null ? null : Number(r.socso_er),
      eis_er: r.eis_er == null ? null : Number(r.eis_er),
      total_ctc: Number(r.total_ctc),
    })),
  }
}

export type DirectorSalaryMonth = Awaited<ReturnType<typeof readDirectorSalaryMonth>>

/** The Submission tab: the snapshot Finance has, or what would be sent right now, and where the billing-vs-payroll difference went. */
export function submissionOf({
  submission, hasActualPayroll, hasCtc, liveTotals, gapSettings, gapDirectors, payrollRows, hvShare, liveByCompany,
}: Pick<DirectorSalaryMonth, 'submission' | 'hasActualPayroll' | 'hasCtc' | 'liveTotals' | 'gapSettings' | 'gapDirectors' | 'hvShare'> & {
  payrollRows: DirectorPayrollRowData[]
  liveByCompany: ByCompanyRow[]
}) {
  const submitted = !!submission

  // Per-director payroll detail comes from the live InfoTech table (the
  // snapshot itself is aggregate-only — Finance never sees per-director
  // figures). If the live rows drift from the submitted totals, flag it.
  const livePayrollTotals = payrollRows.reduce(
    (acc, r) => ({
      gross: acc.gross + r.gross,
      net: acc.net + r.net,
      er: acc.er + r.epf_er + r.socso_er + r.eis_er,
      pcb: acc.pcb + r.pcb,
    }),
    { gross: 0, net: 0, er: 0, pcb: 0 },
  )

  // Submitted → render the snapshot; not yet → live preview of what would be
  // submitted right now.
  const byCompany: ByCompanyRow[] = submitted
    ? ((submission.by_company as ByCompanyRow[] | null) ?? []).map(r => ({
        ...r,
        basic: r.basic == null ? null : Number(r.basic),
        kpi: r.kpi == null ? null : Number(r.kpi),
        allowance: r.allowance == null ? null : Number(r.allowance),
        epf_er: r.epf_er == null ? null : Number(r.epf_er),
        socso_er: r.socso_er == null ? null : Number(r.socso_er),
        eis_er: r.eis_er == null ? null : Number(r.eis_er),
        total_ctc: Number(r.total_ctc),
      }))
    : liveByCompany
  const byCompanyTotal = byCompany.reduce((s, r) => s + r.total_ctc, 0)

  const totals: SubmissionTotals | null = submitted
    ? {
        gross: Number(submission.total_gross),
        payrollGross: Number(submission.total_payroll_gross),
        payrollNet: Number(submission.total_payroll_net),
        statutoryEr: Number(submission.total_statutory_er),
        invoice: Number(submission.total_invoice),
        saving: Number(submission.total_saving),
        directors: Number(submission.director_count),
      }
    : liveTotals

  // Where the billing-vs-payroll difference went. Derived on the fly from the
  // figures already on this tab — nothing is written to the database.
  // HOUZS Venture's own share is in the pool with the subsidiaries': its
  // departments pay it through the directors' payroll (2026-10-13).
  const hv = hvShare?.components ?? null
  const gap =
    totals && (byCompany.length > 0 || hv)
      ? calculateDirectorGap({
          poolBasic: byCompany.reduce((s, r) => s + (r.basic ?? 0), 0) + (hv?.basic ?? 0),
          poolKpi: byCompany.reduce((s, r) => s + (r.kpi ?? 0), 0) + (hv?.kpi ?? 0),
          poolAllowance: byCompany.reduce((s, r) => s + (r.allowance ?? 0), 0) + (hv?.allowance ?? 0),
          ctcEmployerStat:
            byCompany.reduce((s, r) => s + (r.epf_er ?? 0) + (r.socso_er ?? 0) + (r.eis_er ?? 0), 0) +
            (hv ? hv.employerEpf + hv.employerSocso + hv.employerEis : 0),
          payrollGross: totals.payrollGross,
          payrollEmployerStat: totals.statutoryEr,
          settings: gapSettings,
          directors: gapDirectors,
        })
      : null

  const missing: string[] = []
  if (!hasActualPayroll) missing.push('Import the InfoTech director payroll')
  if (!hasCtc) missing.push('Save the Pool Breakdown (Billing)')

  return { submitted, livePayrollTotals, byCompany, byCompanyTotal, totals, hv, gap, missing }
}
