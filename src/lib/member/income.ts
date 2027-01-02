import type { CommissionOrderRow, OverrideOrderRow, WorkbenchPerson } from "@/lib/commission/workbench";
import type { CloseSummary } from "@/lib/commission/closes";
import { wholePay, type ClosedPart } from "@/lib/commission/payout-steps";
import type { StatementDto } from "@/lib/commission/run-payload";
import type { MemberIncome as SnapshotIncome } from "./types";
import type { MemberPay } from "./income-pay";

/**
 * My income (2026-10-05, user: 跟着 up to date … close 的时候就是 fix): the
 * member's month exactly as Comm Cal works it out — live until HR closes them,
 * then the close's own figures — and the months payroll already paid.
 *
 * Built on the server from the engine's own rows; what crosses to the browser
 * is the member's own money and bills only. Never a cost: a bill carries its
 * layer-2 margin percentage and nothing it was worked out from.
 */

export type IncomeState =
  /** Still moving: the engine's figure as of now. */
  | "live"
  /** HR closed them for the month: the close's figure, fixed. */
  | "closed"
  /**
   * A month before the portal paid commission: paid from the claim form,
   * outside the portal. The figures are the portal's own working of it, as
   * Comm Cal's month page shows them (user 2026-10-05: 显示 VP 自己算的).
   */
  | "manual"
  /** Nothing to work out (no import yet, not a member then). */
  | "none";

export type IncomeBillStatus = "eligible" | "deposit_pending" | "already_released" | "excluded";

/**
 * A commission paid out in tranches (2026-12-26, `payout-steps.ts`: IR's and DC's): what the month's payment is a part of.
 * `from` on the rest of an order an earlier month began — `soldIn` counted its sale, and this one does not again. At a share of 0
 * its ERP cancelled the order, and what was paid on it comes back.
 */
export interface IncomePayout {
  /** The share of it open with this payment, 0–1, and what the whole comes to. */
  share: number;
  whole: number;
  paidBefore: number;
  from?: number;
  /** YYYY-MM-01. */
  soldIn: string;
  /** What the rest waits for: the share of the order the customer has to have paid. A live month's only. */
  nextAt?: number;
}

export interface IncomeBill {
  /** `sales_orders.id` — a shared bill's every part carries the bill's own id. */
  orderId: string;
  no: string;
  status: IncomeBillStatus;
  upsale: boolean;
  /** What on the member's part of the bill earns. */
  commissionable: number;
  orderTotal: number;
  personal: number;
  kpi: number;
  kpiQty: number;
  /** personal + KPI: what the bill pays the member this month. */
  pay: number;
  /**
   * The bill's layer-2 margin as a PERCENTAGE (41.2 for 41.2%) — the unit the app's ladders and the order book's
   * `margin` read in; null while it has none. (Until 2026-11-07 the live month carried the engine's fraction, 0.412,
   * which My income printed as "0.4% margin", every bill at the foot of its ladder.)
   */
  marginPct: number | null;
  /** The member's part of a shared bill (0.5); null when it is theirs alone. */
  sharePct: number | null;
  brand: string | null;
  /**
   * An old bill topped up (2026-11-07): a departed salesperson's, collected by
   * the member — it pays them its commission and is no sale of theirs (not in
   * their sales, target or the Arena).
   */
  commissionOnly?: true;
  /**
   * No commission (2026-11-14, HR's *Don't count this bill…* › No commission): it counts in the member's sales and
   * margin and pays nobody — no commission, no KPI, no override to their leader.
   */
  noCommission?: true;
  /**
   * A Revenue Director's commission ratio on the bill (2026-11-27), 0–1: it paid at that in its margin band's place.
   * From the engine's row on a live month, the close on a closed one.
   */
  commRatio?: number;
  /**
   * A bill of a brand that follows its own commission scheme (2990s, 2026-11-12): paid the rank's rate for the brand,
   * in no margin — it has none to read and waits for no cost. Live months only (the engine's row); a closed month
   * reads it off the order book.
   */
  ownScheme?: true;
  payout?: IncomePayout;
}

export interface IncomeOverride {
  orderId: string;
  no: string;
  seller: string;
  brand: string | null;
  orderTotal: number | null;
  basis: number;
  rate: number;
  amount: number;
  payout?: IncomePayout;
}

export interface IncomePayLine {
  kind: string;
  description: string;
  amount: number;
}

