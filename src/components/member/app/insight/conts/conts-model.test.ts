import { describe, expect, it } from "vitest";
import { monthPeriod, periodOf } from "../period";
import { contsFigures, contsMain, contsSheet, contsTeam, money, standing } from "./conts-model";
import { KRIS, LIM, STAN, book, fourSteps, order } from "./conts-orders.fixture";

// IR's and DC's Insight (2026-12-26 — the user: "只需要 track：1. Sales order 2. Sales amount 3. Payment status … First payment
// 搞掂后，才能 pay commission · 第四个 payment 搞掂后，才可以 pay balance commission").
const DEC = monthPeriod("2026-12", "2026-12"), today = "2026-12-26";

describe("what IR and DC sold", () => {
  it("counts an order from the day it is signed, at its whole amount, whatever has been paid", () => {
    const f = contsFigures(book(), DEC, null);
    expect(f.sales).toBe(183_379.5);
    expect(f.received).toBe(45_930);
    expect(f.orders.map(o => o.doc)).toEqual(["TC-SO-2612-008", "TC-SO-2612-006", "TC-SO-2612-005"]);
  });

  it("reads which orders' commission may be paid: the 1st payment in, then the last", () => {
    const f = contsFigures(book(), DEC, null);
    expect(f.first.orders.map(o => o.doc)).toEqual(["TC-SO-2612-005"]);
    expect(f.last!.orders.map(o => o.doc)).toEqual(["TC-SO-2612-005"]);
    // An order the ERP has no terms for is left out of what its last payment is called.
    expect(f.last!.label).toBe("4th payment");
    expect(contsFigures(book([order({ doc: "A", total: 100 }), order({ doc: "B", total: 100, steps: fourSteps(100, 0).slice(0, 3) })]), DEC, null).last!.label).toBe("Last payment");
  });

  it("is one's own, a team's, or everybody's — a shared order by each one's part", () => {
    const shared = order({ doc: "S", total: 11_000, holders: [{ id: LIM, name: "LIM YAU WEI", part: 0.5 }, { id: STAN, name: "STANLEY", part: 0.5 }] });
    const b = book([shared]);
    expect(contsFigures(b, DEC, new Set([LIM])).sales).toBe(5_500);
    expect(contsFigures(b, DEC, new Set([LIM, STAN])).sales).toBe(11_000);
    expect(contsFigures(b, DEC, null).sales).toBe(11_000);
    expect(contsMain({ book: b, period: DEC, who: STAN, label: "My sales", today }).rows[0].part).toBe("Your 50% · RM 5,500");
  });

  it("leaves a cancelled or held order out of every figure, and lists it", () => {
    const b = book([order({ doc: "A", total: 100, stopped: "Cancelled in the ERP" }), order({ doc: "B", total: 200, stopped: "On hold in the ERP" })]);
    expect(contsFigures(b, DEC, null)).toMatchObject({ sales: 0, orders: [] });
    const vm = contsMain({ book: b, period: DEC, who: null, label: "DC sales", today });
    expect(vm.rows.map(r => [r.status, r.muted, r.chat])).toEqual([["On hold", true, null], ["Cancelled", true, null]]);
  });

  it("adds a quarter's months", () => {
    expect(contsFigures(book(), periodOf("quarterly", "2026-12", "2026-12"), null).sales).toBe(203_379.5);
  });
});

