/**
 * Revenue Department commission engine — pure math, no I/O.
 *
 * Implements the **Fair** sub-department's ruleset (user briefs 2026-08-31).
 * Computed per salesperson per calendar month, in six passes because each one
 * depends on the last:
 *
 *   A  classify lines, apply the DEPOSIT GATE, get each person's own revenue
 *   B  GROUP revenue — own + the whole downline subtree
 *   C  resolve the EFFECTIVE RATE (fixed vs variable, off group revenue)
 *   D  C1 product revenue · C2 KPI items,
 *      each bill scaled by its BELOW-MARGIN PENALTY
 *   E  C4 override, on the PENALTY-WEIGHTED revenue of each downline
 *   F  the monthly MARGIN INCENTIVE, which every brand must clear
 *
 * Rounding rule: every statement LINE is rounded to 2dp, and every subtotal is
 * the sum of its rounded lines. That makes `Σ lines === total` exact, which is
 * the invariant the drill-down page and the apply RPC both rely on.
 *
 * See docs/module-spec-revenue-commission.md §4.
 */

import type {
  BrandMargin,
  CommissionComponent,
  CommissionScheme,
  CommRatio,
  DeferredOrder,
  EngineInput,
  EngineResult,
  HierarchyNode,
  ItemGroupRule,
  KpiThreshold,
  MarginBand,
  MarginSource,
  PenalisedOrder,
  PriorMonth,
  Rank,
  SalesLine,
  SalesOrder,
  Statement,
  StatementLine,
} from './types'
import { earnedFloor, promotesTo, titleCanRecruit } from './titles'
import { computeIrGroups, type IrGroupsResult } from './ir-groups'
import { directorIncentiveEarned } from './director-pay'
import {
  EMPTY_KPI_INDEX,
  coverKpi,
  indexBrandKpiItems,
  indexKpiItems,
  kpiAmountOf,
  kpiChargeOf,
  kpiCodeKey,
  kpiItemLabel,
  kpiUnitPay,
  orderKpiHits,
  type KpiHit,
  type KpiIndex,
  type KpiItem,
} from './kpi'
import { costBasisOf, costDivisorFor, type CostBasis } from './cost-basis'
import { brandRateOf } from './brand-rates'
import { penaltyCovers } from './penalty-edge'
import { shareLabel, type PayoutBalance } from './payout-steps'

export * from './types'
export { brandRateOf } from './brand-rates'
export { EMPTY_KPI_INDEX, indexKpiItems, kpiUnitPay, orderKpiHits, type KpiHit, type KpiIndex } from './kpi'
export { costBasisOf, costDivisorFor, type CostBasis } from './cost-basis'

/** Guards against a hierarchy cycle that slipped past the DB trigger. */
const MAX_UPLINE_DEPTH = 20

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function sum(ns: number[]): number {
  return round2(ns.reduce((a, b) => a + b, 0))
}

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase()
}

// ─── Line classification ────────────────────────────────────────────────────

export function indexItemGroups(rules: ItemGroupRule[]): Map<string, boolean> {
  return new Map(rules.map(r => [normaliseCode(r.group), r.commissionable]))
}

/**
 * Whether a line's item group earns commission. KPI items are not a class of
 * line (2026-09-27): a bill CARRIES them — a SKU, or a special printed on a
 * bed frame or sofa — and their amounts come off the bill as a whole
 * (`orderRevenueSplit`), whatever line they sit on.
 */
export type LineClass = 'commissionable' | 'excluded_group' | 'unknown_group'

export function classifyLine(line: SalesLine, groupIndex: Map<string, boolean>): LineClass {
  // An upsale HR recorded is commissionable by definition: it is the amount
  // the salesperson added, whatever group the scheme would put it in.
  if (line.upsale) return 'commissionable'
  const known = groupIndex.get(normaliseCode(line.itemGroup))
  if (known === undefined) return 'unknown_group'
  return known ? 'commissionable' : 'excluded_group'
}

/** The goods a margin is judged on: commissionable groups, never an upsale. */
function inGoodsScope(line: SalesLine, groupIndex: Map<string, boolean>): boolean {
  // An upsale carries no cost and is not goods the ERP billed; judging a
  // margin on it would only block the month's incentive.
  if (line.upsale) return false
  return classifyLine(line, groupIndex) === 'commissionable'
}

export interface RevenueSplit {
  /** Σ the bill's commissionable lines, as billed. */
  commissionable: number
  /** Every KPI item the bill carries. */
  foundHits: KpiHit[]
  /** The ones paid on it: all of them, or none when its sales cannot cover them. */
  kpiHits: KpiHit[]
  /**
   * What the paid ones take off: Σ qty × each item's amount — paid as KPI
   * instead. A brand's own item takes off what the bill charged for it, and
   * pays its own amount a unit (`KpiHit.paid`, `kpiUnitPay`).
   */
  kpiAmount: number
  /** What the rate is paid on: commissionable − kpiAmount. */
  main: number
  /** It carries KPI items its sales do not cover: none is paid, it is paid as sales. */
  uncovered: boolean
}

/** A bill as far as splitting its sales needs it — a part of a shared bill says which part it is. */
type SplitOrder = Pick<SalesOrder, 'lines' | 'upsale'> & Partial<Pick<SalesOrder, 'staffId' | 'share' | 'orderDate'>>

/**
 * One bill, split (user 2026-09-27): a RM 10,000 bill carrying HB Straight at
 * RM 200 is 9,800 of main sales — the rate is paid on it, its margin judged on
 * it — and RM 200 paid flat as KPI. The ERP cannot say how much of a bill an
 * add-on is (its line is RM 0 on most bills), so the item's own amount is
 * what comes off.
 */
export function orderRevenueSplit(
  order: SplitOrder,
  kpiIndex: KpiIndex,
  groupIndex: Map<string, boolean>,
): RevenueSplit {
  const commissionable = sum(
    order.lines.filter(l => classifyLine(l, groupIndex) === 'commissionable').map(l => l.lineAmount),
  )
  const foundHits = orderKpiHits(order, kpiIndex, group => groupIndex.get(normaliseCode(group)) === true)
  const { main, covered } = coverKpi(commissionable, kpiAmountOf(foundHits))
  const kpiHits = covered ? foundHits : []
  return { commissionable, foundHits, kpiHits, kpiAmount: kpiAmountOf(kpiHits), main, uncovered: !covered }
}

/** Product revenue of one order: its commissionable sales less its KPI items. */
export function orderProductRevenue(
  order: SplitOrder,
  kpiIndex: KpiIndex,
  groupIndex: Map<string, boolean>,
): number {
  return orderRevenueSplit(order, kpiIndex, groupIndex).main
}

// ─── Deposit gate ───────────────────────────────────────────────────────────

/**
 * An order pays no commission at all until the customer has deposited the
 * configured share of the ORDER TOTAL — 50% of a 10,000 order means 5,000 must
 * be in before any of it counts (user brief 2026-08-31). The gate measures
 * against the ERP header total, not the commissionable subset, because that is
 * what the customer was invoiced.
 *
 * Nothing is lost: a deferred order simply pays in the month its deposit
 * clears, which is why `SalesOrder.alreadyReleased` exists.
 */
export function depositRequired(orderTotal: number, thresholdPct: number | null): number {
  if (thresholdPct === null) return 0
  return round2(orderTotal * thresholdPct)
}

/** An order with payment terms of its own (`OwnDeposit`) waits for the first of them, whatever share the scheme asks. */
export function isDepositMet(order: Pick<SalesOrder, 'orderTotal' | 'paidAmount' | 'ownDeposit'>, thresholdPct: number | null): boolean {
  if (order.orderTotal <= 0) return true
  if (order.ownDeposit) return order.ownDeposit.reached
  if (thresholdPct === null) return true
  return order.paidAmount + 0.005 >= depositRequired(order.orderTotal, thresholdPct)
}

export interface DepositWait {
  /** What must be in, and how much of it is still to come. Null: its ERP has not said how much. */
  needed: number | null
  short: number | null
  /** Why it waits, when money is not the reason. */
  note: 'No payment terms' | 'Finance to confirm' | null
}

/** What a bill that is not cleared waits for, as every screen says it. */
export function depositWait(needed: number | null, paid: number): DepositWait {
  if (needed === null) return { needed, short: null, note: 'No payment terms' }
  const short = Math.max(0, round2(needed - paid))
  return { needed, short, note: short === 0 ? 'Finance to confirm' : null }
}

// ─── KPI threshold ladder ───────────────────────────────────────────────────

/**
 * Highest rung whose minQty is met. Rungs need not be sorted by the caller.
 * Returns 0 when nothing is met.
 */
export function kpiThresholdPct(qty: number, thresholds: KpiThreshold[]): number {
  let best = 0
  for (const t of thresholds) {
    if (qty >= t.minQty && t.bonusPct > best) best = t.bonusPct
  }
  return best
}

// ─── Margin ─────────────────────────────────────────────────────────────────

export interface MarginBase {
  revenue: number
  cost: number
  /** false when at least one line in scope had no cost — margin is unknowable. */
  complete: boolean
  /**
   * The brand whose margin ladder the bill answers to: the brand it was
   * written under (`SalesOrder.brandCode`), else what its lines say.
   */
  brandCode: string | null
  /**
   * true when a bill with no brand of its own SELLS more than one brand, so
   * which ladder it answers to is a guess. A bill written under a brand never
   * is — whatever else rides on it (2026-09-27). Nor is a gift of another
   * brand at RM 0 on a bill that has none.
   */
  mixedBrand: boolean
}

/**
 * Margin base of a set of lines: revenue and cost of the GOODS only.
 *
 * Transport and disposal are excluded — they are pass-through service charges
 * and are not commissionable either. A free bundled item IS included: a
 * giveaway pillow has real cost and no revenue, which is exactly how giving
 * them away is supposed to hurt the margin.
 *
 * The revenue is the bill's MAIN sales (2026-09-27): what its KPI items take
 * off is paid flat as KPI and is not the main product's price, so a RM 10,000
 * bill with HB Straight at RM 200 is judged on 9,800 — the items' cost stays.
 * Less, too, what its bed frames' divan, leg, gap and total height were CHARGED
 * (`SalesLine.optionCharge`, 2026-10-05): a RM 10,000 bill with a 6" leg at
 * RM 100 is judged on 9,900 against a cost that never had the leg in it, and
 * its rate is still paid on 10,000. Every line's cost is divided by its own
 * SKU's ratio, else the sub-department's (`cost-basis.ts`).
 *
 * Every line counts toward the margin, whatever brand it carries: the ladder
 * is the BILL's (user 2026-09-27 — an Akemi bill that gives away a
 * Dunlopillo pillow is measured on Akemi's ladder, the pillow's cost in it; a
 * Dunlopillo bill with the same pillow, on Dunlopillo's). A bed frame or an
 * accessory is a rider: it follows the brand of the bill it is sold on — and
 * so does its ratio, when Costing Setting gives the SKU one for that brand
 * (2026-11-07): the brand is picked first, then every line is costed.
 */