export interface IncomeMonth {
  period: string;
  state: IncomeState;
  /** When the figure was worked out (live) or closed. */
  asOf: string;
  closedAt: string | null;
  /** The month's payroll row, once there is one. */
  payrollStatus: string | null;
  paidOn: string | null;
  rankLabel: string | null;
  rate: number;
  /** The fixed salary this month — the payroll row's, else the member's contract. */
  basic: number | null;
  personal: number;
  kpi: number;
  kpiQty: number;
  incentive: number;
  override: number;
  group: number;
  director: number;
  commission: number;
  /** Commissionable sales the deposit cleared this month. */
  countedSales: number;
  /**
   * The incentive tier every brand cleared (a band key), and the brands' layer-2 margins — `noSales` a brand given
   * away and never sold, its cost known (2026-10-30): no margin, and no cost pending either.
   */
  bandKey: string | null;
  brands: { code: string; marginPct: number | null; noSales?: true; /** No incentive tier (2027-01-01): outside the month's margin incentive. */ noTiers?: true }[];
  bills: IncomeBill[];
  overrides: IncomeOverride[];
  payLines: IncomePayLine[];
  switches: { kpi: boolean; incentive: boolean; override: boolean; group: boolean };
  notice: string | null;
  /**
   * What the month pays, as HR's payroll pays it (2026-10-20): the fixed
   * salary and the statutory figures paid out of the commission
   * (`./income-pay`). Worked out by the server once the commission is known;
   * null when it cannot be — a claim-form month payroll kept no row for.
   */
  pay: MemberPay | null;
}

export interface IncomePast {
  period: string;
  status: string;
  basic: number;
  commission: number;
  gross: number;
  /** What reached the bank (2026-10-20): the payroll row's net. */
  net: number;
  paidOn: string | null;
}

export interface MemberIncome {
  month: IncomeMonth;
  past: IncomePast[];
  /** The first month the portal pays commission in this sub-department. */
  cutover: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: readonly number[]) => round2(xs.reduce((a, b) => a + b, 0));

const payoutOf = (row: CommissionOrderRow): { payout?: IncomePayout } => (row.payout ? { payout: {
  share: row.payout.share, whole: row.payout.whole, paidBefore: row.payout.paidBefore, soldIn: row.periodMonth,
  ...(row.payout.from !== undefined ? { from: row.payout.from } : {}), ...(row.payout.next ? { nextAt: row.payout.next.paid } : {}),
} } : {});

function bill(row: CommissionOrderRow): IncomeBill {
  const kpi = round2(row.kpiBase + row.kpiBonus);
  const part = row.share?.parts.find(p => p.staffId === row.staffId);
  return {
    orderId: row.originalOrderId,
    no: row.orderNo,
    status: row.status,
    upsale: row.upsale,
    commissionable: row.commissionableValue,
    orderTotal: row.orderTotal,
    personal: row.productCommission,
    kpi,
    kpiQty: row.kpiQty,
    pay: round2(row.productCommission + kpi),
    // The engine's margin is a fraction; the app reads percentages.
    marginPct: row.marginPct === null ? null : round2(row.marginPct * 100),
    sharePct: row.share && part ? part.pct : null,
    brand: row.brands[0] ?? null,
    ...(row.commissionOnly ? { commissionOnly: true as const } : {}),
    ...(row.noComm ? { noCommission: true as const } : {}),
    ...(row.commRatio !== undefined ? { commRatio: row.commRatio } : {}),
    ...(row.ownBrand ? { ownScheme: true as const } : {}),
    ...payoutOf(row),
  };
}

function override(row: OverrideOrderRow): IncomeOverride {
  return {
    orderId: row.originalOrderId, no: row.orderNo, seller: row.downlineName, brand: row.brands[0] ?? null,
    orderTotal: row.orderTotal, basis: row.overrideBasis, rate: row.overrideRate, amount: row.overrideAmount, ...payoutOf(row),
  };
}

/** What goes into a live month beside what the engine says: the payroll's and the scheme's, read each time. */
type BesideTheEngine = Pick<IncomeMonth, "period" | "asOf" | "basic" | "payLines" | "switches" | "payrollStatus" | "paidOn">;
/** One person's month out of the engine alone. Plain numbers and words: it is kept as JSON (commission-month.ts). */
export type Earned = Omit<IncomeMonth, keyof BesideTheEngine>;

