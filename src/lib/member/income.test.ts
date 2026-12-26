import { describe, expect, it } from "vitest";
import type { WorkbenchPerson } from "@/lib/commission/workbench";
import type { CloseSummary } from "@/lib/commission/closes";
import type { StatementDto } from "@/lib/commission/run-payload";
import { closedParts } from "@/lib/commission/payout-steps";
import { closedIncome, liveIncome, payLinesTotal, snapshotIncome, type OverrideFacts } from "./income";

const extra = {
  period: "2026-09", asOf: "2026-10-05T02:00:00Z", basic: 0, payLines: [], payrollStatus: null, paidOn: null,
  switches: { kpi: false, incentive: false, override: true, group: false },
};
const orderRow = (over: Record<string, unknown>) => ({
  originalOrderId: "o1", orderNo: "SO-1", staffId: "me", status: "eligible", upsale: false, commissionableValue: 10000, orderTotal: 10500,
  productCommission: 500, kpiBase: 0, kpiBonus: 0, kpiQty: 0, marginPct: 0.41, share: null, brands: ["AKEMI"], ...over,
});

describe("liveIncome — Comm Cal's live row for the member", () => {
  const person = {
    rankLabel: "Rank F", productRate: 0.05, overrideTotal: 120, monthlyGroupIncentive: 0, monthlyDirectorPay: 0, totalCommission: 920,
    statement: {
      productCommission: 800, kpiCommission: 0, kpiQty: 0, marginIncentive: 0, productRevenue: 16000, marginBandKey: null,
      marginByBrand: [{ brandCode: "AKEMI", marginPct: 0.41 }, { brandCode: null, marginPct: null }],
    },
    personalRows: [
      orderRow({}),
      orderRow({ originalOrderId: "o2", orderNo: "SO-2", status: "deposit_pending", productCommission: 0 }),
      orderRow({ originalOrderId: "o3", orderNo: "SO-3", status: "excluded" }),
      orderRow({ originalOrderId: "o4", orderNo: "SO-4", productCommission: 300, kpiBase: 5, kpiBonus: 5, kpiQty: 1,
        share: { parts: [{ staffId: "me", pct: 0.5 }, { staffId: "x", pct: 0.5 }] } }),
    ],
    overridingRows: [{ originalOrderId: "o9", orderNo: "SO-9", downlineName: "ANTHONY", brands: [], orderTotal: 6000, overrideBasis: 6000, overrideRate: 0.02, overrideAmount: 120 }],
  } as unknown as WorkbenchPerson;

  it("carries the engine's totals and every bill but the ones taken out", () => {
    const m = liveIncome(person, extra);
    expect(m).toMatchObject({ state: "live", closedAt: null, rankLabel: "Rank F", rate: 0.05, personal: 800, override: 120, commission: 920, countedSales: 16000 });
    expect(m.bills.map(b => [b.no, b.status])).toEqual([["SO-1", "eligible"], ["SO-2", "deposit_pending"], ["SO-4", "eligible"]]);
    expect(m.brands).toEqual([{ code: "AKEMI", marginPct: 0.41 }]);
  });

  // 2026-11-07: the engine's margin is a fraction (0.41); the app's ladders and labels read a percentage.
  it("carries a bill's margin as a percentage", () => {
    expect(liveIncome(person, extra).bills.map(b => b.marginPct)).toEqual([41, 41, 41]);
    const uncosted = { ...person, personalRows: [orderRow({ marginPct: null })] } as unknown as WorkbenchPerson;
    expect(liveIncome(uncosted, extra).bills[0].marginPct).toBeNull();
  });

  it("pays a bill its commission and KPI, and names the member's part of a shared one", () => {
    const shared = liveIncome(person, extra).bills.find(b => b.no === "SO-4")!;
    expect(shared).toMatchObject({ personal: 300, kpi: 10, kpiQty: 1, pay: 310, sharePct: 0.5, brand: "AKEMI" });
    expect(shared).not.toHaveProperty("openBill");
    expect(liveIncome(person, extra).bills[0].sharePct).toBeNull();
  });

  it("reads the override bill by bill", () => {
    expect(liveIncome(person, extra).overrides).toEqual([{ orderId: "o9", no: "SO-9", seller: "ANTHONY", brand: null, orderTotal: 6000, basis: 6000, rate: 0.02, amount: 120 }]);
  });

  it("is all zero for somebody the engine has no row for", () => {
    const m = liveIncome(null, extra);
    expect(m).toMatchObject({ state: "live", rate: 0, personal: 0, override: 0, commission: 0, bills: [], overrides: [], brands: [] });
  });
});

