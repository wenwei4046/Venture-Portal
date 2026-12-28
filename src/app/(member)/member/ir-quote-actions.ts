"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccountUser, getMemberUser } from "@/lib/auth";
import { canDo } from "@/lib/permission-actions";
import { createClient } from "@/lib/supabase/server";
import { isPrincipalAccount } from "@/lib/view-as";
import { appClosed, SEND_REFUSED } from "@/lib/member/app-pages";
import { irqCustomerFilter } from "@/lib/member/irq-customer-search";
import type { User } from "@/types";
import { contsConfigured, ContsError, contsFetch } from "@/lib/conts/erp";
import type { QuoteSku } from "@/lib/conts/sku";
import type { ConvertQuote } from "@/components/member/app/irq/lib/conts";
import { ERP_FIELDS, withErpField, type FormSection } from "@/components/member/app/irq/lib/erp-fields";

/**
 * IR Quote (2026-11-05 — `.design/ir-quote/design_handoff_ir_quote`): the quote flow's and Quotation settings' reads
 * and writes, under the caller's own session. The database asks the cells again (mig 20261105120000): quoting =
 * Quote · Create (revenue_app.create), the settings = Product List · Edit. View as reads and sends nothing.
 */
type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };
const words = (e: { message?: string } | null, fallback: string) => (e?.message?.trim() ? e.message.trim() : fallback);
const failed = (e: unknown, fallback: string) => ({ ok: false as const, error: e instanceof Error ? e.message : fallback });

/** May edit the settings: Product List · Edit on the session, else on the account behind a masked Principal. */
async function editsSettings(user: User): Promise<boolean> {
  if (canDo(user, "product_list", "edit")) return true;
  if (user.actualRole !== "principal") return false;
  const account = await getAccountUser();
  return !!account && canDo(account, "product_list", "edit");
}

async function session(need: "read" | "quote" | "settings"): Promise<{ db: SupabaseClient; user: User }> {
  const user = await getMemberUser();
  if (!user?.is_active) throw new Error("Sign in with an active work account.");
  if (!user.permissions.includes("member_portal") && !isPrincipalAccount(user)) throw new Error("This account does not have access to the Revenue app.");
  const closed = appClosed(user.closed);
  if (need === "quote") {
    if (closed.sends.includes("quote")) throw new Error(SEND_REFUSED.quote);
    if (!canDo(user, "revenue_app", "create", "own") && !(await editsSettings(user))) throw new Error("Quotes are made by the IR team.");
  }
  if (need === "settings" && !(await editsSettings(user))) throw new Error("Only somebody who may edit the Product List may change the quotation settings.");
  return { db: (await createClient()) as unknown as SupabaseClient, user };
}

export interface IrqCrmField { id: string; label: string; section: string; core?: boolean }
export interface IrqCrmCustomer { id: string; values: Record<string, string> }
export interface IrqBoot {
  quote: boolean;
  edit: boolean;
  live: unknown;
  liveAt: string | null;
  draft: unknown;
  drafts: unknown[];
  /** The Conts ERP's SKUs switched on for IR (Product List › IR SKU Master). */
  contsSkus: QuoteSku[];
  /** When that list last changed (`freshContsSkus`). */
  contsAt: string | null;
  /** Convert to Sales Order is there: The Conts ERP is connected and the caller quotes. */
  convert: boolean;
  /** The CRM's Customer info form — CRM › Customer form, the active one (its first by sort order). */
  crmFields: IrqCrmField[];
  user: { id: string; name: string };
}

const BUILT_IN_SECTION: Record<string, string> = { name: "Contact", phone: "Contact", type: "Property", size: "Property", loc: "Property", req: "Property", budget: "Property" };

type CustomerForm = { id: string; name: string; sections: FormSection[]; kind?: string; sub_department_id: string | null };
async function customerForm(db: SupabaseClient): Promise<CustomerForm | undefined> {
  const { data } = await db.from("crm_forms").select("id, name, sections, sort_order, kind, created_at, sub_department_id").order("sort_order").order("created_at").limit(20);
  return ((data ?? []) as unknown as CustomerForm[]).find(f => f.kind !== "booking");
}