export function marginBase(
  lines: SalesLine[],
  kpiIndex: KpiIndex,
  groupIndex: Map<string, boolean>,
  /** Revenue Team basis: a line's cost ÷ its ratio. A number is the one default. */
  costBasis: CostBasis | number = 1,
  /** The brand the bill was written under, when it has one. */
  orderBrand: string | null = null,
): MarginBase {
  let revenue = 0
  let cost = 0
  let charges = 0
  let complete = true
  const byBrand = new Map<string, number>()
  const basis = typeof costBasis === 'number' ? costBasisOf(costBasis) : costBasis
  // The brands the customer paid for — a free gift carries its brand at RM 0.
  const sold = new Set<string>()
  const goods = lines.filter(line => inGoodsScope(line, groupIndex))

  for (const line of goods) {
    if (line.brandCode) {
      byBrand.set(line.brandCode, round2((byBrand.get(line.brandCode) ?? 0) + line.lineAmount))
      if (line.lineAmount > 0) sold.add(line.brandCode)
    }
  }

  // The bill's own brand decides; the lines only speak for a bill without one
  // (the SQL twins pick it the same way: the most sold, the first line's on a tie).
  let brandCode: string | null = orderBrand
  if (!orderBrand) {
    let best = -Infinity
    for (const [brand, rev] of byBrand) {
      if (rev > best) {
        best = rev
        brandCode = brand
      }
    }
  }

  for (const line of goods) {
    revenue = round2(revenue + line.lineAmount)
    charges = round2(charges + (line.optionCharge ?? 0))
    // A gift with purchase (Product List › GWP, 2026-11-08): its part of the line costs the margin
    // nothing, and a line wholly given never holds the bill as uncosted (the SQL twins read it the same).
    const given = Math.min(1, Math.max(0, line.gwpFree ?? 0))
    if (line.costAmount === undefined || line.costAmount === null) {
      if (given < 1) complete = false
    } else {
      cost = round2(cost + (line.costAmount * (1 - given)) / costDivisorFor(line.productCode, basis, brandCode))
    }
  }
  if (kpiIndex.size > 0) {
    const hits = orderKpiHits({ lines }, kpiIndex, group => groupIndex.get(normaliseCode(group)) === true)
    const covered = coverKpi(revenue, kpiAmountOf(hits))
    revenue = covered.main
    // A KPI item's charge (HB Straight's RM 200, 2026-12-13) is inside what its item took off: not again below.
    if (covered.covered) charges = round2(charges - kpiChargeOf(hits))
  }
  // What its bed frames' divan, leg, gap and total height were charged is the customer's
  // price for an option, not the product's (2026-10-05): out of the margin on
  // both sides — it was never in the cost — while the rate is still paid on it.
  revenue = round2(revenue - charges)

  if (orderBrand) return { revenue, cost, complete, brandCode: orderBrand, mixedBrand: false }

  // Nothing priced at all (a rider carries the bill, every branded line is a
  // gift): two brands on it are still two ladders to choose between.
  const mixedBrand = sold.size > 1 || (sold.size === 0 && byBrand.size > 1)
  return { revenue, cost, complete, brandCode, mixedBrand }
}

/** (revenue − cost) / revenue, or null when it cannot be known. */
export function marginPctOf(base: { revenue: number; cost: number; complete: boolean }): number | null {
  if (!base.complete) return null
  if (base.revenue <= 0) return null
  return (base.revenue - base.cost) / base.revenue
}

export interface BillMargin {
  pct: number | null
  source: MarginSource
  /** Cost to fold into the month's per-brand blend. Derived from the manual
   *  percentage when that is what was used, so the monthly figure stays
   *  consistent with the per-bill one. */
  cost: number
}

/**
 * One bill's margin. A hand-keyed percentage WINS over anything derived from
 * line costs (user 2026-08-31): the Product List is being filled in over time,
 * and a human correction on the order must not be silently overruled by a
 * stale or partial cost table.
 *
 * When the manual figure is used, the implied cost `revenue × (1 − margin)` is
 * what feeds the month's per-brand blend, so the monthly margin agrees with
 * the bills it is made of.
 */
export function billMargin(order: SalesOrder, base: MarginBase): BillMargin {
  const manual = order.manualMarginPct
  if (manual !== undefined && manual !== null && Number.isFinite(manual)) {
    return { pct: manual, source: 'manual', cost: round2(base.revenue * (1 - manual)) }
  }
  const derived = marginPctOf(base)
  if (derived === null) return { pct: null, source: 'none', cost: 0 }
  return { pct: derived, source: 'cost', cost: base.cost }
}

/**
 * What a bill with NO SALES of its own costs the month (2026-10-30) — a gift on a bill of its own at RM 0, or a bill
 * whose KPI items and option charges take all it sold. It has no margin to read (nothing to divide by), yet its goods
 * cost what they cost: it counts against the month's margin, as a free pillow on a paid bill counts against that
 * bill's (user: "consider margin negative as well. make sure in the calculation of monthly").
 *
 * Its cost once every goods line is costed; `null` while one still waits for a cost (the month's margin waits with
 * it); `undefined` for a bill that sells, or that has no goods at all (transport alone), which is no part of any
 * margin. The SQL twin is `member_order_facts.no_sales_cost`.
 */
export function noSalesCost(lines: SalesLine[], base: MarginBase, groupIndex: Map<string, boolean>): number | null | undefined {
  if (base.revenue > 0) return undefined
  if (!lines.some(line => inGoodsScope(line, groupIndex))) return undefined
  return base.complete ? base.cost : null
}

/**
 * Below-margin penalty for one bill. The margin is read to one decimal of a
 * percent (`penaltyCovers`, 2026-12-27) and a band keyed 32.99% is "below
 * 33%", and the MOST SEVERE match wins — so with
 * Akemi's ladder (32.99% → x0.75, 29.99% → x0.5, 26.99% → x0.25, 24.99% → x0):
 *
 *   32.94%  → 32.9%, only the 32.99% band    → x 0.75
 *   32.994% → 33.0%, nothing covers it       → x 1 (no penalty)
 *   30%     → the 32.99% band                → x 0.75
 *   29.94%  → 29.9%, the 32.99% and 29.99%   → x 0.50
 *   33%     → nothing covers it              → x 1 (no penalty)
 */
export function penaltyBandFor(
  marginPct: number,
  brandCode: string | null,
  bands: MarginBand[],
): MarginBand | null {
  let worst: MarginBand | null = null
  for (const b of bands) {
    if (b.kind !== 'penalty') continue
    if (brandCode !== null && b.brandCode !== brandCode) continue
    if (!penaltyCovers(marginPct, b.marginPct)) continue
    if (!worst || b.marginPct < worst.marginPct) worst = b
  }
  return worst
}

/** The band a Revenue Director's ratio is recorded under (`PenalisedOrder.bandKey`, 2026-11-27). */
export const COMM_RATIO_BAND = 'comm_ratio'

/**
 * Whether the scheme's margin switch reaches this month at all: no first month set, or the month not before it
 * (`marginPenaltyFrom` — the user turned Fair's margin on "从十二月开始", 2026-11-27). The penalty and the incentive are
 * one switch (the user: "the penalty and incentive is trigger together, make it into same button"), so one month
 * starts both.
 */
export function marginReachesMonth(scheme: Pick<CommissionScheme, 'marginPenaltyFrom'>, periodMonth: string): boolean {
  return !scheme.marginPenaltyFrom || periodMonth >= scheme.marginPenaltyFrom
}

/** Whether the month's margin incentive is paid: the switch on, and the run's month from the switch's first month. */
export function incentivePaysMonth(
  scheme: Pick<CommissionScheme, 'enableMarginIncentive' | 'marginPenaltyFrom'>,
  periodMonth: string,
): boolean {
  return scheme.enableMarginIncentive && marginReachesMonth(scheme, periodMonth)
}

/**
 * Whether the scheme's margin penalty cuts a bill of this month: switched on, and the bill's month not before the one
 * it starts from.
 */
export function penaltyCutsMonth(
  scheme: Pick<CommissionScheme, 'enableMarginPenalty' | 'marginPenaltyFrom'>,
  periodMonth: string,
): boolean {
  return scheme.enableMarginPenalty && marginReachesMonth(scheme, periodMonth)
}

/**
 * What scales a bill's commission — and, the same, its part of the override base and the sales it counts: a Revenue
 * Director's ratio when one is set on it (`SalesOrder.commRatio`, up or down, whatever the margin says), else the
 * penalty band its margin falls in while the scheme cuts that month's bills, else nothing (1). `band` is the margin's
 * band either way — what the ladder alone would have done — so a note can say what the ratio stands in place of.
 */
export function billCut(
  order: Pick<SalesOrder, 'periodMonth' | 'commRatio'>,
  marginPct: number | null,
  brandCode: string | null,
  scheme: Pick<CommissionScheme, 'enableMarginPenalty' | 'marginPenaltyFrom'>,
  bands: MarginBand[],
): { band: MarginBand | null; multiplier: number; ratio: CommRatio | null } {
  const band = marginPct !== null && penaltyCutsMonth(scheme, order.periodMonth) ? penaltyBandFor(marginPct, brandCode, bands) : null
  const ratio = order.commRatio ?? null
  return { band, multiplier: ratio ? ratio.ratio : band?.commissionMultiplier ?? 1, ratio }
}

/** A ratio in a line's note: 0.75 → "75%". */
function ratioText(ratio: number): string {
  return `${round2(ratio * 100)}%`
}

/**
 * What a bill's commission line says of its cut: the margin's band — "· Below margin Tier 1 (31.2% margin) × 0.75" —
 * or the ratio a director set in its place — "· commission 100% set by KRIS (24.2% margin, Below margin Tier 2 ×
 * 0.25)". Nothing on a bill neither cuts.
 */
function cutNote(cut: { band: MarginBand | null; multiplier: number; ratio: CommRatio | null }, bill: BillMargin): string {
  const margin = bill.pct === null ? null : `${round2(bill.pct * 100)}% margin${bill.source === 'manual' ? ', keyed in' : ''}`
  if (cut.ratio) {
    const was = [margin, cut.band ? `${cut.band.label} × ${cut.band.commissionMultiplier}` : null].filter(Boolean).join(', ')
    return ` · commission ${ratioText(cut.ratio.ratio)} set by ${cut.ratio.by}${was ? ` (${was})` : ''}`
  }
  return cut.band ? ` · ${cut.band.label} (${margin}) × ${cut.multiplier}` : ''
}

/**
 * What a cut bill is recorded under (`PenalisedOrder`): the director's ratio when one below 1 is set — never one of 1,
 * which cut nothing — else the margin's band; null when nothing cut it.
 */