describe("closedIncome — the month as HR closed it", () => {
  const line = (over: Record<string, unknown>) => ({ component: "product_revenue", source_order_id: "o1", source_line_id: null, source_staff_id: null, basis_amount: 0, rate: null, qty: null, amount: 0, note: "", ...over });
  const close = {
    closedAt: "2026-10-10T08:00:00Z",
    summary: {
      rankLabel: "Rank F", productRate: 0.05, personal: 800, overriding: 140, groupIncentive: 0, directorPay: 0, total: 940, commissionable: 16000,
      bills: [{ id: "o1", no: "SO-1", status: "eligible", total: 500 }, { id: "o2", no: "SO-2", status: "eligible", total: 0 }, { id: "o3", no: "SO-3", status: "excluded", total: 0 }],
      overrides: [],
    } as unknown as CloseSummary,
    statement: {
      product_commission: 800, kpi_commission: 0, kpi_qty: 0, margin_incentive: 0, product_revenue: 16000, margin_band_key: null,
      brand_margins: [{ brand_code: "AKEMI", margin_pct: 0.41 }],
      lines: [
        line({ basis_amount: 6000, rate: 0.05, amount: 300 }),
        line({ basis_amount: 4000, rate: 0.05, amount: 200 }),
        line({ component: "override", source_order_id: "o9", source_staff_id: "s9", basis_amount: 6000, rate: 0.02, amount: 120 }),
        line({ component: "override", source_order_id: null, source_staff_id: "s8", basis_amount: 1000, rate: 0.02, amount: 20 }),
      ],
    } as unknown as StatementDto,
    deferred: [{ orderId: "o2" }],
  };
  const facts = new Map<string, OverrideFacts>([
    ["o9", { no: "SO-9", seller: "ANTHONY", brand: "AKEMI", orderTotal: 6000 }],
    ["staff:s8", { no: "", seller: "BEN", brand: null, orderTotal: null }],
  ]);
  const m = closedIncome(close, facts, extra);

  it("is the close's figures, fixed at the time of the close", () => {
    expect(m).toMatchObject({ state: "closed", asOf: "2026-10-10T08:00:00Z", closedAt: "2026-10-10T08:00:00Z", rankLabel: "Rank F",
      personal: 800, override: 140, commission: 940, countedSales: 16000 });
    expect(m.brands).toEqual([{ code: "AKEMI", marginPct: 0.41 }]);
  });

  it("adds a bill's lines together, keeps a deposit-held bill held and leaves out what was not counted", () => {
    expect(m.bills.map(b => [b.no, b.status, b.commissionable, b.personal, b.pay])).toEqual([
      ["SO-1", "eligible", 10000, 500, 500],
      ["SO-2", "deposit_pending", 0, 0, 0],
    ]);
  });

  // 2026-11-15 — SALLY's October close paid UPSALE HC13001 RM 28; My income read it RM 0.
  it("pays an upsell or a drop from its own line — the run keeps no bill on it, only its name", () => {
    const withUpsale = closedIncome({
      ...close,
      summary: { ...close.summary, bills: [...close.summary.bills, { id: "u1", no: "UPSALE HC13001", status: "eligible", total: 28 }, { id: "u2", no: "DROP HC13002", status: "eligible", total: -14 }] } as unknown as CloseSummary,
      statement: { ...close.statement, lines: [...close.statement.lines,
        line({ source_order_id: null, basis_amount: 400, rate: 0.07, amount: 28, note: "UPSALE HC13001 · 2026-10-18" }),
        line({ source_order_id: null, basis_amount: -200, rate: 0.07, amount: -14, note: "DROP HC13002 · 2026-10-20" }),
      ] } as unknown as StatementDto,
    }, facts, extra);
    expect(withUpsale.bills.filter(b => b.upsale).map(b => [b.no, b.commissionable, b.personal, b.pay])).toEqual([
      ["UPSALE HC13001", 400, 28, 28],
      ["DROP HC13002", -200, -14, -14],
    ]);
    expect(withUpsale.bills.find(b => b.no === "SO-1")?.upsale).toBe(false);
  });

  it("names the override's bill and seller, by the bill or else by the seller", () => {
    expect(m.overrides.map(o => [o.no, o.seller, o.amount])).toEqual([["SO-9", "ANTHONY", 120], ["—", "BEN", 20]]);
  });
});

