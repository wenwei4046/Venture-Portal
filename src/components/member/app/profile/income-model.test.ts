import { describe, expect, it } from "vitest";
import type { IncomeBill, IncomeMonth, MemberIncome } from "@/lib/member/income";
import type { MemberBookOrder, MemberOrderBook } from "@/lib/member/order-book";
import { memberPay, salaryFromSchedule } from "@/lib/member/income-pay";
import { commRatioNote, incomeOrdersVM, incomeVM, NO_COMMISSION, NO_COMMISSION_NOTE, OLD_BILL_NOTE } from "./income-model";

const bill = (over: Partial<IncomeBill> = {}): IncomeBill => ({
  orderId: "o1", no: "SO-1", status: "eligible", upsale: false, commissionable: 10000, orderTotal: 10500, personal: 500,
  kpi: 0, kpiQty: 0, pay: 500, marginPct: 41, sharePct: null, brand: "AKEMI", ...over,
});
const month = (over: Partial<IncomeMonth> = {}): IncomeMonth => ({
  period: "2026-09", state: "live", asOf: "2026-10-05T02:00:00Z", closedAt: null, payrollStatus: null, paidOn: null,
  rankLabel: "Rank F", rate: 0.05, basic: 0, personal: 7974.2, kpi: 0, kpiQty: 0, incentive: 0, override: 0, group: 0,
  director: 0, commission: 7974.2, countedSales: 159484, bandKey: null, brands: [], bills: [bill(), bill({ orderId: "o2", no: "SO-2", status: "deposit_pending", personal: 0, pay: 0 })],
  overrides: [], payLines: [], switches: { kpi: false, incentive: false, override: true, group: false }, notice: null,
  pay: null, ...over,
});
const data = (m: IncomeMonth): MemberIncome => ({ month: m, past: [], cutover: "2026-09" });

describe("incomeVM", () => {
  it("is the engine's month: commission only, the bills held for a deposit named", () => {
    const vm = incomeVM(data(month()), false);
    expect(vm).toMatchObject({ heroLabel: "Estimated income · not settled", amount: "RM 7,974.20", total: "RM 7,974.20" });
    expect(vm.rows.map(r => [r.label, r.sub, r.amt])).toEqual([
      ["Fixed salary", "Commission only", "RM 0.00"],
      ["Personal sales commission", "RM 159,484 counted sales · 1 order held", "RM 7,974.20"],
    ]);
    expect(vm.held?.strong).toBe("1 order is waiting for a deposit.");
  });

  it("shows the override row for somebody with a team, even at RM 0", () => {
    expect(incomeVM(data(month()), false, true).rows.map(r => r.label)).toContain("Team override");
  });

  it("works out a month paid from the claim form the portal's way, and says so", () => {
    const vm = incomeVM(data(month({ period: "2026-08", state: "manual", basic: null, commission: 2000, personal: 2000,
      bills: [bill({ pay: 500 })] })), false);
    expect(vm.heroLabel).toBe("Claim form month · portal's working");
    expect(vm.heroNote).toContain("August was paid from the claim form");
    expect(vm.rows.map(r => [r.label, r.amt])).toEqual([
      ["Fixed salary", "—"], ["Personal sales commission", "RM 2,000.00"],
    ]);
    expect(vm.amount).toBe("RM 2,000.00");
  });

  it("hides every amount when the member asked to", () => {
    const vm = incomeVM(data(month()), true);
    expect(vm.amount).toBe("RM ••••••");
    expect(vm.rows.every(r => r.amt.startsWith("RM ••••"))).toBe(true);
  });

  // 2026-10-30: a brand given away and never sold that month — its cost known, no margin, and no cost pending.
  describe("the margin incentive and a brand given away", () => {
    const on = { kpi: false, incentive: true, override: true, group: false };
    const sub = (m: IncomeMonth) => incomeVM(data(m), false).rows.find(r => r.label === "Margin incentive")?.sub;
    it("names it as what stops the tier, never as a bill without cost", () => {
      const m = month({ switches: on, brands: [{ code: "ZANOTTI", marginPct: 0.4 }, { code: "AKEMI", marginPct: null, noSales: true }] });
      expect(sub(m)).toBe("No tier · Akemi has no sales");
      expect(incomeVM(data({ ...m, bills: [bill()] }), false).held).toBeNull();
    });
    it("still holds the incentive for a brand waiting on a cost", () => {
      const m = month({ switches: on, bills: [bill()], brands: [{ code: "ZANOTTI", marginPct: 0.4 }, { code: "AKEMI", marginPct: null }] });
      expect(sub(m)).toBe("Held · Akemi has a bill without cost");
      expect(incomeVM(data(m), false).held?.strong).toBe("Akemi has a bill without cost.");
    });
    // 2026-11-12: a month of 2990s bills — sold, in no margin — read "No sales yet" under the incentive.
    it("says Own scheme of a month whose bills are a brand's on its own scheme, and No sales yet of one with none", () => {
      expect(sub(month({ switches: on, brands: [], bills: [bill({ brand: "2990S", marginPct: null, ownScheme: true })] }))).toBe("Own scheme");
      expect(sub(month({ switches: on, brands: [], bills: [] }))).toBe("No sales yet");
      // Zanotti has no tier (2027-01-01): it neither holds the others nor is named in what they reached.
      const zanotti = { code: "ZANOTTI", marginPct: null, noTiers: true as const };
      expect(sub(month({ switches: on, incentive: 1000, bandKey: "incentive_tier_1", brands: [zanotti, { code: "AKEMI", marginPct: 0.38 }] }))).toBe("Akemi at Tier 1");
      expect(sub(month({ switches: on, bills: [bill()], brands: [zanotti] }))).toBe("No incentive for Zanotti");
      expect(sub(month({ switches: on, brands: [{ code: "AKEMI", marginPct: 0.3 }], bills: [bill(), bill({ orderId: "o3", brand: "2990S", ownScheme: true })] }))).toBe("No incentive tier reached yet");
    });
  });
});