describe("Insight › Personal", () => {
  it("says the sales, what is in and to come, and the two payments that pay commission", () => {
    const vm = contsMain({ book: book(), period: DEC, who: null, label: "DC sales", today });
    expect(vm.sales).toMatchObject({ label: "DC sales", right: "3 sales orders", amount: "RM 183,379.50", sub: "RM 45,930 received · RM 137,449.50 to come" });
    expect(vm.first).toEqual({ label: "1st payment", value: "1 of 3", pays: "Commission", sub: "2 waiting", done: false });
    expect(vm.last).toEqual({ label: "4th payment", value: "1 of 3", pays: "Balance commission", sub: "2 waiting", done: false });
    expect(vm.updated).toBe("Updated 3:38 pm");
  });

  it("lists the reader's own, newest first, and what is still being paid from before", () => {
    const vm = contsMain({ book: book(), period: DEC, who: LIM, label: "My sales", today });
    expect(vm.rows.map(r => [r.customer, r.sub, r.amount, r.status])).toEqual([
      ["Wong", "TC-SO-2612-008 · 18 Dec", "RM 85,594", "1st payment part paid"],
      ["Janice O'Lim", "TC-SO-2612-006 · 12 Dec", "RM 55,855.50", "No payment terms"],
    ]);
    expect(vm.earlier.map(r => [r.customer, r.status])).toEqual([["Old Tan", "1 of 4 payments in"]]);
    // Everybody's says who sold it.
    expect(contsMain({ book: book(), period: DEC, who: null, label: "", today }).rows[2].sub).toBe("TC-SO-2612-005 · 11 Dec · STANLEY");
  });

  it("fills each payment by how much of it is in", () => {
    const [wong, , qi] = contsMain({ book: book(), period: DEC, who: null, label: "", today }).rows;
    expect(wong.bar.map(n => Math.round(n * 100))).toEqual([23, 0, 0, 0]);
    expect(qi.bar).toEqual([1, 1, 1, 1]);
  });

  it("says which chat an order came from — or that it has none, and whether the reader may link it", () => {
    const who = { name: "Wong", channel: "whatsapp" as const, ad: "Video ad · Skyline", since: "2026-12-03T02:00:00Z" };
    const rows = contsMain({ period: DEC, who: null, label: "", today, book: book([
      order({ doc: "5", total: 1, date: "2026-12-05", customer: "WONG", chat: { contact: "c", by: "LIM", at: "", who } }), order({ doc: "4", total: 1, date: "2026-12-04", customer: "Villa owner", chat: { contact: "c", by: "LIM", at: "", who } }), order({ doc: "3", total: 1, date: "2026-12-03", chat: { contact: "c", by: "LIM", at: "", who: null } }),
      order({ doc: "2", total: 1, date: "2026-12-02" }), order({ doc: "1", total: 1, date: "2026-12-01", canLink: false }),
    ]) }).rows;
    expect(rows.map(r => r.chat)).toEqual([{ text: "Video ad · Skyline", state: "linked" }, { text: "Wong · Video ad · Skyline", state: "linked" }, { text: "Linked", state: "linked" }, { text: "Link to chat", state: "link" }, { text: "No chat linked", state: "none" }]);
  });

  it("reads nothing as no sales orders, never as zero of zero", () => {
    const vm = contsMain({ book: book([]), period: DEC, who: LIM, label: "My sales", today });
    expect(vm.sales).toMatchObject({ right: "0 sales orders", amount: "RM 0", bar: 0, sub: "No sales orders yet" });
    expect(vm.first.value).toBe("—");
  });
});

describe("Insight › My team", () => {
  const people = [{ id: KRIS, name: "KRIS", title: "Revenue Director", mine: true }, { id: LIM, name: "LIM YAU WEI", title: "Team Leader" }];
  it("adds up the reader and everybody under them, the most sold first; a row opens but one's own", () => {
    const vm = contsTeam({ book: book(), period: DEC, people, label: "Team sales", canOpen: new Set([LIM, KRIS]) });
    expect(vm.sales.amount).toBe("RM 141,449.50");
    expect(vm.members).toEqual({ value: "2", sub: "You + 1 downline" });
    expect(vm.first).toEqual({ label: "1st payment", value: "0 of 2", sub: "2 orders waiting" });
    expect(vm.rows.map(r => [r.name, r.sales, r.meta, r.open])).toEqual([["LIM YAU WEI", "RM 141,449.50", "1st payment 0 of 2", true], ["KRIS (you)", "RM 0", "No orders", false]]);
  });
  it("adds whoever sold and is on no list of the sub-department's people, for the whole of it", () => {
    const vm = contsTeam({ book: book(), period: DEC, people: [{ id: LIM, name: "LIM YAU WEI", title: "Team Leader" }], whole: "DC", label: "DC sales" });
    expect(vm.rows.map(r => r.name)).toEqual(["LIM YAU WEI", "STANLEY"]);
    expect(vm.members).toEqual({ value: "2", sub: "Everybody in DC" });
    expect(vm.sales.amount).toBe("RM 183,379.50");
  });
});

