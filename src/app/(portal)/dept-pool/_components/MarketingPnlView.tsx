import dayjs from 'dayjs'
import { officeTime } from '@/lib/office-time'
import { createClient } from '@/lib/supabase/server'
import { formatMoney } from '@/lib/utils'
import PnlCharts from './PnlCharts'
import { SheetIcon } from '@/components/sheet/SheetIcon'
import { readMarketingPnl } from '../_lib/dept-read'

interface Props {
  deptId: string
  period: string // YYYY-MM-01
  /** false = the viewer may not see one person's pay, or reads the Finance view
   *  (lib/roles.ts listsPayrollByPerson): payroll vouchers in the history below
   *  show as one total per batch. */
  seesPayroll: boolean
}

export default async function MarketingPnlView({ deptId, period, seesPayroll }: Props) {
  const supabase = await createClient()
  const { revenue, expenses, opex, netProfit, headcount, otherExpenses, trend: months, history } = await readMarketingPnl(supabase, { deptId, period, seesPayroll })

  // Composition pie: OPEX (staff) vs Other (vendor / non-payroll out)
  const composition = [
    { name: 'OPEX (staff)', value: Math.max(opex, 0) },
    { name: 'Other expenses', value: otherExpenses },
  ].filter((d) => d.value > 0)

  const trend = months.map(([m, v]) => ({
    month: dayjs(m).format('MMM'),
    revenue: Math.round(v.revenue),
    cost: Math.round(v.cost),
  }))

  return (
    <div className="space-y-10">
      {/* Headline KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-hairline">
        <Kpi label="Revenue" amount={revenue} />
        <Kpi
          label="Total out"
          amount={-expenses}
          subtitle="All debits from Marketing pool this month"
        />
        <Kpi
          label="OPEX (staff)"
          amount={-opex}
          subtitle={`${headcount} staff · subset of Total out`}
        />
        <Kpi label="Net profit" amount={netProfit} accent />
      </div>

      <PnlCharts composition={composition} trend={trend} />

      {/* PV history */}
      <section>
        <h2 className="font-serif text-xl text-ink mb-1">Payment voucher history</h2>
        {history.length === 0 ? (
          <div className="border border-hairline rounded-md bg-surface p-6 text-center">
            <p className="font-serif italic text-muted text-sm">No payment vouchers yet for Marketing.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted font-sans">
                  <th className="text-left py-3 pr-4 font-medium">Date</th>
                  <th className="text-left py-3 pr-4 font-medium">Voucher</th>
                  <th className="text-left py-3 pr-4 font-medium">Direction</th>
                  <th className="text-left py-3 pr-4 font-medium">Payee</th>
                  <th className="text-left py-3 pr-4 font-medium">Description</th>
                  <th className="text-right py-3 font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r) => {
                  const isIn = r.direction === 'credit'
                  const signed = isIn ? Number(r.amount) : -Number(r.amount)
                  return (
                    <tr key={r.id} className="border-b border-hairline last:border-0">
                      <td className="py-3 pr-4 font-mono text-xs text-muted">
                        {officeTime(r.created_at).format('D MMM YYYY')}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-graphite">{r.voucher_no ?? '—'}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={
                            isIn
                              ? 'text-xs font-serif italic text-ledger'
                              : 'text-xs font-serif italic text-graphite'
                          }
                        >
                          {isIn ? 'In' : 'Out'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-serif italic text-graphite">
                        {r.locked ? (
                          <span title="这个帐号看不到里面每个人的明细">
                            <span className="inline-block w-3 mr-1.5 align-[-1px] text-muted [&>svg]:w-3 [&>svg]:h-3">
                              <SheetIcon name="lock" />
                            </span>
                            {r.payee_name}
                          </span>
                        ) : (
                          r.payee_name ?? '—'
                        )}
                      </td>
                      <td className="py-3 pr-4 font-serif italic text-graphite">{r.description ?? '—'}</td>
                      <td
                        className={
                          isIn
                            ? 'py-3 text-right font-mono tabular font-medium text-ledger'
                            : 'py-3 text-right font-mono tabular font-medium text-ink'
                        }
                      >
                        {formatMoney(signed)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function Kpi({
  label,
  amount,
  subtitle,
  accent,
  negativeWhenZero = true,
}: {
  label: string
  amount: number
  subtitle?: string
  accent?: boolean
  negativeWhenZero?: boolean
}) {
  const colour = accent
    ? amount < 0
      ? 'text-danger'
      : 'text-accent'
    : amount < 0 || (amount === 0 && negativeWhenZero)
      ? 'text-ink'
      : 'text-ink'
  return (
    <div>
      <div className="font-serif italic text-graphite text-xs uppercase tracking-wide">{label}</div>
      <div className={`statement-amount mt-1 ${colour}`}>{formatMoney(amount)}</div>
      {subtitle ? <p className="font-serif italic text-muted text-xs mt-1">{subtitle}</p> : null}
    </div>
  )
}