// 2026-10-20 — the user, of Today's "Fixed salary RM 7,000.00 + commission RM 9,746.00" (RM 16,746): "the basic
// is deduct from the commission … you can get it from hr code base", and every EPF / SOCSO / PCB HR changed
// counts. CHEA HUAN's October before its payroll row: the schedules on the record's RM 7,000.
describe("incomeVM — the fixed salary is paid out of the commission, as payroll pays it", () => {
  const salary = salaryFromSchedule(7000, { daysWorked: 31, daysInMonth: 31 },
    { epfEr: 840, epfEe: 770, socsoEr: 104.15, socsoEe: 29.75, eisEr: 11.9, eisEe: 11.9, pcb: 333.85 });
  const october = month({
    period: "2026-10", basic: 7000, personal: 9746, commission: 9746, countedSales: 107400, bills: [bill()],
    pay: memberPay({ commission: 9746, elsewhere: 0, payLines: [], salary, taxMode: "pcb", withholdingRate: 0.02 }),
  });

  it("is never the fixed salary on top: the commission less every EPF / SOCSO / EIS and the PCB", () => {
    const vm = incomeVM({ ...data(october), past: [
      { period: "2026-09", status: "submitted", basic: 7000, commission: 16850.9, gross: 15902.45, net: 14101.15, paidOn: null },
    ] }, false);
    expect(vm.rows.map(r => [r.label, r.amt])).toEqual([
      ["Personal sales commission", "RM 9,746.00"],
      ["Employer EPF · SOCSO · EIS", "−RM 956.05"],
      ["Your EPF · SOCSO · EIS", "−RM 811.65"],
      ["PCB", "−RM 333.85"],
    ]);
    expect(vm.rows.slice(1).every(r => r.neg)).toBe(true);
    expect(vm.amount).toBe("RM 7,644.45");
    expect(vm.total).toBe("RM 7,644.45");
    // The two salary payments it reaches the bank as.
    expect(vm.paidAs?.map(r => [r.label, r.sub, r.amt])).toEqual([
      ["Net basic", "Fixed salary RM 7,000.00 less deductions", "RM 5,854.50"],
      ["Balance commission", "What your commission leaves", "RM 1,789.95"],
    ]);
    // A month payroll has paid shows what reached the bank.
    expect(vm.past.map(p => p.amt)).toEqual(["RM 14,101.15"]);
  });

  it("says when the commission does not cover the fixed salary yet", () => {
    const short = month({ ...october, personal: 2000, commission: 2000,
      pay: memberPay({ commission: 2000, elsewhere: 0, payLines: [], salary, taxMode: "pcb", withholdingRate: 0.02 }) });
    const vm = incomeVM(data(short), false);
    expect(vm.amount).toBe("−RM 101.55");
    expect(vm.paidAs?.[1]).toMatchObject({ label: "Balance commission", amt: "−RM 5,956.05", neg: true });
  });

  // CHEA HUAN sits in Fair and IR: payroll pays both in one row and takes the salary out once.
  it("in another sub-department, carves the salary out of the whole month — never twice", () => {
    const ir = month({ ...october, personal: 0, commission: 0, countedSales: 0, bills: [],
      pay: memberPay({ commission: 0, elsewhere: 9746, elsewhereFrom: ["Fair"], payLines: [], salary, taxMode: "pcb", withholdingRate: 0.02 }) });
    const vm = incomeVM(data(ir), false);
    expect(vm.rows.slice(0, 2).map(r => [r.label, r.sub, r.amt])).toEqual([
      ["Personal sales commission", "RM 0 counted sales", "RM 0.00"],
      ["Fair commission", "In the same payroll", "RM 9,746.00"],
    ]);
    expect(vm.total).toBe("RM 7,644.45");
  });

  it("a sub-department with no bills yet still shows where the pay comes from", () => {
    const none = month({ ...october, state: "none", personal: 0, commission: 0, countedSales: 0, bills: [], notice: "No bills have arrived for this month yet.",
      pay: memberPay({ commission: 0, elsewhere: 9746, elsewhereFrom: ["Fair"], payLines: [], salary, taxMode: "pcb", withholdingRate: 0.02 }) });
    const vm = incomeVM(data(none), false);
    expect(vm.notice).toBeNull();
    expect(vm.heroNote).toBe("No bills have arrived for this month yet.");
    expect(vm.rows.map(r => r.label)).toContain("Fair commission");
    expect(vm.total).toBe("RM 7,644.45");
    // Without the pay it says so instead, as before.
    expect(incomeVM(data({ ...none, pay: null }), false).notice).toBe("No bills have arrived for this month yet.");
  });

  it("no fixed salary: nothing to split, nothing taken off", () => {
    const none = salaryFromSchedule(0, { daysWorked: 31, daysInMonth: 31 }, { epfEr: 0, epfEe: 0, socsoEr: 0, socsoEe: 0, eisEr: 0, eisEe: 0, pcb: 0 });
    const vm = incomeVM(data(month({ pay: memberPay({ commission: 7974.2, elsewhere: 0, payLines: [], salary: none, taxMode: "pcb", withholdingRate: 0.02 }) })), false);
    expect(vm.rows.map(r => r.label)).toEqual(["Personal sales commission"]);
    expect(vm.paidAs).toBeNull();
    expect(vm.total).toBe("RM 7,974.20");
  });
});

