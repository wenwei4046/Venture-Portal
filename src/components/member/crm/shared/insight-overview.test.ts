import { describe, expect, it } from "vitest";
import { withoutHiddenAds, type CrmData } from "@/lib/member/crm-data";
import { allClosedDeals, closedDeals } from "../sales/vm/deals-figures";
import { overviewReport } from "../desk/vm/reports";
import { olderAmounts, ordersFrom, salesOf } from "@/lib/member/crm-orders";
import { BRAND_WHATSAPP } from "@/lib/member/crm-source";
import { avgReplyOf, change, metaKey, NOBODY, OUTSIDE, overviewFigures, overviewTiles, salesMonths, type OverviewIn } from "./insight-overview";

// Insight › Overview (the owner, 2026-11-17: "我想在 insight 加 Overview，主要是整合 ads performance + team performance").
const d = (day: number, h = 10, min = 0, m = 11) => new Date(2026, m - 1, day, h, min);
const iso = (day: number, h = 10, min = 0, m = 11) => d(day, h, min, m).toISOString();
const NOV = { a: d(1, 0).getTime(), b: d(17, 0).getTime() }, OCT = { a: d(1, 0, 0, 10).getTime(), b: d(31, 0, 0, 10).getTime() };
const NOW = d(17, 15);
const AD_C = "120200000000000001", AD_D = "120200000000000002";

type C = Record<string, unknown>;
const cust = (id: string, o: C): C => ({ id, name: id, phone: `60${id.length}${id.charCodeAt(0)}${id.charCodeAt(id.length - 1)}`, channel: "whatsapp", accountId: BRAND_WHATSAPP.conts,
  adId: null, ad: "", createdAt: iso(5), assignedTo: null, status: "follow", messages: [], ...o });
const msgs = (day: number, waitMin: number) => [{ from: "lead", at: iso(day, 10, 0) }, { from: "me", at: iso(day, 10, waitMin) }];

function data(): CrmData {
  return {
    customers: [
      // The Conts' ad: two leads in November (Ann's team), one in October.
      cust("c1", { adId: AD_C, ad: "Conts Video", assignedTo: "p1", messages: msgs(5, 10), status: "won" }),
      cust("c2", { adId: AD_C, ad: "Conts Video", assignedTo: "p2", createdAt: iso(6), messages: msgs(6, 30) }),
      cust("c0", { adId: AD_C, ad: "Conts Video", assignedTo: "p1", createdAt: iso(20, 10, 0, 10) }),
      // Dream Crafter's ad: one lead, the Revenue Director's.
      cust("d1", { adId: AD_D, ad: "DC Reel", accountId: BRAND_WHATSAPP.dc, assignedTo: "dir", createdAt: iso(7) }),
      // No ad, nobody yet.
      cust("n1", { createdAt: iso(8) }),
    ],
    visits: [
      { id: "v1", customerId: "c1", state: "attended", start: iso(10, 14) },
      { id: "v2", customerId: "c2", state: "booked", start: iso(20, 14) },
    ],
    adNames: {},
    people: [],
  } as unknown as CrmData;
}

const base = (o: Partial<OverviewIn> = {}): OverviewIn => ({
  data: data(), r: NOV, prev: OCT, now: NOW, directorTeam: "Revenue Director", directors: [{ id: "dir", name: "PETER" }],
  teams: [{ id: "t1", name: "Team Ann", people: [{ id: "p1", name: "ANN" }, { id: "p2", name: "BEN" }] }], src: "all", meta: undefined, money: true,
  fee: 2_500, // a viewer who set RM 2,500 (the default is RM 0 since 2026-11-27)
  ...o,
});
const fig = (spend: number) => ({ spend, impr: 0, reach: 0, clicks: 0, allClicks: 0, msgconv: 0 });

