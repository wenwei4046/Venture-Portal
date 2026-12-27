import { describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { numbersOf, teamsOf } from "../panel/vm/common";
import { dailySeries } from "../desk/vm/adschart";
import { crmFigures } from "../desk/vm/adsperf";
import type { DeskCtx } from "../desk/vm/ctx";
import { overviewReport } from "../desk/vm/reports";
import { insightVM } from "../sales/vm/insight";
import type { SalesCtx } from "../sales/vm/common";
import { overviewFigures, overviewTiles } from "./insight-overview";
import { crmFigs } from "./phone-ads-perf";
import { closedDays } from "./won";

// The owner, 2026-12-27: "won 的要算这段时间成交的，这样才准确"; "電腦& 手機的計算方式要相同".
const demo = crmDemoData(), now = new Date(2026, 10, 20, 12), who = teamsOf(demo)[0].people[0].id;
const c = (id: string, createdAt: string, status: string, adId: string, wonAmount: number | null = null) => ({ ...demo.customers[0], id, name: id, createdAt, status, adId, ad: adId, assignedTo: who, messages: [], wonAmount });
const won = (customerId: string, at: string) => ({ id: customerId + at, actor: null, data: {}, kind: "won", customerId, at });
const data = { ...demo, visits: [], orders: [], uiPrefs: {}, adNames: {}, customers: [
  c("old", "2026-10-02T02:00:00Z", "won", "111111", 5000), c("new", "2026-11-03T02:00:00Z", "won", "222222", 3000), c("before", "2026-10-03T02:00:00Z", "won", "222222", 900),
  c("later", "2026-11-04T02:00:00Z", "won", "222222", 700), c("back", "2026-11-04T02:00:00Z", "follow_up", "222222")],
  events: [won("old", "2026-11-05T02:00:00Z"), won("new", "2026-11-06T02:00:00Z"), won("before", "2026-10-20T02:00:00Z"), won("later", "2026-12-02T02:00:00Z"), won("back", "2026-11-07T02:00:00Z")] } as unknown as CrmData;
const r = { a: new Date(2026, 10, 1).getTime(), b: new Date(2026, 10, 30).getTime() }, prev = { a: new Date(2026, 9, 1).getTime(), b: new Date(2026, 9, 31).getTime() };
const closed = closedDays(data);
const overview = (days?: typeof closed) => overviewFigures({ data, closed: days, r, prev, now, teams: teamsOf(data), directors: [], directorTeam: "Revenue Director", src: "all", meta: {}, money: false });
const desk = (days?: typeof closed) => crmFigures(data.customers, { data, closed: days } as unknown as DeskCtx, r.a, r.b);

describe("Won by the day the deal closed", () => {
  it("is each customer still Won, on their last won day", () => {
    expect([...closed.keys()].sort()).toEqual(["before", "later", "new", "old"]);
    const twice = { ...data, events: [...data.events, won("old", "2026-12-01T02:00:00Z")] } as unknown as CrmData;
    expect(new Date(closedDays(twice).get("old")!).getMonth()).toBe(11);
  });
  it("reads one figure on Overview, Ads performance, Reports, Team and the phone", () => {
    const f = overview(closed), rep = overviewReport(data.customers, [r.a, r.b], x => x.ad, id => id, () => "", [], "all", now, closed);
    const sum = (rows: { won: number }[]) => rows.reduce((n, x) => n + x.won, 0);
    expect(f.work.won).toBe(2);
    expect(f.workPrev.won).toBe(1);
    expect([f.ads.won, sum(f.adRows), sum(f.brands), sum(f.teams), sum(f.adTeams.flatMap(a => a.teams))]).toEqual([2, 2, 2, 2, 2]);
    expect(desk(closed).won).toBe(2);
    expect(crmFigs(data.customers, [], r, closed)).toEqual({ ...desk(closed) });
    expect([sum(rep.byAd), sum(rep.byRep)]).toEqual([2, 2]);
    expect(rep.byRep[0].wonAmt).toBe(8000);
    expect(numbersOf(data.customers, [], r, now, closed).won).toBe(2);
  });
  it("counts a customer who came twice once, on the phone as on the computer", () => {
    const visits = [1, 2].map(n => ({ ...demo.visits[0], id: `v${n}`, customerId: "new", state: "attended" as const }));
    const phone = crmFigs(data.customers, visits, r, closed);
    expect(phone.showup).toBe(1);
    expect(phone).toEqual(crmFigures(data.customers, { data: { ...data, visits }, closed } as unknown as DeskCtx, r.a, r.b));
  });
  it("keeps an ad with a deal and no new lead, its customer listed", () => {
    expect(overview(closed).adRows.find(a => a.id === "111111")).toMatchObject({ leads: 0, won: 1 });
    const ad = overviewReport(data.customers, [r.a, r.b], x => x.ad, id => id, () => "", [], "all", now, closed).byAd.find(a => a.key === "111111")!;
    expect(ad).toMatchObject({ n: 0, won: 1, wonAmt: 5000 });
    expect(ad.people[0].customers.map(x => x.id)).toEqual(["old"]);
  });
  it("draws each deal on the day it closed", () => {
    const days = ["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];
    expect(dailySeries(["won"], days, data.customers, [], [], closed).won).toEqual([0, 0, 1, 1]);
    expect(dailySeries(["won"], days, data.customers, [], []).won).toEqual([1, 1, 0, 0]);
  });
  it("counts Mine's Won the same way", () => {
    const vm = (days?: typeof closed) => insightVM({ data, closed: days, mine: data.customers, me: data.people[0], owner: data.people[0], now, ui: { insPeriod: "month", insRange: null, insSheet: null }, set: vi.fn(), patch: vi.fn(), act: {}, embedded: {}, nameOf: () => "" } as unknown as SalesCtx);
    expect(vm(closed).p4.status.find(s => s.label === "Won")!.n).toBe(2);
  });
  it("leaves Fair's and DC's as the period's leads now Won, and says which it is", () => {
    const f = overview();
    expect(f.work.won).toBe(2); // new + later
    expect(f.adRows.find(a => a.id === "111111")).toBeUndefined();
    expect(desk().won).toBe(2);
    const tip = (x: typeof f) => overviewTiles(x, false).find(t => t.label === "Won")!.tip.sub[0];
    expect(tip(f)).toBe("Won = the period's leads marked won");
    expect(tip(overview(closed))).toBe("Won = deals closed in the period");
  });
});
