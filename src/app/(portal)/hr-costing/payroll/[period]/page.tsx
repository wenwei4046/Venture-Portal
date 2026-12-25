import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requirePermission, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { sees } from '@/lib/sensitive'
import { formatMoney, formatIntlDate } from '@/lib/utils'
import { OFFICE_TZ } from '@/lib/office-clock'
import { batchesHeadline, closeReadiness, statusCounts, submitPreview } from '@/lib/payroll-lifecycle'
import { lifecycleOf, payrollTotals, readPayrollMonth } from '../_lib/month-read'
import PayrollGrid from '../_components/PayrollGrid'
import CopyFromLastMonthButton from '../_components/CopyFromLastMonthButton'
import CreatePeriodButton from '../_components/CreatePeriodButton'
import SubmitToFinanceButton from '../_components/SubmitToFinanceButton'
import SaveAllButton from '../_components/SaveAllButton'
import TotalCloseButton from '../_components/TotalCloseButton'
import PayrollBatches from '../_components/PayrollBatches'
import { PayrollDraftProvider } from '../_components/PayrollDraftContext'
import MoreActionsDropdown from '../_components/MoreActionsDropdown'
import { deletePayrollPeriod } from '../actions'
import PeriodPicker from '../_components/PeriodPicker'
import { StatCard, StatCards } from '@/components/sheet/StatCard'

interface PageProps {
  params: Promise<{ period: string }>
}

