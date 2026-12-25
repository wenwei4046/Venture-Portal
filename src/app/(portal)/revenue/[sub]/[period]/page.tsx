import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission, requirePage } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatDate, formatMoney } from '@/lib/utils'
import { revenuePath } from '@/lib/revenue'
import { billHref } from '@/lib/commission/workbench-nav'
import { exhibitionBrandOf, salesByExhibition } from '@/lib/exhibitions'
import { agentKeyOf } from '@/lib/erp-sync/contract'
import SchemeSwitches from './_components/SchemeSwitches'
import { requireSubDepartment } from '../../_lib/sub-departments'
import { loadBrandOptions, loadMonthOrders, loadOrderBrandPicks, loadOrderShares, loadShareTeam } from '../../_lib/month-orders'
import { holdersLine, holdersOf, type ShareHolder } from '@/lib/commission/bill-share'
import { upsaleBillId } from '@/lib/commission/upsales'
import { monthCommissionableValue } from '@/lib/commission/director-pay'
import { loadMonthUpsales, loadPendingAdjustments } from '../../_lib/upsales'
import { loadAdjustmentAnswers, loadDocChanges, loadMonthChanges } from '../../_lib/erp-changes'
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
import { loadCommissionWorkbench } from '../../_lib/commission-workbench'
import { loadErpFeedMonth } from '../../_lib/erp-feed-month'
import { loadDoubleClaimEvidence, loadDoubleClaims } from '../../_lib/double-claims'
import { carriedFromUnpaidMonths, claimsInMonth } from '@/lib/commission/double-claims'
import { explainDoubleClaim } from '@/lib/commission/double-claim-reasons'
import CommissionWorkbench from './_components/CommissionWorkbench'
import ErpFeedChip from './_components/ErpFeedChip'
import DoubleClaimPanel from './_components/DoubleClaimPanel'
import ShareRequestsPanel from './_components/ShareRequestsPanel'
import { shareRequestsFromRow, type ShareRequest } from '@/lib/member/share-requests'
import NotMineRequestsPanel from './_components/NotMineRequestsPanel'
import { notMineRequestsFromRow, type NotMineRequest } from '@/lib/member/not-mine-requests'
import SellerChecksPanel from './_components/SellerChecksPanel'
import { isWaiting, sellerChecksFromRow, type SellerCheck } from '@/lib/commission/seller-checks'
import { canDo } from '@/lib/permission-actions'
import { actionsOnPage } from '@/lib/page-tabs'
import ErpChangesPanel, { type ChangeBrief, type TrailRowView } from './_components/ErpChangesPanel'
import { loadSalespersonCloses } from '../../_lib/salesperson-closes'
import { loadBillsByDocNo } from '../../_lib/row-origins'
import workbenchStyles from './_components/commission-workbench.module.css'

interface PageProps {
  params: Promise<{ sub: string; period: string }>
}