// 2026-11-07, the user: an old bill topped up "can view, then mention no count in sales target (arena)".
describe("an old bill topped up in My income", () => {
  const old = bill({ orderId: "old", no: "ZNT4813", commissionOnly: true, personal: 240, pay: 240, marginPct: null });
  const m = month({ bills: [bill(), old] });

  it("says the commission row has it, so its figures still add up", () => {
    expect(incomeVM(data(m), false).rows.find(r => r.label === "Personal sales commission")?.sub)
      .toBe("RM 159,484 counted sales · 1 old bill");
  });

  it("lists it among the member's orders, paid, and not counted in their sales, target or the Arena", () => {
    const vm = incomeOrdersVM(data(m), null, [], false);
    const row = vm.mine.rows.find(r => r.no === "ZNT4813")!;
    expect(row).toMatchObject({ pay: "RM 240.00", sub: "Not in sales", held: false });
    expect(vm.sheets[row.id]).toMatchObject({ tag: "Commission only", tone: "neutral", note: expect.stringContaining(OLD_BILL_NOTE) });
    expect(OLD_BILL_NOTE).toMatch(/not counted in your sales, your target or the Arena/);
  });

  it("says its margin beside it, read on its brand's ladder, as it cuts its commission like any bill's", () => {
    const bands = [
      { brand: "AKEMI", key: "Below margin Tier 1", kind: "penalty" as const, threshold: 27, multiplier: 0.5, amount: 0 },
      { brand: "AKEMI", key: "Standard margin", kind: "reference" as const, threshold: 33, multiplier: 1, amount: 0 },
    ];
    const vm = incomeOrdersVM(data(month({ bills: [bill({ orderId: "old", no: "ZNT4813", commissionOnly: true, marginPct: 26, personal: 250, pay: 250 })] })), null, bands, false);
    const sheet = vm.sheets[vm.mine.rows[0].id];
    expect(sheet.tag).toBe("Commission only · 26.0% margin");
    expect(sheet.tone).toBe("bad");
  });

  it("names no week of the month: it was sold at a fair months before", () => {
    const sold: MemberBookOrder = {
      id: "old", number: "ZNT4813", ref: null, customer: "Mdm Lee", date: "2026-03-10", sourceMonth: "2026-09", recognitionMonth: "2026-09",
      brand: "AKEMI", booth: "AKEMI", venue: "SUNWAY", fairStart: "2026-03-13", fairEnd: "2026-03-15", organiser: null, week: "2026-03-13",
      revenue: 6000, margin: 10, kpiQty: 0, cleared: true, carried: false, manual: false, total: 6000, paid: 4000, depositNeeded: 1800,
      lines: [], own: true, share: null, commissionOnly: true, soldBy: "JUNIE TAN",
    };
    const book: MemberOrderBook = { from: "2026-09", through: "2026-09", asOf: "2026-10-05T02:00:00Z", paysFrom: "2026-09", closedMonths: [], brandWeeks: {}, orders: [sold] };
    const vm = incomeOrdersVM(data(m), book, [], false);
    const row = vm.mine.rows.find(r => r.no === "ZNT4813")!;
    expect(row.meta).toBe("Mdm Lee · Akemi");
    expect(vm.sheets[row.id].meta).toBe("Mdm Lee · SUNWAY");
  });
});

