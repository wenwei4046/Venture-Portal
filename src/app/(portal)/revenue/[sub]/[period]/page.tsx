import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission, requirePage } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatDate, formatMoney } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { billHref } from '@/lib/commission/workbench-nav'
import { agentKeyOf } from '@/lib/erp-sync/contract'
import SchemeSwitches from './_components/SchemeSwitches'
import { requireSubDepartment } from '../../_lib/sub-departments'
import { holdersLine, holdersOf, type ShareHolder } from '@/lib/commission/bill-share'
import { upsaleBillId } from '@/lib/commission/upsales'
import {
  changeFor,
  commissionNote,
  describeChange,
  earnsDelta,
  netChangeFor,
  TRAIL_SINCE,
  type ErpChange,
} from '@/lib/commission/erp-changes'
import { officeTime } from '@/lib/office-time'
import { label, readCommissionMonth } from '../../_lib/month-read'
import CommissionWorkbench from './_components/CommissionWorkbench'
import ErpFeedChip from './_components/ErpFeedChip'
import DoubleClaimPanel from './_components/DoubleClaimPanel'
import ShareRequestsPanel from './_components/ShareRequestsPanel'
import NotMineRequestsPanel from './_components/NotMineRequestsPanel'
import SellerChecksPanel from './_components/SellerChecksPanel'
import { canDo } from '@/lib/permission-actions'
import { actionsOnPage } from '@/lib/page-tabs'
import ErpChangesPanel, { type ChangeBrief, type TrailRowView } from './_components/ErpChangesPanel'
import workbenchStyles from './_components/commission-workbench.module.css'

interface PageProps {
  params: Promise<{ sub: string; period: string }>
}

/**
 * One month's commission: the ERP's bills, what the rules make of them, and
 * what of it is in payroll.
 *
 * The commission is worked out LIVE — the workbench runs the engine over the
 * month's bills every time the page opens. Payroll holds only what was SENT,
 * and the payroll bar under the month's cards says which (2026-09-27). It
 * replaced *Payroll & source tools*, a folded section at the foot of the page
 * that held the saved run, its warnings, the button that sent it (Recompute &
 * sync payroll), the Open Bill cost and the upsales HR typed by hand (Open
 * Bill itself went on 2026-10-31): the
 * live figure read as money already in payroll — September had never been
 * sent — and every drop and upsell now comes from the ERP (user 2026-09-27).
 *
 * ONE RAIL AT THE TOP (2026-09-26): the workbench's tabs — Total Sales
 * Orders, KPI Items, Below deposit and Sales exhibition (Sales by venue until
 * 2026-10-03; Open Bill until 2026-10-31) — are every cut of the month's bills, in one table
 * design. Since 2026-09-30 the rail also carries the month's two review
 * panels, which sat stacked above the cards: *Drops & upsells* (what the ERP
 * changed on settled bills) and *Double claims*, where every group says why it
 * was flagged and what each of its bills has been through.
 *
 * NO MORE *Bills of another month's fair* (2026-10-12, the user: "may remove,
 * cause those orders will auto detect and add on the current month table, and
 * list with different colour … so this table no need anymore"). Nobody moves
 * a bill between months: a bill keyed after its fair's month is paid where it
 * sits — or, sitting in its sale month after its salesperson was closed, by
 * the next month still open — and the ledger names it *Late key-in* in the
 * other-month colour (`lib/commission/row-origin.ts`).
 */