function penalisedBy(cut: { band: MarginBand | null; ratio: CommRatio | null }): { bandKey: string; bandLabel: string } | null {
  if (cut.ratio) return cut.ratio.ratio < 1 ? { bandKey: COMM_RATIO_BAND, bandLabel: `Commission ${ratioText(cut.ratio.ratio)} · set by ${cut.ratio.by}` } : null
  return cut.band ? { bandKey: cut.band.bandKey, bandLabel: cut.band.label } : null
}

export interface IncentiveResult {
  amount: number
  bandKey: string | null
  bandLabel: string | null
  /** Set when the incentive could not be judged at all. */
  blockedReason: string | null
}

/** Incentive bands of one brand that a margin clears, by band key. */
function clearedBandKeys(
  marginPct: number,
  brandCode: string,
  bands: MarginBand[],
): Set<string> {
  const cleared = new Set<string>()
  for (const b of bands) {
    if (b.kind !== 'incentive' || b.brandCode !== brandCode) continue
    if (marginPct + 1e-9 >= b.marginPct) cleared.add(b.bandKey)
  }
  return cleared
}

function brandHasIncentiveBands(brandCode: string, bands: MarginBand[]): boolean {
  return bands.some(b => b.kind === 'incentive' && b.brandCode === brandCode)
}

/**
 * The monthly margin incentive.
 *
 * Thresholds follow the BRAND, and **every brand the salesperson sold that
 * month must clear the tier** (user brief 2026-08-31): three weekends of a
 * brand at Tier 2 and a fourth weekend of another brand below it does NOT earn
 * Tier 2. The entitled tiers are therefore the INTERSECTION of what each
 * brand's own monthly margin clears, and the amounts stack up that
 * intersection — RM1,000 at Tier 1, a further RM1,500 at Tier 2.
 *
 * Anything that makes a brand unjudgeable (no cost data, no brand on the order
 * at all) blocks the whole incentive and says why, rather than quietly paying
 * on the brands that happen to be judgeable.
 *
 * A brand the scheme gives NO incentive tier has not started (2027-01-01 — the
 * user, of Zanotti: "margin tier 还没开始，incentive 也没有开始", "我不要影响其他
 * brand 的"): it is passed over — its margin, a missing cost, a gift of it —
 * and the others are judged alone. Nothing but such brands earns nothing.
 * (Until then a brand with no ladder blocked everybody who sold it.)
 */
export function marginIncentiveAcrossBrands(
  sold: BrandMargin[],
  bands: MarginBand[],
): IncentiveResult {
  const none: IncentiveResult = { amount: 0, bandKey: null, bandLabel: null, blockedReason: null }
  // A bill with no brand stays: nobody can say which ladder it is on.
  const brands = sold.filter(b => !b.brandCode || brandHasIncentiveBands(b.brandCode, bands))
  if (brands.length === 0) return none

  const unbranded = brands.find(b => !b.brandCode)
  if (unbranded) {
    return { ...none, blockedReason: 'some sales carry no brand' }
  }
  // A brand given away and never sold that month (2026-10-30): a cost and no sales, a margin below nothing — it
  // clears no tier, and every brand must. Judged, not held: nothing is missing, so nothing to warn about.
  if (brands.some(b => b.noSales)) return none
  const noMargin = brands.find(b => b.marginPct === null)
  if (noMargin) {
    return { ...none, blockedReason: `no cost data for ${noMargin.brandCode}` }
  }

  // Intersect what each brand clears: a tier counts only if EVERY brand got there.
  let entitled = clearedBandKeys(brands[0].marginPct!, brands[0].brandCode!, bands)
  for (const b of brands.slice(1)) {
    const cleared = clearedBandKeys(b.marginPct!, b.brandCode!, bands)
    entitled = new Set([...entitled].filter(k => cleared.has(k)))
  }
  if (entitled.size === 0) return none

  // Amounts should agree across brands; take the lowest if they ever disagree.
  let amount = 0
  let top: { key: string; label: string; pct: number } | null = null
  for (const key of entitled) {
    const defs = bands.filter(b => b.kind === 'incentive' && b.bandKey === key)
    amount = round2(amount + Math.min(...defs.map(d => d.monthlyIncentive)))
    const pct = Math.max(...defs.map(d => d.marginPct))
    if (!top || pct > top.pct) top = { key, label: defs[0].label, pct }
  }

  return { amount, bandKey: top?.key ?? null, bandLabel: top?.label ?? null, blockedReason: null }
}

// ─── Group revenue ──────────────────────────────────────────────────────────

/**
 * Own commissionable revenue plus the entire downline subtree's — what the
 * promotion threshold measures. The brief's example: a Revenue Specialist with
 * 200k of their own and two downlines on 100k each has group sales of 400k,
 * which clears the 300k gate for Team Assistant.
 *
 * This is a SALES figure, so it is the raw revenue: a below-margin penalty cuts
 * commission, not the volume that was actually sold.
 *
 * Implemented by pushing each producer's revenue up their own chain, so a
 * broken or cyclic chain degrades locally instead of corrupting every total.
 */
export function computeGroupRevenue(
  nodes: Map<string, HierarchyNode>,
  ownRevenue: Map<string, number>,
  warnings: string[],
  maxDepth: number | null = null,
): Map<string, number> {
  const group = new Map<string, number>()
  for (const staffId of nodes.keys()) group.set(staffId, 0)
  for (const [staffId, rev] of ownRevenue) {
    group.set(staffId, round2((group.get(staffId) ?? 0) + rev))
  }

  for (const [staffId, rev] of ownRevenue) {
    if (rev === 0) continue
    let cursor = nodes.get(staffId)?.uplineStaffId ?? null
    const seen = new Set<string>([staffId])
    let depth = 0

    while (cursor) {
      if (maxDepth !== null && depth >= maxDepth) break
      if (seen.has(cursor)) {
        warnings.push(
          `Hierarchy cycle detected at staff ${cursor} — group revenue roll-up stopped for ${staffId}.`,
        )
        break
      }
      if (++depth > MAX_UPLINE_DEPTH) {
        warnings.push(
          `Upline chain deeper than ${MAX_UPLINE_DEPTH} for staff ${staffId} — group revenue truncated.`,
        )
        break
      }
      seen.add(cursor)
      group.set(cursor, round2((group.get(cursor) ?? 0) + rev))
      cursor = nodes.get(cursor)?.uplineStaffId ?? null
    }
  }

  return group
}

// ─── Rate resolution ────────────────────────────────────────────────────────

export interface ResolvedRank {
  /** The rank actually used to pay this month. */
  effective: Rank | undefined
  /**
   * The floor this month climbs from: the rank they were placed at, lifted
   * (variable mode) to the rung their EARNED title carries — see
   * `earnedFloor`.
   */
  base: Rank | undefined
  /** The one rung above the floor, when this month's figures pass its gate. */
  qualifiesFor: Rank | undefined
}

/** The figures a month's rate resolution reads, for one person. */
export interface RankFigures {
  periodMonth: string
  /** Own + entire downline, this month, deposit-cleared. */
  groupRevenue: number
  /** Own only, this month, deposit-cleared. */
  personalRevenue: number
  priorMonths: PriorMonth[]
}