// 2027-01-02 — a bill of a fair of more than seven days is in the week it was sold in, and 28–31 December is December's.
describe("which week a bill is in, in My income", () => {
  const sold = (sourceMonth: string, week: string): MemberBookOrder => ({
    id: "w", number: "2990-SO-2612-090", ref: null, customer: "Mr Tan", date: `${sourceMonth}-01`, sourceMonth, recognitionMonth: sourceMonth,
    brand: "2990S", booth: "2990S", venue: "PENANG", fairStart: "2026-10-29", fairEnd: "2026-12-31", organiser: null, week,
    revenue: 2990, margin: null, kpiQty: 0, cleared: true, carried: false, manual: false, total: 2990, paid: 2990, depositNeeded: 897, lines: [], own: true, share: null,
  });
  const meta = (order: MemberBookOrder) => {
    const book: MemberOrderBook = { from: "2026-12", through: "2026-12", asOf: "2027-01-02T02:00:00Z", paysFrom: "2026-09", closedMonths: [], brandWeeks: {}, orders: [order] };
    return incomeOrdersVM(data(month({ bills: [bill({ orderId: "w", no: order.number, brand: "2990S" })] })), book, [], false).mine.rows[0].meta;
  };
  it("names the days after the month's last weekend its next week, never the next month's first", () => {
    expect([meta(sold("2026-12", "2026-12-25")), meta(sold("2026-12", "2027-01-01")), meta(sold("2026-11", "2026-10-30"))].map(m => m.split(" · ")[1])).toEqual(["Week 4", "Week 5", "Week 5"]);
  });
});

