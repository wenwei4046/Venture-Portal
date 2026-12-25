import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requirePermission, requirePage } from '@/lib/auth'
import { sees } from '@/lib/sensitive'
import { getPeriodMonth } from '@/lib/utils'
import { readPaymentMonth, startPaymentReads } from './_lib/month-read'
import MonthRail from './_components/MonthRail'
import PaymentBoard from './_components/PaymentBoard'
import './payment-statement.css'

/** HR Payment: a monthly statement above separate Salary and Statutory tabs. */
export default async function HRPaymentPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requirePage('/hr-costing/payment')
  // ?period=YYYY-MM-01 — a payroll cycle often finishes in the FOLLOWING
  // calendar month (August's payout ran on 5 September).
  const { period: periodParam } = await searchParams
  const period = /^\d{4}-\d{2}-01$/.test(periodParam ?? '') ? (periodParam as string) : getPeriodMonth()

  // The cycle and the rail's runs are asked for while the permission is
  // checked (payment_cycle refuses a reader without it on its own); nothing is
  // read from them unless the check passes (2026-09-26: one round trip fewer).
  const supabase = await createClient()
  const firstReads = startPaymentReads(supabase, period)
  const viewer = await requirePermission('hr_costing')
  const {
    cycle, run, fs, rail, groups, rows, totals, band, phase, staffFunded, dirFunded, today, defaultDate, headline, ms, variances, facts,
    periodLabel, periodRange, prevMonthName,
  } = await readPaymentMonth(supabase, period, firstReads)

  // Funding is filed per batch on HR › Payroll (unified Payroll, 2026-09-27);
  // here it is a count and a way there.
  const fundingSlot = run ? (
    <Link href={`/hr-costing/payroll/${period}`} className="pay-btn sec" title="Each batch's funding request lives with the batch on HR › Payroll">
      {fs?.batches ? `${fs.batches_funded ?? 0} of ${fs.batches} batch${fs.batches === 1 ? '' : 'es'} funded` : 'Funding requests'} · Payroll →
    </Link>
  ) : null

  return (
    <div className="pay-board payment-statement">
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><em>I.</em> HR · Monthly payment statement</div>
          <h1 className="page-title">Payment</h1>
          <p className="text-sm mt-3">
            {periodLabel} · {totals.people > 0 ? `${totals.staffCount} staff + ${totals.directorCount} directors` : 'no payroll yet'}
          </p>
        </div>
        <MonthRail months={rail} />
      </div>

      <PaymentBoard
        key={period}
        seesBank={sees(viewer, 'bank')}
        period={period}
        periodLabel={periodLabel}
        periodRange={periodRange}
        prevMonthName={prevMonthName}
        groups={groups}
        rows={rows}
        statutoryCoverage={cycle.statutory_coverage}
        totals={totals}
        band={band}
        headline={headline}
        milestones={ms}
        variances={variances}
        facts={facts}
        phase={phase}
        staffFunded={staffFunded}
        directorsFunded={dirFunded}
        payoutBank={cycle.payout_bank}
        today={today}
        defaultDate={defaultDate}
        fundingSlot={fundingSlot}
      />
    </div>
  )
}