export default async function CommissionPeriodPage({ params }: PageProps) {
  await requirePage('/revenue/[sub]/[period]')
  const { sub, period } = await params
  if (!/^\d{4}-\d{2}-01$/.test(period)) notFound()

  // In flight while the permission is checked; only awaited once it passes,
  // so a reader without it is redirected, never shown a 404.
  const subDeptLookup = requireSubDepartment(sub, 'comm_cal')
  subDeptLookup.catch(() => {})
  const user = await requirePermission('revenue')
  const subDept = await subDeptLookup
  const supabase = (await createClient()) as unknown as SupabaseClient

  const {
    batchRow, contsFed, run, scheme, statements, feedMonth, payrollClosed, inPayroll, settledBefore, earlierLocks,
    monthOrders, orders, sales, unmatched, total, commissionableTotal, linesWithoutCost, exhibitionRows,
    workbench, closes, brandMenu, shareTeam,
    paidAdjustments, pendingAdjustments, adjustmentBills, adjustmentChanges, adjustmentShares, monthTrail,
    doubleClaims, claimGroups, explanations, carriedUnpaid,
    shareRequests, notMine, sellerChecks, waiting,
  } = await readCommissionMonth(supabase, subDept, period)

  const ordersPath = revenuePath(subDept.slug, period, 'orders')

  // ── The month's two review panels (2026-09-30) ─────────────────────────
  // Tabs at the end of the workbench's rail (user: 把这两个 move 去 … 让它们
  // 形成两个 tab); alone on the page only when there is no workbench to hold
  // them. Each tab's count is what waits on a person.
  const inTab = Boolean(workbench)
  // The bills the check cannot see (2026-10-03): it matches on the paper
  // number in the ERP's Ref No., and these name none — the bills it could pay,
  // as the check itself reads them (live, worth something).
  const unreadable = orders.filter(o => o.orderTotal > 0 && !o.paperNo).map(o => ({
    orderId: o.orderId, orderNo: o.orderNo, refNo: o.refNo,
    seller: o.employeeName ?? o.agentName, orderTotal: o.orderTotal,
  }))
  const doubleClaimPanel = doubleClaims ? (
    <DoubleClaimPanel
      key="double-claims"
      period={period}
      subDepartmentId={subDept.id}
      basePath={revenuePath(subDept.slug)}
      groups={claimGroups}
      carried={carriedUnpaid}
      unreadable={unreadable}
      unavailable={doubleClaims.unavailable}
      explanations={explanations}
      evidenceUnavailable={doubleClaims.evidence.unavailable}
      returnTo={`${revenuePath(subDept.slug, period)}?view=claims`}
      inTab={inTab}
    />
  ) : null
  // Each drop or upsell opens the bill it was found on (2026-10-12) — the
  // bill's own month, back to this tab.
  const changeHref = (change: { erpDocNo: string | null }) => {
    const bill = change.erpDocNo ? adjustmentBills.get(change.erpDocNo) : undefined
    return bill ? billHref(subDept.slug, bill.periodMonth, bill.orderId, `${revenuePath(subDept.slug, period)}?view=changes`) : null
  }
  const billLinks = Object.fromEntries([...pendingAdjustments, ...paidAdjustments]
    .flatMap(change => { const href = changeHref(change); return href ? [[change.id, href]] : [] }))
  // A change on a shared bill is paid in the bill's share ratio (2026-10-13;
  // the user: "drop sales by share as well. Follow the share ratio") — the
  // row names every holder and their part, the owner first.
  const sharesOfBill = new Map<string, ShareHolder[]>()
  for (const share of adjustmentShares) {
    sharesOfBill.set(share.orderId, [...(sharesOfBill.get(share.orderId) ?? []), { staffId: share.staffId, name: share.name, pct: share.pct }])
  }
  const billOfDoc = new Map([...adjustmentBills].map(([doc, bill]) => [doc, bill.orderId]))
  const holders = Object.fromEntries([...pendingAdjustments, ...paidAdjustments].flatMap(change => {
    const bill = upsaleBillId({ settled_order_id: change.settledOrderId, erp_doc_no: change.erpDocNo }, billOfDoc)
    const shares = bill ? (sharesOfBill.get(bill) ?? []).filter(share => share.staffId !== change.staffId) : []
    return shares.length ? [[change.id, holdersLine(holdersOf({ staffId: change.staffId, name: change.staffName }, shares))]] : []
  }))
  // The ERP audit trail (2026-10-13; the user: "任何改动只要一按 save 他的 sales
  // order，我这边都要能 track 到，记录在我们自己的 audit trail 里"). Each drop or
  // upsell says what the ERP changed and when; under them, every save that
  // moved money on this month's bills and what it meant for commission. A drop
  // or an upsell several saves made says what they came to, not the last one
  // alone (2026-12-10, `netChangeFor`).
  const savedLabel = (c: ErpChange) => officeTime(c.savedAt ?? c.receivedAt).format('D MMM YYYY HH:mm')
  const briefs: Record<string, ChangeBrief> = Object.fromEntries([...pendingAdjustments, ...paidAdjustments].flatMap(a => {
    const docChanges = a.erpDocNo ? adjustmentChanges.get(a.erpDocNo) ?? [] : []
    const net = netChangeFor(a, docChanges)
    if (net) {
      return [[a.id, {
        savedLabel: savedLabel(net.latest), kind: net.kind, statusAfter: net.statusAfter,
        summary: describeChange(net.before, net.after), saves: net.saves,
      }]]
    }
    const change = a.erpDocNo ? changeFor(a.id, docChanges) : null
    return change
      ? [[a.id, { savedLabel: savedLabel(change), kind: change.kind, statusAfter: change.statusAfter, summary: describeChange(change.before, change.after) }]]
      : []
  }))
  const ordersById = new Map(monthOrders.map(o => [o.orderId, o]))
  const trailRows: TrailRowView[] = (monthTrail?.changes ?? []).map(c => {
    const bill = c.orderId ? ordersById.get(c.orderId) : undefined
    return {
      id: c.id,
      savedLabel: savedLabel(c),
      orderNo: c.orderNo,
      paper: bill?.paperNo && bill.paperNo !== c.orderNo ? bill.paperNo : null,
      href: c.orderId ? billHref(subDept.slug, period, c.orderId, `${revenuePath(subDept.slug, period)}?view=changes`) : null,
      seller: bill ? (bill.employeeName ?? bill.agentName) : (c.after?.salesperson ?? '—'),
      kind: c.kind,
      statusAfter: c.statusAfter,
      before: c.commissionableBefore,
      after: c.commissionableAfter,
      delta: earnsDelta(c),
      summary: describeChange(c.before, c.after),
      commission: commissionNote(c, c.adjustmentId ? monthTrail?.answers.get(c.adjustmentId) : null),
    }
  })
  // Keyed: handed to a client component as a list of server-built children.
  const erpChangesPanel = (
    <ErpChangesPanel key="erp-changes" period={period} pending={pendingAdjustments} paid={paidAdjustments} locked={inPayroll}
      settledBefore={settledBefore} inTab={inTab} billLinks={billLinks} briefs={briefs} holders={holders}
      trail={monthTrail ? { rows: trailRows, more: monthTrail.more, since: formatDate(TRAIL_SINCE) } : undefined} />
  )
  // Requests (2026-10-21): what waits is a request every colleague accepted — HR's to approve. Approve and Reject are
  // Revenue · Edit on this page's tab, as the function asks.
  const acting = user.closed?.length ? { ...user, actions: actionsOnPage(user.actions ?? {}, user.closed, '/revenue/[sub]/[period]') } : user
  const shareRequestsPanel = (
    <ShareRequestsPanel key="share-requests" requests={shareRequests.requests} unavailable={shareRequests.unavailable}
      canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
      returnTo={`${revenuePath(subDept.slug, period)}?view=requests`} period={period} />
  )
  // Not my order (2026-11-14): first on the tab — each waits for HR (Approve = Don't count this bill, in HR's name).
  const requestsPanel = (
    <div key="requests" className="flex flex-col gap-8">
      <NotMineRequestsPanel requests={notMine.requests} unavailable={notMine.unavailable}
        canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
        returnTo={`${revenuePath(subDept.slug, period)}?view=requests`} period={period} />
      {shareRequestsPanel}
    </div>
  )
  // Whose sale: what waits is a held bill nobody answered — Revenue · Edit on this page's tab answers it.
  const sellerChecksPanel = (
    <SellerChecksPanel key="seller-checks" checks={sellerChecks.checks} unavailable={sellerChecks.unavailable}
      canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
      returnTo={`${revenuePath(subDept.slug, period)}?view=sellers`} period={period} />
  )

  const monthHeader = (
      <div key="month-head" className="page-head">
        <div>
          <div className="page-eyebrow">
            <em>I.</em> REVENUE · {subDept.name.toUpperCase()} · {label(period).toUpperCase()}
          </div>
          <h1 className="page-title">{label(period)}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={revenuePath(subDept.slug)}
            className="bg-surface hover:bg-surface-2 border border-hairline text-ink font-serif italic text-sm px-4 py-2 rounded-control transition-colors"
          >
            ← All months
          </Link>
          {batchRow ? (
            <Link
              href={ordersPath}
              className="bg-surface hover:bg-surface-2 border border-hairline text-ink font-serif italic text-sm px-4 py-2 rounded-control transition-colors"
            >
              All bills
            </Link>
          ) : null}
          {run ? (
            <Link
              href={revenuePath(subDept.slug, period, 'pay')}
              className="bg-accent hover:bg-accent-hover text-white font-serif italic text-sm px-4 py-2 rounded-control transition-colors"
            >
              What this pays
            </Link>
          ) : null}
          {feedMonth?.fed && (batchRow?.source === 'erp_sync' || feedMonth.closed) ? (
            <ErpFeedChip
              period={period}
              subDepartmentId={subDept.id}
              monthLabel={label(period)}
              closed={feedMonth.closed}
              held={feedMonth.held}
              firstPaidLabel={feedMonth.firstPaidMonth ? label(feedMonth.firstPaidMonth) : null}
            />
          ) : null}
          {contsFed ? <span className="chip ledger"><span className="dot" />The Conts ERP</span> : null}
          {batchRow?.source !== 'erp_sync' && !contsFed ? (
            <Link
              href={revenuePath(subDept.slug, period, 'import')}
              className="bg-surface hover:bg-surface-2 border border-hairline text-ink font-serif italic text-sm px-4 py-2 rounded-control transition-colors"
            >
              {batchRow ? 'Re-import' : 'Import sales orders'}
            </Link>
          ) : null}
        </div>
      </div>
  )
  const monthMetrics = (
          <section className="mb-6">
            <div className={workbenchStyles.metrics}>
              <Tile label="Total sales value" value={formatMoney(total)} big />
              <Tile label="Total orders" value={String(sales.length)} />
              <Tile
                label="Unmatched agents"
                value={String(new Set(unmatched.map(o => agentKeyOf(o.agentName))).size)}
                warn={unmatched.length > 0}
              />
              <Tile
                label="Lines without a cost"
                value={String(linesWithoutCost)}
                warn={linesWithoutCost > 0}
              />
            </div>
          </section>
  )

  return (
    <div className={workbenchStyles.page}>
      {workbench ? <CommissionWorkbench key={`${subDept.id}:${period}`} data={workbench}
        sub={subDept.slug} period={period} runStatus={run?.status ?? null}
        monthOverview={monthHeader}
        reviews={{
          changes: { panel: erpChangesPanel, count: waiting.changes },
          claims: doubleClaimPanel ? { panel: doubleClaimPanel, count: waiting.claims } : undefined,
          sellers: { panel: sellerChecksPanel, count: waiting.sellers },
          requests: { panel: requestsPanel, count: waiting.requests },
        }}
        monthStats={{ salesValue: total, commissionableValue: commissionableTotal, totalOrders: sales.length,
          unmatchedAgents: new Set(unmatched.map(o => agentKeyOf(o.agentName))).size, linesWithoutCost }}
        exhibitions={exhibitionRows}
        canExport={!!batchRow && canDo(acting, 'revenue', 'export')}
        // Bills taken out by hand (Don't count this bill) — out of the
        // calculation, and listed on their seller's page to count again.
        notCounted={monthOrders.filter(o => o.cancelled && o.excludedReason === 'manual').map(o => ({
          orderId: o.orderId, orderNo: o.orderNo, refNo: o.refNo, paperNo: o.paperNo,
          orderDate: o.orderDate, staffId: o.staffId, orderTotal: o.orderTotal,
        }))}
        payroll={{
          monthLabel: label(period),
          sentAt: run?.applied_at ?? null,
          settledBefore,
          payrollClosed,
        }}
        // What the month pays: the scheme's real switches, in Review settings
        // (2026-09-28 — the payroll bar's foot held them until then).
        switches={subDept.schemeId && scheme ? (
          <SchemeSwitches
            schemeId={subDept.schemeId}
            margin={scheme.enable_margin_penalty || scheme.enable_margin_incentive}
            // The switch's first month, when later than this one (2026-11-27): this month pays no margin either way.
            marginFrom={scheme.margin_penalty_from && period < scheme.margin_penalty_from.slice(0, 10)
              ? `from ${label(scheme.margin_penalty_from.slice(0, 10))}` : null}
            kpi={scheme.enable_kpi}
          />
        ) : undefined}
        // A bill's menu answers to its OWN month's run (#170): this month's lock,
        // and every earlier month a ledger carries bills in from.
        lockedPeriods={inPayroll ? [period, ...earlierLocks] : earlierLocks}
        brandMenu={brandMenu}
        // Share this bill: whom a bill here may be shared with (2026-09-30).
        shareTeam={shareTeam}
        closes={{
          subDepartmentId: subDept.id,
          closes: closes.rows,
          // A month settled before the portal pays has nothing to lock.
          unavailable: feedMonth?.closed?.reason === 'before_cutover'
            ? `${label(period)} was settled by hand${feedMonth.firstPaidMonth ? ` — the portal pays from ${label(feedMonth.firstPaidMonth)}` : ''}, so there is nothing to close.`
            : closes.error ? `${closes.error} Closing is off until the page reads it again.` : null,
        }}
        savedTotals={statements.map(row => ({ staffId: row.staff_id, total: Number(row.total_commission) }))} />
        : <>{monthHeader}{!batchRow ? (
          <div className="py-16 text-center border border-hairline rounded-card bg-surface">
            <p className="font-serif text-2xl text-ink mb-3">Nothing imported for this month.</p>
            <p className="font-serif italic text-muted text-sm max-w-lg mx-auto">Import the ERP sales-order export to begin.</p>
          </div>
        ) : <>{erpChangesPanel}{doubleClaimPanel}{monthMetrics}</>}</>}
    </div>
  )
}

function Tile({
  label: text,
  value,
  warn,
  big,
}: {
  label: string
  value: string
  warn?: boolean
  big?: boolean
}) {
  return (
    <div className={workbenchStyles.metric}>
      <div className={workbenchStyles.metricLabel}>{text}</div>
      <div
        className={[
          workbenchStyles.metricValue,
          big ? 'whitespace-nowrap' : '',
          warn ? 'text-danger' : 'text-num-ink',
        ].join(' ')}
      >
        {value}
      </div>
    </div>
  )
}
