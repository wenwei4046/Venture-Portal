import type { QuotePricing } from "./calculator";
import type { KpiItem } from "@/lib/commission/kpi";
import type { GwpRule } from "@/lib/catalogue/gwp";
import type { ClaimPayout } from "./claim-payout";
export type MemberPage =
  | "today"
  | "insight"
  | "arena"
  | "income"
  | "quote"
  | "team"
  | "requests"
  | "memos"
  | "crm"
  | "account";
export type RequestKind = "claim" | "replacement" | "waiting";
/** An explicit read-only Principal context; never replaces the signed-in profile. */
export interface MemberReadContext {
  staffId: string;
  subDepartmentId: string;
}
/**
 * One cell of a sofa module's cost grid — the ERP's `seat_height_prices`
 * shape: a cost per (seat height, fabric tier). Tiers are the ERP's names
 * PRICE_1 / PRICE_2 / PRICE_3; the member UI shows them as Tier 1 / 2 / 3.
 */
export interface CostCell {
  height: string;
  tier: string;
  cost: number;
}
/** A grid cell without its cost: the choices a member may pick from. */
export interface CostOption {
  height: string;
  tier: string;
}
export interface MemberProduct {
  id: string;
  code: string;
  name: string;
  /**
   * Brand code (AKEMI / DUNLOP / ERGOTEX / ZANOTTI). `null` marks a RIDER:
   * bed frames and accessories carry no brand of their own, join any cart and
   * follow the mattress or sofa's margin rules (user 2026-09-12).
   */
  brand: string | null;
  category: string;
  size: string;
  color: string;
  available: boolean;
  /** Eligibility for Free gifts; this item can also be purchased normally. */
  gift: boolean;
  /** Optional Principal-managed photo. Costs never travel with a live catalogue. */
  imageUrl?: string | null;
  cost?: number | null;
  /** Sofa modules: the seat height × fabric tier choices. Never carries a cost. */
  options?: CostOption[];
  /**
   * The ERP model the SKU belongs to — the key of its option dropdowns in
   * `MemberData.catalogueModels` (leg heights, specials, a bed frame's divan /
   * total / gap heights).
   */
  modelId?: string | null;
  /** Server-only: the priced grid behind `options`. Never enters an RPC response. */
  costGrid?: CostCell[] | null;
  /** The ERP's category (SOFA / BEDFRAME / MATTRESS / …) — which build a line takes. Not money. */
  kind?: string | null;
  /** A sofa module's base model (`8030`) and module (`1A(LHF)`), what combos match on. Not money. */
  baseModel?: string | null;
  moduleCode?: string | null;
  version: string;
}
/** The option lists a model may be quoted with — what Product List › Modular ticked. */
export interface MemberModelOptions {
  leg_heights?: string[];
  specials?: string[];
  divan_heights?: string[];
  total_heights?: string[];
  gaps?: string[];
}
/** An option the customer may be CHARGED for, and what (RM, always above zero). */
export interface OptionCharge {
  value: string;
  charge: number;
  /**
   * A sofa special charged BY QUANTITY (Product List › Maintenance, 2026-10-26): the charge
   * each, times the quantity the member sets on the Quote. Absent = charged once per sofa.
   */
  byQuantity?: boolean;
}
/**
 * What a model's options charge the customer (user 2026-10-04; every option
 * priced on Maintenance since 2026-10-06): turned ON on Modular, still allowed
 * by the ERP, priced on Product List › Maintenance above zero. A bed frame's
 * divan, leg, gap, total height and specials (per frame); a sofa's leg height
 * and specials (once per sofa). The Quote offers FOC plus the charged heights,
 * and only the charged specials — one Maintenance leaves unpriced is not
 * offered (user 2026-10-06); a charge is out of the margin on both sides and
 * in the commission. A customer's price, not a cost, so the member's own
 * snapshot carries it.
 */