/** The active Customer info form's fields, in its order — what "From CRM" lists. */
async function crmFields(db: SupabaseClient): Promise<IrqCrmField[]> {
  const form = await customerForm(db);
  const out: IrqCrmField[] = [];
  for (const sec of form?.sections ?? []) {
    for (const f of sec.fields ?? []) {
      if (!f?.id || f.sys) continue;
      out.push({ id: f.id, label: f.label, section: BUILT_IN_SECTION[f.id] ?? sec.title ?? "", ...(f.id === "name" ? { core: true } : {}) });
    }
  }
  if (!out.length) {
    // No form saved yet: the CRM's built-ins, as its Customer info draws them.
    for (const [id, label] of [["name", "Name"], ["phone", "Phone"], ["type", "Property type"], ["size", "Unit size"], ["loc", "Unit location"], ["req", "Requirement"], ["budget", "Budget"]])
      out.push({ id, label, section: BUILT_IN_SECTION[id], ...(id === "name" ? { core: true } : {}) });
  }
  return out;
}

/** The Conts' SKUs for the quote, null when nothing changed since `seen`. The time is read first: a change in between is read again, never missed. */
async function contsList(db: SupabaseClient, seen: string | null): Promise<{ at: string | null; skus: QuoteSku[] | null }> {
  const { data: at, error } = await db.rpc("conts_sku_version");
  if (!error && seen !== null && at === seen) return { at, skus: null };
  const list = await db.rpc("conts_sku_for_quote");
  // The quote still opens on its other sources when this list cannot be read.
  if (error || list.error) console.error("[irq] conts skus", (error ?? list.error)?.message);
  return { at: error || list.error ? seen : (at as string | null), skus: list.error || !Array.isArray(list.data) ? null : (list.data as QuoteSku[]) };
}

/** Asked by an open quote every few seconds: the SKUs again when the ERP or the SKU Master changed one, else null. */
export async function freshContsSkus(seen: string | null): Promise<Outcome<{ at: string | null; skus: QuoteSku[] | null }>> {
  try {
    const { db } = await session("read");
    return { ok: true, data: await contsList(db, seen) };
  } catch (e) {
    return failed(e, "The SKUs could not be read.");
  }
}

/** Everything a quote or the settings opens on, in one request. */
export async function loadIrQuote(): Promise<Outcome<IrqBoot>> {
  try {
    const { db, user } = await session("read");
    const [main, fields, conts] = await Promise.all([db.rpc("ir_quote_read"), crmFields(db), contsList(db, null)]);
    if (main.error) return { ok: false, error: words(main.error, "The quotation settings could not be read.") };
    const m = (main.data ?? {}) as Partial<IrqBoot> & { liveAt?: string | null };
    return {
      ok: true,
      data: {
        quote: !!m.quote, edit: !!m.edit, live: m.live ?? null, liveAt: m.liveAt ?? null, draft: m.draft ?? null,
        drafts: Array.isArray(m.drafts) ? m.drafts : [],
        contsSkus: conts.skus ?? [], contsAt: conts.at, convert: !!m.quote && contsConfigured(),
        crmFields: fields, user: { id: user.id, name: user.name ?? "" },
      },
    };
  } catch (e) {
    return failed(e, "The quotation settings could not be read.");
  }
}

/** The Principal's draft ('draft'), or Publish ('publish'); a null draft throws it away (Cancel). */
export async function saveIrQuoteConfig(kind: "draft" | "publish", config: unknown): Promise<Outcome<string | null>> {
  try {
    if (kind !== "draft" && kind !== "publish") return { ok: false, error: "Unknown save." };
    const { db } = await session("settings");
    const { data, error } = await db.rpc("ir_quote_save_config", { p_kind: kind, p_config: config ?? null });
    if (error) return { ok: false, error: words(error, "The settings could not be saved.") };
    return { ok: true, data: (data as string | null) ?? null };
  } catch (e) {
    return failed(e, "The settings could not be saved.");
  }
}

/**
 * Quote settings › From CRM › + (2026-12-28): a field The Conts' sales order takes, put on the CRM's Customer info form —
 * the one the quote reads. The database asks CRM · Manage. Answers the form's fields as they are now.
 */