// 2026-11-14 — HR's Don't count › No commission: "完全不出 commission，但他还是有算在 revenue，还有算在 margin 等等".
describe("a bill HR set to pay no commission, in My income", () => {
  const none = bill({ orderId: "nc", no: "HC-SO-2611-044", noCommission: true, personal: 0, pay: 0, marginPct: 11.8, brand: "ZANOTTI" });

  it("lists it at RM 0, saying why — and that it still counts in sales and margin", () => {
    const vm = incomeOrdersVM(data(month({ bills: [bill(), none] })), null, [], false);
    const row = vm.mine.rows.find(r => r.no === "HC-SO-2611-044")!;
    expect(row).toMatchObject({ pay: "RM 0.00", sub: NO_COMMISSION, held: false });
    expect(vm.sheets[row.id]).toMatchObject({ tag: `${NO_COMMISSION} · 11.8% margin`, tone: "neutral", comm: "RM 0.00", note: NO_COMMISSION_NOTE });
    expect(NO_COMMISSION_NOTE).toMatch(/still counts in your sales and your margin/);
  });

  it("says No commission alone while it has no margin yet", () => {
    const vm = incomeOrdersVM(data(month({ bills: [{ ...none, marginPct: null }] })), null, [], false);
    expect(vm.sheets[vm.mine.rows[0].id].tag).toBe(NO_COMMISSION);
  });
});

// 2026-11-27 — a Revenue Director's ratio on a bill (the bill's ⋯ › Adjust commission): it paid at that, and says so.
describe("a bill a Revenue Director set a ratio on, in My income", () => {
  it("says the ratio beside how its commission is shared", () => {
    const cut = bill({ orderId: "cr", no: "HC-SO-2611-006", commRatio: 0.75, personal: 450, pay: 450, marginPct: 26.5 });
    const vm = incomeOrdersVM(data(month({ bills: [cut] })), null, [], false);
    expect(vm.sheets[vm.mine.rows[0].id].note).toBe(`${commRatioNote(0.75)} Commission is shared across lines by line amount.`);
    expect(commRatioNote(0.75)).toBe("A Revenue Director set its commission to 75%.");
  });
});