describe("Insight › Overview's ads", () => {
  it("adds Ads Performance's money: spend, the month's fee, total cost and per lead", () => {
    const meta = { [metaKey(NOV.a, NOV.b)]: { [AD_C]: fig(1000), [AD_D]: fig(500) } };
    const f = overviewFigures(base({ meta }));
    // RM 1,000 on The Conts + RM 500 on Dream Crafter → RM 2,500 for each brand (2026-11-25); per lead = (spend + fee) ÷ leads.
    expect(f.ads).toMatchObject({ spend: 1500, fee: 5000, cost: 6500, leads: 4, appt: 2, won: 1, ready: true });
    expect(f.ads.cpl).toBe(1625);
    // Each ad carries its share of the fee (the fee's rate on its own spend).
    const c = f.adRows.find(a => a.id === AD_C)!;
    expect(c).toMatchObject({ name: "Conts Video", brand: "The Conts", leads: 2, appt: 2, won: 1, spend: 1000 });
    expect(c.cost).toBeCloseTo(1000 * (6500 / 1500), 6);
    expect(c.cpl).toBeCloseTo(c.cost! / 2, 6);
  });
  it("ranks the ads by leads, an organic lead as 'No ad', and splits them by brand", () => {
    const f = overviewFigures(base({ meta: { [metaKey(NOV.a, NOV.b)]: { [AD_C]: fig(1000), [AD_D]: fig(500) } } }));
    expect(f.adRows.map(a => [a.name, a.leads])).toEqual([["Conts Video", 2], ["DC Reel", 1], ["No ad · WhatsApp", 1]]);
    expect(f.adRows.find(a => a.name.startsWith("No ad"))).toMatchObject({ paid: false, spend: 0 });
    expect(f.brands.map(b => [b.label, b.leads, b.spend])).toEqual([["The Conts", 3, 1000], ["Dream Crafter", 1, 500]]);
  });
  it("reads '—' until Meta has answered for every ad, and says what to ask for", () => {
    const f = overviewFigures(base());
    expect(f.ads).toMatchObject({ spend: null, fee: null, cost: null, cpl: null, ready: false, leads: 4 });
    const keys = f.need.map(n => n.key);
    expect(keys).toContain(metaKey(NOV.a, NOV.b));
    expect(keys).toContain(metaKey(OCT.a, OCT.b));
    expect(f.need[0].ids.sort()).toEqual([AD_C, AD_D]);
    // Once a range is read it is not asked again.
    const g = overviewFigures(base({ meta: { [metaKey(NOV.a, NOV.b)]: { [AD_C]: fig(1), [AD_D]: null } } }));
    expect(g.need.map(n => n.key)).not.toContain(metaKey(NOV.a, NOV.b));
  });
  it("never asks Meta without CRM · Manage's figures (readsAds)", () => {
    const f = overviewFigures(base({ money: false }));
    expect(f.need).toEqual([]);
    expect(f.ads).toMatchObject({ spend: null, ready: true, leads: 4 });
  });
  it("compares with the period before", () => {
    const meta = { [metaKey(NOV.a, NOV.b)]: { [AD_C]: fig(1000), [AD_D]: fig(500) }, [metaKey(OCT.a, OCT.b)]: { [AD_C]: fig(3000), [AD_D]: fig(0) } };
    const f = overviewFigures(base({ meta }));
    expect(f.adsPrev).toMatchObject({ spend: 3000, leads: 1, cost: 3000 + 2500 });
  });
});

describe("Insight › Overview's team", () => {
  it("lists the Revenue Director, each team and whoever has nobody yet, a team with its people", () => {
    const f = overviewFigures(base());
    expect(f.teams.map(t => [t.name, t.leads])).toEqual([["Revenue Director", 1], ["Team Ann", 2], [NOBODY, 1]]);
    const ann = f.teams[1];
    expect(ann).toMatchObject({ booked: 2, apptRate: 100, won: 1, came: 1, due: 1, showRate: 100, avgReply: 20 });
    expect(ann.people.map(p => [p.name, p.leads, p.avgReply])).toEqual([["ANN", 1, 10], ["BEN", 1, 30]]);
    expect(f.work).toMatchObject({ leads: 4, booked: 2, won: 1, avgReply: 20 });
    expect(f.workPrev.leads).toBe(1);
  });
  it("shows which teams each ad's leads went to", () => {
    const f = overviewFigures(base());
    expect(f.adTeams.find(a => a.id === AD_C)!.teams).toMatchObject([{ key: "t1", name: "Team Ann", leads: 2, booked: 2, won: 1, sales: 0, wonPaid: 0 }]);
    expect(f.adTeams.find(a => a.id === AD_D)!.teams.map(t => t.name)).toEqual(["Revenue Director"]);
    expect(f.adTeams.find(a => a.name.startsWith("No ad"))!.teams.map(t => t.name)).toEqual([NOBODY]);
  });
  it("follows the brand picked: only that brand's customers reach it", () => {
    const all = data();
    const dc = { ...all, customers: all.customers.filter(c => c.accountId === BRAND_WHATSAPP.dc) } as CrmData;
    const f = overviewFigures(base({ data: dc, src: "dc" }));
    expect(f.work.leads).toBe(1);
    expect(f.adRows.map(a => a.name)).toEqual(["DC Reel"]);
    expect(f.teams.map(t => [t.name, t.leads])).toEqual([["Revenue Director", 1], ["Team Ann", 0]]);
  });
});

