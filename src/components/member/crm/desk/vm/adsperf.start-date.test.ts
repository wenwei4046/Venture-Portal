/**
 * The owner, 2026-12-08: "我要怎么看到这个广告开始的日期" — Ads performance's Columns offer Start date and End date (the ad
 * set's run, crm_ad_names.starts_at / ends_at), shown for a paused or ended ad too; the Total row leaves them empty.
 */
import { describe, expect, it } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import type { DeskCtx, DeskUi } from "./ctx";
import { initialDeskUi } from "./ctx";
import { ALL, adDay, adsPerfVM } from "./adsperf";

const cust = (id: string, adId: string, ad: string) => ({ id, name: id, phone: "", channel: "whatsapp", accountId: "", adId, ad, status: "new",
  assignedTo: null, teamId: null, createdAt: new Date(2026, 11, 3).toISOString(), lastCustomerAt: null, unread: 0, details: { type: "", size: "", loc: "", req: "", budget: "" }, messages: [] });
const data = {
  customers: [cust("a", "111", "Running ad"), cust("b", "222", "Paused ad")],
  adNames: {
    "111": { name: "Running ad", source: "meta", status: "ACTIVE", startAt: "2026-10-23T16:30:00Z", endAt: null },
    "222": { name: "Paused ad", source: "meta", status: "PAUSED", startAt: "2025-12-01T02:00:00Z", endAt: "2026-11-30T15:59:00Z" },
  },
  visits: [], events: [], adRules: [], can: { viewAll: true, manage: true, editAll: true },
} as unknown as CrmData;

function table(sort?: { k: string; dir: "asc" | "desc" }) {
  const ui: DeskUi = { ...initialDeskUi(), stage: "op", apStF: "all", apSel: ["leads", "adstart", "adend"], ...(sort ? { apSort: sort } : {}) };
  const ctx = { ui, data, now: new Date(2026, 11, 8), nameOf: (x: string) => x, act: {}, deskAct: {}, set: () => {}, patch: () => {} } as unknown as DeskCtx;
  return adsPerfVM(ctx).ap4;
}

describe("Ads performance's Start date / End date", () => {
  it("are offered in Columns", () => {
    expect(ALL.find(m => m[0] === "adstart")?.[1]).toBe("Start date");
    expect(ALL.find(m => m[0] === "adend")?.[1]).toBe("End date");
  });
  it("show the ad set's dates in Malaysia time, a past year with its year, none as a dash", () => {
    const rows = table().rows.map(r => [r.name, r.cells.map(c => c.v)]);
    expect(rows).toContainEqual(["Running ad", ["1", "24 Oct", "—"]]);
    expect(rows).toContainEqual(["Paused ad", ["1", "1 Dec 2025", "30 Nov"]]);
  });
  it("leave the Total row empty", () => {
    expect(table().total.cells.map(c => c.v).slice(1)).toEqual(["", ""]);
  });
  it("sort by the date", () => {
    expect(table({ k: "adstart", dir: "asc" }).rows.map(r => r.name)).toEqual(["Paused ad", "Running ad"]);
    expect(table({ k: "adstart", dir: "desc" }).rows.map(r => r.name)).toEqual(["Running ad", "Paused ad"]);
  });
  it("adDay keeps September three letters", () => expect(adDay("2026-09-05T04:00:00Z", new Date(2026, 11, 8))).toBe("5 Sep"));
});