// 2026-11-12 — 2990s follows its own commission scheme: paid the rank's rate for the brand, in no margin (the user:
// "唯一不同的是看不到 margin"). Its sheet says so — never *Cost pending*, in no tier's colour.
describe("Commission by order — a bill of a brand on its own scheme", () => {
  const own = bill({ orderId: "n1", no: "2990-SO-2611-017", brand: "2990S", marginPct: null, commissionable: 3990, orderTotal: 4240, personal: 159.6, pay: 159.6 });

  it("says Own scheme on a live month, from the engine's row", () => {
    const vm = incomeOrdersVM(data(month({ bills: [{ ...own, ownScheme: true }] })), null, [], false);
    expect(vm.sheets[vm.mine.rows[0].id]).toMatchObject({ tag: "Own scheme", tone: "neutral", comm: "RM 159.60" });
  });
  it("and on a closed month, from the order book", () => {
    const order: MemberBookOrder = {
      id: "n1", number: "2990-SO-2611-017", ref: null, customer: "Mr Tan", date: "2026-11-03", sourceMonth: "2026-11", recognitionMonth: "2026-11",
      brand: "2990S", booth: "2990S", venue: "PENANG WATERFRONT", fairStart: "2026-10-29", fairEnd: "2026-12-31", organiser: null, week: "2026-10-30",
      revenue: 3990, margin: null, noSales: false, ownScheme: true, kpiQty: 0, cleared: true, carried: false, manual: false, total: 4240, paid: 4240,
      depositNeeded: 1272, lines: [], own: true, share: null,
    };
    const book: MemberOrderBook = { from: "2026-11", through: "2026-11", asOf: "2026-11-12T02:00:00Z", paysFrom: "2026-09", closedMonths: [], brandWeeks: {}, orders: [order] };
    const vm = incomeOrdersVM(data(month({ bills: [own] })), book, [], false);
    expect(vm.sheets[vm.mine.rows[0].id]).toMatchObject({ tag: "Own scheme", tone: "neutral" });
  });
  it("a bill that only waits for a cost still says so", () => {
    // Where there is a ladder to wait for it on: IR and DC have none (2026-12-26).
    const ladder = [{ brand: "AKEMI", key: "standard", label: "Standard", kind: "reference", marginPct: 33, multiplier: null, incentive: null }] as unknown as Parameters<typeof incomeOrdersVM>[2];
    const vm = incomeOrdersVM(data(month({ bills: [bill({ marginPct: null })] })), null, ladder, false);
    expect(vm.sheets[vm.mine.rows[0].id]).toMatchObject({ tag: "Cost pending", tone: "warn" });
  });
});

// 2026-11-15 — SALLY's October: UPSALE HC13001 (RM 400 × 7% = RM 28) read RM 0 and *Cost pending* on My income.
describe("Commission by order — an upsell or a drop", () => {
  it("calls an upsell an upsell and a drop a drop — never Cost pending, which is a margin's word", () => {
    const vm = incomeOrdersVM(data(month({ bills: [
      bill({ orderId: "u1", no: "UPSALE HC13001", upsale: true, commissionable: 400, orderTotal: 0, personal: 28, pay: 28, marginPct: null, brand: null }),
      bill({ orderId: "u2", no: "DROP HC13002", upsale: true, commissionable: -200, orderTotal: 0, personal: -14, pay: -14, marginPct: null, brand: null }),
    ] })), null, [], false);
    expect(vm.sheets["m:u1"]).toMatchObject({ tag: "Upsell", tone: "good", comm: "RM 28.00", total: "RM 28.00" });
    expect(vm.sheets["m:u2"]).toMatchObject({ tag: "Drop sales", tone: "warn" });
  });
});

