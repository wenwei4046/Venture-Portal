import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { fetchAllRows, fetchByKeys } from '@/lib/paginate'
import { monthsBefore } from '@/lib/commission/engine'
import { KPI_PRICE_COLUMNS, ownSchemeBrandsOf, toEngineInput, withKpiPrices } from '@/lib/commission/run-payload'
import { monthCommissionableValue, needsMonthValue } from '@/lib/commission/director-pay'
import { carriesInto } from '@/lib/commission/carry'
import { closedParts, payoutBalances, payoutStepsOf, standingOf } from '@/lib/commission/payout-steps'
import { officeToday } from '@/lib/office-time'
import { loadCommRatios, loadHalfComms, loadMonthOrders, loadNoComms } from './month-orders'
import { loadBillsByDocNo, loadFeedFloor } from './row-origins'
import { isOldBillDate } from '@/lib/commission/row-origin'
import { brandCompaniesWith, namesFabricSeries, readBrandSkuModels, readFabricSeries } from './fabric-series'
import { isFabricSeriesPool, KPI_FABRIC_POOLS } from '@/lib/commission/kpi'
import { billsWithBrandKpi, readSpecialMoney } from './special-money'
import type {
  BrandCostRatioRow,
  BrandRow,
  CostRatioBrandRow,
  GwpRow,
  CostRatioRow,
  HierarchyRow,
  ItemGroupRow,
  KpiItemRow,
  KpiPriceRow,
  KpiThresholdRow,
  MarginBandRow,
  OrderShareRow,
  PriorMonthRow,
  RankRow,
  SalesLineRow,
  SalesOrderRow,
  SchemeRow,
} from '@/lib/commission/run-payload'
import type { DirectorTerms, EngineInput } from '@/lib/commission/types'
import type { HalfCommMark } from '@/lib/commission/bill-half-comm'
import type { NoCommMark } from '@/lib/commission/bill-no-comm'
import type { CommRatioMark } from '@/lib/commission/bill-comm-ratio'
import { sharesOfUpsales, upsaleBillId, type UpsaleRow } from '@/lib/commission/upsales'

interface QueryResult {
  data: unknown[] | null
  error: { message: string } | null
}

