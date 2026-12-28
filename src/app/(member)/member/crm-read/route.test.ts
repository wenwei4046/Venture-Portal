import { beforeEach, describe, expect, it, vi } from "vitest";

// The CRM's slow reads by GET, so a save never waits behind them (the user, 2026-12-28: "要改东西的时候很慢").
const act = vi.hoisted(() => ({ fetchMetaAds: vi.fn(), fetchAdDaily: vi.fn(), fetchAdThumbs: vi.fn(), fetchCrmAssignedSince: vi.fn() }));
vi.mock("../crm-actions", () => act);
import { GET } from "./route";

const ask = (q: string) => GET(new Request(`http://localhost/member/crm-read?${q}`));
beforeEach(() => { for (const f of Object.values(act)) f.mockReset().mockResolvedValue({ ok: true, data: 1 }); });

describe("GET /member/crm-read", () => {
  it("answers each read with its own action, and is never kept", async () => {
    const r = await ask("k=ads");
    expect([r.status, r.headers.get("cache-control"), await r.json()]).toEqual([200, "private, no-store", { ok: true, data: 1 }]);
    await ask("k=daily&ids=1,2&since=2026-12-01&until=2026-12-28");
    expect(act.fetchAdDaily).toHaveBeenCalledWith(["1", "2"], "2026-12-01", "2026-12-28");
    await ask("k=thumbs&ids=7");
    expect(act.fetchAdThumbs).toHaveBeenCalledWith(["7"]);
    await ask("k=assigned&from=2026-12-01");
    expect(act.fetchCrmAssignedSince).toHaveBeenCalledWith("2026-12-01");
  });

  it("hands on the action's own refusal", async () => {
    act.fetchMetaAds.mockResolvedValue({ ok: false, error: "No" });
    expect(await (await ask("k=ads")).json()).toEqual({ ok: false, error: "No" });
  });

  it("refuses what it does not know, and days that are not days", async () => {
    for (const q of ["", "k=save", "k=toString", "k=daily&ids=1&since=x&until=2026-12-28"]) expect((await ask(q)).status, q).toBe(400);
    expect(act.fetchAdDaily).not.toHaveBeenCalled();
  });
});
