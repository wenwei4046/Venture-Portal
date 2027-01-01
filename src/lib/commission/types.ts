/**
 * Revenue Department commission engine — input / output shapes.
 *
 * Deliberately free of Supabase types: the engine is pure so it can be
 * unit-tested against hand-worked examples with no database. The Server Action
 * loads these shapes out of Postgres and posts the result back through
 * `apply_commission_run`.
 *
 * Scope note (user brief 2026-08-31): the Revenue Department is divided into
 * SUB-DEPARTMENTS and each one calculates differently. The components modelled
 * here are the **Fair** sub-department's ruleset (the roadshow / event team).
 * A scheme belongs to a sub-department and can switch each component off, so a
 * future sub-department reuses what applies and drops what doesn't.
 *
 * See docs/module-spec-revenue-commission.md §4 for the money rules.
 */

import type { IrGroup } from './ir-groups'
import type { KpiItem } from './kpi'
import type { BrandDivisor, CostRatio, CostRatioByBrand } from './cost-basis'
import type { PayoutBalance, PayoutNext, PayoutStep, PayoutWaiting } from './payout-steps'

export type { KpiItem, KpiOptionPool } from './kpi'
export type { BrandDivisor, CostRatio, CostRatioByBrand } from './cost-basis'

// ─── Imported facts ─────────────────────────────────────────────────────────

export interface SalesLine {
  id: string
  /** ERP `Item Group`, e.g. MATTRESS / SOFA / ACC / TRANS. Drives whether the
   *  line's revenue is commissionable at all. */
  itemGroup: string
  /** ERP `Item Code` — matched against KPI items and cost ratios at compute time. */
  productCode: string
  productName?: string
  qty: number
  /** ERP `Total (Ex)`. Note the ERP prices packages: the whole order value
   *  usually sits on the main item's line and the bundled items are 0. */
  lineAmount: number
  /**
   * Which brand's margin ladder this line answers to (Akemi / Zanotti /
   * Ergotex). Margin thresholds and incentives are per brand, and a single
   * sales order never crosses brands (user 2026-08-31).
   */
  brandCode?: string
  /**
   * Cost of goods for this line, used for margin. **The ERP sales-order export
   * carries no cost column**, so this is undefined until a cost source exists —
   * the engine then skips the margin penalty and says so in the warnings
   * rather than quietly paying full commission on a bad-margin bill.
   */
  costAmount?: number
  /**
   * What the customer paid for this bed frame's divan, leg, gap and total height
   * (`sales_order_lines.option_charge_amount`, 2026-10-05) — qty × each
   * option's charge on Product List › Maintenance. In `lineAmount` and in the
   * sales the rate is paid on; OUT of the margin on both sides (marginBase
   * takes it off the revenue, and it was never in the cost); never KPI.
   * Absent = 0.
   */
  optionCharge?: number
  /**
   * Each option's charge, a unit, as Maintenance priced it (`sales_order_lines.cost_detail.charges`, 2026-12-13):
   * how a charged bed frame special that is a KPI item is found (`KpiLine.optionCharges`). Absent = none.
   */
  optionCharges?: readonly { pool: string; value: string; price: number }[]
  /**
   * The specials the line carries as printed (`parseLineFacts`: the ERP's
   * `raw.variants`, else its `description2` grammar) — how a bed frame's HB
   * Straight or a sofa's Wooden Arm is found as a KPI item. Loaded for bed
   * frame and sofa lines only; absent = none.
   */
  specials?: string[]
  /**
   * The series of the fabric the line carries, from the ERP's fabric list
   * (`lineKpiFactsOf`, 2026-10-29) — how a bed frame's or a sofa's fabric
   * series is found as a KPI item. Loaded only while the scheme has one to
   * look for; absent = none.
   */
  fabricSeries?: string
  /**
   * What the line's special order charges for each special (2026-11-12): the
   * special's name (`valueKey`) → RM, above nothing — the ERP's
   * `custom_specials` on the delivered item (`sales_order_special_money`). How
   * a brand's own KPI item is found on its brand's bill, and what it takes off
   * that bill's sales. A unit price of the sofa set: never scaled with a share.
   * Loaded for the bills of a brand with KPI items of its own; absent = none.
   */
  specialMoney?: Readonly<Record<string, number>>
  /**
   * The base model of the line's SKU on its brand's own SKU master (`erp_products.base_model`, 2026-11-14) — how a
   * brand's own model item is found. Loaded for the bills of a brand with a model item; absent = none.
   */
  model?: string
  /**
   * The one line of an upsale HR recorded by hand (`comm_upsales`, 2026-09-24).
   * Always commissionable whatever the scheme's item groups say, never a KPI
   * item, and never part of a margin — it carries no cost and it is not goods
   * the ERP billed.
   */
  upsale?: boolean
  /**
   * The part of this line given as a gift with purchase (Product List › GWP, 2026-11-08), 0 < part ≤ 1 —
   * worked out for the whole bill before it is shared (`gwpFreeParts`, lib/catalogue/gwp.ts), so a holder's
   * share keeps it. Its cost leaves the margin by that part; a line wholly given never holds the bill as
   * uncosted. Absent = none.
   */
  gwpFree?: number
}