export interface MemberModelCharges {
  divan_heights?: OptionCharge[];
  leg_heights?: OptionCharge[];
  gaps?: OptionCharge[];
  total_heights?: OptionCharge[];
  specials?: OptionCharge[];
  /**
   * The fabric upgrades of the model's category (Product List › Maintenance › Fabrics, 2026-10-29):
   * the Quote names a fabric tier, not a fabric, so the member picks one by its name — Standard,
   * or "Upgrade fabric +RM 200" — a sofa once per sofa, a bed frame per frame.
   */
  fabric_upgrades?: OptionCharge[];
}
export interface MemberCatalogueModel {
  id: string;
  kind: "SOFA" | "BEDFRAME";
  options: MemberModelOptions;
  /** The model's chargeable options; absent or empty = every option is FOC. */
  charges?: MemberModelCharges;
}
export interface MemberBand {
  brand: string;
  key: string;
  kind: "incentive" | "penalty" | "reference";
  threshold: number;
  multiplier: number | null;
  amount: number;
}
export interface MemberPerson {
  id: string;
  name: string;
  title: string;
  rank: string;
  parentId: string | null;
  self?: boolean;
  /**
   * A Revenue Director of the sub-department, in the Principal's View as list (2026-10-23): no seat, listed after the
   * seats with their title and the rung it holds on the ladder ("" where it has none), no upline.
   */
  director?: boolean;
}
export interface MemberMembership {
  id: string;
  schemeId: string;
  name: string;
  code: string;
  title: string;
  rank: string;
  rate: number;
  calculator: boolean;
  effective: string;
  capacity: number | null;
  occupied: number;
  people: MemberPerson[];
  /**
   * A sub-department the person DIRECTS, not a seat (2026-10-14): a Revenue Director heads the department and holds
   * no seat (23DIR), so the snapshot lists the ones they direct after the seats — their title, the rung their title
   * holds on its ladder ("" where it has none), everybody as its people.
   */
  director?: boolean;
  /**
   * A sub-department the person holds in the CRM only — no seat there, not directed (2026-11-23 — the owner: HECTOR and LIM YAU
   * WEI answer Dream Crafter's customers from the IR roster; "give them" the DC view): listed after the rest so the CRM can be
   * opened on it; its sales pages are closed (app-pages.ts › crmOnlyClosed). `people` is empty, `rank` "".
   */
  crm?: boolean;
}
export interface MemberKpi {
  label: string;
  current: number;
  target: number | null;
  unit: string;
}
export interface MemberOrder {
  schemeId?: string;
  id: string;
  number: string;
  brand: string;
  revenue: number;
  /** Goods revenue used by margin; excludes non-goods KPI amounts. */
  marginRevenue?: number;
  margin: number | null;
  date: string;
  manual?: boolean;
}
export interface MemberIncome {
  schemeId: string;
  period: string;
  status: string;
  personal: number;
  override: number;
  kpi: number;
  incentive: number;
  group: number;
  total: number;
  sales: number;
  groupSales: number;
  deferred: number;
  rank: string;
  rate: number;
  kpis: MemberKpi[];
  brands: {
    brand: string;
    margin: number | null;
    revenue: number;
    tier: string | null;
  }[];
}
export interface MemberRequest {
  id: string;
  kind: RequestKind;
  title: string;
  status: string;
  createdAt: string;
  /** When it was first sent to HR (mig 20261005030000); absent on an older snapshot. */
  submittedAt?: string | null;
  /** `RQ-2610-004` — numbered when first sent, never reused (mig 20261005030000). */
  requestNo?: string | null;
  /** Whose request it is — a Principal's snapshot holds everybody's (mig 20261005030000). */
  staffId?: string | null;
  detail: Record<string, unknown>;
  note?: string;
  claimId?: string | null;
  /** Where an approved claim's money comes from (mig 20261008100000) — read it with `readClaimPayout`. */
  payout?: ClaimPayout | null;
}
export interface MemberMemo {
  id: string;
  title: string;
  body: string;
  sender: string;
  publishedAt: string;
  effectiveAt: string;
  version: number;
  requiresAck: boolean;
  readAt: string | null;
  acknowledgedAt: string | null;
  departments: string[];
  /** "Memo", "Letter", or a type of HR's own (mig 20261012210000). */
  kind?: string;
  /** The file sent with it (2026-10-12): its name and type — null when there is none, or it was taken back. */
  attachmentName?: string | null;
  attachmentType?: string | null;
  /**
   * A memo addressed to PEOPLE (People › Documentation's Publish, a letter in its Data center — 2026-10-11) has no
   * sub-department: the Principal's snapshot names them, by staff id, so View as shows it only for one of them.
   * A member's own snapshot holds only theirs and leaves this out.
   */
  recipients?: string[];
}
export interface MemberData {
  /** Authenticated Principal overview; never an impersonated staff account. */
  principalView?: boolean;
  demo: boolean;
  configured: boolean;
  message?: string;
  refreshedAt: string;
  profile: {
    id: string;
    userId: string;
    name: string;
    /** What the app greets them by (2026-10-17): the first name People keeps — WEN WEI for LOO WEN WEI, never "LOO WEN". */
    firstName?: string;
    email: string;
    salary: number | null;
  };
  memberships: MemberMembership[];
  products: MemberProduct[];
  /** The option dropdowns of every sofa and bed frame model in `products`. */
  catalogueModels?: MemberCatalogueModel[];
  /**
   * Preview only: the demo's fictional option and combo prices, so the
   * preview's calculator prices a build the way the live one does. A live
   * snapshot never carries it — live prices stay on the server.
   */
  demoPricing?: QuotePricing;
  bands: MemberBand[];
  departments?: {
    id: string;
    name: string;
    capacity: number | null;
    occupied: number;
  }[];
  incomes: MemberIncome[];
  orders: MemberOrder[];
  requests: MemberRequest[];
  memos: MemberMemo[];
}
/**
 * The Quote's catalogue (2026-10-08): what `MemberData.products` and
 * `catalogueModels` carried, read on its own when the Quote needs it rather
 * than with every open of the app. Unpriced, exactly as before.
 */