// The user, 2026-12-26: "那边的 Sales figure 改成从 The Conts ERP 那边拉过来 … 不要错乱，因为那边的 figure 就会显示从 The Conts ERP 那边拉过来的
// total figure"; and the reason to link an order to a chat: "知道是哪一个广告带来的顾客成功开完单了".
describe("Insight › Overview's sales are The Conts ERP's orders", () => {
  const order = (doc: string, brand: string, date: string, total: number, contact: string | null, holders: [string, number][], stopped: string | null = null) =>
    ({ doc, brand, date, customer: doc, total, stopped, seller: holders[0][0], sellerName: holders[0][0], holders: holders.map(([id, part]) => ({ id, name: id, part })), contact });
  const withOrders = (over: Partial<OverviewIn> = {}) => overviewFigures(base({ ...over, data: { ...data(), ...(over.data ?? {}), orders: ordersFrom([
    order("SO-1", "conts", "2026-11-09", 10_000, "c1", [["p1", 1]]), // the ad's lead of this month, sold by whoever has them
    order("SO-2", "conts", "2026-11-10", 4_000, "c0", [["p1", 0.5], ["p2", 0.5]]), // the ad's lead of October, signed now; shared
    order("SO-3", "dc", "2026-11-11", 6_000, null, [["dir", 1]]), // no chat linked
    order("SO-4", "dc", "2026-11-12", 500, null, [["gone", 1]]), // somebody no team here has
    order("SO-5", "conts", "2026-10-30", 900, "c1", [["p1", 1]]), order("SO-6", "conts", "2026-11-13", 77_000, "c2", [["p1", 1]], "On hold"),
  ]) } as CrmData }));
  it("the total is every order signed in the period, linked or not; the period before, its own", () => {
    const f = withOrders();
    expect([f.work.sales, f.work.wonPaid, f.linked, f.workPrev.sales]).toEqual([20_500, 4, 2, 900]);
    // Won stays the period's leads marked won: a sale and a Won are not the same thing.
    expect(f.work.won).toBe(1);
    expect(overviewTiles(f, false).find(t => t.label === "AOV")!.value).toBe("RM 5,125");
  });
  it("the teams' and each person's add up to it, a shared order by its parts", () => {
    const f = withOrders();
    expect(f.teams.map(t => [t.name, t.sales, t.wonPaid])).toEqual([["Revenue Director", 6_000, 1], ["Team Ann", 14_000, 2], [NOBODY, 0, 0], [OUTSIDE, 500, 1]]);
    expect(f.teams[1].people.map(p => [p.name, p.sales, p.wonPaid])).toEqual([["ANN", 12_000, 1.5], ["BEN", 2_000, 0.5]]);
    expect(f.teams.reduce((n, t) => n + t.sales, 0)).toBe(f.work.sales);
  });
  it("a brand's are its company's; an ad's, the orders linked to whoever it brought — whenever they came", () => {
    const f = withOrders();
    expect(f.brands.map(b => [b.label, b.sales])).toEqual([["The Conts", 14_000], ["Dream Crafter", 6_500]]);
    expect(f.adRows.map(a => [a.name, a.sales, a.wonPaid])).toEqual([["Conts Video", 14_000, 2], ["DC Reel", 0, 0], ["No ad · WhatsApp", 0, 0]]);
    expect(f.adTeams.find(a => a.id === AD_C)!.teams).toMatchObject([{ name: "Team Ann", leads: 2, sales: 14_000, wonPaid: 2 }]);
  });
  it("an ad with no new lead still shows for the sale it made", () => {
    const d = data();
    d.customers = d.customers.filter(c => c.id !== "c1" && c.id !== "c2"); // the ad's only lead came in October
    const f = overviewFigures(base({ money: false, data: { ...d, orders: ordersFrom([order("SO-2", "conts", "2026-11-10", 4_000, "c0", [["p1", 1]])]) } as CrmData }));
    expect(f.adRows.find(a => a.id === AD_C)).toMatchObject({ leads: 0, sales: 4_000 });
    expect(f.adTeams.find(a => a.id === AD_C)!.teams).toMatchObject([{ name: "Team Ann", leads: 0, sales: 4_000 }]);
  });
  it("none read (a copy kept from before): no sales, and nothing breaks", () => {
    const f = overviewFigures(base());
    expect([f.work.sales, f.linked]).toEqual([0, 0]);
    expect(overviewTiles(f, true).find(t => t.label === "Total sales")!.tip.sub[1]).toBe("No sales order in the period yet");
  });
});

