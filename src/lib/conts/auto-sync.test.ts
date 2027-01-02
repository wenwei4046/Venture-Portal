import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { autoSyncConts } from "./auto-sync";

const db = (run: string | null) => {
  const rpc = vi.fn(async (name: string, _args?: unknown) => ({ data: name === "conts_sku_sync_start" ? run : name === "conts_sku_sync_finish" ? { total: 2, gone: 0 } : 1, error: null }));
  return { rpc, client: { rpc } as unknown as SupabaseClient, names: () => rpc.mock.calls.map(c => c[0]) };
};
const pages = () => vi.fn(async (after: string | null) => (after ? { rows: [{ code: "B" }], next: null } : { rows: [{ code: "A" }], next: "A" }));

describe("the hourly sync", () => {
  it("reads every page, then finishes", async () => {
    const d = db("r1"), page = pages();
    expect(await autoSyncConts(d.client, 60_000, page)).toEqual({ total: 2, gone: 0 });
    expect(page.mock.calls.map(c => c[0])).toEqual([null, "A"]);
    expect(d.names()).toEqual(["conts_sku_sync_start", "conts_sku_key", "conts_sku_ingest", "conts_sku_ingest", "conts_sku_sync_finish"]);
  });
  it("leaves somebody's running sync alone", async () => {
    const d = db(null), page = pages();
    expect(await autoSyncConts(d.client, 60_000, page)).toBeNull();
    expect(page).not.toHaveBeenCalled();
  });
  it("never finishes a run that was cut short", async () => {
    const late = db("r1"), broken = db("r1");
    await expect(autoSyncConts(late.client, -1, pages())).rejects.toThrow("time");
    await expect(autoSyncConts(broken.client, 60_000, async a => { if (a) throw new Error("no answer"); return { rows: [{ code: "A" }], next: "A" }; })).rejects.toThrow("no answer");
    expect([...late.names(), ...broken.names()]).not.toContain("conts_sku_sync_finish");
  });
  it("does nothing where the ERP is not connected", async () => {
    const d = db("r1");
    const wrong = vi.fn();
    expect(await autoSyncConts(d.client, 60_000, undefined, wrong)).toBeNull();
    expect(wrong).toHaveBeenCalledWith("not-set");
    expect(d.rpc).not.toHaveBeenCalled();
  });
});