function label(period: string): string {
  return new Date(period + 'T00:00:00Z').toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

interface RunRow {
  id: string
  status: 'draft' | 'computed' | 'applied' | 'locked'
  applied_at: string | null
}

interface BatchRow {
  id: string
  file_name: string
  source: string
  order_count: number
  out_of_period_count: number
  cancelled_count: number
  unmatched_agent_count: number
}

interface SchemeRow {
  enable_kpi: boolean
  enable_margin_penalty: boolean
  /** The first month the penalty cuts (2026-11-27), `YYYY-MM-01`; null: every month. */
  margin_penalty_from?: string | null
  enable_margin_incentive: boolean
}

/**
 * What the page still reads off the saved run's statements: whose they are and
 * what each came to — once the run is in payroll, that IS what payroll holds.
 */
interface StatementRow {
  id: string
  staff_id: string
  total_commission: number | string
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

  // ── Every read the month needs, started at once (2026-09-26) ───────────
  // One after another they were twenty-odd round trips before the first byte
  // of the page; opening a month took 3–10 s. Only what truly depends on an
  // earlier answer waits for it: the statements on the run, the workbench on
  // the month's orders and the run.
  //
  // `once` pins a query to a single request: a PostgREST builder sends its
  // request again every time something awaits it, and several reads below
  // hang off the same one.
  const once = <T,>(query: PromiseLike<T>): Promise<T> => Promise.resolve(query)

  const batchRowRead = once(
    supabase
      .from('sales_import_batches')
      .select('id, file_name, source, order_count, out_of_period_count, cancelled_count, unmatched_agent_count, created_at')
      .eq('period_month', period)
      .eq('sub_department_id', subDept.id)
      .eq('status', 'committed')
      .maybeSingle(),
  ).then(({ data }) => data as BatchRow | null)

  // IR's and DC's months come from The Conts ERP by themselves (2026-12-25): there is no file to import.
  const contsFedRead = once(supabase.rpc('conts_feeds', { p_sub_department_id: subDept.id })).then(({ data }) => data === true)

  // One RPC for the whole month rather than a select per fact. The LINES in
  // particular cannot be read from the page: a Fair month has ~1,700 of them
  // and PostgREST hands back the first thousand without saying so, which is
  // how "lines without a cost" used to under-report by a third. Asked beside
  // the batch rather than after it: a month with no import answers nothing.
  const monthOrdersRead = Promise.all([batchRowRead, loadMonthOrders(supabase, subDept.id, period)])
    .then(([batchRow, rows]) => (batchRow ? rows : []))

  // The switches this month pays under are a scheme setting, so THIS sub-department's.
  const schemeRead = subDept.schemeId
    ? once(
        supabase
          .from('comm_schemes')
          .select('enable_kpi, enable_margin_penalty, margin_penalty_from, enable_margin_incentive')
          .eq('id', subDept.schemeId)
          .maybeSingle(),
      ).then(({ data }) => data as SchemeRow | null)
    : Promise.resolve(null)

  // One run per sub-department per month (uq_comm_run_per_sub_dept_period):
  // the batch above is the whole department's, this is only ours.
  const runRead = once(
    supabase
      .from('comm_runs')
      .select('id, status, applied_at')
      .eq('period_month', period)
      .eq('sub_department_id', subDept.id)
      .maybeSingle(),
  ).then(({ data }) => data as RunRow | null)

  const statementsRead = runRead.then(async run => {
    if (!run) return [] as StatementRow[]
    const { data } = await supabase
      .from('comm_statements')
      .select('id, staff_id, total_commission')
      .eq('run_id', run.id)
    return (data ?? []) as unknown as StatementRow[]
  })

  // Can the month's payroll still take commission? Asked of the same guard the
  // send uses, so the bar can say so before anybody clicks. Unanswerable (the
  // function not there yet, say) = assume it can: the send will say if not.
  const payrollClosedRead = once(supabase.rpc('commission_payroll_closed', { p_period: period }))
    .then(({ data, error }) => (error ? null : (data as string | null)))

  // The month's workbench starts the moment its own inputs are in, not after
  // everything else on the page.
  const workbenchRead = Promise.all([batchRowRead, monthOrdersRead, runRead]).then(([batchRow, rows, run]) =>
    batchRow && subDept.schemeId ? loadCommissionWorkbench(supabase, subDept.id, period, rows, run?.id) : null,
  )

  // Which EARLIER months' bills can no longer be taken out (2026-09-27): a
  // salesperson's ledger carries bills in from them, and their menu answers
  // to the bill's own month — `revenue_exclude_order` refuses a paid one
  // (23RUN). This month's own answer is the month lock below. A month that
  // cannot be read is left open: the database still refuses it.
  const earlierLocksRead = workbenchRead.then(async workbench => {
    const earlier = [...new Set((workbench?.input.orders ?? [])
      .filter(o => !o.upsale && o.periodMonth !== period).map(o => o.periodMonth))]
    const answers = await Promise.all(earlier.map(month => once(
      supabase.rpc('commission_order_period_locked', { p_sub_department_id: subDept.id, p_period: month }),
    )))
    return earlier.filter((_, i) => answers[i].data === true)
  })

  // Brand for the margin (2026-09-27): the brands a bill with none can be
  // given by hand, and which of the ledgers' bills already were.
  const brandMenuRead = workbenchRead.then(async workbench => {
    if (!workbench) return null
    const [options, picks] = await Promise.all([
      loadBrandOptions(supabase, subDept.schemeId),
      loadOrderBrandPicks(supabase, workbench.input.orders.filter(o => !o.upsale).map(o => o.id)),
    ])
    return { options, picked: Object.fromEntries(picks) }
  })

  // Who has been closed this month (2026-09-27): their row shows what was
  // locked, and the list says how far the month has been closed. A failed
  // read turns closing off for the visit rather than taking the month down.
  const closesRead = loadSalespersonCloses(supabase, subDept.id, period)
    .then(rows => ({ rows, error: null as string | null }))
    .catch((err: unknown) => ({ rows: [], error: err instanceof Error ? err.message : 'Could not read who is closed.' }))

  // Share this bill (2026-09-30): the team a bill may be shared with. A failed
  // read leaves the menu without the row rather than the month without a page.
  const shareTeamRead = loadShareTeam(supabase, subDept.schemeId).catch(() => undefined)
  // Requests (2026-10-21): the salespeople's share requests on this month's bills. Read softly: a list that cannot be
  // read leaves its tab saying so, never the month without a page.
  const shareRequestsRead = once(supabase.rpc('revenue_share_requests', { p_sub_department: subDept.id, p_period: period }))
    .then(({ data, error }) => (error
      ? { requests: [] as ShareRequest[], unavailable: error.message }
      : { requests: shareRequestsFromRow(data), unavailable: null }))
    .catch((err: unknown) => ({ requests: [] as ShareRequest[], unavailable: err instanceof Error ? err.message : 'The read failed.' }))
  // Not my order (2026-11-14): the salespeople's requests that a bill of this month is not theirs — HR approves or rejects
  // them on the same tab. Read softly, as the share requests.
  const notMineRead = once(supabase.rpc('revenue_not_mine_requests', { p_sub_department: subDept.id, p_period: period }))
    .then(({ data, error }) => (error
      ? { requests: [] as NotMineRequest[], unavailable: error.message }
      : { requests: notMineRequestsFromRow(data), unavailable: null }))
    .catch((err: unknown) => ({ requests: [] as NotMineRequest[], unavailable: err instanceof Error ? err.message : 'The read failed.' }))
  // Whose sale (2026-10-31): the month's bills the feed held because their paper is on another salesperson's order.
  // Read softly, as the requests.
  const sellerChecksRead = once(supabase.rpc('revenue_seller_checks', { p_sub_department: subDept.id, p_period: period }))
    .then(({ data, error }) => (error
      ? { checks: [] as SellerCheck[], unavailable: error.message }
      : { checks: sellerChecksFromRow(data), unavailable: null }))
    .catch((err: unknown) => ({ checks: [] as SellerCheck[], unavailable: err instanceof Error ? err.message : 'The read failed.' }))

  // The drops and upsells the ERP found that somebody paid into this month
  // (Undo sends one back), those still to answer from any month (paid into
  // the month somebody confirms them in, 2026-09-26) — and the bill each was
  // found on, so its row opens it (2026-10-12).
  const paidAdjustmentsRead = loadMonthUpsales(supabase, subDept.id, period).then(rows => rows.filter(row => row.source === 'erp'))
  const pendingAdjustmentsRead = loadPendingAdjustments(supabase, subDept.id)
  const adjustmentBillsRead = Promise.all([paidAdjustmentsRead, pendingAdjustmentsRead])
    .then(([paid, pending]) => loadBillsByDocNo(supabase, subDept.id, [...paid, ...pending].flatMap(a => a.erpDocNo ? [a.erpDocNo] : [])))
    // A bill that cannot be found leaves its row without a link, not the month without a page.
    .catch(() => new Map<string, { orderId: string; periodMonth: string }>())
  // The ERP audit trail (2026-10-13): what the ERP changed that each drop or
  // upsell is about, and every save that moved money on this month's bills
  // with what its drop or upsell came to. Read softly: a trail that cannot be
  // read leaves the tab as it was, never the month without a page.
  const adjustmentChangesRead = Promise.all([paidAdjustmentsRead, pendingAdjustmentsRead])
    .then(([paid, pending]) => loadDocChanges(supabase, subDept.id, [...paid, ...pending].flatMap(a => a.erpDocNo ? [a.erpDocNo] : [])))
    .catch(() => new Map<string, ErpChange[]>())
  // Who shares the bill each change follows — the one whose pay gave the
  // commission (2026-10-13): the run splits the change in its share ratio,
  // and the row says so.
  const adjustmentSharesRead = Promise.all([paidAdjustmentsRead, pendingAdjustmentsRead, adjustmentBillsRead])
    .then(([paid, pending, bills]) => {
      const billOfDoc = new Map([...bills].map(([doc, bill]) => [doc, bill.orderId]))
      const ids = [...paid, ...pending].flatMap(change => {
        const bill = upsaleBillId({ settled_order_id: change.settledOrderId, erp_doc_no: change.erpDocNo }, billOfDoc)
        return bill ? [bill] : []
      })
      return loadOrderShares(supabase, [...new Set(ids)])
    })
    .catch(() => [] as Awaited<ReturnType<typeof loadOrderShares>>)
  const monthTrailRead = loadMonthChanges(supabase, subDept.id, period)
    .then(async read => ({
      ...read,
      answers: await loadAdjustmentAnswers(supabase, read.changes.flatMap(c => c.adjustmentId ? [c.adjustmentId] : [])),
    }))
    .catch(() => null)

  const [
    batchRow,
    monthOrders,
    scheme,
    run,
    statements,
    [paidAdjustments, monthLock],
    workbench,
    [feedMonth, doubleClaims, { data: paidRunRows }, pendingAdjustments],
    payrollClosed,
    earlierLocks,
    closes,
    brandMenu,
    shareTeam,
    adjustmentBills,
    adjustmentChanges,
    monthTrail,
    adjustmentShares,
  ] = await Promise.all([
    batchRowRead,
    monthOrdersRead,
    schemeRead,
    runRead,
    statementsRead,
    // …and whether the month is in payroll.
    Promise.all([
      paidAdjustmentsRead,
      once(supabase.rpc('commission_order_period_locked', { p_sub_department_id: subDept.id, p_period: period })),
    ]),
    workbenchRead,
    // ── The feed, and bills claimed twice (2026-09-26) ───────────────────
    // Whether the ERP may still change this month, and whether any bill here
    // is on another bill's paper or rides in from a month no run of ours paid.
    batchRowRead.then(hasBatch =>
      Promise.all([
        hasBatch ? loadErpFeedMonth(supabase, subDept.id, period) : Promise.resolve(null),
        // The groups this month asks about, then what the portal knows of their
        // bills (2026-09-30) — only those bills, a dozen or two — so each group
        // can say why it was flagged and what its bills have been through.
        hasBatch
          ? loadDoubleClaims(supabase, subDept.id).then(async read => {
            const inMonth = claimsInMonth(read.groups, period)
            return { ...read, inMonth, evidence: await loadDoubleClaimEvidence(supabase, subDept.id, subDept.schemeId, inMonth) }
          })
          : Promise.resolve(null),
        once(
          supabase.from('comm_runs').select('period_month')
            .eq('sub_department_id', subDept.id).in('status', ['applied', 'locked']),
        ),
        pendingAdjustmentsRead,
      ]),
    ),
    payrollClosedRead,
    earlierLocksRead,
    closesRead,
    brandMenuRead,
    shareTeamRead,
    adjustmentBillsRead,
    adjustmentChangesRead,
    monthTrailRead,
    adjustmentSharesRead,
  ])
  if (monthLock.error) throw new Error(`Could not check the commission run: ${monthLock.error.message}`)

  // A live month carries its excluded orders (cancelled, held, draft) so the
  // feed can bring them back; the money below is the live ones'.
  const orders = monthOrders.filter(o => !o.cancelled)
  // An old bill topped up pays its collector commission only (2026-11-07, the
  // user: "is go with b, not a"): no sale of this month's — out of its sales,
  // its count, its exhibitions and the directors' threshold. Still a bill to
  // check (its lines, its paper), on its holder's ledger as Top up deposit; one
  // nobody collected is the workbench's to give, not an agent to match.
  const oldBillIds = new Set((workbench?.orders ?? []).filter(meta => meta.oldBill).map(meta => meta.orderId))
  const sales = orders.filter(o => !oldBillIds.has(o.orderId))

  // An order of The Conts ERP carries no cost and waits for none (2026-12-26).
  const contsFed = await contsFedRead
  const linesWithoutCost = contsFed ? 0 : orders.reduce((a, o) => a + o.linesWithoutCost, 0)

  const unmatched = sales.filter(o => !o.staffId)
  const total = sales.reduce((a, o) => a + o.orderTotal, 0)
  // The part of the same bills that earns: every line in a group the scheme
  // pays on (the RPC's margin base is exactly that sum). Transport, disposal
  // and other service lines are the difference (user 2026-09-26). The
  // directors' incentive threshold reads this same figure (2026-09-27).
  const commissionableTotal = monthCommissionableValue(monthOrders.filter(o => !oldBillIds.has(o.orderId)))

  // Sales exhibition (the workbench's tab; Sales by venue until 2026-10-03):
  // every live bill — matched or not, so it adds up to Total sales value — at
  // the exhibition it was written at, a BRAND at a fair. The fair is the
  // workbench's own read of `sales_orders.fair_event_id`, so the tab and the
  // bill rows beside it name the same venue, days and organiser; the brand is
  // the booth the salesperson picked in the ERP, else the bill's own.
  const fairOf = new Map((workbench?.orders ?? []).map(meta => [meta.orderId, meta]))
  const exhibitionRows = salesByExhibition(
    sales.map(o => {
      const meta = fairOf.get(o.orderId)
      return {
        venue: o.venue,
        groupKey: o.venueGroupKey,
        groupName: o.venueGroupName,
        fair: meta?.fair ?? null,
        event: meta?.eventName ?? null,
        organizer: meta?.organizer ?? o.organizer,
        brand: exhibitionBrandOf({ booth: meta?.booth ?? null, brandCode: o.brandCode }, brandMenu?.options ?? []),
        staffKey: o.staffId ?? o.agentName,
        amount: o.orderTotal,
        commissionable: o.commissionable,
      }
    }),
  )

  const ordersPath = revenuePath(subDept.slug, period, 'orders')
  const inPayroll = Boolean(monthLock.data)

  // A month before the first the portal pays was settled by hand: it takes no
  // run, and nothing on its page goes to payroll (2026-09-26).
  const settledBefore = feedMonth?.closed?.reason === 'before_cutover' && feedMonth.firstPaidMonth
    ? label(feedMonth.firstPaidMonth)
    : null

  const paidMonths = new Set(((paidRunRows ?? []) as Array<{ period_month: string }>).map(r => r.period_month))
  const carriedUnpaid = workbench ? carriedFromUnpaidMonths(workbench.input.orders, period, paidMonths) : []

  // ── The month's two review panels (2026-09-30) ─────────────────────────
  // Tabs at the end of the workbench's rail (user: 把这两个 move 去 … 让它们
  // 形成两个 tab); alone on the page only when there is no workbench to hold
  // them. Each tab's count is what waits on a person.
  const inTab = Boolean(workbench)
  const claimGroups = doubleClaims?.inMonth ?? []
  // Why each group was flagged, in words, with its bills' history
  // (user: 我要你全部都写原因 … 把过去的 history 拿出来).
  const explanations = doubleClaims
    ? Object.fromEntries(claimGroups.map(group => [group.billRef,
      explainDoubleClaim(group, doubleClaims.evidence.evidence, doubleClaims.evidence.context)]))
    : {}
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
  // What each tab asks of somebody: the drops and upsells to answer; the
  // groups not yet checked, and the months that ride in unpaid.
  const changesWaiting = pendingAdjustments.length
  const claimsWaiting = claimGroups.filter(group => !group.dismissed).length + carriedUnpaid.length
  // Requests (2026-10-21): what waits is a request every colleague accepted — HR's to approve. Approve and Reject are
  // Revenue · Edit on this page's tab, as the function asks.
  const shareRequests = await shareRequestsRead
  const acting = user.closed?.length ? { ...user, actions: actionsOnPage(user.actions ?? {}, user.closed, '/revenue/[sub]/[period]') } : user
  const shareRequestsPanel = (
    <ShareRequestsPanel key="share-requests" requests={shareRequests.requests} unavailable={shareRequests.unavailable}
      canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
      returnTo={`${revenuePath(subDept.slug, period)}?view=requests`} period={period} />
  )
  // Not my order (2026-11-14): first on the tab — each waits for HR (Approve = Don't count this bill, in HR's name).
  const notMine = await notMineRead
  const requestsPanel = (
    <div key="requests" className="flex flex-col gap-8">
      <NotMineRequestsPanel requests={notMine.requests} unavailable={notMine.unavailable}
        canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
        returnTo={`${revenuePath(subDept.slug, period)}?view=requests`} period={period} />
      {shareRequestsPanel}
    </div>
  )
  const requestsWaiting = shareRequests.requests.filter(q => q.status === 'hr').length
    + notMine.requests.filter(q => q.status === 'hr').length
  // Whose sale: what waits is a held bill nobody answered — Revenue · Edit on this page's tab answers it.
  const sellerChecks = await sellerChecksRead
  const sellerChecksPanel = (
    <SellerChecksPanel key="seller-checks" checks={sellerChecks.checks} unavailable={sellerChecks.unavailable}
      canDecide={canDo(acting, 'revenue', 'edit')} basePath={revenuePath(subDept.slug)}
      returnTo={`${revenuePath(subDept.slug, period)}?view=sellers`} period={period} />
  )
  const sellersWaiting = sellerChecks.checks.filter(isWaiting).length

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
          changes: { panel: erpChangesPanel, count: changesWaiting },
          claims: doubleClaimPanel ? { panel: doubleClaimPanel, count: claimsWaiting } : undefined,
          sellers: { panel: sellerChecksPanel, count: sellersWaiting },
          requests: { panel: requestsPanel, count: requestsWaiting },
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
        lockedPeriods={monthLock.data ? [period, ...earlierLocks] : earlierLocks}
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
