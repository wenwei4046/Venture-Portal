import { describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import { teamsOf } from "../../panel/vm/common";
import { initialDeskUi, type DeskCtx } from "./ctx";
import { insightVM } from "./insight";

// The owner, 2026-12-27: "won 的要算这段时间成交的，这样才准确".
describe("IR's Won is what closed in the period", () => {
  it("counts a customer from before who closed in it, not one closed before it nor a deal taken back; one figure everywhere", () => {
    const demo = crmDemoData(), now = new Date(2026, 10, 20, 12), who = teamsOf(demo)[0].people[0].id;
    const c = (id: string, createdAt: string, status: string) => ({ ...demo.customers[0], id, name: id, createdAt, status, adId: null, assignedTo: who });
    const won = (customerId: string, at: string) => ({ ...({ id: customerId, actor: null, data: {} } as object), kind: "won", customerId, at });
    const data = { ...demo, visits: [], customers: [c("old", "2026-10-02T02:00:00Z", "won"), c("new", "2026-11-03T02:00:00Z", "won"), c("before", "2026-10-03T02:00:00Z", "won"), c("back", "2026-11-04T02:00:00Z", "follow_up")],
      events: [won("old", "2026-11-05T02:00:00Z"), won("new", "2026-11-06T02:00:00Z"), won("before", "2026-10-20T02:00:00Z"), won("back", "2026-11-07T02:00:00Z")] } as unknown as CrmData;
    const patch = vi.fn();
    const v = insightVM({ data, me: data.people[0], now, live: true, ui: { ...initialDeskUi(), insPer: "month", insSrc: "all" }, set: vi.fn(), patch, deskAct: {}, act: {}, nameOf: () => "", teams: teamsOf(data), directors: [], W: 1440, H: 900, slotCounts: {} } as unknown as DeskCtx);
    const card = v.metrics4.find(m => m.label === "Won") as { count?: unknown }, status = v.status4.find(s => s.label === "Won")!;
    expect(card.count).toEqual({ value: "2", d: "+1", good: true });
    expect(status.closed!.n).toBe(2);
    expect(v.teams4.reduce((n, t) => n + t.wonN, 0)).toBe(2);
    status.closed!.open();
    expect(patch).toHaveBeenLastCalledWith(expect.objectContaining({ clist: "Won", clistIds: ["old", "new"] }));
    // The first drawing (Fair, DC) keeps the chats' own states.
    expect(status.n).toBe(1);
  });
});