describe("one sales order", () => {
  it("draws each payment, what is in and to come, and what it lets be paid", () => {
    const vm = contsSheet(order({ doc: "TC-SO-2612-008", total: 85_594, paid: 3_000 }), { who: LIM });
    expect([vm.total, vm.received, vm.toCome, vm.own, vm.noTerms]).toEqual(["RM 85,594", "RM 3,000", "RM 82,594", true, null]);
    expect(vm.where).toBe("Wong · Villa Satu");
    expect(vm.sold).toBe("LIM YAU WEI · 18 Dec 2026");
    expect(vm.steps.map(s => [s.name, s.pct, s.amount, s.state, s.pays, s.line])).toEqual([
      ["1st payment", "15%", "RM 12,839.10", "part", "Commission", "RM 3,000 in · RM 9,839.10 to come"],
      ["2nd payment", "35%", "RM 29,957.90", "due", null, null],
      ["3rd payment", "45%", "RM 38,517.30", "due", null, null],
      ["4th payment", "5%", "RM 4,279.70", "due", "Balance commission", null],
    ]);
  });
  it("tells money finance has not confirmed from money that is in", () => {
    const o = order({ doc: "A", total: 1000, steps: fourSteps(1000, 0, 150) });
    expect(standing(o)).toEqual({ text: "1st payment being confirmed", tone: "warn" });
    expect(contsSheet(o, { who: LIM }).steps[0]).toMatchObject({ state: "part", line: "RM 150 being confirmed" });
  });
  it("says so when the ERP has no payment terms for it", () => {
    expect(contsSheet(order({ doc: "A", total: 1000, paid: 100, steps: [] }), { who: LIM }).noTerms).toMatch(/no payment terms/);
  });
  it("names the customer it is linked to as the CRM does, and only says it is linked to somebody else's", () => {
    const at = "2026-12-20T03:00:00Z", who = { name: "Wong", channel: "messenger" as const, ad: "", since: "2026-12-03T02:00:00Z" };
    expect(contsSheet(order({ doc: "A", total: 1, chat: { contact: "c1", by: "LIM", at, who } }), { who: LIM }).chat).toEqual({ contact: "c1", name: "Wong", seen: true, sub: "Messenger · No ad · since 3 Dec" });
    expect(contsSheet(order({ doc: "A", total: 1, chat: { contact: "c1", by: "LIM", at, who: null } }), { who: LIM }).chat).toEqual({ contact: "c1", name: "A CRM customer", seen: false, sub: "Linked by LIM" });
  });
  it("writes sen only when there are any", () => {
    expect([money(11_000), money(55_855.5), money(0)]).toEqual(["RM 11,000", "RM 55,855.50", "RM 0"]);
  });
});

// 2026-12-26 — the user, of which payments let a commission out: "不用跟着 The Conts erp 一样比，就由我们这边来选".
describe("with payment tranches of our own", () => {
  const HALVES = [{ paid: 0.03, pays: 0.5 }, { paid: 1, pays: 0.5 }];
  const main = (tranches: typeof HALVES) => contsMain({ book: book(undefined, tranches), period: DEC, who: null, label: "DC sales", today });

  it("reads the two marks off them, on what finance confirmed", () => {
    const vm = main(HALVES);
    // 3% of RM 85,594 is RM 2,567.82: the RM 3,000 paid is past it. RM 1,000 of RM 55,855.50 is not.
    expect(vm.first).toEqual({ label: "3% paid", value: "2 of 3", pays: "50% of commission", sub: "1 waiting", done: false });
    expect(vm.last).toEqual({ label: "100% paid", value: "1 of 3", pays: "Balance commission", sub: "2 waiting", done: false });
    const unconfirmed = contsFigures(book([order({ doc: "A", total: 1000, paid: 1000, collected: 0 })], HALVES), DEC, null);
    expect([unconfirmed.first.orders, unconfirmed.last!.orders]).toEqual([[], []]);
  });

  it("has one mark when one tranche pays all of it", () => {
    const vm = main([{ paid: 0.5, pays: 1 }]);
    expect(vm.first).toMatchObject({ label: "50% paid", pays: "Commission", value: "1 of 3" });
    expect(vm.last).toBeNull();
  });

  it("needs no payment terms of the ERP's", () => {
    expect(standing(order({ doc: "A", total: 1000, paid: 20, steps: [] }), HALVES)).toEqual({ text: "2% paid", tone: "warn" });
    expect(standing(order({ doc: "A", total: 1000, paid: 40, steps: [] }), HALVES)).toEqual({ text: "4% paid", tone: "good" });
    expect(contsSheet(order({ doc: "A", total: 1000, paid: 40, steps: [] }), { who: LIM, tranches: HALVES }).noTerms).toBeNull();
  });

  it("lists on an order what its commission waits for, and marks none of the ERP's payments", () => {
    const vm = contsSheet(order({ doc: "A", total: 11_000, paid: 1_000 }), { who: LIM, tranches: HALVES });
    expect(vm.tranches).toEqual([
      { name: "3% paid", pct: "", amount: "RM 330", state: "in", line: null, pays: "50% of commission" },
      { name: "100% paid", pct: "", amount: "RM 11,000", state: "due", line: "RM 10,000 to come", pays: "50% of commission" },
    ]);
    expect(vm.steps.map(s => s.pays)).toEqual([null, null, null, null]);
    expect(contsSheet(order({ doc: "A", total: 11_000, stopped: "Cancelled in the ERP" }), { who: LIM, tranches: HALVES }).tranches).toEqual([]);
    expect(contsSheet(order({ doc: "A", total: 11_000 }), { who: LIM }).tranches).toEqual([]);
  });

  it("names the team's count by the first of them", () => {
    const vm = contsTeam({ book: book(undefined, HALVES), period: DEC, people: [{ id: LIM, name: "LIM YAU WEI", title: "RS", mine: true }], label: "My team", whole: undefined });
    expect(vm.first).toEqual({ label: "3% paid", value: "1 of 2", sub: "1 order waiting" });
    expect(vm.rows[0].meta).toBe("3% paid 1 of 2");
  });
});
