import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requirePermission, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { formatMoney } from '@/lib/utils'
import PeriodPicker from '../../payroll/_components/PeriodPicker'
import AllocationEditor from '../_components/AllocationEditor'
import CopyAllocationsButton from '../_components/CopyAllocationsButton'
import MovedIntoCard from '../_components/MovedIntoCard'
import { readAllocationMonth } from '../_lib/month-read'
import { StatCard, StatCards } from '@/components/sheet/StatCard'

interface PageProps {
  params: Promise<{ period: string }>
}

function formatPeriodLabel(period: string): string {
  const d = new Date(period + 'T00:00:00Z')
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// Staff billing allocation editor — HR splits each employee's employer cost
// (gross + EPF/SOCSO/EIS ER, the same CTC basis Finance bills) across
// subsidiaries by %. The remainder is HV's own share and is never billed.
// Finance reads the aggregate per dept × company on /billing (RPC
// get_staff_billing_allocation) — no names, no individual salaries.
//
// One card per payroll row of the month in a COST-CENTER department, in the
// Payroll grid's order (2026-09-30): every split row belongs to a payroll row,
// and a centralized department (Director, Marketing, Revenue) bills by invoice
// instead of being split, so its people are named in the header rather than
// listed (`allocationRoster`). A card locks with its payroll row: Completed,
// with Finance or paid, the split stays as it left (`splitLock`).
//
// 2026-11-03 (method B — the user: "我说的意思是example 从director office split
// 薪水去hr, 也要开一张bill"): part of a person's cost may go to another
// department (+ Department), billed by an internal invoice. Centralized
// departments' people are listed now too, folded by department, with
// + Department only; and each receiving cost center with something moved in
// gets a "Moved into" card for its Bill to %.
export default async function AllocationPage({ params }: PageProps) {
  await requirePage('/hr-costing/allocation/[period]')
  const user = await requirePermission('hr_costing')
  const { period } = await params

  if (!/^\d{4}-\d{2}-01$/.test(period)) notFound()

  const supabase = await createClient()
  const {
    lastMonth, monthClosed, companies, departments, billToOf, everyone, staff, costCenterStaff, staffWithAlloc, lockedCount, openCount,
    totalCost, billedTotal, movedTotal, hvTotal, movedInto,
  } = await readAllocationMonth(supabase, period)
  // Editable by whoever edits payroll (HR Costing · Edit — the writes ask the
  // same; it was the HR kind until 2026-10-09, Q7).
  const readOnly = !canDo(user, 'hr_costing', 'edit')

  return (
    <div>
      <Link
        href={`/hr-costing/payroll/${period}`}
        className="text-sm hover:text-accent transition-colors"
      >
        ← Back to Payroll
      </Link>
      <div className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>II.</em> HR · BILLING ALLOCATION · {formatPeriodLabel(period).toUpperCase()}
          </div>
          <h1 className="page-title">Billing Allocation</h1>
          <p className="text-sm mt-3">
            {staff.length === 0 ? (
              everyone.length === 0 ? 'No payroll rows for this period.' : 'Nobody to split this month.'
            ) : (
              <>
                {staffWithAlloc} of {costCenterStaff.length} staff allocated
                {lockedCount > 0 &&
                  ` · ${lockedCount === costCenterStaff.length ? 'all' : lockedCount} locked with their payroll`}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <PeriodPicker period={period} basePath="/hr-costing/allocation" />
          {/* Copy fills only people whose split can still change. */}
          {!readOnly && openCount > 0 && <CopyAllocationsButton period={period} />}
        </div>
      </div>

      {staff.length === 0 ? (
        <div className="border border-hairline rounded-card bg-surface-2 px-6 py-12 text-center">
          {/* `.sheet-heading` owns its margin, so the air sits on its neighbours. */}
          <h2 className="sheet-heading">
            Nothing to allocate for {formatPeriodLabel(period)}.
          </h2>
          <p className="text-sm mt-2 mb-6 max-w-md mx-auto">
            {everyone.length === 0
              ? "The allocation splits each employee's payroll cost across subsidiaries, so it needs the month's payroll rows first."
              : 'Everybody on this payroll is in a centralized department — billed by invoice, not split.'}
          </p>
          <Link
            href={`/hr-costing/payroll/${period}`}
            className="inline-block bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors"
          >
            Go to Payroll →
          </Link>
        </div>
      ) : (
        <>
          {/* The month in four figures. The employer cost is what the page
              splits, so it is the sheet's one walnut card; the last two are
              where that cost goes. */}
          <StatCards label={`Billing allocation for ${formatPeriodLabel(period)}`}>
            <StatCard
              label="Total employer cost"
              value={formatMoney(totalCost)}
              icon="coin"
              tone="primary"
              note="Gross + employer statutory"
            />
            <StatCard
              label="Staff allocated"
              value={`${staffWithAlloc} / ${costCenterStaff.length}`}
              icon="people"
              note={lockedCount > 0 ? `${lockedCount} locked with their payroll` : undefined}
            />
            <StatCard
              label="Billed to subsidiaries"
              value={formatMoney(billedTotal)}
              icon="building"
              note={movedTotal > 0 ? `${formatMoney(movedTotal)} to departments` : undefined}
            />
            <StatCard
              label="HV — Venture own share"
              value={formatMoney(hvTotal)}
              icon="briefcase"
              note="Not billed"
            />
          </StatCards>

          <AllocationEditor
            period={period}
            staff={staff}
            companies={companies ?? []}
            departments={departments}
            readOnly={readOnly}
          />

          {movedInto.length > 0 && (
            <section className="mt-8">
              <div className="sect-head">
                <h2>Moved into departments</h2>
                <span className="rule" aria-hidden />
                <span className="count">{movedInto.length} {movedInto.length === 1 ? 'DEPARTMENT' : 'DEPARTMENTS'}</span>
              </div>
              <div className="space-y-3">
                {movedInto.map(({ department, incoming }) => (
                  <MovedIntoCard
                    key={department.id}
                    period={period}
                    department={{ id: department.id, name: department.name }}
                    incoming={incoming}
                    billTo={billToOf(department.id, period)}
                    lastMonthBillTo={billToOf(department.id, lastMonth)}
                    companies={companies ?? []}
                    readOnly={readOnly}
                    locked={monthClosed === true}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
