import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission, requirePage } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatMoney } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { requireSubDepartment } from '../../../_lib/sub-departments'
import { readAllBills, type BillFilters } from '../../../_lib/all-bills-read'
import { label } from '../../../_lib/month-read'
import type { MonthOrder } from '../../../_lib/month-orders'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import workbenchStyles from '../_components/commission-workbench.module.css'
import CostGapPanel from './_components/CostGapPanel'
import AllBillsTable from './_components/AllBillsTable'

interface PageProps {
  params: Promise<{ sub: string; period: string }>
  searchParams: Promise<BillFilters>
}

/**
 * Every bill of a month, one row each.
 *
 * THE PAGE THAT ANSWERS "WHY IS HER COMMISSION THAT?". The month page and the
 * statement both read the RUN — a snapshot of figures the engine committed to —
 * which is right, and useless when the question is whether the figures started
 * from the right bills. This reads the ORDERS, so the answer is checkable
 * against the ERP document by document: the customer, the venue, the brand,
 * what was paid, whether the deposit gate holds it, and what its lines cost.
 *
 * Filters are links, not state: a person's bills are a URL somebody can send
 * to the person whose bills they are. So is an exhibition's (2026-10-03): the
 * month's *Sales exhibition* rows open here on `?fair=` and `?brand=` — a
 * brand at a fair — with `?fair=none&venue=` for a place no fair claims.
 *
 * It was also where the Open Bill pick was made (2026-09-16), until Open Bill
 * went (2026-10-31).
 */
export default async function MonthOrdersPage({ params, searchParams }: PageProps) {
  await requirePage('/revenue/[sub]/[period]/orders')
  await requirePermission('revenue')
  const { sub, period } = await params
  if (!/^\d{4}-\d{2}-01$/.test(period)) notFound()
  const filters = await searchParams
  const { staff: staffFilter, venue: venueFilter, show } = filters

  const subDept = await requireSubDepartment(sub, 'comm_cal')
  const supabase = (await createClient()) as unknown as SupabaseClient
  const {
    billRows, total, bills, held, heldValue, blind, blindValue, noCost,
    uncosted, runLocked, hasRun, commissionNote, team, brandOptions, shares, includeExcluded, monthLabel,
    person, venueName, exhibition, exhibitionTitle, subtitle, base, tranches,
  } = await readAllBills(supabase, subDept, period, filters)

  const filtered = Boolean(staffFilter) || venueFilter !== undefined || exhibition
  return (
    <div className={workbenchStyles.page}>
      <div className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>I.</em> REVENUE · {subDept.name.toUpperCase()} · {label(period).toUpperCase()}
          </div>
          <h1 className="page-title">
            {person?.employeeName ??
              // Somebody who only holds SHARES this month owns no bill to read a name from.
              shares.find(sh => sh.staffId === staffFilter)?.name ??
              (staffFilter === 'unmatched' ? 'Unmatched bills' : exhibitionTitle ?? venueName ?? 'Sales orders')}
          </h1>
          {subtitle ? <p className="text-sm mt-3">{subtitle}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {filtered ? (
            <Link
              href={show === 'all' ? `${base}?show=all` : base}
              className="bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors"
            >
              All bills
            </Link>
          ) : null}
          {/* An exhibition's bills lead back to the tab they were opened from. */}
          <Link
            href={exhibition ? `${revenuePath(subDept.slug, period)}?view=exhibition` : revenuePath(subDept.slug, period)}
            className="bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors"
          >
            {exhibition ? '← Sales exhibition' : '← The month'}
          </Link>
        </div>
      </div>

      {/* What the bills in view add up to. The sales value is the figure the
          page is opened for — the sheet's one walnut card; the two problem
          counts turn red only while they hold. */}
      <StatCards label="What these bills add up to">
        <StatCard label="Sales value" value={formatMoney(total)} icon="sales" tone="primary" />
        <StatCard label="Bills" value={String(bills)} icon="receipt" />
        <StatCard
          label={tranches ? 'Waiting for payment' : 'Waiting on a deposit'}
          value={formatMoney(heldValue)}
          icon="clock"
          note={held.length > 0 ? `${held.length} bill${held.length === 1 ? '' : 's'}` : undefined}
          tone={held.length > 0 ? 'danger' : undefined}
        />
        <StatCard
          label="Bills with no margin"
          value={String(blind.length)}
          icon="file-alert"
          note={
            blind.length > 0
              ? `${formatMoney(blindValue)} · ${noCost} line${noCost === 1 ? '' : 's'} without a cost`
              : undefined
          }
          tone={blind.length > 0 ? 'danger' : undefined}
        />
      </StatCards>

      <section>
        <div className="sect-head">
          <h2>Bills</h2>
          <span className="rule" aria-hidden />
          <span className="count">{bills} BILLS</span>
        </div>
        {billRows.length === 0 ? (
          <div className="border border-hairline rounded-card bg-surface-2 p-6 text-center">
            <p className="text-sm">No bills match.</p>
          </div>
        ) : (
          <AllBillsTable
            rows={billRows}
            team={team}
            commissionNote={commissionNote}
            initialShowExcluded={includeExcluded}
            monthLabel={monthLabel}
            hasRun={hasRun}
            brandOptions={brandOptions}
          />
        )}
      </section>

      {/* The gap is about the month, not about this filter — a code nobody can
          cost blinds whoever's bill it lands on. */}
      <CostGapPanel
        subDepartmentId={subDept.id}
        period={period}
        rows={uncosted}
        runLocked={runLocked}
      />
    </div>
  )
}

export type { MonthOrder }