/** Every financial input is paged, ordered, and fails loudly on read errors. */
async function readRows<T>(
  label: string,
  buildPage: (from: number, to: number) => PromiseLike<QueryResult>,
): Promise<T[]> {
  try {
    return await fetchAllRows<T>((from, to) =>
      buildPage(from, to) as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
    )
  } catch (error) {
    throw new Error(`Could not read ${label}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Chunk the URL keys AND page each result: 100 orders can have >1,000 lines. */
async function readByKeys<T>(
  label: string,
  keys: readonly string[],
  buildPage: (chunk: string[], from: number, to: number) => PromiseLike<QueryResult>,
): Promise<T[]> {
  return fetchByKeys<T, string>(keys, async chunk => ({
    data: await readRows<T>(label, (from, to) => buildPage(chunk, from, to)),
    error: null,
  }))
}

/**
 * A KPI item is a SKU, a Maintenance special (2026-09-27) or a fabric series (2026-10-29) — the sub-department's
 * own, or (brand_id, unit_tiers) a brand's own on its own commission scheme (2026-11-12) — since 2026-11-14 of every
 * kind, a model and a compartment too; what it takes off is what the bill charged for it (its cost and corner cost,
 * 2026-11-13 / 14, are no longer read).
 */
const KPI_ITEM_COLUMNS = 'source, product_code, product_name, option_pool, option_value, kpi_amount, brand_id, unit_tiers, cost_amount, corner_cost_amount'

function periodEnd(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(period)) {
    throw new Error('Period must be the first of a month, e.g. 2026-07-01')
  }
  const [year, month] = period.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

export interface CommissionInputContext {
  input: EngineInput
  /** Today's team, kept separate for an explicitly selected what-if preview. */
  currentHierarchy: EngineInput['hierarchy']
  /** Current effective dated rules; selecting these does not enable scheme switches. */
  currentRules: Pick<EngineInput, 'hierarchy' | 'kpiItems' | 'kpiThresholds'>
  batchId: string
  schemeId: string
  subDepartmentId: string
  /** These orders never reach the engine because they have no matched person. */
  unmatchedOrderNos: string[]
  /** Half comm (2026-11-10): who halved which bill, and why — the Status chip's tooltip. Absent in older fixtures. */
  halfComms?: Map<string, HalfCommMark>
  /** No commission (2026-11-14): who took which bill's commission off, and why — the chip's tooltip. Absent in older fixtures. */
  noComms?: Map<string, NoCommMark>
  /** A Revenue Director's commission ratio (2026-11-27): who set which bill's, when and why — the chip's tooltip. Absent in older fixtures. */
  commRatios?: Map<string, CommRatioMark>
}

export interface CommissionInputOptions {
  /** Preview-only reads; saving a run never depends on today's configuration. */
  includeCurrentRules?: boolean
  /**
   * Read-only replay of an existing run. Its own paid bills, including carried
   * bills, must still be visible; releases owned by every other run stay closed.
   * The saving action never uses this option.
   */
  replayRunId?: string
  /**
   * The month's bills as the page already read them (`revenue_month_orders`),
   * for the directors' incentive threshold — Comm Cal's Commissionable value
   * card. Absent, they are read here when a director's incentive needs them,
   * so the close the server recomputes judges the same figure. An old bill
   * topped up is left out of it (2026-11-07: commission only, no sale).
   */
  monthOrders?: readonly { cancelled: boolean; commissionable: number; orderDate: string }[]
}

/**
 * The shared source for commission previews and the saving action. Reads the
 * same Revenue Team rules, hierarchy, shares, upsales and carried orders for
 * both, without writing statements, releases, titles, or payroll. The caller
 * must authorize access before sending any of this data to a client.
 */
export async function loadCommissionInput(
  period: string,
  subDepartmentId?: string,
  existingClient?: SupabaseClient,
  options: CommissionInputOptions = {},
): Promise<CommissionInputContext> {
  const asAt = periodEnd(period)
  // The rules in force today — the office's today; the ISO string's date is UTC's.
  const currentDate = officeToday()
  const supabase = existingClient ?? (await createClient()) as unknown as SupabaseClient
  const schemes = await readRows<SchemeRow>('the commission scheme', (from, to) =>
    supabase.from('comm_schemes')
      .select('id, sub_department_id, override_includes_kpi, deposit_threshold_pct, default_rate_mode, enable_product_revenue, enable_kpi, enable_override, enable_margin_penalty, margin_penalty_from, enable_margin_incentive, enable_group_incentive, group_sales_depth, override_depth, revenue_cost_divisor, payout_steps')
      .eq('is_active', true).is('effective_to', null).order('id').range(from, to),
  )
  if (schemes.length === 0) {
    throw new Error('No active commission scheme. Set one up under Revenue → Rules first.')
  }
  const scheme = subDepartmentId
    ? schemes.find(row => row.sub_department_id === subDepartmentId)
    : schemes.length === 1 ? schemes[0] : undefined
  if (!scheme) {
    throw new Error(subDepartmentId
      ? 'That sub-department has no active commission scheme.'
      : 'There is more than one sub-department — say which one to run.')
  }

  // The replayed run's check and the month's batch do not depend on each
  // other: asked together, one round trip instead of two (2026-09-26).
  const [replay, { data: batchRow, error: batchError }] = await Promise.all([
    options.replayRunId
      ? supabase.from('comm_runs').select('id')
        .eq('id', options.replayRunId).eq('period_month', period)
        .eq('sub_department_id', scheme.sub_department_id).maybeSingle()
      : Promise.resolve(null),
    supabase.from('sales_import_batches')
      .select('id').eq('sub_department_id', scheme.sub_department_id)
      .eq('period_month', period).eq('status', 'committed').maybeSingle(),
  ])
  if (replay) {
    if (replay.error) throw new Error(`Could not read the commission run: ${replay.error.message}`)
    if (!replay.data) throw new Error('The commission run does not belong to this month and sub-department.')
  }
  if (batchError) throw new Error(`Could not read the month's import: ${batchError.message}`)
  const batchId = (batchRow as { id: string } | null)?.id
  if (!batchId) throw new Error(`Nothing has been imported for ${period.slice(0, 7)} yet.`)

  // The feed window's floor, read beside everything else (2026-11-07): a bill
  // dated before it, in a month from it on, is an old bill topped up — it pays
  // its holder commission only (`SalesOrder.commissionOnly`).
  const feedFloorRead = loadFeedFloor(supabase, scheme.sub_department_id)
  // brand_code: the brand the bill was written under — it alone picks the
  // margin ladder; the brands of what rides on it do not (2026-09-27).
  // source: only the ERP's bills can be old bills topped up (2026-11-07).
  // deposit_needed / deposit_reached: the first payment of an order's own terms (2026-12-26, The Conts ERP's).
  // standing: where it stands in its ERP now — what payment tranches are read on, after its month is closed too.
  const orderSelect = 'id, order_no, staff_id, order_date, event_date, period_month, order_total, paid_amount, deposit_needed, deposit_reached, standing, manual_margin_pct, brand_code, source'
  const [thisMonth, earlier, releases, ranks, itemGroups, kpiItemRows, kpiThresholds,
    marginBands, hierarchy, upsales, currentHierarchyRows,
    currentKpiItemRows, currentKpiThresholds, cutover,
    costRatios, costRatiosByBrand, brandCostRatios, gwp, heads, directorRows, directorPayRows, standingCloses, appliedRuns, brands, kpiPrices] = await Promise.all([
    readRows<SalesOrderRow>('the sales orders', (from, to) =>
      supabase.from('sales_orders').select(orderSelect).eq('batch_id', batchId)
        .eq('cancelled', false).order('id').range(from, to)),
    readRows<SalesOrderRow>('carried-forward orders', (from, to) =>
      supabase.from('sales_orders').select(`${orderSelect}, sales_import_batches!inner (status, sub_department_id)`)
        .lt('period_month', period).eq('cancelled', false)
        .eq('sales_import_batches.status', 'committed')
        .eq('sales_import_batches.sub_department_id', scheme.sub_department_id)
        .order('id').range(from, to)),
    readRows<{ order_no: string; run_id: string }>('released orders', (from, to) =>
      supabase.from('comm_order_releases').select('order_no, run_id')
        .eq('sub_department_id', scheme.sub_department_id).order('order_no').range(from, to)),
    readRows<RankRow>('commission ranks', (from, to) =>
      // comm_rank_defs (brand_rates): what the rank pays on a bill of a brand
      // with its own scheme (2026-11-11 — 2990s), keyed by the brand's id.
      supabase.from('comm_ranks')
        .select('rank_key, title_id, titles (name), label, product_rate, group_incentive_amount, group_subsidy_cap, can_recruit, group_sales_threshold, personal_sales_threshold, consecutive_months, sort_order, comm_rank_defs (brand_rates)')
        .eq('scheme_id', scheme.id).order('sort_order').order('id').range(from, to)),
    readRows<ItemGroupRow>('commission item groups', (from, to) =>
      supabase.from('comm_item_groups').select('item_group, commissionable')
        .eq('scheme_id', scheme.id).order('id').range(from, to)),
    readRows<KpiItemRow>('KPI items', (from, to) =>
      supabase.from('comm_kpi_items').select(KPI_ITEM_COLUMNS)
        .eq('scheme_id', scheme.id).lte('effective_from', asAt)
        .or(`effective_to.is.null,effective_to.gte.${asAt}`).order('id').range(from, to)),
    readRows<KpiThresholdRow>('KPI thresholds', (from, to) =>
      supabase.from('comm_kpi_thresholds').select('min_qty, bonus_pct')
        .eq('scheme_id', scheme.id).lte('effective_from', asAt)
        .or(`effective_to.is.null,effective_to.gte.${asAt}`).order('id').range(from, to)),
    readRows<MarginBandRow>('margin bands', (from, to) =>
      supabase.from('comm_margin_bands')
        .select('band_key, label, kind, margin_pct, commission_multiplier, monthly_incentive, comm_brands (code)')
        .eq('scheme_id', scheme.id).order('sort_order').order('id').range(from, to)),
    readRows<HierarchyRow>('the Revenue Team hierarchy', (from, to) =>
      supabase.from('comm_hierarchy').select('staff_id, upline_staff_id, rate_mode, title_id, comm_ranks (rank_key)')
        .eq('scheme_id', scheme.id).lte('effective_from', asAt)
        .or(`effective_to.is.null,effective_to.gte.${asAt}`).order('id').range(from, to)),
    // Upsales and drops the run pays: CONFIRMED ones. A drop or upsell the ERP
    // revealed waits as pending until somebody answers it (2026-09-26).
    readRows<UpsaleRow>("the month's upsales and drops", (from, to) =>
      supabase.from('comm_upsales').select('id, staff_id, amount, sold_on, original_ref, kind, erp_doc_no, settled_order_id, commission_only')
        .eq('sub_department_id', scheme.sub_department_id).eq('period_month', period)
        .eq('status', 'confirmed')
        .order('id').range(from, to)),
    options.includeCurrentRules ? readRows<HierarchyRow>('the current Revenue Team hierarchy', (from, to) =>
      supabase.from('comm_hierarchy').select('staff_id, upline_staff_id, rate_mode, title_id, comm_ranks (rank_key)')
        .eq('scheme_id', scheme.id).lte('effective_from', currentDate)
        .or(`effective_to.is.null,effective_to.gte.${currentDate}`).order('id').range(from, to)) : Promise.resolve<HierarchyRow[]>([]),
    options.includeCurrentRules ? readRows<KpiItemRow>('current KPI items', (from, to) =>
      supabase.from('comm_kpi_items').select(KPI_ITEM_COLUMNS)
        .eq('scheme_id', scheme.id).lte('effective_from', currentDate)
        .or(`effective_to.is.null,effective_to.gte.${currentDate}`).order('id').range(from, to)) : Promise.resolve<KpiItemRow[]>([]),
    options.includeCurrentRules ? readRows<KpiThresholdRow>('current KPI thresholds', (from, to) =>
      supabase.from('comm_kpi_thresholds').select('min_qty, bonus_pct')
        .eq('scheme_id', scheme.id).lte('effective_from', currentDate)
        .or(`effective_to.is.null,effective_to.gte.${currentDate}`).order('id').range(from, to)) : Promise.resolve<KpiThresholdRow[]>([]),
    supabase.from('comm_cutovers').select('first_paid_month')
      .eq('sub_department_id', scheme.sub_department_id).maybeSingle()
      .then(({ data, error }: { data: unknown; error: { message: string } | null }) => {
        if (error) throw new Error(`Could not read when the portal starts paying: ${error.message}`)
        return (data as { first_paid_month: string } | null)?.first_paid_month ?? null
      }),
    // SKUs judged at their own cost ratio (Product List › Costing Setting).
    readRows<CostRatioRow>('the cost ratios', (from, to) =>
      supabase.from('comm_cost_ratios').select('product_code, ratio')
        .eq('scheme_id', scheme.id).order('erp_product_id').range(from, to)),
    // A rider SKU's ratio for the brand its bill answers to (Costing Setting, 2026-11-07).
    readRows<CostRatioBrandRow>('the cost ratios by brand', (from, to) =>
      supabase.from('comm_cost_ratio_brands').select('product_code, brand_code, ratio')
        .eq('scheme_id', scheme.id).order('erp_product_id').order('brand_code').range(from, to)),
    // A brand's own ratio, for a line whose SKU has none (Costing Setting, 2026-11-14).
    readRows<BrandCostRatioRow>('the brands’ cost ratios', (from, to) =>
      supabase.from('comm_brand_cost_ratios').select('brand_code, ratio')
        .eq('scheme_id', scheme.id).order('brand_code').range(from, to)),
    // Product List › GWP (2026-11-08): what a purchase earns free, its cost out of the margin.
    readRows<GwpRow>('the gifts with purchase', (from, to) =>
      supabase.from('catalogue_gwp').select('id, catalogue_gwp_items (role, product_code, qty)')
        .order('id').range(from, to)),
    // A Revenue Director's own bills earn nothing by rule (2026-09-27): the
    // engine must know them from somebody merely left off the team.
    readRows<{ id: string; title_id: string | null }>('who heads the department', (from, to) =>
      supabase.from('hr_staff_costs').select('id, title_id, titles!inner (is_department_head)')
        .eq('titles.is_department_head', true).order('id').range(from, to)),
    // Who directs this sub-department, and what Rules › Directors pays them
    // (2026-09-27).
    readRows<{ staff_id: string }>('the directors', (from, to) =>
      supabase.from('comm_sub_department_directors').select('staff_id')
        .eq('sub_department_id', scheme.sub_department_id).order('staff_id').range(from, to)),
    readRows<{ staff_id: string; fixed_amount: number | string; sales_threshold: number | string | null; incentive_amount: number | string }>(
      "the directors' pay", (from, to) =>
        supabase.from('comm_director_pay').select('staff_id, fixed_amount, sales_threshold, incentive_amount')
          .eq('scheme_id', scheme.id).order('staff_id').range(from, to)),
    // Who has been closed for which month: a bill of an earlier month is this
    // month's to pay only once its own month is closed for its salesperson.
    // payout_parts: what each paid on orders paid in tranches (2026-12-26).
    readRows<{ staff_id: string; period_month: string; payout_parts?: unknown }>('the closes', (from, to) =>
      supabase.from('comm_salesperson_closes').select('staff_id, period_month, payout_parts')
        .eq('sub_department_id', scheme.sub_department_id).is('reopened_at', null).order('id').range(from, to)),
    readRows<{ period_month: string }>('the applied runs', (from, to) =>
      supabase.from('comm_runs').select('period_month')
        .eq('sub_department_id', scheme.sub_department_id).in('status', ['applied', 'locked']).order('id').range(from, to)),
    // The scheme's brands (2026-11-11): one that follows its own scheme — 2990s —
    // is paid at its own rate per rank and stands outside every margin.
    readRows<BrandRow>('the brands', (from, to) =>
      supabase.from('comm_brands').select('id, code, own_scheme, is_active, erp_company_id')
        .eq('scheme_id', scheme.id).order('id').range(from, to)),
    // Every price a brand's fabric series has had (2026-12-16): a bill takes off the one of its own day.
    readRows<KpiPriceRow>("the fabric series' prices", (from, to) =>
      supabase.from('comm_kpi_items').select(KPI_PRICE_COLUMNS)
        .eq('scheme_id', scheme.id).in('option_pool', [...KPI_FABRIC_POOLS])
        .order('id').range(from, to)),
  ])
  const kpiItems = withKpiPrices(kpiItemRows, kpiPrices)
  const currentKpiItems = withKpiPrices(currentKpiItemRows, kpiPrices)

  const releasedOrderNos = releases.filter(row => row.run_id !== options.replayRunId).map(row => row.order_no)
  const releasedSet = new Set(releasedOrderNos)
  // A month before the portal pays was settled by hand (comm_cutovers,
  // 2026-09-26): its bills never ride into a run — June to August 2026 would
  // otherwise all be paid again in September.
  const settledElsewhere = (order: SalesOrderRow) => cutover !== null && order.period_month < cutover
  // An earlier month's unpaid bill rides in only once that month is closed for
  // its salesperson (lib/commission/carry.ts, 2026-10-06): before, October's
  // page counted every September bill a second time while September was still
  // being closed. A replayed run still shows the earlier bills it paid.
  const paysHere = carriesInto(period, {
    closes: standingCloses.map(row => ({ staffId: row.staff_id, periodMonth: row.period_month })),
    appliedRuns: appliedRuns.map(row => row.period_month),
  })
  const paidByReplay = new Set(options.replayRunId ? releases.filter(row => row.run_id === options.replayRunId).map(row => row.order_no) : [])
  const carried = (order: SalesOrderRow) => paidByReplay.has(order.order_no) || paysHere({ staffId: order.staff_id, periodMonth: order.period_month })
  const orderRows = [...thisMonth, ...earlier.filter(order => !releasedSet.has(order.order_no) && !settledElsewhere(order) && carried(order))]
  const orderIds = orderRows.map(order => order.id)
  // Orders whose commission earlier months began (2026-12-26, payment tranches): what of the rest this month pays each
  // person — once their own last closed month is before it, as an unpaid bill is.
  const parts = closedParts(standingCloses)
  // One that no longer counts is in no month's bills. Where its ERP cancelled it — its own month was reopened since — what
  // somebody else was paid on it still comes back, so that is read by its number. One HR took out stays as it is.
  const listed = new Set([...earlier, ...thisMonth].map(order => order.order_no))
  const uncounted = await readByKeys<Pick<SalesOrderRow, 'order_no' | 'standing'>>('orders that no longer count', [...new Set(parts.map(part => part.order_no))].filter(no => !listed.has(no)), (chunk, from, to) =>
    supabase.from('sales_orders').select('order_no, standing, sales_import_batches!inner (status, sub_department_id)')
      .in('order_no', chunk).eq('sales_import_batches.status', 'committed').eq('sales_import_batches.sub_department_id', scheme.sub_department_id)
      .order('id').range(from, to))
  const payouts = payoutBalances({
    period, parts, steps: payoutStepsOf(scheme.payout_steps),
    standings: new Map([
      ...uncounted.flatMap(order => { const standing = standingOf(order.standing); return standing?.cancelledOn ? [[order.order_no, standing] as const] : [] }),
      ...[...earlier, ...thisMonth].map(order => [order.order_no,
        standingOf(order.standing) ?? { total: Number(order.order_total ?? 0), collected: Number(order.paid_amount ?? 0), firstDue: null, firstIn: true, stopped: null, cancelledOn: null }] as const),
    ]),
    paysHere: part => paysHere({ staffId: part.staffId, periodMonth: part.periodMonth }),
  })
  const lookBack = Math.max(0, ...ranks.map(rank => (rank.consecutive_months ?? 1) - 1))
  const priorPeriods = Array.from({ length: lookBack }, (_, index) => monthsBefore(period, index + 1))
  // A drop, an upsell or a cancellation of a SHARED bill follows the shares of
  // the bill whose pay gave the commission (2026-10-13, lib/commission/
  // upsales.ts › sharesOfUpsales). One found before it was recorded follows
  // the document's own bill.
  const unrecorded = upsales.flatMap(row => !row.settled_order_id && row.erp_doc_no ? [row.erp_doc_no] : [])
  const upsaleDocBills = unrecorded.length > 0
    ? new Map([...await loadBillsByDocNo(supabase, scheme.sub_department_id, unrecorded)].map(([doc, bill]) => [doc, bill.orderId]))
    : new Map<string, string>()
  const upsaleBillIds = [...new Set(upsales.flatMap(row => {
    const bill = upsaleBillId(row, upsaleDocBills)
    return bill ? [bill] : []
  }))]
  // A KPI item that is a fabric series (2026-10-29) finds a line's fabric on the ERP's fabric list — a brand's own on
  // its own company's (2026-11-14); a brand's own model item, a line's SKU's base model on its own SKU master.
  const allKpiItems = [...kpiItems, ...currentKpiItems]
  const needsFabrics = namesFabricSeries(allKpiItems)
  const fabricCompanies = brandCompaniesWith(brands, allKpiItems, isFabricSeriesPool)
  const modelCompanies = brandCompaniesWith(brands, allKpiItems, pool => pool === 'models')
  // A drop or an upsell on a bill of a brand with its own scheme is paid — or
  // taken back — at the rate that bill was paid at (2026-11-11): the brand of
  // the bill each one changed, read only while a brand has its own scheme.
  const ownBrands = ownSchemeBrandsOf(brands)
  // A brand's own KPI items (2026-11-12) are found where its bill's special order charges for them: read for the
  // bills of a brand that has such items, and for no other.
  const brandKpiBills = billsWithBrandKpi(orderRows, brands, [...kpiItems, ...currentKpiItems])
  const [lines, shares, priorRuns, upsaleBillShares, fabrics, halfComms, upsaleBillBrands, specialMoney, noComms, brandSkuModels, commRatios] = await Promise.all([
    readByKeys<SalesLineRow & { order_id: string }>('sales order lines', orderIds, (chunk, from, to) =>
      supabase.from('sales_order_lines')
        .select('id, order_id, item_group, product_code, product_name, qty, line_amount, brand_code, cost_amount, option_charge_amount, description2, variants:raw->variants, option_charges:cost_detail->charges')
        .in('order_id', chunk).order('id').range(from, to)),
    readByKeys<OrderShareRow>('sales order shares', orderIds, (chunk, from, to) =>
      supabase.from('sales_order_shares').select('order_id, staff_id, share_pct')
        .in('order_id', chunk).order('order_id').order('staff_id').range(from, to)),
    readByKeys<{ id: string; period_month: string }>('earlier commission runs', priorPeriods, (chunk, from, to) =>
      supabase.from('comm_runs').select('id, period_month')
        .eq('sub_department_id', scheme.sub_department_id).in('period_month', chunk)
        .order('id').range(from, to)),
    readByKeys<OrderShareRow>('the shares of the bills drops and upsells changed', upsaleBillIds,
      (chunk, from, to) => supabase.from('sales_order_shares').select('order_id, staff_id, share_pct')
        .in('order_id', chunk).order('order_id').order('staff_id').range(from, to)),
    needsFabrics ? readFabricSeries(supabase, fabricCompanies) : Promise.resolve([]),
    // Half comm (2026-11-10): the bills paid half their commission.
    loadHalfComms(supabase, orderIds),
    ownBrands.size > 0
      ? readByKeys<{ id: string; brand_code: string | null }>('the bills drops and upsells changed', upsaleBillIds,
        (chunk, from, to) => supabase.from('sales_orders').select('id, brand_code')
          .in('id', chunk).order('id').range(from, to))
      : Promise.resolve([]),
    readSpecialMoney(supabase, brandKpiBills),
    // No commission (2026-11-14): the bills that count and pay nobody.
    loadNoComms(supabase, orderIds),
    // A brand's own model items (2026-11-14): its SKU master's base models.
    readBrandSkuModels(supabase, modelCompanies),
    // A Revenue Director's ratio on a bill (2026-11-27): in its margin band's place.
    loadCommRatios(supabase, orderIds),
  ])
  const upsaleShares = sharesOfUpsales(upsales, upsaleDocBills, upsaleBillShares)
  const ownBrandCodes = new Set(ownBrands.values())
  const ownBrandOfBill = new Map(upsaleBillBrands.flatMap(bill => {
    const code = (bill.brand_code ?? '').trim().toUpperCase()
    return ownBrandCodes.has(code) ? [[bill.id, code] as const] : []
  }))
  for (const upsale of upsales) {
    const bill = upsaleBillId(upsale, upsaleDocBills)
    const brand = bill ? ownBrandOfBill.get(bill) : undefined
    if (brand) upsale.brand_code = brand
  }

  const linesByOrder = new Map<string, SalesLineRow[]>()
  for (const line of lines) {
    const current = linesByOrder.get(line.order_id) ?? []
    current.push(line)
    linesByOrder.set(line.order_id, current)
  }
  for (const order of orderRows) {
    order.sales_order_lines = linesByOrder.get(order.id) ?? []
    if (halfComms.has(order.id)) order.half_comm = true
    if (noComms.has(order.id)) order.no_comm = true
    const ratio = commRatios.get(order.id)
    if (ratio) order.comm_ratio = { ratio: ratio.ratio, by: ratio.byName }
  }

  // Load statements directly: nested arrays have their own PostgREST row cap.
  type PriorStatementRow = NonNullable<PriorMonthRow['comm_statements']>[number] & { run_id: string }
  const priorStatements = await readByKeys<PriorStatementRow>(
    'earlier commission statements', priorRuns.map(run => run.id), (chunk, from, to) =>
      supabase.from('comm_statements').select('run_id, staff_id, product_revenue')
        .in('run_id', chunk).order('id').range(from, to),
  )
  const statementsByRun = new Map<string, PriorStatementRow[]>()
  for (const statement of priorStatements) {
    const current = statementsByRun.get(statement.run_id) ?? []
    current.push(statement)
    statementsByRun.set(statement.run_id, current)
  }
  const priorMonths: PriorMonthRow[] = priorRuns.map(run => ({
    period_month: run.period_month,
    comm_statements: statementsByRun.get(run.id) ?? [],
  }))

  // Revenue Directors (2026-09-27): the rank of their title's rung on this
  // ladder pays their own bills; the ones who direct this sub-department add
  // Rules › Directors' fixed amount and incentive. A head with neither is
  // left out — their bills earn nothing, as before.
  const rungByTitle = new Map(ranks.flatMap(rank => rank.title_id ? [[rank.title_id, rank.rank_key] as const] : []))
  const directing = new Set(directorRows.map(row => row.staff_id))
  const payByStaff = new Map(directorPayRows.map(row => [row.staff_id, row]))
  const directors: DirectorTerms[] = heads.flatMap(head => {
    const pay = directing.has(head.id) ? payByStaff.get(head.id) : undefined
    const terms: DirectorTerms = {
      staffId: head.id,
      rankKey: head.title_id ? rungByTitle.get(head.title_id) ?? null : null,
      fixedAmount: Number(pay?.fixed_amount ?? 0),
      salesThreshold: pay?.sales_threshold == null ? null : Number(pay.sales_threshold),
      incentiveAmount: Number(pay?.incentive_amount ?? 0),
    }
    return terms.rankKey !== null || terms.fixedAmount > 0 || terms.incentiveAmount > 0 ? [terms] : []
  })
  const feedFloor = await feedFloorRead
  // The incentive's measure is Comm Cal's card, read the card's way — an old
  // bill topped up is no sale of the month's (2026-11-07).
  const monthValue = needsMonthValue(directors)
    ? monthCommissionableValue((options.monthOrders ?? await loadMonthOrders(supabase, scheme.sub_department_id, period))
      .filter(order => !isOldBillDate(order.orderDate, period, feedFloor)))
    : undefined

  const sourceRows = {
    periodMonth: period, scheme, ranks, itemGroups, kpiItems, kpiThresholds,
    marginBands, hierarchy, orders: orderRows,
    releasedOrderNos, releasedHereNos: [...paidByReplay], payoutCloses: standingCloses, payouts, priorMonths, shares, upsales, upsaleShares, costRatios, costRatiosByBrand, brandCostRatios, gwp, fabrics,
    departmentHeadIds: heads.map(head => head.id),
    directors,
    monthCommissionableValue: monthValue,
    feedFloor,
    brands,
    specialMoney,
    brandSkuModels,
  }
  const currentInput = toEngineInput({
    ...sourceRows, payouts: undefined, hierarchy: currentHierarchyRows, kpiItems: currentKpiItems,
    kpiThresholds: currentKpiThresholds,
    orders: [], shares: [], upsales: [], upsaleShares: [],
  })
  return {
    input: toEngineInput(sourceRows),
    currentHierarchy: currentInput.hierarchy,
    currentRules: {
      hierarchy: currentInput.hierarchy, kpiItems: currentInput.kpiItems,
      kpiThresholds: currentInput.kpiThresholds,
    },
    batchId,
    schemeId: scheme.id,
    subDepartmentId: scheme.sub_department_id,
    unmatchedOrderNos: [...new Set(orderRows.filter(order => order.staff_id === null).map(order => order.order_no))],
    halfComms,
    noComms,
    commRatios,
  }
}
