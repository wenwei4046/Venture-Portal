import { openShare, shareLabel, stepNeeds, wholePay, type OrderStanding, type PayoutStep } from '@/lib/commission/payout-steps'
import { payoutWords } from '@/lib/commission/payout-words'
import { monthShort } from '@/lib/commission/row-origin'
import { formatMoney } from '@/lib/utils'
import type { PaidPart } from '../../../../../_lib/payouts'

/**
 * An order's payment tranches (2026-12-26, Rules › Scheme rules): what each asks of the customer and whether it is in, and what
 * every close has paid of its commission — to its salesperson, and to each upline their override — or taken back, once its ERP
 * cancelled it. With no tranches set it is the second alone.
 */
export default function PayoutSection({ steps, standing, parts }: { steps: PayoutStep[] | null; standing: OrderStanding; parts: PaidPart[] }) {
  const { total, collected, stopped, cancelledOn } = standing
  const title = steps ? 'Payment tranches' : 'Commission paid out'
  const paidOut = Math.round(parts.reduce((sum, part) => sum + part.amount, 0) * 100) / 100
  return (
    <section className="mb-10" aria-label={title}>
      <div className="sect-head">
        <h2>{title}</h2>
        <span className="rule" aria-hidden />
        <span className="count">{formatMoney(collected)} COLLECTED</span>
      </div>
      {stopped ? (
        <div className="sheet-warning">
          {cancelledOn
            ? <><strong>{stopped}</strong>: {paidOut > 0 ? <>the {formatMoney(paidOut)} paid out on it is taken back.</> : 'nothing of its commission is left paid out.'}</>
            : <>No more of its commission is paid while the ERP says: <strong>{stopped}</strong>.</>}
        </div>
      ) : null}
      {steps ? (
        <div className="overflow-x-auto mb-6">
          <table className="ledger-table" aria-label="Its tranches">
            <thead>
              <tr>
                <th>Tranche</th>
                <th className="right">Customer pays</th>
                <th className="right">Commission paid out</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step, i) => {
                // This payment alone, as Rules has it typed; it is in once everything up to it is.
                const before = i > 0 ? steps[i - 1].paid : 0, needed = stepNeeds(step, total), own = needed - (i > 0 ? stepNeeds(steps[i - 1], total) : 0)
                const isIn = openShare([{ ...step, pays: 1 }], total, collected) === 1
                return (
                  <tr key={i}>
                    <td className="font-mono">{i + 1}</td>
                    <td className="num">{formatMoney(own)}<div className="font-sans text-[11px] mt-0.5">{shareLabel(step.paid - before)} of the order</div></td>
                    <td className="num">{shareLabel(step.pays)}</td>
                    <td>
                      {isIn ? (
                        <span className="chip ledger"><span className="dot" />Collected</span>
                      ) : (
                        <span className="chip wait"><span className="dot" />{formatMoney(Math.min(own, Math.max(0, needed - collected)))} to collect</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {parts.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="ledger-table" aria-label="Its commission paid out">
            <thead>
              <tr>
                <th>Month</th>
                <th>Paid to</th>
                <th className="m-hide">Of</th>
                <th className="right">Paid out</th>
              </tr>
            </thead>
            <tbody>
              {parts.map(part => {
                const whole = wholePay(part.basis, part.rate, part.factor)
                return (
                  <tr key={`${part.periodMonth}:${part.staffId}:${part.component}:${part.seller_id}`}>
                    <td className="font-mono text-xs whitespace-nowrap">{monthShort(part.periodMonth)}</td>
                    <td>{part.payeeName}<div className="text-[11px] mt-0.5">{part.component === 'own' ? 'Own sale' : `Override on ${part.sellerName}`}</div></td>
                    <td className="m-hide" data-label="Of">
                      {payoutWords({ share: part.share, whole, paidBefore: part.paid_before, ...(part.paid_before !== 0 ? { from: 0 } : {}) }) ?? formatMoney(whole)}
                    </td>
                    <td className="num">{part.amount < 0 ? <span className="neg">{formatMoney(part.amount)}</span> : formatMoney(part.amount)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Paid out</td>
                <td className="m-hide" />
                <td className="num">{formatMoney(paidOut)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}
    </section>
  )
}