// The user, 2026-12-28, of Closed deals and Insight: "数据要统一", "只算IR的", "DC 的不要算进来".
describe("IR's older deals, won before the amount came from the ERP", () => {
  const won = (id: number, customerId: string, amount: number, owner = "p1") => ({ id, kind: "won", customerId, actor: owner, owner, data: { amount }, at: iso(9, 15) });
  const old = () => {
    const d = data();
    d.customers = d.customers.map(c => ({ ...c, status: ["c1", "c2", "d1", "n1"].includes(c.id) ? "won" : c.status, wonAmount: c.id === "c2" ? 5_000 : null })) as never;
    d.events = [won(1, "c1", 22_300), won(2, "c2", 4_800, "p2"), won(3, "d1", 49_000, "dir"), won(4, "n1", 7_000, "gone")] as never;
    d.orders = ordersFrom([
      { doc: "SO-1", brand: "conts", date: "2026-11-10", total: 5_000, seller: "p2", holders: [{ id: "p2", part: 1 }], contact: "c2" },
      { doc: "SO-2", brand: "dc", date: "2026-11-11", total: 6_000, seller: "dir", holders: [{ id: "dir", part: 1 }], contact: null },
    ]);
    return d;
  };
  it("count at the amount typed until an order is linked; Dream Crafter's never", () => {
    const f = overviewFigures(base({ data: old() }));
    expect([f.work.sales, f.work.wonPaid, f.work.typed, f.linked]).toEqual([40_300, 4, 2, 1]);
    expect(f.brands.map(b => [b.label, b.sales])).toEqual([["The Conts", 34_300], ["Dream Crafter", 6_000]]);
    expect(f.adRows.find(a => a.id === AD_C)).toMatchObject({ sales: 27_300 });
    expect(f.teams.map(t => [t.name, t.sales])).toEqual([["Revenue Director", 6_000], ["Team Ann", 27_300], [NOBODY, 0], [OUTSIDE, 7_000]]);
    expect(salesMonths(salesOf(old()), NOV.b, NOW).at(-1)?.sales).toBe(40_300);
    const tip = overviewTiles(f, false).find(t => t.label === "Total sales")!.tip.sub;
    expect(tip.slice(1)).toEqual(["4 deals · RM 40,300.00", "2 at the CRM amount, not linked to ERP", "1 linked to a chat"]);
  });
  it("add up to Closed deals' total, for everybody and for one person, a hidden ad's too", () => {
    const d = old(), sum = (ds: { amount: number | null }[]) => ds.reduce((n, x) => n + (x.amount ?? 0), 0);
    expect(overviewFigures(base({ data: d })).work.sales).toBe(sum(allClosedDeals(d)));
    expect(overviewFigures(base({ data: d })).teams[1].people.find(p => p.id === "p1")!.sales).toBe(sum(closedDeals(d, "p1")));
    const hid = { ...d, adNames: { [AD_C]: { name: "x", source: "meta", hidden: true } } } as CrmData;
    expect(overviewFigures(base({ data: withoutHiddenAds(hid) })).work.sales).toBe(sum(allClosedDeals(hid)));
  });
  it("Reports' Won amount reads the same", () => {
    const d = old(), rep = overviewReport(d.customers, [NOV.a, NOV.b], c => c.ad, id => id, () => "", [], "all", NOW, undefined, olderAmounts(d));
    expect(rep.byAd.map(a => [a.key, a.wonAmt])).toEqual([[AD_C, 27_300], [AD_D, 0], ["none:whatsapp", 7_000]]);
  });
});

