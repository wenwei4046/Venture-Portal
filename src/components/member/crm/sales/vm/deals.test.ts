import { describe, expect, it } from "vitest";
import { allClosedDeals, closedDeals, dealsByMonth, dealsIn, dealsN, dealsView, ordersIn, tookOf } from "./deals";
import type { CrmData } from "@/lib/member/crm-data";
import { ordersFrom } from "@/lib/member/crm-orders";
import { BRAND_WHATSAPP } from "@/lib/member/crm-source";

// The owner, 2026-11-20: "在 crm profile 里面设计一个是可以让业务看到自己过往的成交记录"; since 2026-12-26 each is a sales order of The
// Conts ERP: "那边的 figure 就会显示从 The Conts ERP 那边拉过来的 total figure".
const C = (id: string, status: string, assignedTo: string, wonAmount: number | null, accountId: string = BRAND_WHATSAPP.dc) => ({ id, accountId, name: id.toUpperCase(), status, assignedTo, wonAmount, createdAt: "2026-11-01T02:00:00Z", ad: `Ad ${id}`, details: { size: "" } });
const order = (doc: string, date: string, total: number, contact: string | null, holders: [string, number][], over = {}) => ({ doc, brand: "conts", date, customer: `ERP ${doc}`, project: "", total, paid: 0,
  seller: holders[0][0], sellerName: holders[0][0], holders: holders.map(([id, part]) => ({ id, name: id === "gone" ? "SOMEBODY LEFT" : id, part })), contact, ...over });
const data = {
  customers: [C("a", "won", "me", 12000), C("b", "won", "me", null), C("c", "won", "other", 5000), C("d", "follow_up", "me", null), C("e", "won", "other", null)],
  visits: [
    { id: "v1", customerId: "a", start: "2026-11-18T06:00:00Z", outcome: "won", wonFiles: { quote: { path: "a/q.pdf", name: "Q" }, slip: { path: "a/s.jpg", name: "S" } } },
    { id: "v2", customerId: "b", start: "2026-09-02T06:00:00Z", outcome: "won", wonFiles: { quote: { path: "b/q.pdf", name: "Q" } } },
  ],
  events: [
    { id: 1, kind: "status", customerId: "b", actor: "me", owner: "me", data: { to: "won" }, at: "2026-09-03T02:00:00Z" },
    // e was won while it was mine, then moved on: it waits for its order on my list.
    { id: 2, kind: "won", customerId: "e", actor: "me", owner: "me", data: { amount: null }, at: "2026-10-10T02:00:00Z" },
  ],
  orders: ordersFrom([
    order("SO-3", "2026-11-19", 12000, "a", [["me", 1]]), order("SO-2", "2026-11-19", 5000, "c", [["other", 1]]), order("SO-1", "2026-10-02", 8000.5, null, [["me", 0.5], ["gone", 0.5]]),
    order("SO-0", "2026-11-20", 99999, null, [["me", 1]], { stopped: "Cancelled in the ERP" }),
  ]),
} as unknown as CrmData;
const names = (id: string | null | undefined) => (id === "me" ? "Jia Hui" : id === "other" ? "Kelvin" : "—");
const now = new Date("2026-11-20T04:00:00Z");
const base = { per: "all" as const, setPer: () => {}, now, roomName: () => "KL", fileUrl: async () => null, openChat: (id: string) => () => id, back: () => {} };

describe("the closed deals", () => {
  it("are the ERP's orders, newest first, by the CRM's name once linked; a cancelled one is none", () => {
    const d = allClosedDeals(data);
    expect(d.filter(x => x.doc).map(x => [x.doc, x.name, x.amount, x.customerId])).toEqual([["SO-3", "A", 12000, "a"], ["SO-2", "C", 5000, "c"], ["SO-1", "ERP SO-1", 8000.5, null]]);
    expect(ordersIn(d)).toBe(3);
  });
  it("IR's Won with no sales order stands in its month, no amount until one is linked, whatever was typed (the user, 2026-12-28: \"他们有mark won 可以出现在这里，只是amount 是link with erp so\")", () => {
    const ir = { ...data, customers: [...data.customers, C("f", "won", "me", null, BRAND_WHATSAPP.conts)], events: [...data.events, { id: 3, kind: "won", customerId: "f", actor: "me", owner: "me", data: { amount: 22300 }, at: "2026-11-18T02:00:00Z" }] } as unknown as CrmData;
    const f = allClosedDeals(ir).filter(d => d.name === "F");
    expect(f.map(d => [d.doc, d.noSo, d.amount, d.at])).toEqual([[null, true, null, "2026-11-18T02:00:00Z"]]);
    expect([ordersIn(allClosedDeals(ir)), dealsN(allClosedDeals(ir))]).toEqual([3, 4]);
    const v = dealsView({ ...base, deals: closedDeals(ir, "me") });
    // One more deal, the same total and the same average of the orders.
    expect([v.total, v.count, v.avg]).toEqual(["RM 16,000.25", "3", "RM 8,000"]);
    expect(v.months.map(m => [m.label, m.n, m.total])).toEqual([["November 2026", 2, "RM 12,000"], ["October 2026", 1, "RM 4,000.25"], ["Won, no sales order yet", 2, ""]]);
    expect(v.months[0].rows[1]).toMatchObject({ name: "F", noSo: "No SO yet", amount: "—", when: "Won 18 Nov" });
    expect(dealsView({ ...base, deals: f }).months.map(m => m.total)).toEqual(["—"]);
    const linked = { ...ir, orders: [...ir.orders!, ...ordersFrom([order("SO-15", "2026-11-17", 22000, "f", [["me", 1]])])] } as CrmData;
    expect(closedDeals(linked, "me").filter(d => d.name === "F").map(d => [d.doc, d.amount])).toEqual([["SO-15", 22000]]);
  });
  it("and, with no amount, Dream Crafter's Won customers no order is linked to — nobody twice", () => {
    expect(allClosedDeals(data).filter(x => !x.doc).map(x => [x.name, x.amount, x.at])).toEqual([["E", null, "2026-10-10T02:00:00Z"], ["B", null, "2026-09-03T02:00:00Z"]]);
  });
  it("mine: what I sold, my part of a shared one, and who I held when they were won", () => {
    const d = closedDeals(data, "me");
    expect(d.map(x => [x.key, x.amount])).toEqual([["SO-3", 12000], ["e", null], ["SO-1", 4000.25], ["b", null]]);
    expect(d[0].visit?.wonFiles?.quote.name).toBe("Q");
    // c's order is a colleague's sale, and a copy kept before the orders came has none.
    expect(closedDeals(data, "other").map(x => x.key)).toEqual(["SO-2"]);
    expect(allClosedDeals({ ...data, orders: undefined }).filter(x => x.doc)).toEqual([]);
  });
  it("keeps a period and groups by month with the orders' totals", () => {
    const d = closedDeals(data, "me");
    expect(dealsIn(d, "month", now).map(x => x.key)).toEqual(["SO-3"]);
    expect(dealsIn(d, "3m", now).map(x => x.key)).toEqual(["SO-3", "e", "SO-1", "b"]);
    const m = dealsByMonth(d);
    expect(m.map(g => [g.key, g.deals.length, g.total])).toEqual([["2026-11", 1, 12000], ["2026-10", 1, 4000.25]]);
    expect(m[0].label).toBe("November 2026");
  });
});