/**
 * The first payment of an order's own terms, as its ERP says it (2026-12-26 — the user: "only when pay the first bacth payment set
 * in erp , then only payout"). `reached` is that ERP's answer, never worked out here: money its finance has not confirmed is not in.
 */
export interface OwnDeposit {
  /** What it comes to. Null while the ERP has no terms for the order: it then waits for all of it. */
  needed: number | null
  reached: boolean
}

/**
 * How far an order's commission is open by its scheme's payment tranches (2026-12-26, `payout-steps.ts`): what this month
 * pays of it. Its sales count whole — the rest of the commission is a later month's (`EngineInput.balances`).
 */
export interface OrderPayout {
  /** The share of its commission open, 0–1. At 0 the order waits, as one under its deposit (`ownDeposit`). */
  share: number
  /** The whole order's total, and what of it has come in; every part of a shared one carries the same. */
  total: number
  collected: number
  /** What the rest waits for. Null: nothing. */
  next: PayoutNext | null
  /** Why its ERP does not count it now (cancelled, on hold), its commission begun: nothing more is paid on it. */
  stopped?: string
}

export interface SalesOrder {
  id: string
  orderNo: string
  /** hr_staff_costs.id of the salesperson. Unmatched orders never reach here. */
  staffId: string
  /** YYYY-MM-DD */
  orderDate: string
  /** YYYY-MM-01 of orderDate. Differs from the run's period for an order
   *  carried forward because its deposit only cleared later. */
  periodMonth: string
  /** YYYY-MM-DD — the event day the bill was written on. */
  eventDate: string
  /** ERP header `Total` — the deposit gate measures against this, not against
   *  the commissionable subset. */
  orderTotal: number
  /** Collected so far = orderTotal − ERP `BALANCE`. */
  paidAmount: number
  /** What it waits for by its own ERP's payment terms (2026-12-26, The Conts ERP's orders). Absent: the scheme's share of its total. */
  ownDeposit?: OwnDeposit
  /**
   * How far its commission is paid out (Rules › Scheme rules › Payment tranches; with none, whole once its deposit is in) — on an
   * order its own ERP is followed for after its month is closed. Absent: whole, and never looked at again.
   */
  payout?: OrderPayout
  /** True when an earlier applied run already paid this order's commission.
   *  Guards the carry-forward path against double-paying. */
  alreadyReleased?: boolean
  /**
   * Margin keyed in by hand for this one bill, 0.36 = 36%.
   *
   * This is the stop-gap while the Product List fills up (user 2026-08-31):
   * until every Item Code has a unit cost, a human can type the margin on the
   * order and the penalty applies immediately. It OVERRIDES anything derived
   * from line costs, so a correction by hand always wins.
   */
  manualMarginPct?: number | null
  /**
   * The brand the bill was written under — the ERP's Branding on the document
   * (`sales_orders.brand_code`). It alone chooses the margin ladder (user
   * 2026-09-27: 主体是 Akemi 就跟 Akemi 的 margin ladder). A pillow of another
   * brand given away, a bed frame, any accessory: riders — their cost counts
   * in this bill's margin, measured on this brand's ladder. Absent (a bed
   * frame on its own, an old import) = the lines decide, as they always did.
   * On an upsale or a drop: the brand of the bill it changed, so a change to a
   * bill paid at a brand's own rate is paid — or taken back — at that rate
   * (2026-11-11, `EngineInput.ownSchemeBrands`).
   */
  brandCode?: string | null
  /**
   * An upsale HR recorded by hand (`comm_upsales`, 2026-09-24), not an ERP
   * bill: a customer added to an order whose commission was already paid, and
   * only the added amount earns (user: 跟着 upsells 的 amount 来算). It is paid
   * in the month it is recorded under — HR records it once it is paid, so the
   * deposit gate does not ask — and like any sale it counts toward the upline's
   * override. It is never released, and never carried.
   */
  upsale?: boolean
  /**
   * An old bill topped up (2026-11-07): dated before the feed window, a
   * departed salesperson's, in on its top-up as the collector's
   * (`ingest_erp_sales_order`, `oldBillOf`). The user chose it pays its
   * holder COMMISSION ONLY ("is go with b, not a"): their own rate on what
   * earns, cut by its own margin's penalty band as any bill is ("need follow
   * the margin as well") — and nothing else: no sales of theirs (the rate's
   * rung, the group's revenue, the upline's override), not the month's margin
   * or its incentive, no KPI.
   */
  commissionOnly?: boolean
  /**
   * Half comm (2026-11-10, a bill's menu on Comm Cal; `sales_order_half_comm`):
   * the bill's own commission is halved — RM 5,000 at 6% pays RM 150, not
   * RM 300 — and so is what it puts in its holder's override base, so the
   * upline's override on it is halved too. Its SALES stay whole (the rung, the
   * group's revenue, a group incentive's target, the month's figures) and its
   * KPI items are paid in full. A shared bill's every part carries it.
   */
  halfComm?: boolean
  /**
   * No commission (2026-11-14, a bill's *Don't count this bill…* on Comm Cal;
   * `sales_order_no_comm` — the user: "完全不出 commission，但他还是有算在
   * revenue，还有算在 margin 等等"; asked who else goes unpaid, "整张单谁都不拿钱"):
   * NOBODY is paid on the bill — no commission line, nothing in its holder's
   * override base (so no override on it), no KPI pay for its items. It counts
   * everywhere else: its SALES (the rung, the group's revenue, a group
   * incentive's target, the month's figures), the month's MARGIN, and its KPI
   * items' COUNT on the quantity ladder. Wins over `halfComm` (nothing is left
   * to halve). A shared bill's every part carries it.
   */
  noCommission?: boolean
  /**
   * The commission ratio a Revenue Director set on the bill in the Revenue app (2026-11-27,
   * `sales_order_comm_ratios` — the user: "他可以选 ratio 自己填（25%、50%、75% 都可以调）… below margin 的，他觉得可以调的
   * 就改成 [standard] margin，不用扣 50% … 如果觉得说这个不应该是属于 normal commission，他可以调成 50%"). It TAKES THE
   * PLACE of what the bill's margin band would cut it to — up or down, whether or not the scheme cuts by margin, a bill
   * with no margin yet too — and, as that cut does, scales its commission, its part of the override base and the sales
   * it counts (`BillPenalty.multiplier`). 1 pays it in full; 0 nothing. Half comm halves after it; No commission wins
   * over it; a department head's own bills are never set (the database refuses) and never cut. Absent: the margin decides.
   */
  commRatio?: CommRatio
  /**
   * Set on every part of a SHARED bill, the owner's included
   * (`splitOrdersByShares`, 2026-09-30): whose bill it is and who holds which
   * part. Display only — the engine pays each part as the ordinary bill it is,
   * and never reads this.
   */
  share?: BillShare
  lines: SalesLine[]
}