/** YYYY-MM-01, `k` months before `periodMonth`. */
export function monthsBefore(periodMonth: string, k: number): string {
  const y = Number(periodMonth.slice(0, 4))
  const m = Number(periodMonth.slice(5, 7)) - 1 - k
  const d = new Date(Date.UTC(y, m, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
}

/**
 * Does this month pass the gate INTO `rung`? Two kinds, never both:
 *   group  — this month's group sales clear the target (300k → Team Assistant);
 *   streak — own sales clear the target this month AND in each of the
 *            `consecutiveMonths − 1` months before it, read from those months'
 *            runs. A month with no run breaks the streak: the figure is not
 *            zero, it is unknown, and unknown does not pass.
 * A rung with neither gate cannot be climbed to by volume.
 */
export function gateHolds(rung: Rank, staffId: string, f: RankFigures): boolean {
  if (rung.groupSalesThreshold !== null) {
    return f.groupRevenue + 0.005 >= rung.groupSalesThreshold
  }
  if (rung.personalSalesThreshold !== null) {
    const need = rung.personalSalesThreshold
    if (f.personalRevenue + 0.005 < need) return false
    for (let k = 1; k < (rung.consecutiveMonths ?? 1); k++) {
      const month = f.priorMonths.find(p => p.periodMonth === monthsBefore(f.periodMonth, k))
      if (!month) return false
      if ((month.personalRevenue[staffId] ?? 0) + 0.005 < need) return false
    }
    return true
  }
  return false
}

/**
 * `fixed`    — "flexible" in the user's words: whatever rank a human moved
 *              them to is what they are paid, and it holds through a month
 *              below target.
 * `variable` — "entitled to the scheme target": climbed ONE rung above the
 *              floor in a month that passes that rung's gate, back to the
 *              floor in one that does not. Never two rungs in a month (user
 *              2026-09-03, spec Q11): a 5% Specialist who sells 300k alone is
 *              still a Specialist until two months in a row of 100k have
 *              made them Senior — only then does the 300k gate to Team
 *              Assistant apply to them.
 *
 * Either way `qualifiesFor` is reported, so a fixed-rate person who has just
 * cleared a gate shows up as due a promotion instead of silently staying put.
 */
export function resolveRank(
  node: HierarchyNode,
  ranks: Rank[],
  figures: RankFigures,
): ResolvedRank {
  const ladder = [...ranks].sort((a, b) => a.sortOrder - b.sortOrder)
  const placed = ladder.find(r => r.rankKey === node.baseRankKey)
  const earned = node.rateMode === 'variable' ? earnedFloor(ladder, node.titleId) : undefined
  const base = earned && (!placed || earned.sortOrder > placed.sortOrder) ? earned : placed

  let qualifies: Rank | undefined
  if (base) {
    const next = ladder.find(r => r.sortOrder > base.sortOrder)
    if (next && gateHolds(next, node.staffId, figures)) qualifies = next
  }

  const effective = node.rateMode === 'variable' && qualifies ? qualifies : base

  return { effective, base, qualifiesFor: qualifies }
}

// ─── Override roll-up ───────────────────────────────────────────────────────

export interface OverrideCredit {
  /** Who earns the override. */
  uplineStaffId: string
  /** Whose volume produced it. */
  downlineStaffId: string
  basisAmount: number
  /** The differential, e.g. 0.01 for a 6% Specialist over a 5% one. */
  rate: number
  amount: number
}

/**
 * Walk up from every producer, crediting each ancestor the difference between
 * their rate and the highest rate already paid below them. Total paid on any
 * ringgit therefore never exceeds the top ancestor's rate, and equal rates
 * compress to zero automatically — which is exactly the brief's "reaching 6%
 * lets you override the 5%s".
 *
 *   STL 10% → TL 9% → TA 7% → RS 5%, and the RS sells 10,000
 *   RS 5% (own) · TA 2% · TL 2% · STL 1%  →  10% total
 *
 * `rateOf` supplies the EFFECTIVE rate, so a variable-rate upline who cleared
 * their target this month overrides at the higher rate. `baseByStaff` supplies
 * the PENALTY-WEIGHTED revenue, so a bill cut for bad margin cuts the upline's
 * override in the same proportion (user decision 2026-08-31).
 *
 * A base can be negative: a drop (2026-09-26) that outweighs the month's sales
 * takes the override back from the line above, as it takes the seller's own.
 */
export function computeOverrides(
  nodes: Map<string, HierarchyNode>,
  rateOf: Map<string, number>,
  baseByStaff: Map<string, number>,
  warnings: string[],
  maxDepth: number | null = null,
  suppressedUplines: ReadonlySet<string> = new Set(),
): OverrideCredit[] {
  const credits: OverrideCredit[] = []

  for (const [downlineStaffId, base] of baseByStaff) {
    if (base === 0) continue
    const self = nodes.get(downlineStaffId)
    if (!self) continue

    let paid = rateOf.get(downlineStaffId) ?? 0
    let cursor = self.uplineStaffId
    const seen = new Set<string>([downlineStaffId])
    let depth = 0

    while (cursor) {
      if (maxDepth !== null && depth >= maxDepth) break
      if (seen.has(cursor)) {
        warnings.push(
          `Hierarchy cycle detected at staff ${cursor} — override roll-up stopped for ${downlineStaffId}.`,
        )
        break
      }
      if (++depth > MAX_UPLINE_DEPTH) {
        warnings.push(
          `Upline chain deeper than ${MAX_UPLINE_DEPTH} for staff ${downlineStaffId} — override roll-up truncated.`,
        )
        break
      }
      seen.add(cursor)

      const ancestor = nodes.get(cursor)
      if (!ancestor) {
        warnings.push(
          `Staff ${downlineStaffId} points at upline ${cursor}, who has no active hierarchy row this period.`,
        )
        break
      }

      const ancestorRate = rateOf.get(ancestor.staffId) ?? 0
      const diff = ancestorRate - paid
      if (diff > 0 && !suppressedUplines.has(ancestor.staffId)) {
        credits.push({
          uplineStaffId: ancestor.staffId,
          downlineStaffId,
          basisAmount: base,
          rate: diff,
          amount: round2(base * diff),
        })
      }
      // A package replaces this leader's percentage payout. It does not pass
      // the foregone differential to another ancestor above that leader.
      paid = Math.max(paid, ancestorRate)

      cursor = ancestor.uplineStaffId
    }
  }

  return credits
}

// ─── A brand with its own scheme ────────────────────────────────────────────
// What a rung pays on such a brand's bill is `brandRateOf` (./brand-rates — a
// rung's `brandRates` is keyed by the brand's code): the rate it names, else
// the nearest rung below that names one.

/**
 * How a run reads the brands that follow their own scheme
 * (`EngineInput.ownSchemeBrands`): which bills are theirs, and the KPI items
 * found on a bill. One reading for the engine, the ledger (`workbench.ts`) and
 * the releases (`run-payload.ts`), so they cannot disagree about what a bill's
 * sales are.
 */
export interface OwnSchemes {
  /** The own-scheme brand the bill was written under — its code as the brand list spells it — else null. */
  brandOf(order: Pick<SalesOrder, 'brandCode'>): string | null
  /**
   * The KPI items a bill may carry: the sub-department's — `kpiIndex`, the
   * caller's (none while its KPI switch is off) — and on a bill of a brand with
   * its own scheme that brand's OWN items alone, whatever the switch says (the
   * user: "这个 KPI item 是独立的，属于 2990s 专属的 KPI item"; 2026-11-12:
   * "2990s 独立照发").
   */
  kpiIndexFor(order: Pick<SalesOrder, 'brandCode'>): KpiIndex
}

export function ownSchemesOf(
  input: Pick<EngineInput, 'ownSchemeBrands' | 'periodMonth'> & { kpiItems?: readonly KpiItem[] },
  kpiIndex: KpiIndex,
): OwnSchemes {
  const brands = new Map((input.ownSchemeBrands ?? []).flatMap(code => {
    const key = normaliseCode(code)
    return key ? [[key, code.trim()] as const] : []
  }))
  const brandOf = (order: Pick<SalesOrder, 'brandCode'>) =>
    brands.size > 0 && order.brandCode ? brands.get(normaliseCode(order.brandCode)) ?? null : null
  // Each such brand's own KPI items (2026-11-12), by the brand's code.
  const brandItems = brands.size > 0 ? indexBrandKpiItems(input.kpiItems ?? [], input.periodMonth) : new Map<string, KpiIndex>()
  return {
    brandOf,
    kpiIndexFor: order => {
      const brand = brandOf(order)
      return brand === null ? kpiIndex : brandItems.get(kpiCodeKey(brand)) ?? EMPTY_KPI_INDEX
    },
  }
}

/**
 * A person's units of each brand's own KPI item in a month (2026-11-12): on the
 * bills the run pays them, each bill's sales covering its items — `kpiItemKey`
 * → units. What a unit pays follows them (`kpiUnitPay`): the tier is WHOLE, so
 * every unit of the month is paid at the tier the month reached (the user: six
 * latex seats are 6 × RM 70). One reading for the run and the ledger.
 */
export function brandKpiUnits(
  orders: readonly (SplitOrder & Pick<SalesOrder, 'brandCode'>)[],
  kpiIndexOf: OwnSchemes['kpiIndexFor'],
  groupIndex: Map<string, boolean>,
): Map<string, number> {
  const units = new Map<string, number>()
  for (const order of orders) {
    for (const hit of orderRevenueSplit(order, kpiIndexOf(order), groupIndex).kpiHits) {
      if (hit.item.brandCode) units.set(hit.itemKey, (units.get(hit.itemKey) ?? 0) + hit.qty)
    }
  }
  return units
}

// ─── Engine ─────────────────────────────────────────────────────────────────

interface BrandTally {
  revenue: number
  cost: number
  complete: boolean
}

interface Draft {
  staffId: string
  node: HierarchyNode | undefined
  lines: StatementLine[]
  eligibleOrders: SalesOrder[]
  productRevenue: number
  /** Σ (order product revenue × that bill's margin multiplier) — the override base. */
  penaltyWeightedRevenue: number
  /**
   * The override base, apart for each brand that follows its own scheme
   * (2026-11-11): '' holds the bills paid at the rung's own rate, a brand's code
   * the bills paid at that brand's — an upline's differential is read on the
   * rates those bills were paid at. The values add up to `penaltyWeightedRevenue`.
   */
  overrideBase: Map<string, number>
  excludedRevenue: number
  deferredRevenue: number
  kpiRevenue: number
  kpiQty: number
  kpiBase: number
  kpiThresholdPct: number
  marginByBrand: Map<string, BrandTally>
  /** true when some eligible order carried no brand at all. */
  missingBrand: boolean
  marginPenaltyWithheld: number
  /** Old bills topped up that cleared their deposit (2026-11-07): paid at the rate, counted as nothing else. */
  commissionOnlyOrders: SalesOrder[]
}

/** A bill's margin and the penalty band it falls in — read once for its sales and its commission (2026-11-07). */
interface BillPenalty {
  base: MarginBase
  bill: BillMargin
  /** The band its margin falls in while the scheme cuts its month's bills — what the ladder alone would do. */
  band: MarginBand | null
  /**
   * What scales it: a director's ratio when set (2026-11-27), else the band's; 1 when neither cuts it (no penalty, no
   * margin yet, the penalty switched off or not started for its month).
   */
  multiplier: number
  /** The ratio a Revenue Director set on it, in the band's place (`SalesOrder.commRatio`). */
  ratio: CommRatio | null
  /**
   * The bill is of a brand that follows its own scheme (2026-11-11 — 2990s, the
   * user: "看不到 margin，因为 2990s 本身没有 calculate 进 margin"): in no margin
   * at all — no penalty, none of the month's margin or its incentive, and never
   * a bill that waits for a cost. Its code, else null.
   */
  ownBrand: string | null
}

/**
 * The line an old bill topped up pays (2026-11-07, `SalesOrder.commissionOnly`;
 * the user: commission only, no sales — then "need follow the margin as
 * well"): the holder's rate on everything on it that earns, as billed — its KPI
 * items are not taken off as KPI — scaled by its margin's penalty band as any
 * bill is (`multiplier`; a department head's, like their own bills, by none).
 * One line a bill, beside their own bills' lines; null when it pays nothing.
 */
function commissionOnlyLine(
  order: SalesOrder, rate: number, periodMonth: string,
  kpiIndex: KpiIndex, groupIndex: Map<string, boolean>,
  penalty: { multiplier: number; note: string } = { multiplier: 1, note: '' },
): StatementLine | null {
  const basis = orderRevenueSplit(order, kpiIndex, groupIndex).commissionable
  if (rate <= 0 || basis === 0) return null
  const carried = order.periodMonth !== periodMonth
  return {
    component: 'product_revenue',
    sourceOrderId: order.id,
    basisAmount: basis,
    rate,
    qty: null,
    amount: paidOut(order, halved(order, round2(round2(basis * rate) * penalty.multiplier))),
    note: `${order.orderNo} · ${order.orderDate}${carried ? ` · carried from ${order.periodMonth.slice(0, 7)}` : ''}${penalty.note}${halfNote(order)}${payoutNote(order)} · old bill, commission only`,
  }
}

/**
 * HALF COMM (2026-11-10, a bill's menu on Comm Cal — the user: "commission
 * value 5000, commission percentage 6%; commission get RM300, 当我按了 half comm
 * 就会是 total commission RM150"). What the bill PAYS is halved — its own
 * commission line and its part of its holder's override base, so the upline's
 * override on it too — after its margin's penalty; its SALES are not (Pass A's
 * own revenue, the group's, a rung, a group incentive's target) and its KPI
 * items are paid whole.
 */
export const HALF_COMM = 0.5

/** What a bill's half comm leaves of an amount it pays: half, else all of it. */
function halfOf(order: Pick<SalesOrder, 'halfComm'>): number {
  return order.halfComm ? HALF_COMM : 1
}

/** An amount the bill pays, halved when it is half comm. */
function halved(order: Pick<SalesOrder, 'halfComm'>, amount: number): number {
  return order.halfComm ? round2(amount * HALF_COMM) : amount
}

/** The line's word for it. */
function halfNote(order: Pick<SalesOrder, 'halfComm'>): string {
  return order.halfComm ? ' · half comm' : ''
}

/**
 * PAYMENT TRANCHES (2026-12-26, `payout-steps.ts`): what of an amount the order pays now — the share its customer's
 * payments have opened. Its own commission and its part of the override base alike; never its sales, which count whole
 * once, nor its KPI items, which are paid for moving the item. The rest is a later month's (`EngineInput.balances`).
 */
function paidOut(order: Pick<SalesOrder, 'payout'>, amount: number): number {
  return order.payout ? round2(amount * order.payout.share) : amount
}

/** "· 50% of its commission": nothing on an order paid whole. */
function payoutNote(order: Pick<SalesOrder, 'payout'>): string {
  return order.payout && order.payout.share < 1 ? ` · ${shareLabel(order.payout.share)} of its commission` : ''
}

/** The line a later month pays: what is open now less what was paid, at the rate the order began with — or takes back. */
function balanceLine(b: PayoutBalance): StatementLine {
  const moved = b.shareTo === b.shareFrom ? 'its total changed' : `${shareLabel(b.shareFrom)} → ${shareLabel(b.shareTo)}`
  const what = b.shareTo === 0 ? `taken back: ${b.stopped ?? 'cancelled'}` : `balance ${moved} of ${b.whole.toFixed(2)}`
  return {
    component: b.component === 'own' ? 'product_revenue' : 'override',
    sourceOrderId: b.orderId,
    ...(b.component === 'override' ? { sourceStaffId: b.sellerStaffId } : {}),
    basisAmount: b.basis,
    rate: b.rate,
    qty: null,
    amount: b.amount,
    note: `${b.orderNo} · ${b.orderDate} · ${what}, ${b.paidBefore.toFixed(2)} paid · sold in ${b.saleMonth.slice(0, 7)}`,
    ...(b.brandCode ? { brandCode: b.brandCode } : {}),
    balance: true,
  }
}

/**
 * NO COMMISSION (2026-11-14, a bill's *Don't count this bill…* on Comm Cal —
 * the user: "完全不出 commission，但他还是有算在 revenue，还有算在 margin 等等";
 * asked who else goes unpaid, "整张单谁都不拿钱"). What of an amount the bill
 * puts in its holder's override base: nothing on a no-commission bill, half
 * on a half-comm one, else all — of an order paid in tranches, the share that is open. Its own commission line and its KPI pay are
 * left out where they are paid; its sales, its margin and its KPI items'
 * count are not touched.
 */
function payShareOf(order: Pick<SalesOrder, 'halfComm' | 'noCommission' | 'payout'>): number {
  return order.noCommission ? 0 : halfOf(order) * (order.payout?.share ?? 1)
}

export function computeCommissionRun(input: EngineInput): EngineResult {
  const warnings: string[] = []
  const { scheme } = input
  const schemeKpiIndex = scheme.enableKpi ? indexKpiItems(input.kpiItems) : EMPTY_KPI_INDEX
  // The brands that follow their own scheme (2026-11-11 — 2990s): their bills
  // are paid at the brand's rate for the rung, stand outside every margin, and
  // carry none of the sub-department's KPI items — their brand's own instead
  // (2026-11-12), whatever the switch above says.
  const own = ownSchemesOf(input, schemeKpiIndex)
  const kpiIndexOf = own.kpiIndexFor
  // Every line's cost ÷ its SKU's ratio for the bill's brand, else its own, else the brand's, else the sub-department's.
  const costBasis = costBasisOf(scheme.costDivisor, scheme.costRatios, scheme.costRatiosByBrand, scheme.brandDivisors)
  const groupIndex = indexItemGroups(scheme.itemGroups)
  const ranks = [...input.ranks].sort((a, b) => a.sortOrder - b.sortOrder)
  const rankByKey = new Map(ranks.map(r => [r.rankKey, r]))

  const nodes = new Map<string, HierarchyNode>()
  for (const n of input.hierarchy) {
    if (nodes.has(n.staffId)) {
      warnings.push(`Staff ${n.staffId} has more than one active hierarchy row — using the first.`)
      continue
    }
    if (!rankByKey.has(n.baseRankKey)) {
      warnings.push(`Staff ${n.staffId} holds rank "${n.baseRankKey}", which is not in this scheme's ladder.`)
    }
    nodes.set(n.staffId, n)
  }

  // A title below the recruiting threshold must not hold downlines. Flag rather
  // than silently paying (or silently dropping) their override.
  //
  // The TITLE decides, not the month's rank (user 2026-09-03): a Team
  // Assistant who slips back to 5% for a month keeps the team they built,
  // and a run must not stall on it. Only somebody with no title yet is judged
  // by the rank they were placed at.
  for (const n of nodes.values()) {
    if (!n.uplineStaffId) continue
    const up = nodes.get(n.uplineStaffId)
    if (!up) continue
    const upRank = rankByKey.get(up.baseRankKey)
    const byTitle = titleCanRecruit(ranks, up.titleId)
    const allowed = byTitle ?? upRank?.canRecruit ?? true
    if (!allowed) {
      const held =
        byTitle === null
          ? `rank (${upRank?.label ?? up.baseRankKey})`
          : `title (${ranks.find(r => r.titleId === up.titleId)?.titleLabel ?? up.titleId})`
      warnings.push(
        `Staff ${n.staffId} is placed under ${up.staffId}, whose ${held} is not allowed to recruit.`,
      )
    }
  }

  const ordersByStaff = new Map<string, SalesOrder[]>()
  for (const order of input.orders) {
    const list = ordersByStaff.get(order.staffId)
    if (list) list.push(order)
    else ordersByStaff.set(order.staffId, [order])
  }

  // Warn once per unclassified ERP item group rather than per line.
  const unknownGroups = new Set<string>()
  for (const order of input.orders) {
    for (const line of order.lines) {
      if (classifyLine(line, groupIndex) === 'unknown_group') {
        unknownGroups.add(line.itemGroup)
      }
    }
  }
  for (const g of unknownGroups) {
    warnings.push(
      `Item group "${g}" is not classified in the scheme — its revenue was treated as NOT commissionable. Classify it in Settings.`,
    )
  }

  // Everyone who either sold something or sits in the hierarchy gets a
  // statement — an upline with no personal sales still earns overrides.
  // …and so does whoever the rest of an earlier month's order is paid to, though they sold nothing this month.
  const staffIds = new Set<string>([...ordersByStaff.keys(), ...nodes.keys(), ...(input.balances ?? []).map(b => b.payeeStaffId)])
  const drafts = new Map<string, Draft>()
  const deferred: DeferredOrder[] = []
  const penalised: PenalisedOrder[] = []
  // A Revenue Director is never ranked: their 0% is the rule, not a gap.
  const heads = new Set(input.departmentHeadIds ?? [])
  // What each head is paid here (user 2026-09-27): their title's rung sets
  // the rate of their own bills, and the Directors tab adds a fixed amount and
  // an incentive. A director with an amount to be paid gets a statement even
  // in a month they sold nothing.
  const directorTerms = new Map((input.directors ?? []).map(d => [d.staffId, d]))
  for (const terms of directorTerms.values()) {
    heads.add(terms.staffId)
    if (terms.fixedAmount > 0 || terms.incentiveAmount > 0) staffIds.add(terms.staffId)
  }
  const directorRung = (staffId: string) => {
    const key = directorTerms.get(staffId)?.rankKey
    return key ? rankByKey.get(key) : undefined
  }

  // Each bill's margin, and the penalty band it falls in, read once (2026-11-07):
  // the multiplier that cuts its commission (Pass D) cuts the sales it counts
  // too — its holder's rung, group sales and promotion (Pass A) — the user:
  // "只要是 drop com 的情况也是一样的 … 原本 1 万块的 total sales order 也只是算
  // 5,000 块的 sales。当然 commission 还是一样算 1 万块的 50%"; asked where,
  // "连升级业绩也打折". A bill with no margin yet is cut by nothing, as its
  // commission is not; a department head's own bills by nothing, ever. A
  // Revenue Director's ratio on a bill (2026-11-27) stands in its band's place,
  // for its commission and its sales alike; a bill of a month before the
  // penalty starts (`marginPenaltyFrom`) is cut by no band.
  const penalties = new Map<SalesOrder, BillPenalty>()
  const penaltyOf = (order: SalesOrder): BillPenalty => {
    let hit = penalties.get(order)
    if (!hit) {
      const base = marginBase(order.lines, kpiIndexOf(order), groupIndex, costBasis, order.brandCode ?? null)
      const ownBrand = own.brandOf(order)
      // A brand with its own scheme has no margin to read: whatever its lines
      // cost, or a margin keyed on the bill, it is judged on none.
      const bill: BillMargin = ownBrand ? { pct: null, source: 'none', cost: 0 } : billMargin(order, base)
      // The margin's band from the month the penalty starts (2026-11-27), and a director's ratio in its place.
      const cut = billCut(order, bill.pct, base.brandCode, scheme, input.marginBands)
      hit = { base, bill, band: cut.band, multiplier: cut.multiplier, ratio: cut.ratio, ownBrand }
      penalties.set(order, hit)
    }
    return hit
  }

  // ── Pass A: deposit gate + own revenue ─────────────────────────────────
  for (const staffId of staffIds) {
    const node = nodes.get(staffId)
    const orders = ordersByStaff.get(staffId) ?? []

    if (!node && orders.length > 0 && !heads.has(staffId)) {
      warnings.push(
        `Staff ${staffId} has sales this period but no rank / hierarchy row — commission computed at 0%.`,
      )
    }

    const eligibleOrders: SalesOrder[] = []
    const commissionOnlyOrders: SalesOrder[] = []
    let productRevenue = 0
    let excludedRevenue = 0
    let deferredRevenue = 0

    for (const order of orders) {
      // An earlier applied run already paid this one; never pay it twice.
      if (order.alreadyReleased) continue

      const opr = orderProductRevenue(order, kpiIndexOf(order), groupIndex)

      // An upsale is recorded once the customer has paid for it; the deposit
      // gate is a question about ERP bills.
      if (!order.upsale && !isDepositMet(order, scheme.depositThresholdPct)) {
        deferredRevenue = round2(deferredRevenue + opr)
        deferred.push({
          staffId,
          orderId: order.id,
          orderNo: order.orderNo,
          orderDate: order.orderDate,
          orderTotal: order.orderTotal,
          paidAmount: order.paidAmount,
          // With no terms to go by, it waits for all of it.
          requiredAmount: order.ownDeposit ? order.ownDeposit.needed ?? order.orderTotal : depositRequired(order.orderTotal, scheme.depositThresholdPct),
          productRevenue: opr,
        })
        continue
      }

      // An old bill topped up (2026-11-07) is paid at the rate in Pass D and is
      // no sale of its holder's: none of the revenue a rung, a group, an
      // override, a margin or KPI is measured on.
      if (order.commissionOnly) {
        commissionOnlyOrders.push(order)
        continue
      }

      eligibleOrders.push(order)
      // The sales it counts are what its commission is (2026-11-07): cut by its
      // margin's penalty — a head's own bills never are.
      productRevenue = round2(productRevenue + (heads.has(staffId) ? opr : opr * penaltyOf(order).multiplier))
      for (const line of order.lines) {
        const cls = classifyLine(line, groupIndex)
        if (cls === 'excluded_group' || cls === 'unknown_group') {
          excludedRevenue = round2(excludedRevenue + line.lineAmount)
        }
      }
    }

    drafts.set(staffId, {
      staffId,
      node,
      lines: [],
      eligibleOrders,
      productRevenue,
      penaltyWeightedRevenue: 0,
      overrideBase: new Map(),
      excludedRevenue,
      deferredRevenue,
      kpiRevenue: 0,
      kpiQty: 0,
      kpiBase: 0,
      kpiThresholdPct: 0,
      marginByBrand: new Map(),
      missingBrand: false,
      marginPenaltyWithheld: 0,
      commissionOnlyOrders,
    })
  }

  // ── Pass B: group revenue ──────────────────────────────────────────────
  const ownRevenue = new Map([...drafts.values()].map(d => [d.staffId, d.productRevenue]))
  const groupRevenue = computeGroupRevenue(nodes, ownRevenue, warnings, scheme.groupSalesDepth ?? null)

  // ── Pass C: effective rate ─────────────────────────────────────────────
  const resolved = new Map<string, ResolvedRank>()
  const rateOf = new Map<string, number>()
  const overrideRateOf = new Map<string, number>()
  // The rung each of those two rates is read from (2026-11-11): a bill of a
  // brand with its own scheme is paid — and overridden — at that rung's rate
  // for the brand. A package recipient's own rate is no rung's: nothing.
  const payRankOf = new Map<string, Rank | undefined>()
  const overrideRankOf = new Map<string, Rank | undefined>()
  const packageRecipients = new Set<string>()
  const groupResults = new Map<string, IrGroupsResult>()
  const packageRanks = ranks.filter(r => (r.groupIncentiveAmount ?? 0) > 0)
  const percentageRanks = ranks.filter(r => (r.groupIncentiveAmount ?? 0) === 0)
  if (scheme.enableGroupIncentive && packageRanks.length === 0) {
    warnings.push('Group incentives are switched on but no package rung is configured. Add its incentive and monthly group target before applying this run.')
  }
  if (scheme.enableGroupIncentive && (scheme.groupSalesDepth !== 2 || scheme.overrideDepth !== 2)) {
    warnings.push('Group packages require two sales layers and two override layers. Correct the scheme before applying this run.')
  }
  if (scheme.enableGroupIncentive && packageRanks.length > 1) {
    warnings.push('Only one group-incentive rung may be active on a scheme ladder. Remove the ambiguous package before applying this run.')
  }
  if (!scheme.enableGroupIncentive && nodes.size > 0 &&
      [...nodes.values()].some(n => packageRanks.some(r => r.rankKey === n.baseRankKey))) {
    warnings.push('A member holds a group-incentive rank but group incentives are switched off. Enable the scheme component before applying this run.')
  }
  for (const staffId of staffIds) {
    // A director: their title's rung is the rate, and nothing climbs it — it
    // carries no gate, so no month of volume moves them anywhere.
    if (heads.has(staffId)) {
      const rung = directorRung(staffId)
      resolved.set(staffId, { effective: rung, base: rung, qualifiesFor: undefined })
      rateOf.set(staffId, rung?.productRate ?? 0)
      payRankOf.set(staffId, rung)
      continue
    }
    const node = nodes.get(staffId)
    if (!node) {
      rateOf.set(staffId, 0)
      continue
    }
    const figures = {
      periodMonth: input.periodMonth,
      groupRevenue: groupRevenue.get(staffId) ?? 0,
      personalRevenue: ownRevenue.get(staffId) ?? 0,
      priorMonths: input.priorMonths,
    }
    const placedPackage = packageRanks.find(r => r.rankKey === node.baseRankKey)
    const heldPackage = packageRanks.find(r => r.titleId === node.titleId)
    const packageFloor = placedPackage ?? heldPackage
    const fallback = packageFloor
      ? [...percentageRanks].reverse().find(r => r.sortOrder < packageFloor.sortOrder)
      : undefined
    // Holding the STL title/rank cannot lock a package into future months.
    // A month with no qualifying group pays the configured TL percentage.
    const percentageNode = packageFloor && fallback
      ? { ...node, baseRankKey: fallback.rankKey }
      : node
    // A package is never an ordinary group-revenue rung, including while
    // its component is off. Only independent qualifying lines activate it.
    let r = resolveRank(percentageNode, percentageRanks, figures)
    let comparisonRate = r.effective?.productRate ?? 0
    let comparisonRank = r.effective

    if (scheme.enableGroupIncentive && packageRanks.length <= 1) {
      if (packageFloor && !fallback) {
        warnings.push(`Staff ${staffId}'s group-incentive rank has no percentage rank below it for a month below target.`)
      }
      const mayLead = titleCanRecruit(ranks, node.titleId) ?? rankByKey.get(node.baseRankKey)?.canRecruit ?? false
      if (mayLead) {
        for (const candidate of packageRanks) {
          if (candidate.groupSalesThreshold === null || candidate.groupSalesThreshold <= 0) {
            warnings.push(`${candidate.label} needs a positive per-group sales target before group incentives can be computed.`)
            continue
          }
          const groups = computeIrGroups({
            leaderStaffId: staffId,
            hierarchy: [...nodes.values()],
            personalRevenue: ownRevenue,
            groupSalesThreshold: candidate.groupSalesThreshold,
            incentivePerGroup: candidate.groupIncentiveAmount ?? 0,
            subsidyPerGroup: candidate.groupSubsidyCap ?? 0,
          })
          warnings.push(...groups.warnings)
          // Keep missed targets visible too, so the fallback is explainable.
          if (!groupResults.has(staffId) || groups.qualifyingGroupCount > 0) groupResults.set(staffId, groups)
          if (groups.qualifyingGroupCount === 0) continue
          const qualifiesFor = candidate
          if (node.rateMode === 'variable' || placedPackage) {
            r = { ...r, effective: candidate, qualifiesFor }
            packageRecipients.add(staffId)
            const under = [...percentageRanks].reverse().find(p => p.sortOrder < candidate.sortOrder)
            comparisonRate = under?.productRate ?? comparisonRate
            comparisonRank = under ?? comparisonRank
          } else {
            r = { ...r, qualifiesFor }
          }
        }
      }
    }
    resolved.set(staffId, r)
    rateOf.set(staffId, packageRecipients.has(staffId) ? 0 : r.effective?.productRate ?? 0)
    overrideRateOf.set(staffId, comparisonRate)
    payRankOf.set(staffId, packageRecipients.has(staffId) ? undefined : r.effective)
    overrideRankOf.set(staffId, comparisonRank)
  }

  // What a person is paid on one bill: their rung's rate, or — on a bill of a
  // brand with its own scheme — that rung's rate for the brand (2026-11-11).
  const billRate = (staffId: string, ownBrand: string | null): number =>
    ownBrand === null ? rateOf.get(staffId) ?? 0 : brandRateOf(payRankOf.get(staffId), ownBrand, ranks)
  const ownRateNote = (ownBrand: string | null) => (ownBrand === null ? '' : ` · ${ownBrand} rate`)

  // ── Pass D: C1 / C2, each bill scaled by its margin penalty ────────────
  let ordersWithoutCost = 0

  for (const draft of drafts.values()) {
    // A department head's own bills pay the rate of their title's rung and
    // NOTHING else — no KPI allowance, margin penalty or incentive
    // (user 2026-09-27: 如果自己有做 sales，就只拿自己的 rate 罢了).
    // Without a rung, no rate: their sales still stand on the statement and
    // the bills still close with the month.
    if (heads.has(draft.staffId)) {
      if (!scheme.enableProductRevenue) continue
      for (const order of draft.eligibleOrders) {
        // No commission (2026-11-14): a director's own bill pays nothing either — its sales stand.
        if (order.noCommission) continue
        const ownBrand = own.brandOf(order)
        // Their rung's rate — on a bill of a brand with its own scheme, that rung's rate for the brand.
        const headRate = billRate(draft.staffId, ownBrand)
        if (headRate <= 0) continue
        const opr = orderRevenueSplit(order, kpiIndexOf(order), groupIndex).main
        if (opr === 0) continue
        const carried = order.periodMonth !== input.periodMonth
        draft.penaltyWeightedRevenue = round2(draft.penaltyWeightedRevenue + opr * payShareOf(order))
        draft.lines.push({
          component: 'product_revenue',
          sourceOrderId: order.id,
          basisAmount: opr,
          rate: headRate,
          qty: null,
          amount: paidOut(order, halved(order, round2(opr * headRate))),
          note: `${order.orderNo} · ${order.orderDate}${carried ? ` · carried from ${order.periodMonth.slice(0, 7)}` : ''} · director's own bill${ownRateNote(ownBrand)}${halfNote(order)}${payoutNote(order)}`,
          ...(ownBrand ? { brandCode: ownBrand } : {}),
        })
      }
      // An old bill topped up (2026-11-07): their rate on it too, and — as
      // their own bills — nothing else, no margin penalty either.
      for (const order of draft.commissionOnlyOrders) {
        if (order.noCommission) continue
        const line = commissionOnlyLine(order, billRate(draft.staffId, own.brandOf(order)), input.periodMonth, kpiIndexOf(order), groupIndex)
        if (line) draft.lines.push(line)
      }
      continue
    }

    // A brand's own KPI items pay by the month's units (2026-11-12): read once,
    // over every bill the month pays this person, before any of them is paid.
    const brandUnits = brandKpiUnits(draft.eligibleOrders, kpiIndexOf, groupIndex)

    for (const order of draft.eligibleOrders) {
      const split = orderRevenueSplit(order, kpiIndexOf(order), groupIndex)
      const opr = split.main
      const carried = order.periodMonth !== input.periodMonth
      const carriedNote = carried ? ` · carried from ${order.periodMonth.slice(0, 7)}` : ''

      // A sales order never crosses brands (user 2026-08-31); if one does, the
      // import has a problem and the margin ladder becomes ambiguous. The
      // brand only chooses a margin ladder, so a month that pays no margin
      // has nothing to ask about it (2026-09-27).
      const { base, bill, band: penaltyBand, multiplier, ratio, ownBrand } = penaltyOf(order)
      // The rung's rate — or, on a bill of a brand with its own scheme, the rung's rate for that brand (2026-11-11).
      const rate = billRate(draft.staffId, ownBrand)
      // A brand with its own scheme stands outside every margin (2026-11-11):
      // no ladder to choose, nothing tallied into the month's margin or its
      // incentive, and its lines' missing costs hold nothing back.
      if (ownBrand === null) {
        // …and a month before the margin switch's first one pays none (2026-11-27): every warning holds a close.
        if (base.mixedBrand && (penaltyCutsMonth(scheme, order.periodMonth) || incentivePaysMonth(scheme, input.periodMonth))) {
          warnings.push(
            `Order ${order.orderNo} carries lines from more than one brand, which should not happen — the dominant brand's margin ladder was used.`,
          )
        }
        // A bill with no sales of its own still costs the month what its goods cost (2026-10-30) — no sales, so none of
        // the month's revenue, even where its KPI items and charges take more than it sold; a gift that costs nothing
        // is no part of it.
        const giftCost = noSalesCost(order.lines, base, groupIndex)

        if (base.revenue > 0 || giftCost === null || (giftCost ?? 0) > 0) {
          if (base.brandCode === null) draft.missingBrand = true
          else {
            const tally = draft.marginByBrand.get(base.brandCode) ?? { revenue: 0, cost: 0, complete: true }
            tally.revenue = round2(tally.revenue + Math.max(base.revenue, 0))
            if (giftCost === undefined) {
              tally.cost = round2(tally.cost + bill.cost)
              if (bill.source === 'none') tally.complete = false
            } else if (giftCost === null) tally.complete = false
            else tally.cost = round2(tally.cost + giftCost)
            draft.marginByBrand.set(base.brandCode, tally)
          }
        }

        // A bill the penalty would cut, waiting for a cost — not one a director's ratio already decides.
        if (penaltyCutsMonth(scheme, order.periodMonth) && !ratio && bill.pct === null && base.revenue > 0) ordersWithoutCost++
      }
      // The override base: cut by the margin, halved on a half-comm bill and
      // nothing on a no-commission one (2026-11-14) — kept apart for each
      // brand paid at its own rate.
      const overridden = opr * multiplier * payShareOf(order)
      // No commission (2026-11-14): nobody is paid on it — no line, no KPI
      // pay, no penalty to record — while its sales (Pass A), its margin
      // (above) and its KPI items' count (below) stand.
      const paysNothing = !!order.noCommission
      draft.penaltyWeightedRevenue = round2(draft.penaltyWeightedRevenue + overridden)
      draft.overrideBase.set(ownBrand ?? '', round2((draft.overrideBase.get(ownBrand ?? '') ?? 0) + overridden))

      const penaltyNote = cutNote({ band: penaltyBand, multiplier, ratio }, bill)
      let withheldOnThisBill = 0

      // C1 — one line per order, so the drill-down reads like a ledger.
      if (scheme.enableProductRevenue && opr !== 0 && rate > 0 && !paysNothing) {
        const full = round2(opr * rate)
        const cut = round2(full * multiplier)
        // What the margin withheld; half comm is no penalty and is not counted in it.
        withheldOnThisBill = round2(withheldOnThisBill + (full - cut))
        draft.lines.push({
          component: 'product_revenue',
          sourceOrderId: order.id,
          basisAmount: opr,
          rate,
          qty: null,
          amount: paidOut(order, halved(order, cut)),
          note: `${order.orderNo} · ${order.orderDate}${carriedNote}${penaltyNote}${ownRateNote(ownBrand)}${halfNote(order)}${payoutNote(order)}`,
          ...(ownBrand ? { brandCode: ownBrand } : {}),
        })
      }

      // C2 — one line per KPI item the bill carries: its amount came off the
      // main sales above and is paid here, flat. The allowance is for moving
      // the item and is NOT margin-scaled (user 2026-09-27).
      for (const hit of split.kpiHits) {
        // A brand's own item (2026-11-12, "升级的钱只拿 bonus"): what the bill
        // charged for it came off the main sales above; what it pays is the
        // item's amount a unit — its tier's, by the month's units — whatever
        // the sub-department's KPI switch says. No part of the sub-department's
        // quantity ladder, nor of any override base.
        if (hit.item.brandCode) {
          // A no-commission bill's units already count in the month's (`brandUnits`); it pays none.
          if (paysNothing) continue
          const units = brandUnits.get(hit.itemKey) ?? 0
          const unit = kpiUnitPay(hit.item, units)
          draft.lines.push({
            component: 'kpi_item',
            sourceOrderId: order.id,
            sourceLineId: hit.lineId,
            basisAmount: hit.amount,
            rate: null,
            qty: hit.qty,
            amount: round2(hit.qty * unit),
            note: `${order.orderNo} · ${kpiItemLabel(hit.item)} × ${round2(hit.qty)} @ ${unit}`
              + `${unit === hit.item.kpiAmount ? '' : ` (${round2(units)} this month)`} · ${hit.amount.toFixed(2)} off its sales`,
            // Whose item it is: the ledger keeps a brand's own allowance out of the sub-department's quantity ladder.
            brandCode: hit.item.brandCode,
          })
          continue
        }
        // The ladder counts every item the month sold (the user: KPI 件数照算) —
        // a no-commission bill's too — but pays, and lifts by its %, only the
        // items of bills that pay.
        draft.kpiQty += hit.qty
        if (paysNothing) continue
        draft.kpiRevenue = round2(draft.kpiRevenue + hit.amount)
        // It PAYS its own amount (`hit.paid`), not what it took off the sales: HB Straight takes its RM 200 charge off
        // and pays RM 50 (2026-12-13, Mr Loo — on 2026-12-14 HC-SO-2611-302 showed KPI RM 200 paid).
        draft.kpiBase = round2(draft.kpiBase + hit.paid)
        draft.lines.push({
          component: 'kpi_item',
          sourceOrderId: order.id,
          sourceLineId: hit.lineId,
          basisAmount: hit.amount,
          rate: null,
          qty: hit.qty,
          amount: hit.paid,
          note: `${order.orderNo} · ${kpiItemLabel(hit.item)} × ${hit.qty} @ ${hit.item.kpiAmount}`
            + (hit.paid === hit.amount ? '' : ` · ${hit.amount.toFixed(2)} off its sales`),
        })
      }

      // A bill that pays nothing has nothing withheld. A director's ratio below 1 is kept as the band is — what the bill
      // was paid at, read back by the Revenue app once a close or a run has paid it; one of 1 cut nothing.
      const cutBy = penalisedBy({ band: penaltyBand, ratio })
      if (cutBy && !paysNothing) {
        draft.marginPenaltyWithheld = round2(draft.marginPenaltyWithheld + withheldOnThisBill)
        penalised.push({
          staffId: draft.staffId,
          orderId: order.id,
          orderNo: order.orderNo,
          brandCode: base.brandCode,
          marginPct: bill.pct,
          marginSource: bill.source,
          ...cutBy,
          multiplier,
          withheld: withheldOnThisBill,
        })
      }
    }

    // An old bill topped up (2026-11-07): the rate, scaled by its own margin's
    // penalty as any bill is (the user: "need follow the margin as well") —
    // and nothing else: no margin tally or incentive, no KPI, no override base
    // (after the KPI tally above, which it is no part of).
    for (const order of scheme.enableProductRevenue ? draft.commissionOnlyOrders : []) {
      // No commission (2026-11-14): an old bill's commission is all it ever paid — now nothing.
      if (order.noCommission) continue
      const { base, bill, band: penaltyBand, multiplier, ratio, ownBrand } = penaltyOf(order)
      const rate = billRate(draft.staffId, ownBrand)
      if (ownBrand === null && penaltyCutsMonth(scheme, order.periodMonth) && !ratio && bill.pct === null && base.revenue > 0) ordersWithoutCost++
      const line = commissionOnlyLine(order, rate, input.periodMonth, kpiIndexOf(order), groupIndex, {
        multiplier,
        note: cutNote({ band: penaltyBand, multiplier, ratio }, bill),
      })
      if (!line) continue
      draft.lines.push(line)
      const cutBy = penalisedBy({ band: penaltyBand, ratio })
      if (cutBy) {
        const full = round2(line.basisAmount * rate)
        const withheld = round2(full - round2(full * multiplier))
        draft.marginPenaltyWithheld = round2(draft.marginPenaltyWithheld + withheld)
        penalised.push({
          staffId: draft.staffId,
          orderId: order.id,
          orderNo: order.orderNo,
          brandCode: base.brandCode,
          marginPct: bill.pct,
          marginSource: bill.source,
          ...cutBy,
          multiplier,
          withheld,
        })
      }
    }

    // C2 threshold uplift — a single line on the whole KPI base.
    draft.kpiThresholdPct = kpiThresholdPct(draft.kpiQty, input.kpiThresholds)
    if (draft.kpiThresholdPct > 0 && draft.kpiBase > 0) {
      draft.lines.push({
        component: 'kpi_threshold',
        basisAmount: draft.kpiBase,
        rate: draft.kpiThresholdPct,
        qty: draft.kpiQty,
        amount: round2(draft.kpiBase * draft.kpiThresholdPct),
        note: `${draft.kpiQty} KPI items → +${round2(draft.kpiThresholdPct * 100)}% on ${draft.kpiBase.toFixed(2)}`,
      })
    }
  }

  if (ordersWithoutCost > 0) {
    warnings.push(
      `${ordersWithoutCost} order(s) have no margin: neither a unit cost on every line (Settings → Product List) nor a margin keyed in on the order. The below-margin penalty was skipped for them.`,
    )
  }

  // ── Pass E: overrides, on the PENALTY-WEIGHTED revenue ─────────────────
  if (scheme.enableOverride) {
    // The bills paid at the rungs' own rates first, then each brand paid at
    // its own (2026-11-11), A→Z: an upline's differential is the gap between
    // the rates THOSE bills were paid at — a Team Assistant over a Revenue
    // Specialist earns 7% − 5% on an Akemi bill and 6% − 4% on a 2990s one.
    const classes = ['', ...[...new Set([...drafts.values()].flatMap(d => [...d.overrideBase.keys()]))].filter(Boolean).sort()]
    const said = new Set(warnings)
    for (const brand of classes) {
      const baseByStaff = new Map<string, number>()
      for (const d of drafts.values()) {
        // (A head's own bills are in no base: nobody holds a line above them.)
        const base = d.overrideBase.get(brand) ?? 0
        baseByStaff.set(d.staffId, brand === '' && scheme.overrideIncludesKpi ? round2(base + d.kpiRevenue) : base)
      }
      const rates = brand === ''
        ? overrideRateOf
        : new Map([...overrideRankOf].map(([staffId, rank]) => [staffId, brandRateOf(rank, brand, ranks)]))
      // The roll-up says a broken line once, not once a brand.
      const found: string[] = []
      for (const credit of computeOverrides(nodes, rates, baseByStaff, found, scheme.overrideDepth ?? null, packageRecipients)) {
        const draft = drafts.get(credit.uplineStaffId)
        if (!draft || credit.amount === 0) continue
        draft.lines.push({
          component: 'override',
          sourceStaffId: credit.downlineStaffId,
          basisAmount: credit.basisAmount,
          rate: credit.rate,
          qty: null,
          amount: credit.amount,
          note: `Override on downline ${credit.downlineStaffId} · ${round2(credit.rate * 100)}% differential${brand === '' ? '' : ` · ${brand}`}`,
          ...(brand === '' ? {} : { brandCode: brand }),
        })
      }
      for (const warning of found) {
        if (said.has(warning)) continue
        said.add(warning)
        warnings.push(warning)
      }
    }
  }

  // The rest of orders earlier months began (2026-12-26, payment tranches): what the customer has paid for since, each
  // person's at the rate their order began with — whatever they, or the line above them, are paid at this month. What is
  // taken back waits for the rest of their pay, below.
  for (const balance of input.balances ?? []) if (balance.amount > 0 || balance.settled) drafts.get(balance.payeeStaffId)?.lines.push(balanceLine(balance))

  // Fixed package: each independent direct-line group earns once, however
  // far it exceeds target. Subsidy remains a memo for Claims, not a cash line.
  for (const staffId of packageRecipients) {
    const draft = drafts.get(staffId)
    const groups = groupResults.get(staffId)
    if (!draft || !groups) continue
    for (const group of groups.groups) {
      if (!group.qualifies) continue
      draft.lines.push({
        component: 'group_incentive',
        sourceStaffId: group.directStaffId,
        basisAmount: group.totalRevenue,
        rate: null,
        qty: 1,
        amount: group.incentive,
        note: `Qualifying direct-line group ${group.directStaffId} · own ${group.leaderPersonalRevenue.toFixed(2)} + direct ${group.directPersonalRevenue.toFixed(2)} + second layer ${group.secondLayerRevenue.toFixed(2)}. Own sales count in each direct group; subsidy is separate.`,
      })
    }
  }

  // ── Directors: the fixed amount and the threshold incentive ───────────
  // Per director and sub-department (Rules › Directors, 2026-09-27). The
  // incentive reads the month's Commissionable value — Comm Cal's card.
  for (const terms of directorTerms.values()) {
    const draft = drafts.get(terms.staffId)
    if (!draft) continue
    if (terms.fixedAmount > 0) {
      draft.lines.push({
        component: 'director_fixed',
        basisAmount: round2(terms.fixedAmount),
        rate: null,
        qty: null,
        amount: round2(terms.fixedAmount),
        note: 'Fixed amount · Rules › Directors',
      })
    }
    if (terms.incentiveAmount > 0 && terms.salesThreshold !== null && terms.salesThreshold > 0) {
      const monthValue = input.monthCommissionableValue
      if (monthValue === undefined) {
        warnings.push(`Staff ${terms.staffId}'s director incentive could not be judged — the month's Commissionable value was not read.`)
      } else if (directorIncentiveEarned(terms, monthValue)) {
        draft.lines.push({
          component: 'director_incentive',
          basisAmount: monthValue,
          rate: null,
          qty: null,
          amount: round2(terms.incentiveAmount),
          note: `Commissionable value ${monthValue.toFixed(2)} reached ${terms.salesThreshold.toFixed(2)}`,
        })
      }
    }
  }

  // ── Pass F: monthly margin incentive, every brand must clear ───────────
  const marginSummary = new Map<
    string,
    { brands: BrandMargin[]; overall: number | null; bandKey: string | null }
  >()
  const incentiveBlocked = new Map<string, string>()

  for (const d of drafts.values()) {
    const brands: BrandMargin[] = [...d.marginByBrand.entries()].map(([brandCode, t]) => ({
      brandCode,
      revenue: t.revenue,
      cost: t.cost,
      marginPct: marginPctOf(t),
      ...(t.complete && t.revenue <= 0 && t.cost > 0 ? { noSales: true as const } : {}),
      ...(brandHasIncentiveBands(brandCode, input.marginBands) ? {} : { noTiers: true as const }),
    }))
    if (d.missingBrand) {
      brands.push({ brandCode: null, revenue: 0, cost: 0, marginPct: null })
    }

    const totalRevenue = sum(brands.map(b => b.revenue))
    const totalCost = sum(brands.map(b => b.cost))
    // Complete when every cost is known: a brand whose bills had no sales has no margin of its own, yet its cost is
    // known and in the month's (2026-10-30).
    const overall = marginPctOf({
      revenue: totalRevenue,
      cost: totalCost,
      complete: !d.missingBrand && [...d.marginByBrand.values()].every(t => t.complete),
    })

    let bandKey: string | null = null
    // The month's incentive from the margin switch's first month on (2026-11-27): November pays none when it starts in
    // December.
    if (incentivePaysMonth(scheme, input.periodMonth) && brands.length > 0) {
      const inc = marginIncentiveAcrossBrands(brands, input.marginBands)
      bandKey = inc.bandKey
      if (inc.blockedReason) incentiveBlocked.set(d.staffId, inc.blockedReason)
      if (inc.amount > 0) {
        // Earned on the brands that have tiers, so said of them alone (2027-01-01).
        const judged = brands.filter(b => !b.noTiers)
        const judgedRevenue = sum(judged.map(b => b.revenue))
        d.lines.push({
          component: 'margin_incentive',
          basisAmount: judgedRevenue,
          rate: marginPctOf({ revenue: judgedRevenue, cost: sum(judged.map(b => b.cost)), complete: judged.every(b => b.marginPct !== null) }),
          qty: null,
          amount: inc.amount,
          note:
            `${inc.bandLabel} · cleared by every brand · ` +
            judged
              .map(b => `${b.brandCode} ${b.marginPct === null ? '?' : round2(b.marginPct * 100) + '%'}`)
              .join(', '),
        })
      }
    }

    marginSummary.set(d.staffId, { brands, overall, bandKey })
  }

  for (const [staffId, reason] of incentiveBlocked) {
    warnings.push(`Margin incentive skipped for staff ${staffId} — ${reason}.`)
  }

  // Taken back last (2026-12-26 — the user, of a cancelled order's commission: "need auto deduct"): payroll cannot pay a
  // negative commission, so a month takes back what the rest of the person's pay covers and leaves what is over to a later one.
  const balances = (input.balances ?? []).map(balance => {
    const draft = drafts.get(balance.payeeStaffId)
    if (balance.amount >= 0 || balance.settled || !draft) return balance
    const covers = Math.max(0, sum(draft.lines.map(l => l.amount)))
    const taken = { ...balance, amount: covers > 0 ? Math.max(balance.amount, -covers) : 0 }
    if (taken.amount !== 0) draft.lines.push(balanceLine(taken))
    return taken
  })

  // ── Assemble ───────────────────────────────────────────────────────────
  const statements: Statement[] = []
  for (const d of drafts.values()) {
    const by = (c: CommissionComponent) =>
      sum(d.lines.filter(l => l.component === c).map(l => l.amount))

    const productCommission = by('product_revenue')
    const kpiCommission = round2(by('kpi_item') + by('kpi_threshold'))
    const overrideCommission = by('override')
    const marginIncentive = by('margin_incentive')
    const groupIncentive = by('group_incentive')
    const directorFixed = by('director_fixed')
    const directorIncentive = by('director_incentive')
    const totalCommission = round2(
      productCommission + kpiCommission + overrideCommission + marginIncentive + groupIncentive
        + directorFixed + directorIncentive,
    )

    const rank = resolved.get(d.staffId)
    const margin = marginSummary.get(d.staffId)

    // Only a drop can take a month below zero (what an order's balance takes back is capped, above), and payroll cannot pay a
    // negative commission (hr_monthly_payroll.amounts_non_negative): say so
    // here, where the apply refuses it in words, not as a constraint.
    if (totalCommission < 0) {
      const drops = d.eligibleOrders.filter(o => o.upsale && o.orderTotal < 0).map(o => o.orderNo)
      warnings.push(
        `Staff ${d.staffId}'s commission comes to ${totalCommission.toFixed(2)} this month — drops take back more ` +
          `than the month pays${drops.length > 0 ? ` (${drops.join(', ')})` : ''}. Payroll cannot pay a negative ` +
          'commission: pay the drop in a month their sales cover it.',
      )
    }

    // Someone with no orders, no downline volume, nothing deferred and no
    // rank contributes nothing — don't clutter the run with empty statements.
    if (
      totalCommission === 0 &&
      d.lines.length === 0 &&
      d.productRevenue === 0 &&
      d.deferredRevenue === 0 &&
      (groupRevenue.get(d.staffId) ?? 0) === 0
    ) {
      continue
    }

    statements.push({
      staffId: d.staffId,
      // The floor the month climbed from — the placed rank, or the rung an
      // earned title lifted it to.
      baseRankKey: rank?.base?.rankKey ?? d.node?.baseRankKey ?? null,
      rateMode: d.node?.rateMode ?? scheme.defaultRateMode,
      effectiveRankKey: rank?.effective?.rankKey ?? null,
      rankTitleId: rank?.effective?.titleId ?? null,
      // The ratchet, previewed: null unless this month's rank sits under a
      // title above the one they hold. The RPC decides again at apply time.
      // A director's rung is their own; it never raises a title.
      promotesToTitleId: heads.has(d.staffId) ? null : promotesTo(ranks, d.node?.titleId ?? null, rank?.effective?.titleId ?? null),
      productRate: rateOf.get(d.staffId) ?? 0,
      qualifiesForRankKey: rank?.qualifiesFor?.rankKey ?? null,
      uplineStaffId: d.node?.uplineStaffId ?? null,
      productRevenue: d.productRevenue,
      penaltyWeightedRevenue: d.penaltyWeightedRevenue,
      groupRevenue: groupRevenue.get(d.staffId) ?? d.productRevenue,
      excludedRevenue: d.excludedRevenue,
      deferredRevenue: d.deferredRevenue,
      productCommission,
      kpiQty: d.kpiQty,
      kpiBase: d.kpiBase,
      kpiThresholdPct: d.kpiThresholdPct,
      kpiCommission,
      overrideCommission,
      marginRevenue: sum((margin?.brands ?? []).map(b => b.revenue)),
      marginCost: sum((margin?.brands ?? []).map(b => b.cost)),
      marginPct: margin?.overall ?? null,
      marginByBrand: margin?.brands ?? [],
      marginBandKey: margin?.bandKey ?? null,
      marginIncentive,
      groupIncentive,
      groupSubsidyCap: packageRecipients.has(d.staffId) ? groupResults.get(d.staffId)?.subsidyCap ?? 0 : 0,
      groupBreakdown: groupResults.get(d.staffId)?.groups ?? [],
      fullSpec: groupResults.get(d.staffId)?.fullSpec ?? false,
      marginPenaltyWithheld: d.marginPenaltyWithheld,
      ...(directorTerms.has(d.staffId) ? { directorFixed, directorIncentive } : {}),
      totalCommission,
      lines: d.lines,
    })
  }

  statements.sort((a, b) => b.totalCommission - a.totalCommission)

  return {
    periodMonth: input.periodMonth,
    statements,
    totalCommission: sum(statements.map(s => s.totalCommission)),
    deferred,
    penalised,
    warnings,
    ...(balances.length > 0 ? { balances } : {}),
  }
}
