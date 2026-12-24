/**
 * The Conts ERP, read and written server to server (2026-12-23): its SKU master in, a quotation out to become a sales order.
 * CONTS_ERP_API is the ERP's API address (https://…, no path); CONTS_ERP_KEY the key it keeps as IR_CRM_KEY.
 * Imported by Server Actions and route handlers only.
 */
import { fromErp } from "./sku";

export class ContsError extends Error {
  constructor(message: string, readonly status = 0, readonly body: Record<string, unknown> = {}) { super(message); }
}

export const contsConfigured = () => /^https:\/\//.test(process.env.CONTS_ERP_API ?? "") && (process.env.CONTS_ERP_KEY ?? "").length >= 32;

export async function contsFetch(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<Record<string, unknown>> {
  if (!contsConfigured()) throw new ContsError("The Conts ERP is not connected yet.");
  let res: Response;
  try {
    res = await fetch(`${new URL(process.env.CONTS_ERP_API!).origin}/api/conts-ir-crm${path}`, {
      method: init.method ?? "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: { authorization: `Bearer ${process.env.CONTS_ERP_KEY}`, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (e) {
    console.warn("[conts] no answer", path.split("?")[0], e instanceof Error ? e.name : "");
    throw new ContsError("The Conts ERP did not answer. Try again.");
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 401) throw new ContsError("The Conts ERP refused this app's key.", 401);
  if (!res.ok || !body) throw new ContsError(typeof body?.message === "string" ? body.message : "The Conts ERP could not answer. Try again.", res.status, body ?? {});
  return body;
}

/** One page of 500 of the ERP's list, after the code `after`, as conts_sku_ingest keeps it; `next` starts the following one. */
export async function contsSkuRows(after: string | null): Promise<{ rows: Record<string, unknown>[]; next: string | null }> {
  const page = await contsFetch(`/skus?limit=500${after ? `&after=${encodeURIComponent(after)}` : ""}`);
  return { rows: (Array.isArray(page.skus) ? page.skus : []).map(fromErp).filter(r => r !== null), next: typeof page.next === "string" && page.next !== after ? page.next : null };
}

/** The SKUs named, as the ERP has them now; one it no longer sells is missing. */
export async function contsLookup(codes: string[]): Promise<Record<string, unknown>[]> {
  const page = await contsFetch("/skus/lookup", { method: "POST", body: { codes } });
  if (!Array.isArray(page.skus)) throw new ContsError("The Conts ERP could not answer. Try again.");
  return page.skus.map(fromErp).filter(r => r !== null);
}

/** The host whose product photos /member/irq-photo may hand over for a PDF. */
export const contsOrigin = () => (contsConfigured() ? new URL(process.env.CONTS_ERP_API!).origin : null);