/** A commission ratio a Revenue Director set on a bill (`SalesOrder.commRatio`). */
export interface CommRatio {
  /** 0–1: 0.75 pays three quarters of the bill's commission and counts three quarters of its sales. */
  ratio: number
  /** Who set it, as the line's note names them ("KRIS"). */
  by: string
}

/** Who holds a shared bill (`sales_order_shares`), as every one of its parts carries it. */
export interface BillShare {
  /** The bill's own salesperson — the name the ERP put on it. */
  ownerStaffId: string
  /** Every holder with their part, the owner first; the parts add up to 1. */
  parts: { staffId: string; pct: number }[]
  /** The whole bill's total, before it was split. */
  wholeTotal: number
}

// ─── Configuration ──────────────────────────────────────────────────────────

/**
 * Whether an ERP item group's revenue counts toward commission.
 * User decision 2026-08-31: TRANS (transport charges) and OTHER (disposal,
 * miscellaneous) are NOT commissionable; ACC (accessories) IS.
 */
export interface ItemGroupRule {
  group: string
  commissionable: boolean
}

/** Ladder rung: sell `minQty` KPI units or more → uplift the whole KPI base. */
export interface KpiThreshold {
  minQty: number
  /** 0.20 = +20%. */
  bonusPct: number
}

export type MarginBandKind =
  /** margin at or ABOVE `marginPct` → pays `monthlyIncentive`, cumulative. */
  | 'incentive'
  /** a named reference level ("standard", "low") with no money attached. */
  | 'reference'
  /** margin at or BELOW `marginPct` → that bill's commission × `commissionMultiplier`. */
  | 'penalty'

