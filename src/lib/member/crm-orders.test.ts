import { describe, expect, it } from "vitest";
import { ordersFrom, ordersOf, partOf, signedAt, soldIn } from "./crm-orders";

// The user, 2026-12-26: "那边的 Sales figure 改成从 The Conts ERP 那边拉过来" — crm_sales_orders' answer, and what of it is a sale.
const row = (doc: string, over: Record<string, unknown> = {}) => ({
  doc, brand: "dc", date: "2026-12-18", customer: "Mr Wong", project: "SKY", total: 85594, paid: "3000", firstIn: false, paidUp: false, stopped: null, seller: "lim", sellerName: "LIM YAU WEI",
  holders: [{ id: "lim", name: "LIM YAU WEI", part: 1 }], contact: "c1", ...over,
});
const inDecember = (at: string) => at.startsWith("2026-12");

describe("the ERP's orders, as the CRM reads them", () => {
  it("reads an order whole, and leaves out what is not one", () => {
    const [o, ...rest] = ordersFrom([row("TC-SO-2612-008"), row("", {}), row("X", { date: "soon" }), row("Y", { brand: "fair" }), null, "z"], n => n.toLowerCase());
    expect(rest).toEqual([]);
    expect(o).toEqual({ doc: "TC-SO-2612-008", brand: "dc", date: "2026-12-18", customer: "Mr Wong", project: "SKY", total: 85594, paid: 3000, firstIn: false, paidUp: false, stopped: null,
      seller: "lim", sellerName: "lim yau wei", holders: [{ id: "lim", name: "lim yau wei", part: 1 }], contact: "c1" });
    expect(ordersFrom(null)).toEqual([]);
    expect(ordersFrom({ ok: false })).toEqual([]);
  });
  it("reads which customers have the order's phone", () => {
    expect(ordersFrom([row("1", { contact: null, samePhone: ["c1", "", 5] }), row("2", { samePhone: [] }), row("3")]).map(o => o.samePhone)).toEqual([["c1"], undefined, undefined]);
  });
  it("dates it that day at the office, on any clock near it", () => {
    expect(signedAt({ date: "2026-12-18" })).toBe("2026-12-18T04:00:00.000Z");
  });
});

describe("what a period sold", () => {
  const shared = { holders: [{ id: "lim", name: "LIM", part: 0.5 }, { id: "ada", name: "ADA", part: 0.5 }] };
  const orders = ordersFrom([row("1", { total: 10000 }), row("2", { total: 3000.4, ...shared }), row("3", { total: 500, date: "2026-11-30" }), row("4", { total: 900, stopped: "Cancelled in the ERP" })]);
  it("adds the ERP's totals signed in it; a cancelled one is no sale", () => {
    expect(soldIn(orders, inDecember)).toEqual({ sales: 13000.4, orders: 2 });
    expect(soldIn(undefined, inDecember)).toEqual({ sales: 0, orders: 0 });
  });
  it("counts each person their part of a shared one, and the parts add up", () => {
    const lim = soldIn(orders, inDecember, new Set(["lim"])), ada = soldIn(orders, inDecember, new Set(["ada"]));
    expect(lim).toEqual({ sales: 11500.2, orders: 1.5 });
    expect(ada).toEqual({ sales: 1500.2, orders: 0.5 });
    expect(soldIn(orders, inDecember, new Set(["lim", "ada"]))).toEqual(soldIn(orders, inDecember));
  });
  it("a leader's: their people's orders, a shared one at their part — as the database hands them", () => {
    const line = ordersOf(orders, new Set(["ada"]));
    expect(line.map(o => [o.doc, partOf(o)])).toEqual([["2", 0.5]]);
    expect(soldIn(line, inDecember)).toEqual({ sales: 1500.2, orders: 0.5 });
    expect(ordersOf(undefined, new Set(["ada"]))).toEqual([]);
  });
});