export interface MemberCatalogue {
  products: MemberProduct[];
  catalogueModels: MemberCatalogueModel[];
}
export interface QuoteLine {
  productId: string;
  quantity: number;
  /** The role selected for this line, independently of the product's eligibility. */
  gift: boolean;
  /**
   * This bed frame's own build (2026-10-05): each bed frame in a cart is built
   * on its own — its divan, leg, gap and total height FOC or charged, its
   * specials. Absent =
   * the cart's `build.bedframe`, if any. Two lines of one SKU built
   * differently are two lines.
   */
  bedframe?: BedframeBuild;
}
/** The bed frame build — the ERP's bed frame options. */
export interface BedframeBuild {
  divan?: string;
  leg?: string;
  total?: string;
  gap?: string;
  specials?: string[];
  /** Its fabric upgrade, by name (2026-10-29); absent = Standard. */
  fabricUpgrade?: string;
}
/**
 * The build for every sofa module in the cart — one seat height, one fabric
 * tier, one leg height and one set of specials — and one for every bed frame.
 * Only what the cart's models were ticked for on Product List › Modular.
 */
export interface QuoteBuild {
  height?: string;
  tier?: string;
  leg?: string;
  specials?: string[];
  /**
   * How many of each special charged by quantity (2026-10-26) — `{ "Change 8030 Backcushion": 3 }`,
   * for the whole cart; a special absent here counts 1. A special charged once per sofa has none.
   */
  specialQty?: Record<string, number>;
  /** The sofas' fabric upgrade, by name (2026-10-29): charged once per sofa. Absent = Standard. */
  fabricUpgrade?: string;
  bedframe?: BedframeBuild;
}
export interface QuoteInput {
  schemeId: string;
  lines: QuoteLine[];
  price: string;
  delivery: string;
  build?: QuoteBuild;
}
/** Department rules the engine applies on top of the catalogue's costs. */
export interface QuoteRules {
  /**
   * Revenue Team cost = unit cost ÷ divisor (user 2026-09-12: "cost / 0.7 =
   * revenue fair department team cost"). The margin bands judge THAT cost, in
   * the calculator and in the commission run alike. 1 = the cost as keyed.
   */
  costDivisor: number;
  /**
   * SKUs judged at their own ratio instead (Product List › Costing Setting,
   * 2026-09-27), by product code. Absent = every SKU at `costDivisor`.
   */
  costRatios?: { productCode: string; ratio: number }[];
  /**
   * A rider SKU's ratio for a brand (Costing Setting, 2026-11-07): in a cart
   * that answers to that brand's ladder, ahead of the SKU's own ratio and the
   * divisor. Server-only, as every ratio. Absent = none.
   */
  costRatiosByBrand?: { productCode: string; brand: string; ratio: number }[];
  /**
   * The sub-department's ratio for a brand (Costing Setting, 2026-11-14): in a
   * cart that answers to that brand's ladder, a SKU with no ratio of its own is
   * divided by it instead of the divisor. Server-only, as every ratio. Absent =
   * none.
   */
  brandDivisors?: { brand: string; ratio: number }[];
  /**
   * The gifts with purchase (Product List › GWP, 2026-11-08; no dates):
   * a cart with one of a GWP's buy SKUs leaves up to its units of the gift
   * SKUs out of the cost, cheapest first, as the run reads the bill. Nothing
   * on screen says so. Server-only, as every cost rule. Absent = none.
   */
  gwp?: GwpRule[];
  /**
   * The department's KPI items while its KPI pay is on (Rules › KPI items;
   * 2026-09-27, on Rules since 2026-10-08): a cart carrying one has that amount off
   * its price for the margin — the run pays it flat as KPI. Absent = none.
   */
  kpiItems?: KpiItem[];
}
export interface QuoteResult {
  valid: boolean;
  error?: string;
  price: number;
  delivery: number;
  margin: number | null;
  label: string;
  tone: "good" | "warning" | "danger" | "neutral";
  multiplier: number;
  nextPrice: number | null;
  nextThreshold: number | null;
  boundary: string | null;
  /**
   * What the cart's KPI items take off its price, RM — paid flat as KPI,
   * outside this margin (2026-09-27). 0 when it carries none.
   */
  kpiAmount?: number;
  kpiItems?: { label: string; qty: number; amount: number }[];
  /** What those items PAY as KPI, RM (2026-12-13): HB Straight takes its RM 200 charge off and pays RM 50. */
  kpiPaid?: number;
  /** KPI items the price does not cover, RM — not paid; the whole price is the sale. */
  kpiNotPaid?: number;
  /**
   * What the cart's bed frames' divan, leg, gap and total height are CHARGED, RM (2026-10-05)
   * — on top of the selling price, out of the margin, in the commission.
   * 0 when every option is FOC.
   */
  optionCharge?: number;
  optionCharges?: { label: string; qty: number; amount: number }[];
  /** The KPI items the customer BUYS, RM — on top of the selling price. A free one is not. */
  addOnAmount?: number;
  /** Selling price + bought KPI items + option charges + additional charges. */
  customerPays?: number;
  version: string;
  inputKey: string;
  customerText?: string;
  suggestions: {
    productId: string;
    name: string;
    margin: number;
    label: string;
  }[];
}