describe("Insight › Overview's words", () => {
  it("averages each wait to our next reply, auto-replies left out", () => {
    const c = { messages: [{ from: "lead", at: iso(3, 9) }, { from: "me", auto: true, at: iso(3, 9, 1) }, { from: "me", at: iso(3, 9, 40) }] };
    expect(avgReplyOf([c] as never, NOV)).toBe(40);
    expect(avgReplyOf([], NOV)).toBeNull();
  });
  it("says a change and whether it is good news", () => {
    expect(change(120, 100, "count")).toEqual({ d: "+20%", good: true });
    expect(change(80, 100, "cost")).toEqual({ d: "−20%", good: true });
    expect(change(55, 40, "rate")).toEqual({ d: "+15 pts", good: true });
    expect(change(90, 30, "time")).toEqual({ d: "+1 h 0 min", good: false });
    expect(change(5, 0, "count")).toEqual({ d: "New", good: true });
    expect(change(null, 3, "count")).toEqual({ d: "—", good: true });
  });
  it("puts the ads' money first when it may be read, then the team's work", () => {
    const f = overviewFigures(base({ meta: { [metaKey(NOV.a, NOV.b)]: { [AD_C]: fig(1000), [AD_D]: fig(500) } } }));
    expect(overviewTiles(f, true).map(t => [t.label, t.value])).toEqual([
      ["Ads spend", "RM 1,500"], ["Total cost", "RM 6,500"], ["Per lead", "RM 1,625.00"],
      ["Leads", "4"], ["Avg. reply", "20 min"], ["Appt rate", "2"], ["Show-up", "1"], ["Won", "1"],
      ["Total sales", "RM 0"], ["Conversion", "1"], ["AOV", "—"], ["ROAS", "—"]]);
    expect(overviewTiles(f, false).map(t => t.label)).toEqual(["Leads", "Avg. reply", "Appt rate", "Show-up", "Won", "Total sales", "Conversion", "AOV"]);
  });
});

// One Leads figure everywhere (the owner, 2026-11-23: 185 / 180 / 186 → "能不能统一", picked "一人只算一次"): a "no ad" chat
// that is the same person as an ad's lead (the same phone) is not a lead again — in the total, the team's row and Per lead.
describe("Insight › Overview's Leads count each person once", () => {
  it("leaves out a no-ad chat that repeats an ad's lead", () => {
    const dd = data();
    (dd.customers.find(c => c.id === "c1") as unknown as C).phone = "60123456789";
    (dd.customers as unknown as C[]).push(cust("r1", { phone: "+60 0123456789", assignedTo: "p1", createdAt: iso(5, 10, 3) }));
    const f = overviewFigures(base({ data: dd }));
    const g = overviewFigures(base());
    expect(f.work.leads).toBe(g.work.leads);
    expect(f.teams.find(t => t.key === "t1")!.leads).toBe(g.teams.find(t => t.key === "t1")!.leads);
  });
});