/**
 * One rung of a brand's margin ladder (user brief 2026-08-31). Thresholds are
 * per BRAND because what counts as a good margin differs — Akemi's incentive
 * Tier 1 is 36% where Zanotti's is 33%.
 *
 * The worked example the user gave, for one brand:
 *
 *   incentive tier 2   43%   → a further RM1,500  (RM2,500 in total)
 *   incentive tier 1   36%   → RM1,000
 *   standard           33%   → reference only
 *   low                30%   → reference only
 *   below tier 1       27%   → that bill's commission x 50%
 *   below tier 2       25%   → x 25%
 *   below tier 3       24%   → x 0
 *
 * Incentives are evaluated on the salesperson's MONTHLY margin PER BRAND and
 * stack up the ladder — and EVERY brand they sold must clear a tier for them to
 * be entitled to it. Penalties are evaluated PER BILL and the most severe match
 * wins.
 */
export interface MarginBand {
  brandCode: string
  bandKey: string
  label: string
  kind: MarginBandKind
  /** 0.36 = 36%. Read as ">=" for incentive/reference, "<=" for penalty. */
  marginPct: number
  /** Penalty only. 0.5 keeps half the commission, 0 kills it. */
  commissionMultiplier: number
  /** Incentive only, INCREMENTAL: 1,000 at Tier 1 then a further 1,500 at Tier 2. */
  monthlyIncentive: number
}

/**
 * One rung of the tier ladder (user brief 2026-08-31, corrected):
 *   Revenue Specialist 5% → 6% · Team Assistant 7% → 8%
 *   Team Leader 9% · Senior Team Leader 10%
 * There is no 7% Revenue Specialist.
 *
 * Every rung belongs to a TITLE (Team → Role & Permission). The rank is what
 * a month pays; the title is what a person keeps — see `titles.ts`.
 */
