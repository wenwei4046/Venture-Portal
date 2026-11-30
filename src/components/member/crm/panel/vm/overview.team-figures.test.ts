import { describe, expect, it } from "vitest";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import type { CrmData } from "@/lib/member/crm-data";
import { personOf } from "../../shared/people";
import { mins, overviewFigures, pctOf } from "../../shared/insight-overview";
import { initialPanelUi, type PanelUi } from "../ui";
import { phoneOverviewProps } from "./app";
import { teamsOf, type PanelCtx } from "./common";
import { overviewVM } from "./overview";

// The owner, 2026-11-30: "insight 的 team 跟 overview 的 team performance 一样，可以看到 won，appt 等" — the phone's
// Insight › Team reads Overview's own team figures, so both tabs say the same for the same period.
const ctxOf = (data: CrmData, ui: Partial<PanelUi> = {}): PanelCtx => {
  const me = personOf(data.viewerId, data.people)!;
  const teams = teamsOf(data);
  const act = new Proxy({}, { get: () => () => Promise.resolve(true) }) as PanelCtx["act"];
  return {
    data, me, now: new Date("2026-10-11T12:00:00+08:00"), live: false, ui: { ...initialPanelUi(), period: "month", ...ui }, set: () => {}, patch: () => {}, act,
    nameOf: id => personOf(id, data.people)?.name ?? "—", teams, directors: data.people.filter(p => p.role === "hod"),
    teamOfStaff: id => teams.find(t => t.id === id || t.people.some(p => p.id === id)), openCrmOf: () => {}, exitApp: () => {}, slotCounts: {},
  };
};
const overviewOf = (ctx: PanelCtx) => {
  const p = phoneOverviewProps(ctx);
  return overviewFigures({ data: p.data, r: p.r, prev: p.prev, now: p.now, teams: p.teams, directors: p.directors, directorTeam: p.directorTeam, src: "all", meta: undefined, money: false });
};

describe("Insight › Team on the phone reads Overview's team figures", () => {
  it("every team and person: Leads · Reply · Appt · Show · Won as Overview's Teams", () => {
    const ctx = ctxOf(crmDemoData("a1", "boss"));
    const rows = overviewVM(ctx).teamRows, f = overviewOf(ctx);
    expect(rows.length).toBeGreaterThan(1);
    for (const t of ctx.teams) {
      const row = rows.find(r => r.name === t.name)!, o = f.teams.find(x => x.key === t.id)!;
      expect({ leads: row.leads, reply: row.reply, appt: row.appt, show: row.show, won: row.won })
        .toEqual({ leads: o.leads, reply: mins(o.avgReply), appt: pctOf(o.apptRate), show: pctOf(o.showRate), won: o.won });
      for (const p of row.people) {
        const op = o.people.find(x => x.name === p.name)!;
        expect([p.leads, p.reply, p.appt, p.show, p.won]).toEqual([op.leads, mins(op.avgReply), pctOf(op.apptRate), pctOf(op.showRate), op.won]);
      }
    }
  });

  it("a lead marked Won shows on its team and its person; the Revenue Director's row has its own", () => {
    const base = crmDemoData("a1", "boss"), ctx0 = ctxOf(base);
    const team = ctx0.teams.find(t => t.people.length)!, person = team.people[0];
    const at = new Date("2026-10-05T10:00:00+08:00").toISOString();
    const data = { ...base, customers: [...base.customers,
      { ...base.customers[0], id: "won-1", name: "Won One", adId: null, status: "won", assignedTo: person.id, createdAt: at, messages: [] }] } as CrmData;
    const before = overviewVM(ctx0).teamRows.find(r => r.name === team.name)!;
    const after = overviewVM(ctxOf(data)).teamRows.find(r => r.name === team.name)!;
    expect(after.won).toBe(before.won + 1);
    expect(after.people.find(p => p.name === person.name)!.won).toBe(before.people.find(p => p.name === person.name)!.won + 1);
    const dir = overviewVM(ctxOf(data)).teamRows[0];
    expect(dir.name).toBe("Revenue Director");
    expect(dir.won).toBe(overviewOf(ctxOf(data)).teams.find(t => t.key === "Revenue Director")!.won);
  });
});
