import { notFound } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePermission } from '@/lib/auth'
import { gwpFreeParts } from '@/lib/catalogue/gwp'
import { holdersOf } from '@/lib/commission/bill-share'
import { isOwnSchemeBill, ownSchemeCodes } from '@/lib/commission/brand-rates'
import {
  classifyLine,
  costBasisOf,
  depositWait,
  EMPTY_KPI_INDEX,
  indexKpiItems,
  marginBase as marginBaseOf,
  normaliseCode,
  orderRevenueSplit,
  type KpiHit,
  type LineClass,
  type SalesLine,
} from '@/lib/commission/engine'
import type { AdjustmentReason } from '@/lib/commission/erp-changes'
import { indexBrandKpiItems, isFabricSeriesPool, KPI_FABRIC_POOLS, kpiCodeKey } from '@/lib/commission/kpi'
import { paperRef } from '@/lib/commission/paper-ref'
import { payoutStepsOf, standingOf } from '@/lib/commission/payout-steps'
import { billOrganiser, type FairOrganiserRow } from '@/lib/fair-calendar'
import { KPI_PRICE_COLUMNS, kpiLineReaders, ownSchemeBrandsOf, specialMoneyByLine, toBrandDivisors, toCostRatiosByBrand, toGwpRules, toKpiItems, withKpiPrices, type KpiPriceRow, type BrandCostRatioRow, type BrandRow, type CostRatioBrandRow, type CostRatioRow, type GwpRow, type KpiItemRow } from '@/lib/commission/run-payload'
import { loadAdjustmentAnswers, loadBillChanges } from './erp-changes'
import { brandCompaniesWith, namesFabricSeries, readBrandSkuModels, readFabricSeries } from './fabric-series'
import { loadCommRatios, loadNoComms, loadOrderExclusions, loadOrderShares } from './month-orders'
import { loadOrderPayouts } from './payouts'
import { loadBillMoves } from './row-origins'
import { readSpecialMoney } from './special-money'
import type { SubDepartment } from './sub-departments'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A number as it is compared: letters, digits and dashes, in capitals. */
const plainNumber = (n: string) => n.toUpperCase().replace(/[^A-Z0-9-]/g, '')

export interface FoundBill { id: string; order_no: string; ref_no: string | null; period_month: string; customer_name: string | null; sub_department_id: string }

/**
 * The bills of these sub-departments a number names — the ERP's (HC-SO-2609-400) or the paper's (HC13369), whole or a part
 * of it — newest first; only the ones it names whole when there are any (the AI connector's sales_order).
 */
export async function findBills(supabase: SupabaseClient, subDepartmentIds: readonly string[], number: string): Promise<FoundBill[]> {
  await requirePermission('revenue')
  const wanted = plainNumber(number)
  if (wanted.replace(/-/g, '').length < 4) return []
  const { data, error } = await supabase.from('sales_orders')
    .select('id, order_no, ref_no, paper_no, period_month, customer_name, sales_import_batches!inner (sub_department_id)')
    .in('sales_import_batches.sub_department_id', subDepartmentIds)
    .or(`order_no.ilike.*${wanted}*,ref_no.ilike.*${wanted}*,paper_no.ilike.*${wanted}*`)
    .order('order_date', { ascending: false }).limit(12)
  if (error) throw new Error(`Could not look for the order: ${error.message}`)
  const rows = (data ?? []) as unknown as Array<Omit<FoundBill, 'sub_department_id'> & { paper_no: string | null; sales_import_batches: { sub_department_id: string } | Array<{ sub_department_id: string }> }>
  const exact = rows.filter(o => [o.order_no, o.ref_no, o.paper_no].some(n => n !== null && plainNumber(n) === wanted))
  return (exact.length ? exact : rows).map(({ sales_import_batches: batch, id, order_no, ref_no, period_month, customer_name }) =>
    ({ id, order_no, ref_no, period_month, customer_name, sub_department_id: (Array.isArray(batch) ? batch[0] : batch).sub_department_id }))
}

/** What a line of a bill counts as. */
export const CLASS_LABEL: Record<LineClass, string> = {
  commissionable: 'Commissionable',
  excluded_group: 'Not commissionable',
  unknown_group: 'Group not classified',
}