export interface Rank {
  rankKey: string
  /** `titles.id` this rung belongs to. Several rungs may share one. */
  titleId: string
  titleLabel: string
  label: string
  /** 0.07 = 7% of commissionable product revenue. */
  productRate: number
  /** Fixed reward for each qualifying direct-line group; replaces percentage pay. */
  groupIncentiveAmount?: number
  /** Non-cash Claims cap per qualifying group, excluded from commission/payroll. */
  groupSubsidyCap?: number
  /**
   * A Revenue Specialist on 5% may not hold downlines; 6% unlocks it.
   * Read through the TITLE (`titleCanRecruit`), not the month's rank, so a
   * Team Assistant who slips back for a month keeps their team.
   */
  canRecruit: boolean
  /**
   * MONTHLY gate into this rung: GROUP sales this month — the person's own
   * commissionable revenue plus their whole downline's. Paid this rung in a
   * month that clears it, back to the floor in one that does not (the 300k
   * gate to Team Assistant). `null` = no monthly gate.
   */
  groupSalesThreshold: number | null
  /**
   * EARNED gate into this rung (user 2026-09-03, spec Q11): own commissionable,
   * deposit-cleared revenue at or above this in `consecutiveMonths` months in
   * a row, this one included — 100k × 2 → Senior Revenue Specialist. Passing
   * it raises the title for good, and from then on the engine climbs from
   * this rung rather than from the rung they were placed at. A rung carries
   * at most one gate; the richer criteria (KPI per head, margin tier) stay
   * RECORDED in comm_promotion_rules, not enforced.
   */
  personalSalesThreshold: number | null
  consecutiveMonths: number | null
  sortOrder: number
  /**
   * What this rung pays on a bill of a brand that follows its own commission
   * scheme (2026-11-11 — 2990s: Team Leader 8%, Senior Team Assistant 7%, Team
   * Assistant 6%, Senior Revenue Specialist 5%, Revenue Specialist 4%), by that
   * brand's code. A rung with none for a brand pays the nearest rung below
   * that has one (`brandRateOf`). Absent = no brand has a rate of its own here.
   */
  brandRates?: Record<string, number>
}

/**
 * One earlier month's own commissionable revenue per salesperson — the
 * earlier runs' `product_revenue`, which is what a streak gate looks back at.
 * Absent month = no run was made for it, and a streak cannot cross it.
 */
export interface PriorMonth {
  /** YYYY-MM-01 */
  periodMonth: string
  personalRevenue: Record<string, number>
}

/**
 * fixed    — "flexible": whatever title a human drags them to is their title,
 *            and the rate stays there even in a month below target.
 * variable — "entitled to the scheme target": recomputed every month from that
 *            month's group sales, dropping back when the target is missed.
 */
export type RateMode = 'fixed' | 'variable'

/** One person's payroll-purpose position for the period being computed. */
export interface HierarchyNode {
  staffId: string
  /** null = top of a tree. */
  uplineStaffId: string | null
  /**
   * The rank they have ATTAINED. In `fixed` mode this is the whole story; in
   * `variable` mode it is the floor they can never drop below.
   */
  baseRankKey: string
  rateMode: RateMode
  /**
   * The title they HOLD (`hr_staff_costs.title_id`) — the ratchet. Decides
   * whether they may recruit and whether this month's rank would raise it.
   * `null` when nobody has given them one yet; the base rank answers instead.
   */
  titleId: string | null
}

