import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission, requirePage } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatMoney, formatDate } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { venueKey } from '@/lib/venues'
import type { LineClass } from '@/lib/commission/engine'
import { kpiItemLabel } from '@/lib/commission/kpi'
import { chargeText, costProvenance } from '@/lib/catalogue/provenance'
import LedgerRow from '@/components/LedgerRow'
import ReturnLink from '@/components/layout/ReturnLink'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import { describeExclusion } from '@/lib/commission/bill-exclusion'
import { describeNoComm } from '@/lib/commission/bill-no-comm'
import { parseWorkbenchReturn } from '@/lib/commission/workbench-nav'
import { holdersLine } from '@/lib/commission/bill-share'
import { OWN_SCHEME_LABEL } from '@/lib/commission/brand-rates'
import { requireSubDepartment } from '../../../../_lib/sub-departments'
import { CLASS_LABEL, lineMarginOf, readBill } from '../../../../_lib/bill-read'
import { label } from '../../../../_lib/month-read'
import { describeCommRatio } from '@/lib/commission/bill-comm-ratio'
import { movedPhrase } from '@/lib/commission/bill-move'
import {
  adjustmentLabel,
  commissionNote,
  describeChange,
  earnsDelta,
  kindLabel,
  kindTone,
  TRAIL_SINCE,
  type AdjustmentAnswer,
  type ErpChange,
} from '@/lib/commission/erp-changes'
import { officeTime } from '@/lib/office-time'
import PayoutSection from './_components/PayoutSection'

interface PageProps {
  params: Promise<{ sub: string; period: string; orderId: string }>
  /** `from`: the month page the bill was opened from — a salesperson's ledger, say. */
  searchParams: Promise<{ from?: string | string[] }>
}

const BUTTON = 'bg-surface hover:bg-surface-2 border border-hairline text-ink text-sm px-4 py-2 rounded-control transition-colors'

function pct(v: number | null): string {
  return v === null ? '—' : `${(v * 100).toFixed(1)}%`
}

/** A line's class as a word on a wash — groups that earn nothing grey, an
 *  unclassified group red (the run refuses to pay the month until somebody
 *  classifies it). A KPI item the line carries is a second chip, in the
 *  sheet's orange. */
const CLASS_CHIP: Record<LineClass, string> = {
  commissionable: '',
  excluded_group: 'info',
  unknown_group: 'danger',
}

/**
 * One bill, as the ERP sent it and as the engine will read it.
 *
 * The line table carries the two facts the month's totals hide: what each line
 * is CLASSED as — commissionable, a KPI giveaway, transport, or an item group
 * nobody has classified, which is a warning and not a shrug — and what it
 * COST, because a bill with no cost has no margin, and the margin band is what
 * decides whether the commission on it is cut.
 *
 * Read straight from `sales_orders`, never from a run: this is the evidence a
 * run is checked against.
 */