function periodEnd(period: string): string {
  const [year, month] = period.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

interface LineRow {
  id: string
  line_no: number
  item_group: string
  product_code: string
  product_name: string | null
  description2: string | null
  uom: string | null
  qty: number | string
  unit_price: number | string
  line_amount: number | string
  brand_code: string | null
  cost_amount: number | string | null
  /** What the customer paid for a bed frame's divan, leg, gap and total height (20261005010000; absent before it). */
  option_charge_amount?: number | string | null
  /** Which rule priced it (catalogue / catalogue_combo / manual / the pre-2026-09-24 chain). */
  cost_source?: string | null
  /** How it was priced, or why nothing could — 20260924030000; absent before it. */
  cost_detail?: unknown
  /** The ERP's own line — `variants` is where a bed frame's specials are. */
  raw?: { variants?: unknown } | null
}

interface PaymentRow {
  amount_sen?: unknown
  method?: unknown
  paid_at?: unknown
  is_deposit?: unknown
  merchant_provider?: unknown
}

/** A drop or an upsell the ERP found on this bill after it was settled (`comm_upsales`). */
interface ChangeRow {
  id: string
  kind: 'upsale' | 'drop'
  status: 'pending' | 'confirmed' | 'dismissed'
  amount: number | string
  sold_on: string
  settled_amount: number | string | null
  erp_amount: number | string | null
  /** The month it is paid in once confirmed. */
  period_month: string
  original_ref: string
  /** Why the ERP's figure moved (2026-10-13): cancelled, deleted, on_hold, … — null before then. */
  erp_reason: AdjustmentReason | null
  hr_staff_costs: { employee_name: string } | { employee_name: string }[] | null
}

/** A line's own margin, on what the customer paid less what its options were charged; null while it has no cost. */
export function lineMarginOf(l: Pick<LineRow, 'line_amount' | 'cost_amount' | 'option_charge_amount'>): number | null {
  const amount = Number(l.line_amount)
  const lineCost = l.cost_amount === null ? null : Number(l.cost_amount)
  const lineCharge = Number(l.option_charge_amount ?? 0)
  // A charge is the customer's price for an option: the line's margin is on the rest.
  return lineCost === null || amount - lineCharge === 0 ? null : (amount - lineCharge - lineCost) / (amount - lineCharge)
}

/** One bill as its page shows it — read by the page, and by the AI connector's tools (lib/mcp/toolkit/revenue.ts). `back`: the ledger it was opened from. */
export async function readBill(
  supabase: SupabaseClient, subDept: SubDepartment, period: string, orderId: string, back: { personId?: string | null } | null = null,
) {
  const { data: orderData } = await supabase
    .from('sales_orders')
    .select(
      // The FK is named: since sales_order_shares (20260924010000) joins
      // sales_orders to hr_staff_costs as well, a bare `hr_staff_costs (…)`
      // is ambiguous to PostgREST (PGRST201) and the page read no order.
      // `ref_no` / `paper_no` are computed fields (20261003170000): the ERP's
      // Ref No. and the paper number the double-claim check reads from it.
      'id, order_no, order_date, event_date, period_month, customer_name, debtor_code, venue, location, brand_code, order_total, paid_amount, balance, deposit_needed, deposit_reached, standing, manual_margin_pct, cancelled, excluded_reason, erp_status, erp_on_hold, erp_salesperson_id, sequence_in_day, agent_name, staff_id, synced_at, raw, source, ref_no, paper_no, hr_staff_costs!sales_orders_staff_id_fkey (employee_name, employee_code), '
      // The fair the bill itself was placed at, for its organiser (2026-11-13: two organisers may stand at one
      // place on the same days, so the place and the day no longer say which).
      + 'comm_venue_events (erp_organiser_text, comm_organisers (name))',
    )
    .eq('id', orderId)
    .maybeSingle()

  const order = orderData as unknown as {
    id: string
    order_no: string
    order_date: string
    event_date: string
    period_month: string
    customer_name: string | null
    debtor_code: string | null
    venue: string | null
    location: string | null
    brand_code: string | null
    order_total: number | string
    paid_amount: number | string | null
    balance: number | string | null
    deposit_needed: number | string | null
    deposit_reached: boolean | null
    /** Where it stands in The Conts ERP now (2026-12-26). */
    standing: unknown
    manual_margin_pct: number | string | null
    cancelled: boolean
    excluded_reason: string | null
    erp_status: string | null
    erp_on_hold: boolean
    sequence_in_day: number | null
    agent_name: string
    staff_id: string | null
    synced_at: string | null
    /** `conts`: what The Conts ERP says of its order (2026-12-26). */
    raw: { payments?: PaymentRow[]; conts?: { project?: string; projectCode?: string; brand?: string } } | null
    source: string
    ref_no: string | null
    paper_no: string | null
    hr_staff_costs: { employee_name: string; employee_code: string | null } | null
    comm_venue_events: FairOrganiserRow | FairOrganiserRow[] | null
  } | null

  if (!order || order.period_month !== period) notFound()

  const asAt = periodEnd(period)
  // The ledger's owner, when it is not the bill's own salesperson (an upline
  // reading a downline's bill on Overriding).
  const backPerson = back?.personId && back.personId !== order.staff_id && UUID.test(back.personId) ? back.personId : null
  const [{ data: lineData }, { data: groupData }, { data: kpiData }, { data: venueData }, { data: schemeData }, exclusions, { data: ratioData }, { data: backPersonData }, shares, { data: changeData }, moves, trail, { data: brandRatioData }, { data: gwpData }, { data: ownBrandData }, { data: brandDivisorData }, noComms, commRatios, payouts] =
    await Promise.all([
      // Every column rather than a list: `cost_detail` exists only once
      // 20260924030000 is applied, and naming it would break this page before.
      supabase
        .from('sales_order_lines')
        .select('*')
        .eq('order_id', orderId)
        .order('line_no'),
      subDept.schemeId
        ? supabase.from('comm_item_groups').select('item_group, commissionable').eq('scheme_id', subDept.schemeId)
        : Promise.resolve({ data: null }),
      // The KPI items the run reads: in force at the month's end.
      subDept.schemeId
        ? supabase
            .from('comm_kpi_items')
            .select('source, product_code, product_name, option_pool, option_value, kpi_amount, brand_id, unit_tiers, cost_amount, corner_cost_amount')
            .eq('scheme_id', subDept.schemeId)
            .lte('effective_from', asAt)
            .or(`effective_to.is.null,effective_to.gte.${asAt}`)
        : Promise.resolve({ data: null }),
      // The organiser is a fact about the FAIR this bill was written at, not
      // about the hall and not about the month: one hall holds two or three
      // fairs a month and each has its own organiser (REX at MVEC SOUTHKEY
      // mid-August, BIGHOME at the same hall month end — 2026-09-20). One SQL
      // function owns the lookup, and it falls back to the month's answer
      // where the fair calendar has no fair covering the day.
      supabase.rpc('venue_event_organiser_for_order', {
        p_venue: order.venue,
        p_order_date: order.order_date,
      }),
      subDept.schemeId
        ? supabase
            .from('comm_schemes')
            .select('deposit_threshold_pct, revenue_cost_divisor, enable_kpi, payout_steps')
            .eq('id', subDept.schemeId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      // Who took it out of the month by hand, when and why (2026-09-27).
      order.excluded_reason === 'manual' ? loadOrderExclusions(supabase, [orderId]) : Promise.resolve(null),
      // SKUs judged at their own cost ratio (Product List › Costing Setting).
      subDept.schemeId
        ? supabase.from('comm_cost_ratios').select('product_code, ratio').eq('scheme_id', subDept.schemeId)
        : Promise.resolve({ data: null }),
      backPerson
        ? supabase.from('hr_staff_costs').select('employee_name').eq('id', backPerson).maybeSingle()
        : Promise.resolve({ data: null }),
      // Who else holds a part of it (2026-09-30): a shared bill names them all.
      order.staff_id ? loadOrderShares(supabase, [orderId]) : Promise.resolve([]),
      // What the ERP changed on it after it was settled (2026-10-12): an upsell
      // or a drop opened from a ledger lands here, on the bill it changed.
      supabase
        .from('comm_upsales')
        .select('id, kind, status, amount, sold_on, settled_amount, erp_amount, period_month, original_ref, erp_reason, hr_staff_costs (employee_name)')
        .eq('sub_department_id', subDept.id)
        .eq('erp_doc_no', order.order_no)
        .order('sold_on')
        .order('created_at'),
      // Moved here from another salesperson (2026-10-12): from whom, by whom, why.
      loadBillMoves(supabase, [orderId]),
      // Every save the ERP made of it that changed something (2026-10-13), and
      // where each drop or upsell it opened stands. Read softly: a trail that
      // cannot be read leaves the section out, not the bill without a page.
      order.source === 'erp_sync'
        ? loadBillChanges(supabase, subDept.id, order.order_no)
            .then(async changes => ({
              changes,
              answers: await loadAdjustmentAnswers(supabase, changes.flatMap(c => c.adjustmentId ? [c.adjustmentId] : [])),
            }))
            .catch(() => null)
        : Promise.resolve(null),
      // A rider SKU's ratio for the brand the bill answers to (Costing Setting, 2026-11-07).
      subDept.schemeId
        ? supabase.from('comm_cost_ratio_brands').select('product_code, brand_code, ratio').eq('scheme_id', subDept.schemeId)
        : Promise.resolve({ data: null }),
      // What a purchase earns free, its cost out of the margin (Product List › GWP, 2026-11-08).
      supabase.from('catalogue_gwp').select('id, catalogue_gwp_items (role, product_code, qty)'),
      // The brands on their own scheme (2990s, 2026-11-11): a bill of one stands in no margin.
      subDept.schemeId
        ? supabase.from('comm_brands').select('id, code, erp_company_id').eq('scheme_id', subDept.schemeId).eq('own_scheme', true).eq('is_active', true)
        : Promise.resolve({ data: null }),
      // A brand's own ratio, for a line whose SKU has none (Costing Setting, 2026-11-14).
      subDept.schemeId
        ? supabase.from('comm_brand_cost_ratios').select('brand_code, ratio').eq('scheme_id', subDept.schemeId)
        : Promise.resolve({ data: null }),
      // No commission (2026-11-14): a bill that counts and pays nobody — who said so, when and why.
      order.cancelled ? Promise.resolve(null) : loadNoComms(supabase, [orderId]),
      // A Revenue Director's commission ratio (2026-11-27): who set it, to what, when and why.
      order.cancelled ? Promise.resolve(null) : loadCommRatios(supabase, [orderId]),
      // What every close has paid of its commission, tranche by tranche (2026-12-26): The Conts ERP's orders alone.
      order.source === 'conts_erp' ? loadOrderPayouts(supabase, subDept.id, order.order_no) : Promise.resolve([]),
    ])
  // A bill of a brand that follows its own scheme: paid at that brand's rate for the rank, in no margin, and found
  // none of the sub-department's KPI items — its brand's own instead — as the run reads it (`ownSchemesOf`).
  const ownBrandRows = (ownBrandData ?? []) as Array<{ id: string; code: string; erp_company_id: number | string | null }>
  const ownScheme = isOwnSchemeBill(
    order.brand_code,
    ownSchemeCodes(ownBrandRows.map(b => ({ code: b.code, ownScheme: true }))),
  )
  const byHand = exclusions?.get(orderId) ?? null
  const noComm = noComms?.get(orderId) ?? null
  const commRatio = commRatios?.get(orderId) ?? null
  const moved = moves[orderId] ?? null
  const changes = ((changeData ?? []) as unknown as ChangeRow[]).map(change => ({
    ...change,
    amount: Number(change.amount),
    settled: change.settled_amount === null ? null : Number(change.settled_amount),
    erp: change.erp_amount === null ? null : Number(change.erp_amount),
    seller: (Array.isArray(change.hr_staff_costs) ? change.hr_staff_costs[0] : change.hr_staff_costs)?.employee_name ?? null,
  }))
  const holders = order.staff_id && shares.length > 0
    ? holdersOf({ staffId: order.staff_id, name: order.hr_staff_costs?.employee_name ?? '—' },
        shares.map(sh => ({ staffId: sh.staffId, name: sh.name, pct: sh.pct })))
    : null

  const lines = (lineData ?? []) as unknown as LineRow[]
  const groupIndex = new Map(
    ((groupData ?? []) as Array<{ item_group: string; commissionable: boolean }>).map(g => [
      normaliseCode(g.item_group),
      g.commissionable,
    ]),
  )
  // The bill's own fair first; the calendar's answer for its place and day only where that names nobody.
  const organiser = billOrganiser(order.comm_venue_events, venueData as string | null)
  const scheme = schemeData as {
    deposit_threshold_pct: number | string | null
    revenue_cost_divisor: number | string | null
    enable_kpi: boolean
    payout_steps?: unknown
  } | null
  const threshold = scheme?.deposit_threshold_pct
  const depositPct = threshold === null || threshold === undefined ? null : Number(threshold)
  // The KPI items the run pays on this bill: the sub-department's — none while its KPI is switched off — or, on a
  // bill of a brand on its own scheme, that brand's own (2026-11-12), whatever the switch says.
  // A brand's fabric series takes off the price of the bill's own day (2026-12-16): every price it has had.
  const { data: priceData } = ownScheme && subDept.schemeId
    ? await supabase.from('comm_kpi_items').select(KPI_PRICE_COLUMNS)
        .eq('scheme_id', subDept.schemeId).in('option_pool', [...KPI_FABRIC_POOLS])
    : { data: null }
  const kpiRows = withKpiPrices((kpiData ?? []) as KpiItemRow[], (priceData ?? []) as KpiPriceRow[])
  const kpiItems = toKpiItems(kpiRows, ownSchemeBrandsOf(ownBrandRows.map(b => ({ ...b, own_scheme: true }))))
  const kpiIndex = ownScheme
    ? indexBrandKpiItems(kpiItems, order.period_month).get(kpiCodeKey(order.brand_code)) ?? EMPTY_KPI_INDEX
    : scheme?.enable_kpi ? indexKpiItems(kpiItems) : EMPTY_KPI_INDEX
  // A fabric series item finds a line's fabric on the ERP's fabric list, as the run does (2026-10-29) — a brand's own on
  // its own company's list, and a brand's own model item a line's SKU's base model on its own SKU master (2026-11-14).
  const brandRows: BrandRow[] = ownBrandRows.map(b => ({ ...b, own_scheme: true }))
  const ownKpiRows = ownScheme ? kpiRows.filter(k => !!k.brand_id) : kpiRows
  const fabricCompanies = ownScheme ? brandCompaniesWith(brandRows, ownKpiRows, isFabricSeriesPool) : []
  const modelCompanies = ownScheme ? brandCompaniesWith(brandRows, ownKpiRows, pool => pool === 'models') : []
  const [fabricRows, skuModels] = kpiIndex.size > 0
    ? await Promise.all([
      (ownScheme ? fabricCompanies.length > 0 : namesFabricSeries(kpiRows))
        ? readFabricSeries(supabase, fabricCompanies) : Promise.resolve([]),
      readBrandSkuModels(supabase, modelCompanies),
    ])
    : [[], []]
  const readers = kpiLineReaders(brandRows, fabricRows, skuModels)
  const company = ownScheme ? readers.companyOf(order.brand_code) : null
  // A brand's own item is found where the bill names it, and takes off what the bill charged for it.
  const specialMoney = ownScheme && kpiIndex.size > 0
    ? specialMoneyByLine(await readSpecialMoney(supabase, [orderId]))
    : new Map<string, Record<string, number>>()
  // The Revenue Team's cost basis — `marginBase()` divides every line's cost
  // by its own SKU's ratio, else the scheme's, so this page has to as well or
  // it would explain the engine with a number the engine never used.
  const costBasis = costBasisOf(
    scheme?.revenue_cost_divisor === null || scheme?.revenue_cost_divisor === undefined ? 1 : Number(scheme.revenue_cost_divisor),
    ((ratioData ?? []) as CostRatioRow[]).map(r => ({ productCode: r.product_code, ratio: Number(r.ratio) })),
    toCostRatiosByBrand((brandRatioData ?? []) as CostRatioBrandRow[]),
    toBrandDivisors((brandDivisorData ?? []) as BrandCostRatioRow[]),
  )

  // The part of each line a purchase earned free (Product List › GWP, 2026-11-08), on the whole bill, as the run reads it.
  const gwpParts = gwpFreeParts(
    lines.map(l => ({ id: l.id, productCode: l.product_code, qty: Number(l.qty), costAmount: l.cost_amount === null ? null : Number(l.cost_amount) })),
    toGwpRules((gwpData ?? []) as GwpRow[]),
  )

  // The lines as the engine reads them.
  const salesLines: SalesLine[] = lines.map(l => ({
    id: l.id,
    itemGroup: l.item_group,
    productCode: l.product_code,
    productName: l.product_name ?? undefined,
    qty: Number(l.qty),
    lineAmount: Number(l.line_amount),
    brandCode: l.brand_code ?? undefined,
    costAmount: l.cost_amount === null ? undefined : Number(l.cost_amount),
    optionCharge: Number(l.option_charge_amount ?? 0) || undefined,
    ...readers.factsOf({ item_group: l.item_group, description2: l.description2, variants: l.raw?.variants }, company),
    ...(specialMoney.has(l.id) ? { specialMoney: specialMoney.get(l.id)! } : {}),
    ...(readers.modelOf(company, l.product_code) ? { model: readers.modelOf(company, l.product_code)! } : {}),
    ...(gwpParts.has(l.id) ? { gwpFree: gwpParts.get(l.id)! } : {}),
  }))
  const classed = lines.map((l, i) => ({ line: l, cls: classifyLine(salesLines[i], groupIndex) }))
  // What its bed frames' divan, leg, gap and total height were charged (2026-10-05): in the
  // commissionable sales, out of the margin on both sides — as marginBase() reads it.
  const charged = classed
    .filter(c => c.cls === 'commissionable')
    .reduce((a, c) => a + Number(c.line.option_charge_amount ?? 0), 0)

  // The bill, split the way the run splits it: its commissionable lines, less
  // what its KPI items take off (paid flat as KPI instead).
  const split = orderRevenueSplit({ lines: salesLines, orderDate: order.order_date }, kpiIndex, groupIndex)
  const commissionable = split.main
  // Every item the bill carries is shown; one its sales cannot cover is not paid.
  const hitsByLine = new Map<string, KpiHit[]>()
  for (const hit of split.foundHits) hitsByLine.set(hit.lineId, [...(hitsByLine.get(hit.lineId) ?? []), hit])
  const excluded = classed
    .filter(c => c.cls === 'excluded_group' || c.cls === 'unknown_group')
    .reduce((a, c) => a + Number(c.line.line_amount), 0)
  const unknownGroups = [...new Set(classed.filter(c => c.cls === 'unknown_group').map(c => c.line.item_group))]

  // The MARGIN BASE, as marginBase() builds it: every line in a commissionable
  // group, free giveaways included because their cost is real and that is how
  // giving one away is meant to hurt; the revenue is the bill's main sales.
  // The margin is unknowable the moment one of them has no cost — a
  // part-costed bill is not a high-margin bill.
  const goodsLines = classed.filter(c => c.cls === 'commissionable')
  const base = marginBaseOf(salesLines, kpiIndex, groupIndex, costBasis, order.brand_code ?? null)
  // A line wholly given with a purchase never holds the bill: its cost is not the margin's.
  const baseMissing = goodsLines.filter(c => c.line.cost_amount === null && (gwpParts.get(c.line.id) ?? 0) < 1).length
  const cost = base.cost
  const manualMargin = order.manual_margin_pct === null ? null : Number(order.manual_margin_pct)
  const margin = ownScheme
    ? null
    : manualMargin !== null
      ? manualMargin
      : baseMissing > 0 || base.revenue <= 0
        ? null
        : (base.revenue - cost) / base.revenue

  const total = Number(order.order_total)
  const paid = Number(order.paid_amount ?? 0)
  // The deposit gate: the first payment of the order's own terms where its ERP has them (The Conts ERP), else the scheme's share.
  const own = order.deposit_reached !== null
  const required = own ? (order.deposit_needed === null ? null : Number(order.deposit_needed)) : depositPct === null ? null : Math.round(total * depositPct * 100) / 100
  const depositMet = own ? order.deposit_reached === true : required === null ? true : paid + 0.005 >= required
  const deposit = depositMet ? null : depositWait(required, paid)

  // Its payment tranches (2026-12-26), while the scheme has them or something was paid by them.
  const payoutSteps = payoutStepsOf(scheme?.payout_steps), standing = standingOf(order.standing)
  const tranches = standing && (payoutSteps || payouts.length > 0) ? { steps: payoutSteps, standing, parts: payouts } : null

  const payments = Array.isArray(order.raw?.payments) ? order.raw.payments : []

  // The paper beside the document (2026-10-03): the ERP's Ref No., beside its
  // own number the way the ERP prints it. A bill worked out by hand is its paper.
  const paper = order.source === 'erp_sync' ? paperRef(order.ref_no, order.paper_no) : null

  return {
    order, paper, holders, moved, organiser, payments, changes, trail,
    byHand, noComm, commRatio, ownScheme,
    lines, classed, hitsByLine, gwpParts, unknownGroups, goodsLines, baseMissing,
    total, commissionable, split, excluded, charged, paid, required, depositMet, deposit,
    margin, manualMargin, cost, tranches,
    backPersonName: (backPersonData as { employee_name: string } | null)?.employee_name ?? null,
  }
}