describe("payLinesTotal", () => {
  it("adds earnings and takes a deduction off, whatever its sign", () => {
    expect(payLinesTotal([
      { kind: "allowance", description: "", amount: 100 },
      { kind: "deduction", description: "", amount: 30 },
      { kind: "deduction", description: "", amount: -20 },
      { kind: "special_claim", description: "", amount: 0.1 },
    ])).toBe(50.1);
  });
});

describe("snapshotIncome — one member's month for Today's hero", () => {
  it("is the member's own engine figure, settled once closed or paid", () => {
    const live = liveIncome({
      rankLabel: "Rank F", productRate: 0.05, overrideTotal: 0, monthlyGroupIncentive: 0, monthlyDirectorPay: 0, totalCommission: 7974.2,
      statement: { productCommission: 7974.2, kpiCommission: 0, kpiQty: 0, marginIncentive: 0, productRevenue: 159484, marginBandKey: null, marginByBrand: [] },
      personalRows: [orderRow({ originalOrderId: "o2", orderNo: "SO-2", status: "deposit_pending", commissionableValue: 5388, productCommission: 0 })],
      overridingRows: [],
    } as unknown as WorkbenchPerson, extra);
    expect(snapshotIncome(live, "s1")).toMatchObject({ schemeId: "s1", period: "2026-09", status: "computed", total: 7974.2, sales: 159484, deferred: 5388, rank: "Rank F", rate: 0.05 });
    expect(snapshotIncome({ ...live, state: "closed" }, "s1").status).toBe("locked");
    expect(snapshotIncome({ ...live, payrollStatus: "paid" }, "s1").status).toBe("locked");
  });
});

// 2026-11-07: an old bill topped up pays the member commission only — said on the bill, live and closed.
describe("an old bill topped up", () => {
  it("is marked commission only on the live month", () => {
    const person = {
      rankLabel: "Rank F", productRate: 0.05, overrideTotal: 0, monthlyGroupIncentive: 0, monthlyDirectorPay: 0, totalCommission: 740,
      statement: { productCommission: 740, kpiCommission: 0, kpiQty: 0, marginIncentive: 0, productRevenue: 10000, marginBandKey: null, marginByBrand: [] },
      personalRows: [orderRow({}), orderRow({ originalOrderId: "old", orderNo: "ZNT4813", productCommission: 240, commissionOnly: true })],
      overridingRows: [],
    } as unknown as WorkbenchPerson;
    const bills = liveIncome(person, extra).bills;
    expect(bills.find(b => b.no === "ZNT4813")).toMatchObject({ commissionOnly: true, personal: 240, pay: 240 });
    expect(bills.find(b => b.no === "SO-1")).not.toHaveProperty("commissionOnly");
  });

  it("is kept so by the close", () => {
    const m = closedIncome({
      closedAt: "2026-12-01T08:00:00Z",
      summary: { rankLabel: null, productRate: 0.05, personal: 240, overriding: 0, groupIncentive: 0, directorPay: 0, total: 240, commissionable: 0,
        bills: [{ id: "old", no: "ZNT4813", status: "eligible", total: 240, commissionOnly: true }], overrides: [] } as unknown as CloseSummary,
      statement: null,
      deferred: [],
    }, new Map(), extra);
    expect(m.bills).toEqual([expect.objectContaining({ no: "ZNT4813", commissionOnly: true })]);
  });
});

