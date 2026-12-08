// The owner, 2026-12-08: "appt rate & showup & conversion 显示 数字 和 %" — each rate says how many it counts: "1 (50.00%)".
import { describe, expect, it } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { cntPct } from "../../shared/insight-overview";
import type { DeskCtx, DeskUi } from "./ctx";
import { initialDeskUi } from "./ctx";
import { adsPerfVM } from "./adsperf";

const cust = (id: string) => ({ id, name: id, phone: "", channel: "whatsapp", accountId: "", adId: "111", ad: "Video", status: "new",
  assignedTo: null, teamId: null, createdAt: new Date(2026, 11, 3).toISOString(), lastCustomerAt: null, unread: 0, details: { type: "", size: "", loc: "", req: "", budget: "" }, messages: [] });
const data = {
  customers: [cust("a"), cust("b")],
  adNames: { "111": { name: "Video", source: "meta", status: "ACTIVE" } },
  visits: [{ id: "v1", customerId: "a", state: "attended", at: new Date(2026, 11, 5).toISOString() }],
  events: [], adRules: [], can: { viewAll: true, manage: true, editAll: true },
} as unknown as CrmData;

describe("rates with their counts", () => {
  it("cntPct", () => {
    expect(cntPct(3, 25)).toBe("3 (25%)");
    expect(cntPct(0, null)).toBe("—");
  });
  it("Ads performance's Appt rate and Show-up rate", () => {
    const ui: DeskUi = { ...initialDeskUi(), stage: "op", apStF: "all", apSel: ["leads", "apptrate", "showrate"] };
    const ctx = { ui, data, now: new Date(2026, 11, 8), nameOf: (x: string) => x, act: {}, deskAct: {}, set: () => {}, patch: () => {} } as unknown as DeskCtx;
    expect(adsPerfVM(ctx).ap4.rows[0].cells.map(c => c.v)).toEqual(["2", "1 (50.00%)", "1 (100.00%)"]);
  });
});