export default async function OrderDetailPage({ params, searchParams }: PageProps) {
  await requirePage('/revenue/[sub]/[period]/orders/[orderId]')
  await requirePermission('revenue')
  const { sub, period, orderId } = await params
  if (!/^\d{4}-\d{2}-01$/.test(period)) notFound()

  const subDept = await requireSubDepartment(sub, 'comm_cal')
  // Where the reader came from (2026-09-27): a bill opened on ANTHONY's ledger
  // goes back to ANTHONY's ledger, on the table it was opened from. Only a
  // month page of this sub-department is honoured (lib/commission/workbench-nav.ts).
  const { from } = await searchParams
  const back = parseWorkbenchReturn(typeof from === 'string' ? from : null, subDept.slug)
  const supabase = (await createClient()) as unknown as SupabaseClient

  const {
    order, paper, holders, moved, organiser, payments, changes, trail,
    byHand, noComm, commRatio, ownScheme,
    lines, classed, hitsByLine, gwpParts, unknownGroups, goodsLines, baseMissing,
    total, commissionable, split, excluded, charged, paid, required, deposit,
    margin, manualMargin, cost, tranches, backPersonName,
  } = await readBill(supabase, subDept, period, orderId, back)
  const conts = order.source === 'conts_erp' ? order.raw?.conts ?? {} : null

  const backLabel = !back
    ? null
    : back.personId
      ? (back.personId === order.staff_id
          ? order.hr_staff_costs?.employee_name
          : backPersonName) ?? 'Salesperson'
      : back.tab === 'deposit'
        ? tranches?.steps ? 'Waiting for payment' : 'Below deposit'
        : back.tab === 'claims'
          ? 'Double claims'
          : back.tab === 'changes'
            ? 'Drops & upsells'
            : label(back.period)

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>I.</em> REVENUE · {subDept.name.toUpperCase()} · {label(period).toUpperCase()}
          </div>
          <h1 className="page-title">{order.order_no}</h1>
          <p className="text-sm mt-3">
            {paper ? (
              <>
                {paper.kind === 'missing' ? (
                  <span className="text-alert">No Ref No. in the ERP — double claims cannot be checked</span>
                ) : (
                  <>
                    Ref <span className="font-mono">{paper.text}</span>
                    {paper.kind === 'unreadable' ? (
                      <span className="text-alert"> (not a paper number — double claims cannot be checked)</span>
                    ) : null}
                  </>
                )}
                {' · '}
              </>
            ) : null}
            {order.customer_name ?? 'no customer name'} ·{' '}
            {holders ? `shared ${holdersLine(holders)}` : order.hr_staff_costs?.employee_name ?? `${order.agent_name} (unmatched)`} ·{' '}
            {moved ? (
              <>
                <span title={[moved.movedByName ? `by ${moved.movedByName}` : null, moved.note].filter(Boolean).join(' — ') || undefined}>
                  {movedPhrase(moved)} on {formatDate(moved.movedAt)}
                </span>
                {' · '}
              </>
            ) : null}
            {formatDate(order.order_date)}
            {order.sequence_in_day ? ` · bill #${order.sequence_in_day} of the day` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {back ? (
            <ReturnLink href={back.href} className={BUTTON}>
              ← {backLabel}
            </ReturnLink>
          ) : null}
          <Link href={revenuePath(subDept.slug, period, 'orders')} className={BUTTON}>
            {back ? 'All bills' : '← All bills'}
          </Link>
        </div>
      </div>

      {/* Why the bill does not count — the state alone (2026-10-12); how to
          bring it back is the bill's own right-click menu. */}
      {order.cancelled ? (
        <div className="sheet-warning">
          {order.excluded_reason === 'manual' ? (
            <>
              This bill does not count:{' '}
              <strong>{byHand ? describeExclusion(byHand).replace(/^Taken/, 'taken') : 'taken out of the month by hand'}</strong>
              .
            </>
          ) : order.excluded_reason === 'ignored_agent' ? (
            <>
              This bill earns nothing: <strong>its salesperson ({order.agent_name}) is not ours to pay</strong>.
            </>
          ) : (
            <>
              This bill earns nothing:{' '}
              <strong>
                {order.erp_on_hold ? 'it is on hold in the ERP' : `its ERP status is ${order.erp_status}`}
              </strong>
              .
            </>
          )}
        </div>
      ) : noComm ? (
        // Don't count's other kind (2026-11-14): it counts, and nobody is paid on it.
        <div className="sheet-warning">
          This bill counts in sales and margin and pays nobody:{' '}
          <strong>{describeNoComm(noComm).replace(/^No/, 'no')}</strong>.
        </div>
      ) : commRatio ? (
        // A Revenue Director's ratio (2026-11-27): its commission and the sales it counts, in its margin band's place.
        <div className="sheet-warning">
          This bill pays and counts at a Revenue Director&apos;s ratio, not its margin&apos;s:{' '}
          <strong>{describeCommRatio(commRatio).replace(/^Commission/, 'commission')}</strong>.
        </div>
      ) : null}

      {/* The bill in four figures. Its total is what the page is opened for —
          the sheet's one walnut card; Paid and Margin turn red only while the
          deposit gate holds the bill or a missing cost blinds its margin. */}
      <StatCards label={`Bill ${order.order_no} in figures`}>
        <StatCard label="Bill total" value={formatMoney(total)} icon="receipt" tone="primary" />
        <StatCard
          label="Commissionable"
          value={formatMoney(commissionable)}
          icon="coin"
          note={[
            split.kpiAmount !== 0 ? `Product lines less ${formatMoney(split.kpiAmount)} of KPI items` : 'Product lines only',
            charged !== 0 ? `${formatMoney(charged)} of it charged for bed frame options` : null,
          ].filter(Boolean).join(' · ')}
        />
        <StatCard
          label="Paid"
          value={formatMoney(paid)}
          icon="wallet"
          note={
            deposit
              ? deposit.note ?? `${formatMoney(deposit.needed ?? 0)} needed before it pays`
              : required === null
                ? order.deposit_reached === null ? 'No deposit gate on this scheme' : 'Paid in full'
                : `Clears the ${formatMoney(required)} gate`
          }
          tone={deposit ? 'danger' : undefined}
        />
        <StatCard
          label="Margin"
          value={ownScheme ? '—' : margin === null ? 'no cost' : pct(margin)}
          icon="percent"
          note={
            ownScheme
              ? OWN_SCHEME_LABEL
              : manualMargin !== null
              ? 'Keyed by hand — it wins over the line costs'
              : baseMissing > 0
                ? `${baseMissing} of ${goodsLines.length} commissionable lines have no cost, so the bill cannot be judged`
                : charged !== 0
                  ? `On the sales less ${formatMoney(charged)} charged for bed frame options`
                  : 'Every commissionable line carries a cost'
          }
          tone={margin === null && !ownScheme ? 'danger' : undefined}
        />
      </StatCards>

      {/* What each payment lets out of its commission, and what was paid of it (2026-12-26): IR and DC. */}
      {tranches ? <PayoutSection {...tranches} /> : null}

      {/* What the ERP changed on this bill after its month was settled
          (2026-10-12): an upsell or a drop opened from a salesperson's ledger
          lands here, on the bill it changed. */}
      {changes.length > 0 ? (
        <section className="mb-10" aria-label="Changed after it was settled">
          <div className="sect-head">
            <h2>Changed after it was settled</h2>
            <span className="rule" aria-hidden />
            <span className="count">{changes.length} {changes.length === 1 ? 'CHANGE' : 'CHANGES'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Found</th>
                  <th>Change</th>
                  <th className="m-hide">Salesperson</th>
                  <th className="right m-hide">Settled</th>
                  <th className="right m-hide">ERP now</th>
                  <th className="right">Difference</th>
                  <th>Paid</th>
                </tr>
              </thead>
              <tbody>
                {changes.map(change => (
                  <tr key={change.id}>
                    <td className="font-mono text-xs">{formatDate(change.sold_on)}</td>
                    <td>
                      <span className={`chip ${change.kind === 'drop' ? 'danger' : 'ledger'}`}>
                        <span className="dot" />
                        {adjustmentLabel(change.kind, change.erp_reason)}
                      </span>
                    </td>
                    <td className="m-hide">{change.seller ?? '—'}</td>
                    <td className="num m-hide">{change.settled === null ? '—' : formatMoney(change.settled)}</td>
                    <td className="num m-hide">{change.erp === null ? '—' : formatMoney(change.erp)}</td>
                    <td className="num">
                      {change.amount < 0 ? <span className="neg">{formatMoney(change.amount)}</span> : formatMoney(change.amount)}
                    </td>
                    <td>
                      {change.status === 'confirmed' ? (
                        <Link href={`${revenuePath(subDept.slug, change.period_month)}?view=changes`} className="text-accent hover:underline">
                          In {label(change.period_month)}
                        </Link>
                      ) : change.status === 'pending' ? (
                        <span className="chip alert"><span className="dot" />Waiting for an answer</span>
                      ) : (
                        <span className="chip info"><span className="dot" />Not a change</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* The ERP audit trail (2026-10-13; the user: "任何改动只要一按 save 他的
          sales order，我这边都要能 track 到，记录在我们自己的 audit trail 里"):
          every save of this bill that changed something, newest first. */}
      {trail ? <ErpTrailSection changes={trail.changes} answers={trail.answers} /> : null}

      <section className="mb-10">
        <div className="sect-head">
          <h2>The bill</h2>
          <span className="rule" aria-hidden />
        </div>
        <dl className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {/* An order of The Conts ERP is a renovation: a project, and no fair. */}
          {conts ? <Fact label="Project">{[conts.projectCode, conts.project].filter(Boolean).join(' · ') || '—'}</Fact> : <><Fact label="Venue">
            {order.venue ? (
              <Link
                href={`${revenuePath(subDept.slug, period, 'orders')}?venue=${encodeURIComponent(venueKey(order.venue) ?? '')}`}
                className="text-accent hover:text-accent-hover"
              >
                {order.venue}
              </Link>
            ) : (
              <span>the ERP sent none</span>
            )}
          </Fact>
          <Fact label="Organiser">
            {organiser ?? <span>not recorded</span>}
          </Fact>
          <Fact label="Warehouse">{order.location ?? '—'}</Fact></>}
          <Fact label="Brand">
            {order.brand_code ?? (
              <span className="chip danger">
                <span className="dot" />
                none resolved
              </span>
            )}
            {ownScheme ? (
              <span className="chip info ml-1">
                <span className="dot" />
                {OWN_SCHEME_LABEL}
              </span>
            ) : null}
          </Fact>
          <Fact label="Customer">
            {order.customer_name ?? '—'}
            {order.debtor_code ? (
              <span className="font-mono text-xs"> · {order.debtor_code}</span>
            ) : null}
          </Fact>
          <Fact label={conts ? 'Order date' : 'Event day'}>{formatDate(order.event_date)}</Fact>
          <Fact label="ERP status">
            {order.erp_status ?? '—'}
            {order.synced_at ? (
              <div className="font-mono text-[11px] mt-0.5">synced {formatDate(order.synced_at)}</div>
            ) : null}
          </Fact>
        </dl>
      </section>

      <section className="mb-10">
        <div className="sect-head">
          <h2>Lines</h2>
          <span className="rule" aria-hidden />
          <span className="count">{lines.length} LINES</span>
        </div>
        {unknownGroups.length > 0 ? (
          <p className="sheet-warning max-w-3xl">
            Item group{unknownGroups.length === 1 ? '' : 's'} {unknownGroups.join(', ')}{' '}
            {unknownGroups.length === 1 ? 'is' : 'are'} not classified in{' '}
            <Link href={revenuePath(subDept.slug, 'rules')} className="text-accent hover:underline">
              Rules
            </Link>
            , so the run will refuse to pay this month until somebody says whether they earn.
          </p>
        ) : null}
        <div className="overflow-x-auto">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>#</th>
                <th className="m-hide">Item</th>
                <th className="m-hide">Group</th>
                <th className="m-hide">Counts as</th>
                <th className="right m-hide">Qty</th>
                <th className="right m-hide">Unit</th>
                <th className="right">Amount</th>
                <th className="right m-hide">Cost</th>
                <th className="right m-hide">Margin</th>
                <th className="lt-toggle" aria-hidden />
              </tr>
            </thead>
            <tbody>
              {classed.map(({ line: l, cls }) => {
                const amount = Number(l.line_amount)
                const lineCost = l.cost_amount === null ? null : Number(l.cost_amount)
                const lineCharge = Number(l.option_charge_amount ?? 0)
                const lineMargin = lineMarginOf(l)
                return (
                  <LedgerRow key={l.id}>
                    <td className="font-mono text-xs">{l.line_no}</td>
                    <td className="m-hide" data-label="Item">
                      <div className="font-medium">{l.product_name ?? l.product_code}</div>
                      <div className="font-mono text-[11px] mt-0.5">
                        {l.product_code}
                        {l.brand_code ? ` · ${l.brand_code}` : ''}
                      </div>
                    </td>
                    <td className="font-mono text-[11px] m-hide" data-label="Group">{l.item_group}</td>
                    <td className="m-hide" data-label="Counts as">
                      <span className={`chip ${CLASS_CHIP[cls]}`}>
                        <span className="dot" />
                        {CLASS_LABEL[cls]}
                      </span>
                      {(hitsByLine.get(l.id) ?? []).map(hit => (
                        <span
                          key={hit.itemKey}
                          className={`chip ${split.uncovered ? 'info' : 'accent'} ml-1`}
                          title={split.uncovered
                            ? "Not paid: the bill's sales do not cover its KPI items"
                            : hit.item.brandCode
                              // A brand's own item (2026-11-14): what the bill charged for it comes off — nothing where
                              // it charged nothing, a fabric series, or a special on a piece that came off whole.
                              ? `${hit.amount === 0
                                ? "Nothing of the bill's commissionable sales comes off for it; its bonus is paid"
                                : "What the bill charged for it is off its commissionable sales; its bonus is paid instead"}${hit.item.unitTiers?.length ? ", at the tier the month's units reach" : ''}`
                              : hit.paid !== hit.amount
                                // A KPI item's Maintenance charge (2026-12-13): the whole charge is off, its KPI paid.
                                ? "Its charge is off the bill's commissionable sales; its KPI is paid flat"
                                : "Paid flat as KPI, off the bill's commissionable sales"}
                        >
                          <span className="dot" />
                          KPI · {kpiItemLabel(hit.item)}{hit.item.brandCode && hit.amount === 0 ? '' : ` ${formatMoney(hit.amount)}`}
                          {hit.item.brandCode ? ` · bonus ${formatMoney(hit.paid)}` : hit.paid !== hit.amount ? ` off · KPI ${formatMoney(hit.paid)}` : ''}{split.uncovered ? ' · not paid' : ''}
                        </span>
                      ))}
                      {gwpParts.has(l.id) ? (
                        <span className="chip info ml-1" title="A gift with purchase (Product List › GWP): its cost is not in the margin">
                          <span className="dot" />
                          GWP{(gwpParts.get(l.id) ?? 0) < 1
                            ? ` · ${(Math.round((gwpParts.get(l.id) ?? 0) * Number(l.qty) * 1000) / 1000).toLocaleString()} of ${Number(l.qty).toLocaleString()}`
                            : ''}
                        </span>
                      ) : null}
                    </td>
                    <td className="num m-hide" data-label="Qty">{Number(l.qty).toLocaleString()}</td>
                    <td className="num m-hide" data-label="Unit">{formatMoney(Number(l.unit_price))}</td>
                    <td className="num">
                      {formatMoney(amount)}
                      {lineCharge !== 0 ? (
                        <div className="font-sans text-[11px] mt-0.5 whitespace-normal" title="Charged to the customer on top: out of the margin, in the commission">
                          incl. {formatMoney(lineCharge)} {chargeText(l.cost_detail)}
                        </div>
                      ) : null}
                    </td>
                    {/* A bill of a brand on its own scheme waits for no cost: nothing to say is missing. */}
                    {ownScheme ? (
                      <td className="num m-hide" data-label="Cost">{lineCost === null ? '—' : formatMoney(lineCost)}</td>
                    ) : (
                      <td className="num m-hide" data-label="Cost">
                        {lineCost === null ? <span className="neg">none</span> : formatMoney(lineCost)}
                        {(() => {
                          // Where the cost came from — the Product List, a combo,
                          // or why nothing could price it.
                          const p = costProvenance(l.cost_source, l.cost_detail, lineCost !== null)
                          return (
                            <div
                              className={`font-sans text-[11px] mt-0.5 whitespace-normal ${p.missing ? 'text-danger' : ''}`}
                            >
                              {p.label}
                            </div>
                          )
                        })()}
                      </td>
                    )}
                    <td className="num m-hide" data-label="Margin">{ownScheme ? '—' : pct(lineMargin)}</td>
                  </LedgerRow>
                )
              })}
            </tbody>
            {/* The bill's own figures under its lines — the peach total band.
                The label sits in the # column and the columns a phone folds
                away share one m-hide cell, so the band lines up at both widths. */}
            <tfoot>
              <tr>
                <td>Bill</td>
                <td className="m-hide" colSpan={5} />
                <td className="num">{formatMoney(Number(order.order_total))}</td>
                <td className="num m-hide">{ownScheme || baseMissing > 0 ? '—' : formatMoney(cost)}</td>
                <td className="num m-hide">{ownScheme ? '—' : pct(margin)}</td>
                <td className="lt-toggle" aria-hidden />
              </tr>
            </tfoot>
          </table>
        </div>
        {/* The split in figures (2026-10-12 — the sentences on how each part is paid went;
            the line chips and the cards above carry the rest). */}
        <p className="text-xs mt-3 max-w-3xl">
          Commissionable {formatMoney(commissionable)} · KPI items {formatMoney(split.kpiAmount)} · not commissionable{' '}
          {formatMoney(excluded)}
        </p>
      </section>

      {payments.length > 0 ? (
        <section>
          <div className="sect-head">
            <h2>Payments</h2>
            <span className="rule" aria-hidden />
            <span className="count">{formatMoney(paid)} PAID</span>
          </div>
          <div className="overflow-x-auto">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="m-hide">Method</th>
                  <th className="m-hide">Deposit</th>
                  <th className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={i}>
                    <td className="font-mono text-xs">
                      {typeof p.paid_at === 'string' ? formatDate(p.paid_at) : '—'}
                    </td>
                    <td className="m-hide" data-label="Method">
                      {typeof p.method === 'string' ? p.method : '—'}
                      {typeof p.merchant_provider === 'string' && p.merchant_provider ? (
                        <span className="font-mono text-[11px]"> · {p.merchant_provider}</span>
                      ) : null}
                    </td>
                    <td className="m-hide" data-label="Deposit">{p.is_deposit === true ? 'yes' : '—'}</td>
                    <td className="num">
                      {formatMoney(Number(p.amount_sen ?? 0) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  )
}

/** One fact about the bill: a compact definition cell in the sheet's tone,
 *  quieter than the summary cards above it. */
/**
 * Every save of the bill the ERP sent that changed something (2026-10-13,
 * `sales_order_erp_changes`): when, what kind of change on what earns, what
 * changed in words, and what it meant for commission — counted with its
 * month while nothing had been given, a drop or an upsell to answer once it
 * had. The ERP keeps no audit trail of an order changed before its
 * processing date; this is the portal's own.
 */
function ErpTrailSection({ changes, answers }: { changes: ErpChange[]; answers: Map<string, AdjustmentAnswer> }) {
  const oldest = changes.at(-1)
  const note = !oldest
    ? `No save has changed this bill since the record began on ${formatDate(TRAIL_SINCE)}.`
    : oldest.kind === 'opened'
      ? 'Every save since the ERP sent it first.'
      : `Kept from ${formatDate(oldest.receivedAt)}; saves before it were written over the bill without a record.`
  return (
    <section className="mb-10" aria-label="ERP audit trail">
      <div className="sect-head">
        <h2>ERP audit trail</h2>
        <span className="rule" aria-hidden />
        <span className="count">{changes.length} {changes.length === 1 ? 'SAVE' : 'SAVES'}</span>
      </div>
      {/* How far back the trail reaches — its state, not a description of it (2026-10-12). */}
      <p className="text-sm mb-4 max-w-3xl">{note}</p>
      {changes.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Saved</th>
                <th>Change</th>
                <th className="right m-hide">Earned before</th>
                <th className="right">Earns now</th>
                <th className="right">Difference</th>
                <th>What changed</th>
                <th className="m-hide">Commission</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(c => {
                const delta = earnsDelta(c)
                return (
                  <tr key={c.id}>
                    <td className="font-mono text-xs whitespace-nowrap">{officeTime(c.savedAt ?? c.receivedAt).format('D MMM YYYY HH:mm')}</td>
                    <td>
                      <span className={`chip ${kindTone(c.kind)}`}><span className="dot" />{kindLabel(c.kind, c.statusAfter)}</span>
                    </td>
                    <td className="num m-hide whitespace-nowrap">{c.commissionableBefore === null ? '—' : formatMoney(c.commissionableBefore)}</td>
                    <td className="num whitespace-nowrap">{c.commissionableAfter === null ? '—' : formatMoney(c.commissionableAfter)}</td>
                    <td className="num whitespace-nowrap">
                      {delta === 0 ? '—' : delta < 0 ? <span className="neg">{formatMoney(delta)}</span> : formatMoney(delta)}
                    </td>
                    <td className="text-xs">
                      {describeChange(c.before, c.after).map(line => <div key={line}>{line}</div>)}
                    </td>
                    <td className="text-xs m-hide">{commissionNote(c, c.adjustmentId ? answers.get(c.adjustmentId) : null)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}

function Fact({ label: text, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border border-hairline rounded-md bg-surface-2 px-4 py-3">
      <dt className="text-[10px] font-medium uppercase tracking-[0.06em] mb-1">{text}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  )
}