export interface CommissionScheme {
  /** Null/absent keeps Fair's whole-tree group sales. IR counts two generations. */
  groupSalesDepth?: number | null
  /** Null/absent keeps Fair's unlimited differential override. */
  overrideDepth?: number | null
  /** Enable monthly direct-line packages and their percentage fallback. */
  enableGroupIncentive?: boolean
  /** Whether KPI-item revenue counts toward a downline's override base. */
  overrideIncludesKpi: boolean
  /** Per-component switches, so another sub-department can reuse a subset. */
  enableProductRevenue: boolean
  enableKpi: boolean
  enableOverride: boolean
  /** Below-margin penalty on a bill's own commission. */
  enableMarginPenalty: boolean
  /**
   * The first month (YYYY-MM-01) the margin switch reaches (2026-11-27 — the user turned Fair's on "从十二月开始":
   * November's bills paid in full, December's cut). A bill of an earlier month is cut by no band, whichever month pays
   * it; a run of an earlier month pays no margin incentive — the penalty and the incentive are one switch ("make it
   * into same button"). Absent or null: every month, while the switch is on.
   */
  marginPenaltyFrom?: string | null
  /** Monthly margin incentive (RM1,000 / a further RM1,500). */
  enableMarginIncentive: boolean
  /**
   * Item-group allowlist. A group absent from this list is NOT commissionable
   * and raises a warning — a new ERP group must be classified by a human
   * before it can silently start (or stop) paying commission.
   */
  itemGroups: ItemGroupRule[]
  /**
   * Fraction of the order total the customer must have paid before ANY of
   * that order's commission is released. 0.5 = half. `null` disables the gate.
   * An order below it is deferred, not lost: it pays in the month its deposit
   * finally clears.
   */
  depositThresholdPct: number | null
  /** Applied to a salesperson who has no explicit rateMode of their own. */
  defaultRateMode: RateMode
  /**
   * Revenue Team cost = a line's cost ÷ this (user 2026-09-12: "cost / 0.7 =
   * revenue fair department team cost"). Every margin the engine judges —
   * per-bill penalty, monthly incentive, the statement's brand margins — is
   * taken on that cost, the same basis the member calculator shows. Absent
   * or 1 keeps the cost as imported.
   */
  costDivisor?: number
  /**
   * SKUs whose cost is divided by their OWN ratio instead (Product List ›
   * Costing Setting, 2026-09-27: some SKUs divide by 0.6). Matched on the
   * line's product code. Absent = every line at `costDivisor`.
   */
  costRatios?: CostRatio[]
  /**
   * A rider SKU's ratio for a brand (Product List › Costing Setting,
   * 2026-11-07): on a bill that answers to that brand's ladder, its line's cost
   * is divided by it — ahead of the SKU's own ratio and the default. Absent =
   * none.
   */
  costRatiosByBrand?: CostRatioByBrand[]
  /**
   * The sub-department's ratio for a brand (Product List › Costing Setting,
   * 2026-11-14): on a bill that answers to that brand's ladder, a line whose
   * SKU has no ratio of its own is divided by it instead of `costDivisor`.
   * Absent = no brand has one.
   */
  brandDivisors?: BrandDivisor[]
}

export interface EngineInput {
  /** YYYY-MM-01 — commission settles per calendar month. */
  periodMonth: string
  scheme: CommissionScheme
  ranks: Rank[]
  orders: SalesOrder[]
  kpiItems: KpiItem[]
  kpiThresholds: KpiThreshold[]
  marginBands: MarginBand[]
  hierarchy: HierarchyNode[]
  /**
   * The months before this one, most recent first, as far back as the
   * longest streak gate on the ladder needs. Empty when nothing was run
   * before — the first month a sub-department runs, no streak can pass.
   */
  priorMonths: PriorMonth[]
  /**
   * Whoever holds a title that HEADS the department — a Revenue Director
   * (`titles.is_department_head`). They hold no membership and earn no
   * override; the run does not flag them as missing a rank. What they ARE
   * paid is `directors` (2026-09-27): without an entry there, a bill they sell
   * is theirs and earns nothing (the 2026-09-19 rule).
   */
  departmentHeadIds?: string[]
  /**
   * What each department head is paid here (user 2026-09-27): their own bills
   * at the rank of their title's rung on this ladder — that rate and nothing
   * else — plus the Directors tab's fixed amount and, once the month's
   * Commissionable value reaches the threshold, its incentive. Absent = the
   * heads earn nothing.
   */
  directors?: DirectorTerms[]
  /**
   * The month's Commissionable value — Comm Cal's card, the directors'
   * incentive threshold measure (`monthCommissionableValue`). Absent while no
   * director has an incentive to judge.
   */
  monthCommissionableValue?: number
  /**
   * The brands that follow their own commission scheme (`comm_brands.own_scheme`,
   * 2026-11-11 — 2990s; the user: "它是跟着自己独立的一套 commission scheme"). A
   * bill written under one is the sub-department's sale like any other — its
   * holder's sales, their rung, the group's revenue, the month's figures — and
   * differs in three things: it is paid at the brand's own rate for the rung
   * (`Rank.brandRates`), and so is the override up its line; it is in NO margin
   * (no penalty, no monthly margin, no incentive, never a bill without a cost);
   * and the sub-department's KPI items are not found on it. Absent = none.
   */
  ownSchemeBrands?: string[]
  /**
   * What this month pays of commission an earlier one began (2026-12-26, payment tranches; `payoutBalances`): a line each
   * for whoever the order pays, at the rate it began with. No sale of the month's: no rung, no group, no margin, no KPI.
   * Below zero it is what the month has to take back, all of it: the engine takes what the person's pay covers.
   */
  balances?: PayoutBalance[]
  /** What of it still waits — nobody's pay yet; the ledger lists it. */
  balancesWaiting?: PayoutWaiting[]
  /** The scheme's tranches, for the pages that show them: the engine reads what each opened off the orders. */
  payoutSteps?: PayoutStep[] | null
}