describe("the page", () => {
  it("totals the orders alone; the Won with none stand under the months, in no total", () => {
    const v = dealsView({ ...base, deals: closedDeals(data, "me") });
    expect([v.total, v.count, v.avg]).toEqual(["RM 16,000.25", "2", "RM 8,000"]);
    expect(v.months.map(m => [m.label, m.n, m.noun, m.total])).toEqual([["November 2026", 1, "deal", "RM 12,000"], ["October 2026", 1, "deal", "RM 4,000.25"], ["Won, no sales order yet", 2, "customers", ""]]);
    expect(v.months[2].rows.map(r => [r.name, r.amount, r.when])).toEqual([["E", "—", "Won 10 Oct"], ["B", "—", "Won 3 Sep"]]);
    expect(v.people).toBeUndefined();
  });
  it("says the number, what is not linked, a shared part; a bank slip from before still opens", () => {
    const [nov, oct] = dealsView({ ...base, deals: closedDeals(data, "me") }).months;
    expect(nov.rows[0]).toMatchObject({ when: "19 Nov", doc: "SO-3", note: "", took: "18 days", ad: "Ad a" });
    expect(nov.rows[0].files.map(f => f.label)).toEqual(["Quotation", "Bank slip"]);
    expect(nov.rows[0].open).not.toBeNull();
    expect(oct.rows[0]).toMatchObject({ when: "2 Oct", doc: "SO-1", note: "No chat linked · 50% share", took: "", ad: "", files: [], open: null });
  });
  it("on the Team side says who sold each, and narrows to one of them — their part (the owner, 2026-11-20: \"principal 也能看到\")", () => {
    const team = { ...base, deals: allClosedDeals(data), nameOf: names, setWho: () => {} };
    const v = dealsView({ ...team, who: null });
    expect(v.people?.map(p => p.label)).toEqual(["Everyone", "Jia Hui", "Kelvin", "SOMEBODY LEFT"]);
    expect([v.total, v.count]).toEqual(["RM 25,000.50", "3"]);
    expect(v.months[1].rows[0]).toMatchObject({ by: "Jia Hui + SOMEBODY LEFT", when: "2 Oct · Jia Hui + SOMEBODY LEFT", amount: "RM 8,000.50", note: "No chat linked" });
    expect(dealsView({ ...team, who: "other" })).toMatchObject({ total: "RM 5,000", count: "1" });
    expect(dealsView({ ...team, who: "me" })).toMatchObject({ total: "RM 16,000.25", count: "2" });
  });
  it("empty, says where they come from", () => {
    expect(dealsView({ ...base, deals: [] })).toMatchObject({ months: [], count: "0", avg: "—", empty: "No closed deals yet. The Conts ERP’s sales orders show here." });
  });
});

describe("Closed deals' periods and how long a deal took (the owner, 2026-11-23)", () => {
  it("reads Today, This week and a Custom range of days", () => {
    const ds = [{ at: "2026-11-23T03:00:00Z" }, { at: "2026-11-18T03:00:00Z" }, { at: "2026-11-10T03:00:00Z" }, { at: "2026-10-30T03:00:00Z" }];
    const mon = new Date(2026, 10, 23, 15); // Mon 23 Nov
    expect(dealsIn(ds, "today", mon).length).toBe(1);
    expect(dealsIn(ds, "week", mon).length).toBe(1);
    expect(dealsIn(ds, "custom", mon, { a: new Date(2026, 10, 10).getTime(), b: new Date(2026, 10, 18).getTime() }).map(d => d.at)).toEqual(["2026-11-18T03:00:00Z", "2026-11-10T03:00:00Z"]);
  });
  it("counts the days from first contact to won", () => {
    expect(tookOf("2026-11-01T02:00:00Z", "2026-11-18T06:00:00Z")).toBe("17 days");
    expect(tookOf("2026-11-18T01:00:00Z", "2026-11-18T09:00:00Z")).toBe("Same day");
    expect(tookOf(undefined, "2026-11-18T09:00:00Z")).toBe("");
  });
});