// 2026-12-26: IR's and DC's commission is paid out as the customer pays; the rest of an order is a later month's Balance.
describe("a commission paid out in tranches", () => {
  const part = bill({ no: "TC-1", brand: null, marginPct: null, commissionable: 11000, orderTotal: 11000, personal: 165, pay: 165, payout: { share: 0.5, whole: 330, paidBefore: 0, soldIn: "2027-01-01", nextAt: 1 } });
  const rest = bill({ orderId: "o0", no: "TC-0", brand: null, marginPct: null, commissionable: 11000, orderTotal: 11000, personal: 165, pay: 165, commissionOnly: true, payout: { share: 1, whole: 330, paidBefore: 165, from: 0.5, soldIn: "2026-12-01" } });
  const over = { orderId: "o0", no: "TC-0", seller: "HECTOR", brand: null, orderTotal: 11000, basis: 11000, rate: 0.01, amount: 55, payout: { share: 1, whole: 110, paidBefore: 55, from: 0.5, soldIn: "2026-12-01" } };
  const jan = month({ period: "2027-01", bills: [part, rest], overrides: [over], personal: 330, override: 55, countedSales: 11000 });

  it("counts a balance as one, never as an old bill, and never as a sale", () => {
    expect(incomeVM(data(jan), false).rows.find(r => r.label === "Personal sales commission")).toMatchObject({ sub: "RM 11,000 counted sales · 1 balance", amt: "RM 330.00" });
  });

  it("says on each order what its payment is of", () => {
    const vm = incomeOrdersVM(data(jan), null, [], false);
    expect(vm.mine.rows.map(r => [r.no, r.meta, r.pay, r.sub])).toEqual([["TC-0", "Dec 2026 order", "RM 165.00", "Balance"], ["TC-1", "No brand", "RM 165.00", "50% of RM 330.00"]]);
    expect(vm.sheets["m:o1"]).toMatchObject({ tag: "50% paid out", tone: "neutral", note: "This month pays 50% of RM 330.00. The next part comes when the customer has paid 100%." });
    expect(vm.sheets["m:o0"]).toMatchObject({ tag: "Balance", tone: "good", kpiPay: "—", note: "The rest of an order you sold in December: RM 330.00 less RM 165.00 paid. That month counted the sale, so this one does not." });
    expect(vm.override.rows[0].sub).toBe("Balance · Dec 2026 order");
    expect(vm.sheets["o:o0"].note).toBe("The rest of your override on an order of December: RM 110.00 less RM 55.00 paid.");
  });

  it("hides those amounts too, and says Taken back of one below nothing", () => {
    const vm = incomeOrdersVM(data({ ...jan, bills: [part, { ...rest, personal: -15, pay: -15 }] }), null, [], true);
    expect(JSON.stringify([vm.mine.rows, vm.sheets["m:o1"].note, vm.sheets["m:o0"].note, vm.sheets["o:o0"].note])).not.toMatch(/\d\d\.\d\d/);
    expect(vm.sheets["m:o0"]).toMatchObject({ tag: "Taken back", tone: "warn" });
  });

  // 2026-12-26: an order cancelled after its commission was given pays back what it paid ("need auto deduct").
  it("says an order was cancelled, and what of it comes back when", () => {
    const gone = { share: 0, whole: 0, paidBefore: 165, from: 0.5, soldIn: "2026-12-01" };
    const all = incomeOrdersVM(data({ ...jan, bills: [{ ...rest, personal: -165, pay: -165, payout: gone }], overrides: [{ ...over, amount: -55, payout: { ...gone, paidBefore: 55 } }] }), null, [], false);
    expect(all.mine.rows.map(r => [r.no, r.meta, r.sub])).toEqual([["TC-0", "Dec 2026 order", "Taken back"]]);
    expect(all.sheets["m:o0"]).toMatchObject({ tag: "Taken back", tone: "warn", note: "The order was cancelled. RM 165.00 was paid on it for December, and it is taken back." });
    expect(all.override.rows[0].sub).toBe("Taken back · Dec 2026 order");
    expect(all.sheets["o:o0"]).toMatchObject({ tag: "Taken back", tone: "warn", note: "The order was cancelled. RM 55.00 was paid on it for December, and it is taken back." });
    // As much as the month's commission covered.
    const some = incomeOrdersVM(data({ ...jan, bills: [{ ...rest, personal: -100, pay: -100, payout: gone }], overrides: [] }), null, [], false);
    expect(some.sheets["m:o0"].note).toBe("The order was cancelled. RM 165.00 was paid on it for December, and it is taken back: RM 100.00 this month, RM 65.00 later.");
  });

  // IR and DC keep no margin (the user, 2026-12-26: "暂时不需要开放 track margins"): no ladder, no cost to wait for.
  it("waits for no cost where no brand has a ladder", () => {
    const whole = bill({ brand: null, marginPct: null });
    expect(incomeOrdersVM(data(month({ bills: [whole] })), null, [], false).sheets["m:o1"]).toMatchObject({ tag: "Counted", tone: "neutral" });
    const band = { brand: "AKEMI", key: "standard", label: "Standard", kind: "reference", marginPct: 33, multiplier: null, incentive: null } as unknown as Parameters<typeof incomeOrdersVM>[2][number];
    expect(incomeOrdersVM(data(month({ bills: [whole] })), null, [band], false).sheets["m:o1"]).toMatchObject({ tag: "Cost pending", tone: "warn" });
  });
});