/**
 * Insight — live performance, read straight from the committed sales orders
 * rather than from the month's statement. Sales and margin only: another
 * member's commission, rate and salary never travel in these shapes.
 */
export interface MemberScore {
  staffId: string;
  /** Deposit-cleared commissionable revenue. What will actually pay. */
  sales: number;
  /** Commissionable revenue the deposit gate is still holding back. */
  held: number;
  orders: number;
  kpiQty: number;
  /** Revenue of the orders that HAVE a usable margin, and their cost. */
  marginRevenue: number;
  marginCost: number;
  /** Cleared orders with neither a line cost nor a keyed-in margin. */
  blindOrders: number;
  lastOrder: string | null;
}
export interface MemberBoardRow extends MemberScore {
  name: string;
  title: string;
  self: boolean;
}
export interface MemberBoard {
  departmentId: string;
  department: string;
  /** The caller's own sub-department. Listed first. */
  own: boolean;
  rows: MemberBoardRow[];
}
export interface MemberDownlineRow extends MemberScore {
  name: string;
  title: string;
  uplineId: string | null;
  /** 1 = a direct report. The caller themselves is never in this list. */
  depth: number;
}
export interface MemberStreakMonth {
  period: string;
  sales: number;
  /** This month, still moving. Earlier months come from applied statements. */
  live: boolean;
  met: boolean;
}
export interface MemberTarget {
  rank: string;
  /** Own sales needed every month of the streak. Null when this rung has no personal gate. */
  personal: number | null;
  months: number | null;
  /** Own + downline sales needed this month. Null when this rung has no group gate. */
  group: number | null;
  streak: MemberStreakMonth[] | null;
}
export interface MemberInsightOrder {
  id: string;
  number: string;
  brand: string;
  revenue: number;
  /** Margin-eligible goods revenue; zero for KPI-only orders. Older snapshots omit this. */
  marginRevenue?: number;
  margin: number | null;
  date: string;
  manual: boolean;
  /** Deposit met. An order that has not cleared pays nothing yet. */
  cleared: boolean;
  kpiQty: number;
  /** Written in an earlier month, paying in this one. */
  carried: boolean;
}
export interface MemberInsightBlock {
  membershipId: string;
  schemeId: string;
  department: string;
  title: string;
  rank: string;
  rankSort: number;
  /** The reader directs this sub-department (2026-10-14): everybody in it is their downline, and no rung is next. */
  director?: boolean;
  /**
   * The Principal viewing nobody (2026-10-25): the WHOLE sub-department — `team` every bill, `downline` everybody,
   * and no reader of their own (`me` is nobody's).
   */
  whole?: boolean;
  /**
   * A director's block, and the whole sub-department's (`whole`): the month's every bill of the sub-department — the
   * directors' own too — summed. What Today's Sales / Margin / KPI show them ("All of Fair"), the same for every
   * director of it and for the Principal.
   */
  team?: Omit<MemberScore, "staffId" | "lastOrder">;
  me: MemberScore & { name: string };
  target: MemberTarget | null;
  boards: MemberBoard[];
  downline: MemberDownlineRow[];
  orders: MemberInsightOrder[];
}
export interface MemberInsight {
  period: string;
  asOf: string;
  /** The period is the current month, so the numbers are still moving. */
  live: boolean;
  blocks: MemberInsightBlock[];
}

/** The mapping map behind My team: everybody, and which department they are in. */
export interface MemberOrgPerson {
  /** Scheme-scoped: one node per MEMBERSHIP, not per person. */
  id: string;
  staffId: string;
  departmentId: string;
  schemeId: string;
  name: string;
  code: string | null;
  title: string;
  parentId: string | null;
  self: boolean;
  /** In a sub-department the caller also belongs to. */
  mine: boolean;
}
export interface MemberOrgDepartment {
  id: string;
  schemeId: string;
  name: string;
  code: string;
  capacity: number | null;
  mine: boolean;
  directors: { id: string; name: string }[];
}
export interface MemberOrgMap {
  asOf: string;
  departments: MemberOrgDepartment[];
  people: MemberOrgPerson[];
}