// 2026-12-26: IR's and DC's commission is paid out as the customer pays (Rules › Scheme rules › Payment tranches).
describe("a commission paid out in tranches", () => {
  const payout = { share: 0.5, whole: 330, paidBefore: 0, total: 11000, collected: 1650, next: { paid: 1, needed: 11000, short: 9350, pays: 0.5 }, basis: 11000, rate: 0.03, factor: 1 };
  it("says on the live month what the payment is a part of, and marks the rest of an earlier order", () => {
    const person = {
      statement: null, personalRows: [
        orderRow({ periodMonth: "2027-01-01", productCommission: 165, payout }),
        orderRow({ originalOrderId: "o0", orderNo: "SO-0", periodMonth: "2026-12-01", commissionOnly: true, productCommission: 165, payout: { ...payout, share: 1, from: 0.5, paidBefore: 165, next: null } }),
      ],
      overridingRows: [{ originalOrderId: "o0", orderNo: "SO-0", downlineName: "HECTOR", brands: [], orderTotal: 11000, overrideBasis: 11000, overrideRate: 0.01, overrideAmount: 55, periodMonth: "2026-12-01", payout: { ...payout, share: 1, from: 0.5, whole: 110, paidBefore: 55, next: null } }],
    } as unknown as WorkbenchPerson;
    const m = liveIncome(person, extra);
    expect(m.bills.map(b => b.payout)).toEqual([
      { share: 0.5, whole: 330, paidBefore: 0, soldIn: "2027-01-01", nextAt: 1 }, { share: 1, whole: 330, paidBefore: 165, from: 0.5, soldIn: "2026-12-01" },
    ]);
    expect(m.overrides[0].payout).toEqual({ share: 1, whole: 110, paidBefore: 55, from: 0.5, soldIn: "2026-12-01" });
  });

  it("reads the same back from a close", () => {
    const part = (over: Record<string, unknown>) => ({ order_id: "o0", order_no: "SO-0", order_date: "2026-12-10", sale_month: "2026-12-01", component: "own", seller_id: "me", total: 11000, basis: 11000, rate: 0.03, factor: 1, share: 1, amount: 165, paid_before: 165, ...over });
    const m = closedIncome({
      closedAt: "2027-01-10T08:00:00Z", deferred: [],
      summary: { rankLabel: "Rank C", productRate: 0.03, personal: 330, overriding: 55, groupIncentive: 0, directorPay: 0, total: 385, commissionable: 11000, bills: [
        { id: "o1", no: "SO-1", status: "eligible", total: 165, paidOut: { share: 0.5 } }, { id: "o0", no: "SO-0", status: "eligible", total: 165, commissionOnly: true, paidOut: { share: 1, from: 0.5 } },
      ] } as unknown as CloseSummary,
      statement: { product_commission: 330, lines: [
        { component: "product_revenue", source_order_id: "o1", source_staff_id: null, basis_amount: 11000, rate: 0.03, qty: null, amount: 165, note: "" },
        { component: "product_revenue", source_order_id: "o0", source_staff_id: null, basis_amount: 11000, rate: 0.03, qty: null, amount: 165, note: "" },
        { component: "override", source_order_id: "o0", source_staff_id: "h", basis_amount: 11000, rate: 0.01, qty: null, amount: 55, note: "" },
        { component: "override", source_order_id: null, source_staff_id: "h", basis_amount: 500, rate: 0.01, qty: null, amount: 5, note: "" },
      ] } as unknown as StatementDto,
      parts: closedParts([{ staff_id: "me", period_month: "2027-01-01", payout_parts: [part({ order_id: "o1", order_no: "SO-1", sale_month: "2027-01-01", share: 0.5, paid_before: 0 }), part({}), part({ component: "override", seller_id: "h", rate: 0.01, amount: 55, paid_before: 55 })] }]),
    }, new Map<string, OverrideFacts>([["o0", { no: "SO-0", seller: "HECTOR", brand: null, orderTotal: 11000 }], ["staff:h", { no: "", seller: "HECTOR", brand: null, orderTotal: null }]]), extra);
    expect(m.bills.map(b => b.payout)).toEqual([{ share: 0.5, whole: 330, paidBefore: 0, soldIn: "2027-01-01" }, { share: 1, whole: 330, paidBefore: 165, from: 0.5, soldIn: "2026-12-01" }]);
    expect(m.overrides.map(o => [o.no, o.amount, o.payout?.paidBefore])).toEqual([["SO-0", 55, 55], ["—", 5, undefined]]);
  });
});
