// Director Salary — v2 flow (2026-07-17): the calculation engine
// (75/25 split · 5% saving · advance) is retired. Two lines now run
// straight through to Finance:
//   1. Pool Breakdown (Billing)  — HR keys CTC per subsidiary → Save
//   2. Director Payroll (InfoTech) — actual run imported verbatim
// Submit (Submission tab) snapshots BOTH: payroll totals from the InfoTech
// table + the per-subsidiary CTC split for billing.

import { createClient } from '@/lib/supabase/server'
import { requirePermission, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { formatMoney, getPeriodMonth } from '@/lib/utils'
import type { GapDirector, GapSettings } from '@/lib/director-gap'
import dayjs from 'dayjs'
import { officeTime } from '@/lib/office-time'
import Link from 'next/link'
import CTCInputGrid from './_components/CTCInputGrid'
import CompleteDirectorSalaryButton from './_components/CompleteDirectorSalaryButton'
import ReopenDirectorSalaryButton from './_components/ReopenDirectorSalaryButton'
import DirectorPayrollActualGrid, {
  DirectorPayrollEmptyState,
  type DirectorPayrollRowData,
} from './_components/DirectorPayrollActualGrid'
import DirectorPeriodPicker from './_components/DirectorPeriodPicker'
import LedgerRow from '@/components/LedgerRow'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import type { HvShare } from '@/lib/director-hv-share'
import {
  readDirectorSalaryMonth,
  submissionOf,
  type ByCompanyRow,
  type DirectorPayrollState,
  type SubmissionTotals,
} from './_lib/month-read'

interface Props {
  searchParams: Promise<{ period?: string; tab?: string }>
}

export default async function DirectorSalaryPage({ searchParams }: Props) {
  await requirePage('/director-salary')
  const user = await requirePermission('director_salary')
  // Importing InfoTech's file changes the month: Director Salary · Edit (2026-10-08, PR2).
  const canEditMonth = canDo(user, 'director_salary', 'edit')
  const supabase = await createClient()

  const { period: rawPeriod, tab: rawTab } = await searchParams
  const period = dayjs(rawPeriod ?? getPeriodMonth()).startOf('month').format('YYYY-MM-DD')
  const periodLabel = dayjs(period).format('MMMM YYYY')
  const tab = rawTab === 'submission' ? 'submission' : 'calculation'

  const {
    directors, companies, ctcRows, submission, fundingRequest, hv, hvShare, actualRows, hasActualPayroll, directorState, hasCtc, liveTotals,
    gapSettings, gapDirectors, liveByCompany,
  } = await readDirectorSalaryMonth(supabase, period)

  const tabHref = (t: 'calculation' | 'submission') =>
    `/director-salary?period=${dayjs(period).format('YYYY-MM')}${t === 'submission' ? '&tab=submission' : ''}`

  const companyCount = companies?.length ?? 0

  return (
    <div>
      {/* Header — the month rides in the eyebrow; the picker moves it. */}
      <div className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>I.</em> DIRECTOR · SALARY ENGINE · {periodLabel.toUpperCase()}
          </div>
          <h1 className="page-title">Director Salary</h1>
        </div>
        <DirectorPeriodPicker
          period={period}
          basePath="/director-salary"
          extraQuery={tab === 'submission' ? '&tab=submission' : ''}
        />
      </div>

      {/* Tabs — Calculation | Director Payroll Submission. They are links
          (?tab=), so the rail is a <nav> and the pick is aria-current. */}
      <nav className="sheet-tabs" aria-label="Director Salary views">
        <Link href={tabHref('calculation')} aria-current={tab === 'calculation' ? 'page' : undefined}>
          Calculation
        </Link>
        <Link href={tabHref('submission')} aria-current={tab === 'submission' ? 'page' : undefined}>
          Director Payroll Submission
          {directorState.chip ? (
            <span className={`chip ${directorState.chip.tone}`}><span className="dot" />{directorState.chip.label}</span>
          ) : null}
        </Link>
      </nav>

      {tab === 'calculation' ? (
        <>
          {/* CTC Input Section — billing side */}
          <section className="mb-12">
            <div className="sect-head">
              <h2>Pool Breakdown (Billing)</h2>
              <span className="rule" aria-hidden />
              <span className="count">
                {companyCount} COMPAN{companyCount === 1 ? 'Y' : 'IES'}
              </span>
            </div>

            <CTCInputGrid
              directors={(directors ?? []).map(d => ({
                id: d.id,
                code: d.code,
                name: d.name ?? d.code,
              }))}
              companies={(companies ?? []).map(c => ({
                id: c.id,
                name: c.name,
                short_code: c.short_code,
                director_heads: Number(c.director_heads ?? 1),
              }))}
              existingCTC={(ctcRows ?? []).map(r => ({
                director_id: r.director_id,
                company_id: r.company_id,
                basic: Number(r.basic),
                kpi: Number(r.kpi),
                allowance: Number(r.allowance),
                employer_epf: r.employer_epf ? Number(r.employer_epf) : null,
                employer_socso: r.employer_socso ? Number(r.employer_socso) : null,
                employer_eis: r.employer_eis ? Number(r.employer_eis) : null,
                total_ctc: r.total_ctc ? Number(r.total_ctc) : null,
                er_manual: r.er_manual === true,
              }))}
              period={period}
              hv={hv}
            />
          </section>

          {/* Director Payroll (InfoTech actual) — payroll side */}
          <section className="mb-12">
            <div className="sect-head">
              <h2>Director Payroll (InfoTech)</h2>
              <span className="rule" aria-hidden />
              <span className="count">
                {actualRows.length} DIRECTOR{actualRows.length === 1 ? '' : 'S'}
              </span>
            </div>
            {canEditMonth ? (
              <div className="flex sm:justify-end -mt-2 mb-5">
                <Link
                  href={`/director-salary/import?period=${dayjs(period).format('YYYY-MM')}`}
                  className="shrink-0 bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors"
                >
                  Import InfoTech →
                </Link>
              </div>
            ) : null}

            {actualRows.length === 0 ? (
              <DirectorPayrollEmptyState period={period} canImport={canEditMonth} />
            ) : (
              <DirectorPayrollActualGrid rows={actualRows} period={period} />
            )}
          </section>
        </>
      ) : (
        <SubmissionTab
          period={period}
          periodLabel={periodLabel}
          submission={submission}
          fundingRequest={fundingRequest ?? null}
          hasActualPayroll={hasActualPayroll}
          hasCtc={hasCtc}
          liveTotals={liveTotals}
          state={directorState}
          gapSettings={gapSettings}
          gapDirectors={gapDirectors}
          payrollRows={actualRows}
          hvShare={hvShare}
          liveByCompany={liveByCompany}
        />
      )}
    </div>
  )
}

// Sum a component column for the totals row — '—' when no row carries the
// breakdown (legacy snapshots written before the component fields existed).
function sumOrDash(rows: ByCompanyRow[], pick: (r: ByCompanyRow) => number | null | undefined) {
  const vals = rows.map(pick).filter((v): v is number => v != null)
  if (vals.length === 0) return '—'
  return formatMoney(vals.reduce((s, v) => s + v, 0))
}

// ─── Director Payroll Submission tab ─────────────────────────────────────────
// v2: payroll totals come from director_monthly_payroll (InfoTech actuals);
// the per-subsidiary split still comes from director_ctc. Both must exist
// before Submit is enabled. Transparency rule: every total the RPC writes is
// previewed here by-source BEFORE submitting.
function SubmissionTab({
  period,
  periodLabel,
  submission,
  fundingRequest,
  hasActualPayroll,
  hasCtc,
  liveTotals,
  state,
  gapSettings,
  gapDirectors,
  payrollRows,
  hvShare,
  liveByCompany,
}: {
  period: string
  periodLabel: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  submission: any
  fundingRequest: { id: string; amount: number; status: string } | null
  hasActualPayroll: boolean
  hasCtc: boolean
  liveTotals: SubmissionTotals | null
  state: DirectorPayrollState
  gapSettings: GapSettings
  gapDirectors: GapDirector[]
  payrollRows: DirectorPayrollRowData[]
  /** HOUZS Venture's own share (2026-10-13): part of the pool, paid by its departments. */
  hvShare: HvShare | null
  liveByCompany: ByCompanyRow[]
}) {
  const { submitted, livePayrollTotals, byCompany, byCompanyTotal, totals, hv, gap, missing } = submissionOf({
    submission, hasActualPayroll, hasCtc, liveTotals, gapSettings, gapDirectors, payrollRows, hvShare, liveByCompany,
  })

  return (
    <div>
      {/* Status + CTA strip. The month is in the page eyebrow above. */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h2 className="sheet-heading">{state.heading}</h2>
          {state.withFinance > 0 || state.completed > 0 ? (
            <p className="sheet-subtitle">
              {state.detail}{' '}
              <Link href={`/hr-costing/payroll/${period}`} className="text-accent hover:text-accent-hover">
                HR › Payroll →
              </Link>
            </p>
          ) : missing.length > 0 ? (
            <p className="sheet-subtitle">To complete: {missing.join(' · ')}</p>
          ) : null}
          {submitted && submission ? (
            <p className="sheet-subtitle">
              Billing snapshot {officeTime(submission.submitted_at).format('D MMM YYYY HH:mm')}
            </p>
          ) : null}
          {fundingRequest ? (
            <p className="sheet-subtitle flex flex-wrap items-center gap-2">
              <span>Funding request {formatMoney(Number(fundingRequest.amount))} (filed from this page, before batches)</span>
              <FundingRequestStatus status={fundingRequest.status} />
            </p>
          ) : null}
        </div>
        <div className="shrink-0 flex flex-col items-end gap-2">
          {state.draft > 0 && (
            <CompleteDirectorSalaryButton
              period={period}
              totalGross={totals?.gross ?? 0}
              disabled={missing.length > 0}
              disabledHint={missing.length > 0 ? missing.join(' · ') : undefined}
            />
          )}
          {state.completed > 0 && <ReopenDirectorSalaryButton period={period} />}
        </div>
      </div>

      {/* Totals — payroll side (InfoTech actuals). Total gross is what
          Submit sends, so it is the row's one walnut card. */}
      {totals && (
        <StatCards label={`Director payroll totals for ${periodLabel}`}>
          <StatCard
            label="Total gross (InfoTech)"
            value={formatMoney(totals.gross)}
            icon="coin"
            tone="primary"
            note={submitted ? 'As submitted to Finance' : 'Live preview'}
          />
          <StatCard label="Net to directors" value={formatMoney(totals.payrollNet)} icon="bank" />
          <StatCard label="Employer statutory" value={formatMoney(totals.statutoryEr)} icon="shield" note="EPF + SOCSO + EIS" />
          <StatCard label="Directors" value={String(totals.directors)} icon="people" />
        </StatCards>
      )}

      {/* Billing vs Payroll reconciliation — the two lines never tally, and
          this is where the difference goes. Derived live from the figures
          above (rates from dp_settings); nothing is persisted. */}
      {gap && (
        <section className="mb-12">
          <div className="sect-head">
            <h2>Billing vs Payroll — Where the Difference Went</h2>
            <span className="rule" aria-hidden />
            <span className="count">NOT STORED</span>
          </div>

          {/* The difference is what this section explains, so it is the
              row's walnut card. */}
          <StatCards label="Billing against payroll">
            <StatCard
              label={hv ? 'Subsidiaries + HOUZS Venture' : 'Billed to subsidiaries'}
              value={formatMoney(gap.ctcTotal)}
              icon="receipt"
              note={`Gross ${formatMoney(gap.ctcGross)} + ER stat`}
            />
            <StatCard label="Actually paid out" value={formatMoney(gap.cashOut)} icon="wallet" note="InfoTech gross + ER stat" />
            <StatCard label="Difference" value={formatMoney(gap.gap)} icon="swap" tone="primary" note="Stays in the HV account" />
          </StatCards>

          <div className="overflow-x-auto">
            <table className="ledger-table [&_td.num]:whitespace-nowrap">
              <thead>
                <tr>
                  <th>Bucket</th>
                  <th>What it is</th>
                  <th className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-medium">
                    {gap.saving > 0 ? `${gapSettings.savingPct}% Saving` : 'Saving'}
                  </td>
                  <td>Held back on the directors&rsquo; behalf — never left HV</td>
                  <td className="num">{formatMoney(gap.saving)}</td>
                </tr>
                <tr>
                  <td className="font-medium">{100 - gapSettings.gbPct}% Billing Invoice</td>
                  <td>Accrues on the outsource side — not part of this payroll</td>
                  <td className="num">{formatMoney(gap.billing25)}</td>
                </tr>
                <tr>
                  <td className="font-medium">Advance fronted by HV</td>
                  <td>
                    Payroll ran above the pool&rsquo;s {gapSettings.gbPct}% share (
                    {formatMoney(gap.totalPay75)}) — HV covered the shortfall
                  </td>
                  <td className="num">
                    <span className="neg">({formatMoney(gap.advanceCash)})</span>
                  </td>
                </tr>
                <tr>
                  <td className="font-medium">Employer Statutory Surplus</td>
                  <td>ER statutory billed to subsidiaries exceeded what payroll actually paid</td>
                  <td className="num">{formatMoney(gap.statutorySurplus)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td className="font-bold">Accounted for</td>
                  <td />
                  <td className="num font-bold">
                    {formatMoney(
                      gap.saving + gap.billing25 - gap.advanceCash + gap.statutorySurplus,
                    )}
                  </td>
                </tr>
                {/* The residual between the buckets and the difference — a
                    quiet line under the total, not a second total. */}
                {Math.abs(gap.residual) >= 0.01 && (
                  <tr>
                    <td><span className="font-normal">Rounding</span></td>
                    <td />
                    <td className="num"><span className="font-normal">{formatMoney(gap.residual)}</span></td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>

          {/* Per-director view of the advance — the ledger figure differs from
              the cash figure whenever someone's share clears their fixed pay. */}
          <div className="overflow-x-auto mt-8">
            <table className="ledger-table [&_td.num]:whitespace-nowrap">
              <thead>
                <tr>
                  <th>Director</th>
                  <th className="right">Pool share ({gapSettings.gbPct}%)</th>
                  <th className="right m-hide">Fixed salary</th>
                  <th className="right m-hide">Vr KPI</th>
                  <th className="right m-hide">{100 - gapSettings.gbPct}% Billing</th>
                  <th className="lt-toggle" aria-hidden />
                </tr>
              </thead>
              <tbody>
                {gap.perDirector.map(d => (
                  <LedgerRow key={d.code}>
                    <td className="font-medium">{d.code}</td>
                    <td className="num">{formatMoney(d.totalPay)}</td>
                    <td className="num m-hide" data-label="Fixed salary">{formatMoney(d.fixed)}</td>
                    <td className="num m-hide" data-label="Vr KPI">
                      {d.vrKpi < 0 ? (
                        <span className="neg">({formatMoney(Math.abs(d.vrKpi))})</span>
                      ) : (
                        <span className="text-ledger">{formatMoney(d.vrKpi)}</span>
                      )}
                    </td>
                    <td className="num m-hide" data-label={`${100 - gapSettings.gbPct}% Billing`}>{formatMoney(d.billing25)}</td>
                  </LedgerRow>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="font-bold">Total</td>
                  <td className="num font-bold">{formatMoney(gap.totalPay75)}</td>
                  <td className="num m-hide">
                    {formatMoney(gap.perDirector.reduce((s, d) => s + d.fixed, 0))}
                  </td>
                  <td className="num m-hide">
                    <span className="neg">({formatMoney(gap.advanceLedger)})</span>
                  </td>
                  <td className="num m-hide">{formatMoney(gap.billing25)}</td>
                  <td className="lt-toggle" aria-hidden />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* Director Payroll (InfoTech) — per-director detail. Shown here for
          HR/Principal; the snapshot Finance receives stays aggregate-only. */}
      <section className="mb-12">
        <div className="sect-head">
          <h2>Director Payroll (InfoTech)</h2>
          <span className="rule" aria-hidden />
          <span className="count">
            {payrollRows.length} DIRECTOR{payrollRows.length === 1 ? '' : 'S'}
          </span>
        </div>
        {payrollRows.length === 0 ? (
          <div className="border border-hairline rounded-card bg-surface-2 p-6 text-center">
            <p className="text-sm">
              No InfoTech payroll imported for this period yet — import on the Calculation tab.
            </p>
          </div>
        ) : (
          <>
            {submitted && totals &&
              (Math.abs(livePayrollTotals.gross - totals.gross) > 0.01 ||
                Math.abs(livePayrollTotals.net - totals.payrollNet) > 0.01) && (
                <div className="sheet-warning">
                  ⚠ The InfoTech figures changed after this submission — Reopen for edits and
                  submit again so Finance sees the current numbers.
                </div>
              )}
            <div className="table-frame">
              <div className="table-frame-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Director</th>
                      <th className="right m-hide">Gross</th>
                      <th className="right m-hide">EPF ER</th>
                      <th className="right m-hide">SOCSO+EIS ER</th>
                      <th className="right m-hide">PCB</th>
                      <th className="right">Net</th>
                      <th className="lt-toggle" aria-hidden />
                    </tr>
                  </thead>
                  <tbody>
                    {payrollRows.map(r => (
                      <LedgerRow key={r.id}>
                        <td>
                          <div className="font-medium">{r.director_code ?? r.employee_name}</div>
                          <div className="text-[11px] mt-0.5">{r.employee_name}</div>
                        </td>
                        <td className="num m-hide" data-label="Gross">{formatMoney(r.gross)}</td>
                        <td className="num m-hide" data-label="EPF ER">{formatMoney(r.epf_er)}</td>
                        <td className="num m-hide" data-label="SOCSO+EIS ER">{formatMoney(r.socso_er + r.eis_er)}</td>
                        <td className="num m-hide" data-label="PCB">{formatMoney(r.pcb)}</td>
                        <td className="num font-bold">{formatMoney(r.net)}</td>
                      </LedgerRow>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="font-bold">Total</td>
                      <td className="num m-hide">{formatMoney(livePayrollTotals.gross)}</td>
                      <td className="num m-hide">
                        {formatMoney(payrollRows.reduce((s, r) => s + r.epf_er, 0))}
                      </td>
                      <td className="num m-hide">
                        {formatMoney(payrollRows.reduce((s, r) => s + r.socso_er + r.eis_er, 0))}
                      </td>
                      <td className="num m-hide">{formatMoney(livePayrollTotals.pcb)}</td>
                      <td className="num font-bold">{formatMoney(livePayrollTotals.net)}</td>
                      <td className="lt-toggle" aria-hidden />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Per-subsidiary contribution — what Finance bills each company */}
      <section>
        <div className="sect-head">
          <h2>Per-Subsidiary Contribution</h2>
          <span className="rule" aria-hidden />
          <span className="count">
            {byCompany.length} COMPAN{byCompany.length === 1 ? 'Y' : 'IES'}
          </span>
        </div>
        {byCompany.length === 0 ? (
          <div className="border border-hairline rounded-card bg-surface-2 p-6 text-center">
            <p className="text-sm">
              No CTC entered for this period yet — fill the Pool Breakdown grid on the Calculation tab.
            </p>
          </div>
        ) : (
          <div className="table-frame">
            <div className="table-frame-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Subsidiary</th>
                    <th className="right m-hide">Basic</th>
                    <th className="right m-hide">KPI</th>
                    <th className="right m-hide">Allowance</th>
                    <th className="right m-hide">EPF ER</th>
                    <th className="right m-hide">SOCSO ER</th>
                    <th className="right m-hide">EIS ER</th>
                    <th className="right">Total</th>
                    <th className="lt-toggle" aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {byCompany.map(r => (
                    <LedgerRow key={r.company_id}>
                      <td>
                        <div className="font-medium">{r.company_short_code}</div>
                        <div className="text-[11px] mt-0.5">{r.company_name}</div>
                      </td>
                      <td className="num m-hide" data-label="Basic">{r.basic == null ? '—' : formatMoney(r.basic)}</td>
                      <td className="num m-hide" data-label="KPI">{r.kpi == null ? '—' : formatMoney(r.kpi)}</td>
                      <td className="num m-hide" data-label="Allowance">{r.allowance == null ? '—' : formatMoney(r.allowance)}</td>
                      <td className="num m-hide" data-label="EPF ER">{r.epf_er == null ? '—' : formatMoney(r.epf_er)}</td>
                      <td className="num m-hide" data-label="SOCSO ER">{r.socso_er == null ? '—' : formatMoney(r.socso_er)}</td>
                      <td className="num m-hide" data-label="EIS ER">{r.eis_er == null ? '—' : formatMoney(r.eis_er)}</td>
                      <td className="num font-bold">{formatMoney(r.total_ctc)}</td>
                    </LedgerRow>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="font-bold">Total</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.basic)}</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.kpi)}</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.allowance)}</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.epf_er)}</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.socso_er)}</td>
                    <td className="num m-hide">{sumOrDash(byCompany, r => r.eis_er)}</td>
                    <td className="num font-bold">{formatMoney(byCompanyTotal)}</td>
                    <td className="lt-toggle" aria-hidden />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* HOUZS Venture's own share (2026-10-13): no invoice to a subsidiary —
          it is payroll its departments pay, carried by the directors' batch. */}
      {hvShare ? <HvShareSection share={hvShare} directorsSent={state.withFinance > 0} /> : null}
    </div>
  )
}

function HvShareSection({ share, directorsSent }: { share: HvShare; directorsSent: boolean }) {
  const carried = share.status === 'in_payroll'
  return (
    <section className="mt-12">
      <div className="sect-head">
        <h2>HOUZS Venture&rsquo;s Share</h2>
        <span className="rule" aria-hidden />
        <span className="count">
          {share.lines.length} DEPARTMENT{share.lines.length === 1 ? '' : 'S'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {carried ? (
          <span className="chip ledger">
            <span className="dot" />
            In payroll #{share.batchNo ?? '?'}
            {share.batchSubmittedAt ? ` · ${officeTime(share.batchSubmittedAt).format('D MMM YYYY')}` : ''}
          </span>
        ) : directorsSent ? (
          <span className="chip">
            <span className="dot" />
            Directors sent
          </span>
        ) : (
          <span className="chip alert">
            <span className="dot" />
            Waits for payroll
          </span>
        )}
      </div>
      <div className="table-frame">
        <div className="table-frame-scroll">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Department</th>
                {share.splitMode === 'percent' ? <th className="right">Share</th> : null}
                <th className="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {share.lines.map(l => (
                <tr key={l.departmentId}>
                  <td>
                    <span className="font-medium">{l.department}</span>
                    {l.stays ? (
                      <span className="chip ml-2" title="The Director pool pays this part with the rest of the directors' pay">
                        <span className="dot" />
                        Director pool
                      </span>
                    ) : null}
                  </td>
                  {share.splitMode === 'percent' ? (
                    <td className="num">{l.pct == null ? '—' : `${Number(l.pct.toFixed(4))}%`}</td>
                  ) : null}
                  <td className="num">{formatMoney(l.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-bold">Total</td>
                {share.splitMode === 'percent' ? <td className="num">100%</td> : null}
                <td className="num font-bold">{formatMoney(share.totalCtc)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  )
}

// A funding request's state is a word on a wash, in the colour its words
// always carried: amber while Finance has it, neutral while the PV waits on
// Principal, green once the funds are staged.
function FundingRequestStatus({ status }: { status: string }) {
  if (status === 'submitted')
    return <span className="chip alert"><span className="dot" />awaiting Finance</span>
  if (status === 'pv_generated')
    return <span className="chip info"><span className="dot" />PV generated — awaiting Principal</span>
  return <span className="chip ledger"><span className="dot" />completed — funds staged</span>
}