/** The month as the engine sees it now — Comm Cal's live row for this person. */
export function liveIncome(person: WorkbenchPerson | null, extra: BesideTheEngine): IncomeMonth {
  return { ...extra, ...earnedBy(person) };
}

export function earnedBy(person: WorkbenchPerson | null): Earned {
  const st = person?.statement ?? null;
  const rows = (person?.personalRows ?? []).filter(r => r.status !== "excluded");
  return {
    state: "live",
    closedAt: null,
    rankLabel: person?.rankLabel ?? null,
    rate: person?.productRate ?? 0,
    personal: st?.productCommission ?? 0,
    kpi: st?.kpiCommission ?? 0,
    kpiQty: st?.kpiQty ?? 0,
    incentive: st?.marginIncentive ?? 0,
    override: person?.overrideTotal ?? 0,
    group: person?.monthlyGroupIncentive ?? 0,
    director: person?.monthlyDirectorPay ?? 0,
    commission: person?.totalCommission ?? 0,
    countedSales: st?.productRevenue ?? 0,
    bandKey: st?.marginBandKey ?? null,
    brands: (st?.marginByBrand ?? []).flatMap(b => (b.brandCode
      ? [{ code: b.brandCode, marginPct: b.marginPct, ...(b.noSales ? { noSales: true as const } : {}), ...(b.noTiers ? { noTiers: true as const } : {}) }] : [])),
    bills: rows.map(bill),
    overrides: (person?.overridingRows ?? []).map(override),
    notice: null,
    pay: null,
  };
}

/** What the override lines of a close name — the bill and who sold it — read back by the server. */
export interface OverrideFacts {
  no: string;
  seller: string;
  brand: string | null;
  orderTotal: number | null;
}

/**
 * The month as HR closed it: the close's statement, line for line. A close
 * keeps `save_commission_run`'s statement and the table's row, so the bills
 * and the override come back exactly as they were paid.
 */