export async function addIrQuoteCrmField(id: string): Promise<Outcome<IrqCrmField[]>> {
  try {
    const field = ERP_FIELDS.find(f => f.id === id);
    if (!field) return { ok: false, error: "That field is not known." };
    const { db } = await session("settings");
    const form = await customerForm(db);
    if (!form?.sub_department_id || !Array.isArray(form.sections) || !form.sections.length) return { ok: false, error: "Save the CRM's Customer form once first, then add the field." };
    const { error } = await db.rpc("crm_save_form_in", { p_sub: form.sub_department_id, p_id: form.id, p_name: form.name, p_sections: withErpField(form.sections, field), p_kind: "customer" });
    if (error) return { ok: false, error: words(error, "The field could not be added.") };
    return { ok: true, data: await crmFields(db) };
  } catch (e) {
    return failed(e, "The field could not be added.");
  }
}

/** One quote draft of the caller's own; null deletes it. */
export async function saveIrQuoteDraft(id: string, draft: unknown): Promise<Outcome<null>> {
  try {
    if (typeof id !== "string" || !id || id.length > 64) return { ok: false, error: "That draft has no name." };
    const { db } = await session("quote");
    const { error } = await db.rpc("ir_quote_save_draft", { p_id: id, p_draft: draft ?? null });
    return error ? { ok: false, error: words(error, "The draft could not be saved.") } : { ok: true, data: null };
  } catch (e) {
    return failed(e, "The draft could not be saved.");
  }
}

/**
 * Convert to Sales Order (2026-12-23): the quotation to The Conts ERP, and the address that opens it there as a filled New
 * Sales Order. Nothing is raised: the salesperson presses Create under their own account. `docNo` = it is one already.
 */
export async function convertIrQuote(quote: ConvertQuote, again: boolean): Promise<{ ok: true; url: string } | { ok: false; error: string; docNo?: string }> {
  try {
    const { user } = await session("quote");
    if (!quote || typeof quote.quoteRef !== "string" || !/^[\w-]{1,64}$/.test(quote.quoteRef) || JSON.stringify(quote).length > 500_000) return { ok: false, error: "This quotation could not be read. Save it and try again." };
    // A draft's id is unique to its owner alone, so the owner is part of the reference.
    const r = await contsFetch(`/handoffs${again === true ? "?again=1" : ""}`, { method: "POST", body: { ...quote, quoteRef: `${user.id}:${quote.quoteRef}`, salesperson: user.name ?? "" } });
    if (typeof r.url !== "string" || !r.url.startsWith("https://")) return { ok: false, error: "The Conts ERP could not answer. Try again." };
    return { ok: true, url: r.url };
  } catch (e) {
    if (e instanceof ContsError && e.status === 409 && typeof e.body.docNo === "string") return { ok: false, error: e.message, docNo: e.body.docNo };
    return failed(e, "The quotation could not be converted. Try again.");
  }
}

/**
 * The CRM's customers the caller may see (the CRM's own row policies decide), by name or phone — step 1's search.
 * Each comes with the Customer info form's answers: the built-ins from their columns, the rest from `extra`.
 */
export async function searchIrQuoteCustomers(q: string): Promise<Outcome<IrqCrmCustomer[]>> {
  try {
    // Nothing typed: the latest customers; one letter: names starting with it, A–Z; more: as before (irq-customer-search.ts).
    const { or, limit, byName } = irqCustomerFilter(q);
    const { db } = await session("read");
    let read = db
      .from("crm_contacts")
      .select("id, name, phone, property_type, unit_size, unit_location, requirement, budget, extra");
    if (or) read = read.or(or);
    const { data, error } = await (byName ? read.order("name", { ascending: true }) : read.order("last_customer_at", { ascending: false, nullsFirst: false }))
      .limit(limit);
    if (error) return { ok: false, error: words(error, "The CRM could not be searched.") };
    type Row = { id: string; name: string | null; phone: string | null; property_type: string | null; unit_size: string | null; unit_location: string | null; requirement: string | null; budget: string | null; extra: Record<string, string> | null };
    return {
      ok: true,
      data: ((data ?? []) as Row[]).map(r => ({
        id: r.id,
        values: {
          ...(r.extra ?? {}),
          name: r.name ?? "", phone: r.phone ?? "", type: r.property_type ?? "", size: r.unit_size ?? "",
          loc: r.unit_location ?? "", req: r.requirement ?? "", budget: r.budget ?? "",
        },
      })),
    };
  } catch (e) {
    return failed(e, "The CRM could not be searched.");
  }
}
