import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { contsConfigured, contsSkuRows } from "./erp";

/**
 * The hourly sync of The Conts' SKUs (2026-12-23 — the user: "还需要sync 吗？应该是自动"), run by the member-queue cron with
 * the client it already holds. The same start → pages → finish as the button; it never touches IR's switches, categories or
 * typed prices. Null = not connected, or somebody's own sync is running. A run cut short marks nothing as gone.
 */
export async function autoSyncConts(db: SupabaseClient, budgetMs: number, page: typeof contsSkuRows = contsSkuRows, wrong?: (error: unknown) => void): Promise<{ total: number; gone: number } | null> {
  if (page === contsSkuRows && !contsConfigured()) {
    wrong?.("not-set");
    return null;
  }
  const until = Date.now() + budgetMs;
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(`${name} ${error.code ?? "unknown"}`, { cause: error });
    return data as unknown;
  };
  const run = await call("conts_sku_sync_start", {});
  if (!run) return null;
  // What lets the ERP tell of a change at once (api/conts/skus): the key's sha256, never the key.
  await call("conts_sku_key", { p_hash: createHash("sha256").update(process.env.CONTS_ERP_KEY ?? "", "utf8").digest("hex") });
  let after: string | null = null;
  do {
    if (Date.now() > until) throw new Error("ran out of time");
    const { rows, next }: Awaited<ReturnType<typeof contsSkuRows>> = await page(after);
    if (rows.length) await call("conts_sku_ingest", { p_run: run, p_rows: rows });
    after = rows.length ? next : null;
  } while (after);
  return (await call("conts_sku_sync_finish", { p_run: run })) as { total: number; gone: number };
}