export function closedIncome(close: {
  closedAt: string;
  summary: CloseSummary;
  statement: StatementDto | null;
  deferred: readonly { orderId: string }[];
  /** What it paid on each order paid in tranches (`payout_parts`). */
  parts?: readonly ClosedPart[];
}, facts: ReadonlyMap<string, OverrideFacts>, extra: Pick<IncomeMonth, "period" | "basic" | "payLines" | "switches" | "payrollStatus" | "paidOn">): IncomeMonth {
  const st = close.statement;
  const lines = st?.lines ?? [];
  const byOrder = new Map<string, { personal: number; kpi: number; kpiQty: number; basis: number }>();
  for (const l of lines) {
    if (!l.source_order_id || l.component === "override") continue;
    const o = byOrder.get(l.source_order_id) ?? { personal: 0, kpi: 0, kpiQty: 0, basis: 0 };
    if (l.component === "product_revenue") { o.personal = round2(o.personal + l.amount); o.basis = round2(o.basis + l.basis_amount); }
    else if (l.component === "kpi_item" || l.component === "kpi_threshold") { o.kpi = round2(o.kpi + l.amount); o.kpiQty += l.qty ?? 0; }
    byOrder.set(l.source_order_id, o);
  }
  // An upsell or a drop is no bill: its statement line carries no source_order_id (the FK is
  // to sales_orders), so it is found by the name the run gave it — "UPSALE HC13001 · 2026-10-18".
  const byName = new Map<string, { personal: number; basis: number }>();
  for (const l of lines) {
    if (l.source_order_id || l.source_staff_id || l.component !== "product_revenue" || !l.note) continue;
    const name = l.note.split(" · ")[0];
    const o = byName.get(name) ?? { personal: 0, basis: 0 };
    byName.set(name, { personal: round2(o.personal + l.amount), basis: round2(o.basis + l.basis_amount) });
  }
  const deferred = new Set(close.deferred.map(d => d.orderId));
  const paidParts = new Map((close.parts ?? []).map(p => [`${p.component}:${p.order_id}`, p]));
  const partOf = (component: ClosedPart["component"], orderId: string, from?: number): { payout?: IncomePayout } => {
    const p = paidParts.get(`${component}:${orderId}`);
    return p ? { payout: { share: p.share, whole: wholePay(p.basis, p.rate, p.factor), paidBefore: p.paid_before, soldIn: p.sale_month, ...(from !== undefined ? { from } : {}) } } : {};
  };
  const bills: IncomeBill[] = close.summary.bills.filter(b => b.status !== "excluded").map(b => {
    const named = byOrder.has(b.id) ? undefined : byName.get(b.no);
    const o = byOrder.get(b.id) ?? (named ? { ...named, kpi: 0, kpiQty: 0 } : undefined);
    return {
      orderId: b.id, no: b.no, status: deferred.has(b.id) ? "deposit_pending" : b.status, upsale: !!named,
      commissionable: o?.basis ?? 0, orderTotal: 0, personal: o?.personal ?? 0, kpi: o?.kpi ?? 0, kpiQty: o?.kpiQty ?? 0,
      pay: round2((o?.personal ?? 0) + (o?.kpi ?? 0)), marginPct: null, sharePct: null, brand: null,
      ...(b.commissionOnly ? { commissionOnly: true as const } : {}),
      ...(b.noComm ? { noCommission: true as const } : {}),
      ...(b.commRatio !== undefined ? { commRatio: b.commRatio } : {}),
      ...(b.paidOut ? partOf("own", b.id, b.paidOut.from) : {}),
    };
  });
  const overrides: IncomeOverride[] = lines.filter(l => l.component === "override").map(l => {
    const f = l.source_order_id ? facts.get(l.source_order_id) : undefined;
    return {
      orderId: l.source_order_id ?? "", no: f?.no ?? "—", seller: f?.seller ?? (l.source_staff_id ? facts.get(`staff:${l.source_staff_id}`)?.seller ?? "Your team" : "Your team"),
      brand: f?.brand ?? null, orderTotal: f?.orderTotal ?? null, basis: l.basis_amount, rate: l.rate ?? 0, amount: l.amount,
      // Only the rest of an earlier month's order has a line of its own; the month's are one line a person.
      ...(l.source_order_id ? partOf("override", l.source_order_id, 0) : {}),
    };
  });
  const s = close.summary;
  return {
    ...extra,
    state: "closed",
    asOf: close.closedAt,
    closedAt: close.closedAt,
    rankLabel: s.rankLabel,
    rate: s.productRate,
    personal: st?.product_commission ?? s.personal,
    kpi: st?.kpi_commission ?? 0,
    kpiQty: st?.kpi_qty ?? 0,
    incentive: st?.margin_incentive ?? 0,
    override: s.overriding,
    group: s.groupIncentive,
    director: s.directorPay,
    commission: s.total,
    countedSales: st?.product_revenue ?? s.commissionable,
    bandKey: st?.margin_band_key ?? null,
    // A close keeps each brand's revenue and cost: a cost and no revenue is a brand given away, never sold.
    brands: (st?.brand_margins ?? []).map(b => ({ code: b.brand_code, marginPct: b.margin_pct,
      ...(b.margin_pct === null && b.revenue <= 0 && b.cost > 0 ? { noSales: true as const } : {}), ...(b.no_tiers ? { noTiers: true as const } : {}) })),
    bills,
    overrides,
    notice: null,
    pay: null,
  };
}

/**
 * One member's month in the shape Today's hero reads (the snapshot's), for a
 * Principal viewing them: their own figure from the engine — the Principal's
 * snapshot only carries the department's, which is nobody's income.
 */
export function snapshotIncome(m: IncomeMonth, schemeId: string): SnapshotIncome {
  return {
    schemeId, period: m.period,
    status: m.state === "closed" || m.payrollStatus === "paid" ? "locked" : m.state === "manual" ? "applied" : "computed",
    personal: m.personal, override: m.override, kpi: m.kpi, incentive: m.incentive, group: m.group,
    total: m.commission, sales: m.countedSales, groupSales: 0,
    deferred: sum(m.bills.filter(b => b.status === "deposit_pending").map(b => b.commissionable)),
    rank: m.rankLabel ?? "", rate: m.rate, kpis: [], brands: [],
  };
}

/** The member's pay lines (Special claim / Allowance / Incentive add; Deduction takes off). */
export function payLinesTotal(lines: readonly IncomePayLine[]): number {
  return sum(lines.map(l => (l.kind === "deduction" ? -Math.abs(l.amount) : l.amount)));
}

/**
 * Today for a Principal viewing nobody (2026-10-06): the sub-department's
 * month as Comm Cal works it out now — everybody's commission, before
 * salaries. Nobody's income, and named so.
 */
export interface DepartmentIncome {
  period: string;
  /** `none`: nothing imported for the month yet. */
  state: "live" | "none";
  commission: number;
  countedSales: number;
}