function formatPeriodLabel(period: string): string {
  const d = new Date(period + 'T00:00:00Z')
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/**
 * HR › Payroll for one month — the unified Payroll (2026-09-27).
 *
 * Everybody's pay on one grid: staff keyed here, the Revenue team closed on
 * Comm Cal, Directors Completed on Director Salary. Each person moves
 * draft → completed → submitted → paid; Submit to Finance sends the Completed
 * as a batch and stays pressable for the next one; where each batch's money
 * stands is shown beside it (Submissions), never on the button. Right-click
 * somebody already sent to Resubmit them or add a Second payroll; Total Close ends the month.
 */
export default async function PayrollGridPage({ params }: PageProps) {
  await requirePage('/hr-costing/payroll/[period]')
  const user = await requirePermission('hr_costing')
  // Opening the month or importing it raises rows; copying last month edits
  // them (2026-10-08, PR2).
  const canRaiseRows = canDo(user, 'hr_costing', 'create')
  const canEditRows = canDo(user, 'hr_costing', 'edit')
  const { period } = await params
  if (!/^\d{4}-\d{2}-01$/.test(period)) notFound()

  const supabase = await createClient()
  const monthName = formatPeriodLabel(period)

  const { monthStatus, closed, staffRows, directors, gridRows } = await readPayrollMonth(supabase, period)

  if (gridRows.length === 0) {
    return (
      <div>
        <div className="page-head">
          <div>
            <div className="page-eyebrow">
              <em>I.</em> HR · PAYROLL · {monthName.toUpperCase()}
            </div>
            <h1 className="page-title">{monthName}</h1>
          </div>
          <div className="flex flex-col items-end gap-3">
            <PeriodPicker period={period} />
          </div>
        </div>
        {/* Act on THIS month directly — create draft rows from the staff
            master, or import the InfoTech file for this period. */}
        <div className="border border-hairline rounded-card bg-surface-2 p-6 text-center mb-12">
          <p className="text-sm mb-4">No staff rows for this period yet.</p>
          <div className="flex items-start justify-center gap-3 flex-wrap">
            {closed || !canRaiseRows ? null : <CreatePeriodButton period={period} />}
            {canRaiseRows ? (
              <Link
                href={`/hr-costing/payroll/${period}/import`}
                className="bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors"
              >
                Import InfoTech →
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  const lifecycle = lifecycleOf(gridRows)
  const preview = submitPreview(lifecycle)
  const counts = statusCounts(lifecycle)
  const readiness = closeReadiness(lifecycle, !!closed)
  const headline = batchesHeadline(monthStatus.batches)
  const standingBatches = monthStatus.batches.filter(b => b.status === 'submitted').length

  const { totalCtc, ...totals } = payrollTotals(staffRows, directors)
  const peopleNote = `${totals.staff} staff${totals.directors > 0 ? ` · ${totals.directors} director${totals.directors > 1 ? 's' : ''}` : ''}`

  return (
    <PayrollDraftProvider>
    <div>
      <div className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>I.</em> HR · PAYROLL · {monthName.toUpperCase()}
          </div>
          <h1 className="page-title">{monthName}</h1>
          <p className="pay-status-line text-sm mt-3">
            <span>{peopleNote}</span>
            {closed ? (
              <span className="chip ledger"><span className="dot" />Closed for good · {formatIntlDate(new Date(closed.at), { day: 'numeric', month: 'short', year: 'numeric', timeZone: OFFICE_TZ })}{closed.by ? ` · ${closed.by}` : ''}</span>
            ) : (
              <>
                {counts.draft > 0 && <span className="chip"><span className="dot" />{counts.draft} draft</span>}
                {counts.completed > 0 && <span className="chip accent"><span className="dot" />{counts.completed} completed</span>}
                {counts.submitted > 0 && <span className="chip alert"><span className="dot" />{counts.submitted} with Finance</span>}
                {counts.paid > 0 && <span className="chip ledger"><span className="dot" />{counts.paid} paid</span>}
                {counts.topups > counts.secondPayrolls && <span className="chip accent"><span className="dot" />{counts.topups - counts.secondPayrolls} resubmitting</span>}
                {counts.secondPayrolls > 0 && <span className="chip accent"><span className="dot" />{counts.secondPayrolls} second payroll</span>}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <PeriodPicker period={period} />
          <div className="flex items-start gap-2 flex-wrap justify-end">
            {!closed && <SaveAllButton />}
            {!closed && <SubmitToFinanceButton period={period} preview={preview} />}
            <TotalCloseButton
              period={period}
              monthName={monthName}
              readiness={readiness}
              closed={closed}
              canReopen={user.role === 'principal'}
            />
          </div>
        </div>
      </div>

      {/* Secondary actions. Import is always available; Copy-from-last only
          while nothing of the month has gone to Finance, since it overwrites. */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-2">
          {!closed && canRaiseRows && (
            <Link
              href={`/hr-costing/payroll/${period}/import`}
              className="bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-3 py-2 rounded-control transition-colors"
            >
              Import InfoTech
            </Link>
          )}
          {!closed && canEditRows && standingBatches === 0 && <CopyFromLastMonthButton period={period} />}
          <Link
            href={`/hr-costing/allocation/${period}`}
            className="bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-3 py-2 rounded-control transition-colors"
            title="Split each employee's cost across subsidiaries for billing"
          >
            Billing Allocation
          </Link>
        </div>
        <MoreActionsDropdown
          dangerAction={
            !closed && standingBatches === 0 && staffRows.length > 0
              ? {
                  label: 'Delete imported / manual draft rows',
                  confirmText:
                    `Delete imported and manual draft payroll rows for ${monthName}? Revenue commission rows stay linked to Commission Calculation. ` +
                    `This wipes the whole month — use it for test/wrongly-created periods. ` +
                    `Re-create via Import InfoTech or Create Period.`,
                  action: deletePayrollPeriod.bind(null, period),
                }
              : undefined
          }
          // The files need the real numbers (2026-10-09, PR4, choice A): the
          // bank file the account numbers, the statutory files the NRICs — so
          // each is offered only where that tick is the viewer's.
          actions={[
            ...(sees(user, 'bank')
              ? [{ label: 'Bank CSV (Alliance Bank)', href: `/hr-costing/payroll/${period}/bank-transfer?format=alliance`, title: 'Bulk payment file for the Alliance Bank portal' }]
              : []),
            ...(sees(user, 'nric')
              ? [
                  { label: 'KWSP file', href: `/hr-costing/payroll/${period}/statutory?file=kwsp` },
                  { label: 'SOCSO file', href: `/hr-costing/payroll/${period}/statutory?file=socso` },
                  { label: 'EIS file', href: `/hr-costing/payroll/${period}/statutory?file=eis` },
                  { label: 'LHDN CP39 file', href: `/hr-costing/payroll/${period}/statutory?file=pcb` },
                ]
              : []),
          ]}
        />
      </div>

      {/* Staff + Directors. Total CTC leads: HV's full cost and what Finance funds. */}
      <StatCards label={`Payroll totals for ${monthName}`}>
        <StatCard label="Total CTC" value={formatMoney(totalCtc)} icon="coin" tone="primary" note="Gross + employer statutory" />
        <StatCard label="Total gross" value={formatMoney(totals.gross)} icon="wallet" note={peopleNote} />
        <StatCard label="Total net" value={formatMoney(totals.net)} icon="bank" note="To the bank" />
        <StatCard label="EPF ER" value={formatMoney(totals.epf_er)} icon="shield" note="Employer" />
        <StatCard label="SOCSO + EIS ER" value={formatMoney(totals.socso_er + totals.eis_er)} icon="layers" note="Employer" />
        <StatCard label="Total PCB" value={formatMoney(totals.pcb)} icon="receipt" note="Tax withheld" />
      </StatCards>

      {monthStatus.batches.length > 0 && (
        <PayrollBatches period={period} batches={monthStatus.batches} headline={headline} closed={!!closed} />
      )}

      <PayrollGrid rows={gridRows} period={period} monthClosed={!!closed} />
    </div>
    </PayrollDraftProvider>
  )
}