// 2026-11-27 (the owner's screenshot: "+ fee RM 2,505" for a RM 2,500 month): a range that is its fee month is billed the
// month's own fee, though its spend and the month's were read from Ads Manager moments apart.
describe("Insight › Overview's fee on a whole month", () => {
  const MONTH = { a: d(1, 0).getTime(), b: d(30, 0).getTime() }, TO_TODAY = { a: d(1, 0).getTime(), b: d(17, 0).getTime() };
  it("is the month's fee exactly, not the range's spend × the month's rate", () => {
    const meta = { [metaKey(MONTH.a, MONTH.b)]: { [AD_C]: fig(8_235), [AD_D]: fig(0) }, [metaKey(TO_TODAY.a, TO_TODAY.b)]: { [AD_C]: fig(8_227), [AD_D]: fig(0) } };
    const f = overviewFigures(base({ r: MONTH, meta }));
    expect(f.ads).toMatchObject({ spend: 8_235, fee: 2_500, cost: 10_735 });
  });
  it("keeps the share on part of a month", () => {
    const part = { a: d(3, 0).getTime(), b: d(17, 0).getTime() };
    const meta = { [metaKey(part.a, part.b)]: { [AD_C]: fig(500), [AD_D]: fig(0) }, [metaKey(TO_TODAY.a, TO_TODAY.b)]: { [AD_C]: fig(1_000), [AD_D]: fig(0) } };
    expect(overviewFigures(base({ r: part, meta })).ads.fee).toBeCloseTo(1_250, 6);
  });
  it("is nothing at the default RM 0", () => {
    const meta = { [metaKey(MONTH.a, MONTH.b)]: { [AD_C]: fig(8_235), [AD_D]: fig(0) }, [metaKey(TO_TODAY.a, TO_TODAY.b)]: { [AD_C]: fig(8_227), [AD_D]: fig(0) } };
    expect(overviewFigures(base({ r: MONTH, meta, fee: undefined })).ads).toMatchObject({ fee: 0, cost: 8_235 });
  });
});

describe("Insight › Overview: an ad's Leads and Appt open their customers (the owner, 2026-11-27: \"overview 也要\")", () => {
  it("each ad carries exactly the customers its Leads and Appt count", () => {
    const f = overviewFigures(base());
    const c = f.adRows.find(a => a.id === AD_C)!;
    // c0 came in October: not this period's lead.
    expect(c.leadIds).toEqual(["c2", "c1"]);
    expect(c.apptIds).toEqual(["c2", "c1"]);
    expect(c.leadIds.length).toBe(c.leads);
    expect(c.apptIds.length).toBe(c.appt);
    const dc = f.adRows.find(a => a.id === AD_D)!;
    expect(dc.leadIds).toEqual(["d1"]);
    expect(dc.apptIds).toEqual([]);
  });
});

describe("Insight › Overview: replies after our template (the owner, 2026-11-28: \"发了template 过去后，客户又回复=青色，没回复=黄色\")", () => {
  const tpl = (day: number, h: number) => ({ from: "me", kind: "template", at: iso(day, h) });
  const said = (day: number, h: number) => ({ from: "lead", kind: "text", at: iso(day, h) });
  it("counts, of the leads sent a template, who wrote after the first one and who has not", () => {
    const d0 = data();
    d0.customers = [
      cust("r1", { adId: AD_C, ad: "Conts Video", messages: [said(5, 9), tpl(5, 10), said(5, 12)] }), // form, template, replied
      cust("r2", { adId: AD_C, ad: "Conts Video", status: "won", messages: [said(5, 9), tpl(5, 10), tpl(6, 10), said(7, 10)] }), // replied after a second one, won
      cust("n1", { adId: AD_C, ad: "Conts Video", messages: [said(5, 9), tpl(5, 10)] }), // the form only, before the template
      cust("x1", { adId: AD_C, ad: "Conts Video", messages: [said(5, 9)] }), // no template yet: neither
    ] as never;
    // r1 booked a visit (green); x1 too, but was never sent a template — not one of the template's appointments.
    d0.visits = [{ id: "vr", customerId: "r1", state: "booked", start: iso(12, 14) }, { id: "vx", customerId: "x1", state: "booked", start: iso(12, 15) },
      { id: "vc", customerId: "r2", state: "cancelled", start: iso(12, 16) }] as never;
    const c = overviewFigures(base({ data: d0 })).adRows.find(a => a.id === AD_C)!;
    expect(c.tplApptIds).toEqual(["r1"]);
    expect(c.tplWonIds).toEqual(["r2"]);
    expect(c.leads).toBe(4);
    expect(c.repliedIds.sort()).toEqual(["r1", "r2"]);
    expect(c.noReplyIds).toEqual(["n1"]);
  });
});
