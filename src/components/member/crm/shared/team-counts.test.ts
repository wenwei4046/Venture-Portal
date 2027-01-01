import { describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { initialDeskUi, type DeskCtx } from "../desk/vm/ctx";
import { insightVM } from "../desk/vm/insight";
import { teamsOf, type PanelCtx } from "../panel/vm/common";
import { initialPanelUi } from "../panel/ui";
import { calendarListVM } from "../panel/vm/calendar-list";
import { overviewVM } from "../panel/vm/overview";
import { closedDays } from "./won";

// Mid-month: the demo's visits are laid around today, and on the 1st "this month" holds none of them (2027-01-01).
vi.hoisted(() => { vi.setSystemTime(new Date("2026-12-27T04:00:00Z")); });

// The owner, 2026-12-27: "改手机 Team 页 改成个数并加上 Won"; "電腦& 手機的計算方式要相同".
const demo = crmDemoData(), now = new Date(), teams = teamsOf(demo);
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const sold = demo.customers.filter(c => c.assignedTo).slice(0, 3).map(c => c.id);
// One won customer came long ago and closed today: a lead of no period on screen, a deal of this one.
const data = { ...demo, customers: demo.customers.map(c => (sold.includes(c.id) ? { ...c, status: "won", createdAt: c.id === sold[0] ? ago(80) : c.createdAt } : c)),
  events: [...demo.events.filter(e => e.kind !== "won"), ...sold.map(id => ({ id: `w-${id}`, actor: null, data: {}, kind: "won", customerId: id, at: now.toISOString() }))] } as unknown as CrmData;
const base = { data, me: data.people[0], now, live: true, set: vi.fn(), act: {}, nameOf: () => "", teams, directors: [], slotCounts: {} };
const patch = vi.fn();
const phone = (ir: boolean) => overviewVM({ ...base, patch, ui: initialPanelUi(), exitApp: vi.fn(), closed: ir ? closedDays(data) : undefined } as unknown as PanelCtx);
const desk = insightVM({ ...base, patch: vi.fn(), deskAct: {}, ui: { ...initialDeskUi(), insPer: "month", insSrc: "all" }, W: 1440, H: 900 } as unknown as DeskCtx);

describe("the phone's Team page on IR", () => {
  it("reads the computer's counts, card by card and team by team, with no %", () => {
    const v = phone(true), card = (l: string) => (desk.metrics4.find(m => m.label === l) as unknown as { count: { value: string; d: string } }).count;
    expect(v.hero4.map(m => m.label)).toEqual(["Leads", "Appts", "Show-up", "Reply 24 h", "Won"]);
    expect(v.hero4.map(m => [m.value, m.delta || "—"])).toEqual(["Leads", "Appt rate", "Show-up", "Reply 24 h", "Won"].map(l => [card(l).value, card(l).d]));
    expect(v.hero4[4].value).toBe("3");
    const first = (t: string) => (t === "—" ? 0 : parseInt(t, 10));
    expect(v.teamRows.map(t => [t.name, t.leads, +t.appt, +t.show, t.won])).toEqual(desk.teams4.filter(t => !t.person).map(t => [t.name, +t.leads, first(t.appt), first(t.show), t.wonN]));
    expect(JSON.stringify([v.hero4, v.teamRows])).not.toContain("%");
  });
  it("opens Won as its customers", () => {
    (phone(true).hero4[4] as { open?: () => void }).open!();
    expect(patch).toHaveBeenLastCalledWith(expect.objectContaining({ cLs: "ad", cLsAd: { title: "Won", ids: expect.arrayContaining(sold) } }));
  });
  it("opens Appts and Show-up as the customers counted, each with their visit's time", () => {
    for (const [i, title] of [[1, "Appts"], [2, "Show-up"]] as const) {
      const card = phone(true).hero4[i] as { value: string; open?: () => void };
      card.open!();
      const { cLs, cLsAd } = patch.mock.lastCall![0];
      expect([cLs, cLsAd.title, String(cLsAd.ids.length)]).toEqual(["ad", title, card.value]);
      expect(+card.value).toBeGreaterThan(0);
      const ctx = { ...base, patch, ui: { ...initialPanelUi(), cLs, cLsAd } } as unknown as PanelCtx;
      const l = calendarListVM(ctx, { cLeadIds: cLsAd.ids, cUpV: [], cCameV: [], cRangeBtn: "" });
      expect([l.open, l.title, l.rows.length]).toEqual([true, title, +card.value]);
      for (const id of cLsAd.ids) expect(data.visits.some(v => v.customerId === id && v.start === cLsAd.at[id] && (title === "Appts" ? v.state !== "cancelled" : v.state === "attended"))).toBe(true);
    }
  });
  it("leaves Fair and DC their rates and no Won", () => {
    const v = phone(false);
    expect(v.byCount).toBe(false);
    expect(v.hero4.map(m => m.label)).toEqual(["Appt rate", "Leads", "Show-up", "Reply 24 h"]);
    expect(v.hero4[0].value).toMatch(/%|—/);
  });
});