/** One department head's pay in this sub-department (Rules › Directors). */
export interface DirectorTerms {
  staffId: string
  /** The rank their title's rung on this ladder holds; null = no rung, own bills earn nothing. */
  rankKey: string | null
  /** Their base commission, every month. */
  fixedAmount: number
  /** The month's Commissionable value at which the incentive is paid; null = none. */
  salesThreshold: number | null
  incentiveAmount: number
}

// ─── Results ────────────────────────────────────────────────────────────────

export type CommissionComponent =
  | 'product_revenue'
  | 'kpi_item'
  | 'kpi_threshold'
  | 'override'
  | 'margin_incentive'
  | 'group_incentive'
  /** A director's fixed amount (Rules › Directors, 2026-09-27). */
  | 'director_fixed'
  /** A director's incentive: the month's Commissionable value reached the threshold. */
  | 'director_incentive'

/**
 * One traceable contribution to a statement. The invariant the RPC enforces:
 * Σ lines.amount === statement.totalCommission, for every statement.
 * A line's `amount` is already NET of any below-margin penalty.
 */
export interface StatementLine {
  component: CommissionComponent
  sourceOrderId?: string
  sourceLineId?: string
  /** The downline whose volume produced an override line. */
  sourceStaffId?: string
  basisAmount: number
  rate: number | null
  qty: number | null
  amount: number
  note: string
  /**
   * Set on a line paid at a brand's own rate (2026-11-11, `EngineInput.ownSchemeBrands`):
   * the bill's own commission, and the override an upline earns on that brand's
   * bills — one override line a downline and brand, beside the line for the rest.
   * Never saved (the note says the brand); the ledger reads it to put each
   * override on the bills it was earned on. Also on the line a brand's own
   * KPI item pays (2026-11-12): the ledger keeps it out of the sub-department's
   * quantity ladder.
   */
  brandCode?: string
  /** The line pays the rest of an order an earlier month began (`EngineInput.balances`). Never saved: the note says it. */
  balance?: true
}

/** Where a bill's margin came from. */
export type MarginSource = 'manual' | 'cost' | 'none'

/** One brand's slice of a salesperson's month. */
export interface BrandMargin {
  /** null only in the degenerate case of sales that carry no brand at all. */
  brandCode: string | null
  revenue: number
  cost: number
  /** null when cost data was missing for that brand. */
  marginPct: number | null
  /**
   * Every bill of the brand that month had no sales of its own and its cost is known (2026-10-30): a cost and no
   * margin to read — below every tier. Left out when false.
   */
  noSales?: true
  /**
   * The scheme gives the brand no incentive tier (2027-01-01 — Zanotti's margin has not started): it stands outside the
   * month's margin incentive, which the other brands are judged for alone. Left out when false.
   */
  noTiers?: true
}

/** An order held back because its deposit has not reached the threshold. */
export interface DeferredOrder {
  staffId: string
  orderId: string
  orderNo: string
  orderDate: string
  orderTotal: number
  paidAmount: number
  requiredAmount: number
  /** Commissionable revenue that is waiting on the top-up. */
  productRevenue: number
}

/**
 * A bill whose margin fell into a penalty band — or whose commission a Revenue Director cut by a ratio below 1
 * (2026-11-27, `SalesOrder.commRatio`): `bandKey` `COMM_RATIO_BAND`, its label who set it. Kept by a close and a run
 * as what the bill was paid at: the Revenue app counts a paid bill's sales at this `multiplier`.
 */
export interface PenalisedOrder {
  staffId: string
  orderId: string
  orderNo: string
  brandCode: string | null
  /** The bill's margin; null on a ratio set on a bill with none to read (no cost yet, a brand on its own scheme). */
  marginPct: number | null
  marginSource: MarginSource
  bandKey: string
  bandLabel: string
  multiplier: number
  /** Commission the penalty removed from this bill. */
  withheld: number
}

export interface Statement {
  staffId: string

  /** What they have attained; the floor in variable mode. */
  baseRankKey: string | null
  rateMode: RateMode
  /** The rank actually used this month, after the variable-rate resolution. */
  effectiveRankKey: string | null
  /** The title that rank belongs to. */
  rankTitleId: string | null
  /**
   * The title this month would raise them to when the run is applied, or
   * null when the paid rank's title is not above the one they hold. A
   * preview: `apply_commission_run` decides from the live record.
   */
  promotesToTitleId: string | null
  productRate: number
  /** Set when group sales qualify them for a rank above their base — the
   *  promotion prompt for a fixed-rate person, already applied for a variable. */
  qualifiesForRankKey: string | null

  uplineStaffId: string | null

  /** Own commissionable revenue: excludes KPI items, excluded groups, and
   *  orders held by the deposit gate. */
  productRevenue: number
  /** Σ (each bill's revenue × its margin multiplier) — the base an upline
   *  overrides on, so a bill cut for bad margin cuts the override too. */
  penaltyWeightedRevenue: number
  /** Own + entire downline subtree — what the promotion threshold measures. */
  groupRevenue: number
  /** Revenue dropped because its item group isn't commissionable. */
  excludedRevenue: number
  /** Revenue waiting on a deposit top-up. */
  deferredRevenue: number
  productCommission: number

  kpiQty: number
  kpiBase: number
  kpiThresholdPct: number
  kpiCommission: number

  overrideCommission: number

  /** Monthly margin across their eligible orders (goods only), all brands. */
  marginRevenue: number
  marginCost: number
  /** Blended across brands. null when cost data was missing anywhere. */
  marginPct: number | null
  /** Per-brand breakdown — the incentive is judged brand by brand. */
  marginByBrand: BrandMargin[]
  /** Highest incentive tier cleared by EVERY brand they sold. */
  marginBandKey: string | null
  /** RM1,000 / RM2,500 etc. Paid as its own statement line. */
  marginIncentive: number
  /** Cash fixed group rewards; included in totalCommission. */
  groupIncentive?: number
  /** Non-cash benefit cap, never part of totalCommission. */
  groupSubsidyCap?: number
  /** One independent target per direct; own sales may appear in each target. */
  groupBreakdown?: IrGroup[]
  /** Three qualifying direct groups, each with three immediate reports. */
  fullSpec?: boolean
  /** Memo: commission the below-margin penalty removed. Already reflected in
   *  the line amounts, so it is NOT part of totalCommission. */
  marginPenaltyWithheld: number
  /** A director's fixed amount; included in totalCommission (2026-09-27). */
  directorFixed?: number
  /** A director's threshold incentive; included in totalCommission. */
  directorIncentive?: number

  totalCommission: number

  lines: StatementLine[]
}

export interface EngineResult {
  periodMonth: string
  statements: Statement[]
  totalCommission: number
  /** Orders held back by the deposit gate, so the run dashboard can show how
   *  much commission is waiting on collections. */
  deferred: DeferredOrder[]
  /** Bills that lost commission to a below-margin penalty. */
  penalised: PenalisedOrder[]
  /**
   * Non-fatal problems a human must look at before applying the run — e.g. a
   * salesperson with sales but no rank, an unclassified ERP item group, a
   * non-recruiting rank that holds downlines, or missing cost data. Surfaced on
   * the run dashboard; the Apply button is disabled while any warning stands.
   */
  warnings: string[]
  /** `EngineInput.balances` as paid: one taken back, by what the person's commission covered (0 when nothing did). Absent = none. */
  balances?: PayoutBalance[]
}
