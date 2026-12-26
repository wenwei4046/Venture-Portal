import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccountUser, getMemberUser } from "@/lib/auth";
import { fetchByKeys } from "@/lib/paginate";
import { canDo } from "@/lib/permission-actions";
import { createClient } from "@/lib/supabase/server";
import { isPrincipalAccount } from "@/lib/view-as";
import { nearestFirst, readContsBook, whoFromRow, type ContsBook, type ContsContactRow, type ContsCustomer } from "./conts-book";
import { accountsOf, type SourceBrand } from "./crm-source";
import { irqCustomerFilter } from "./irq-customer-search";
import { principalReadContext } from "./read-access";
import type { MemberOutcome } from "./server";
import type { MemberReadContext } from "./types";

/**
 * IR's and DC's Insight (2026-12-26): The Conts ERP's orders under the member's own session. The database decides whose
 * (`member_conts_orders`: one's own and one's team's; for a Principal, somebody's or the whole sub-department's), and the
 * CRM's own row policies whom of the linked customers the reader is shown. Linking an order is the CRM's write
 * (crm-actions.ts › crmWrite, `conts_order_chat_set`).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTACT = "id, name, phone, channel, status, ad_source_id, ad_headline, ad_media, created_at, assigned_to, won_amount";
const thrown = (error: unknown, fallback: string) => ({ ok: false as const, error: error instanceof Error && error.message ? error.message.slice(0, 250) : fallback });

/** The ads' names, where they have one (crm_ad_names). */
async function adNamesOf(db: SupabaseClient, rows: readonly ContsContactRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap(r => (r.ad_source_id ? [r.ad_source_id] : [])))];
  const named = await fetchByKeys<{ ad_source_id: string; name: string }, string>(ids, some => db.from("crm_ad_names").select("ad_source_id, name").in("ad_source_id", some), "ad names");
  return new Map(named.map(n => [n.ad_source_id, n.name?.trim() ?? ""]));
}

/** `whole`: the Principal viewing nobody — every order of the sub-department. */
export async function loadContsBook(subDepartmentId: string, context?: MemberReadContext, whole = false): Promise<MemberOutcome<ContsBook>> {
  try {
    const user = await getMemberUser();
    if (!user?.is_active) throw new Error("Sign in with an active work account.");
    if (!UUID.test(subDepartmentId) || (context && context.subDepartmentId !== subDepartmentId)) throw new Error("Choose a valid department.");
    const principal = whole ? isPrincipalAccount(user) : principalReadContext(user, context);
    if (whole && !principal) throw new Error("Only Principal can see a whole department's orders.");
    if (!principal && !user.permissions.includes("member_insight")) throw new Error("This account does not have access to this member feature.");
    const db = (await createClient()) as unknown as SupabaseClient;
    const { data, error } = await db.rpc("member_conts_orders", { p_sub_department: subDepartmentId, p_staff: context?.staffId ?? null, p_whole: whole });
    if (error) throw new Error(error.message);
    const book = readContsBook(data);
    if (!book) throw new Error("The sales orders are temporarily unavailable.");
    const linked = [...new Set(book.orders.flatMap(o => (o.chat ? [o.chat.contact] : [])))];
    if (!linked.length) return { ok: true, data: book };
    const rows = await fetchByKeys<ContsContactRow, string>(linked, ids => db.from("crm_contacts").select(CONTACT).in("id", ids), "linked customers");
    const names = await adNamesOf(db, rows), who = new Map(rows.map(r => [r.id, whoFromRow(r, names)]));
    return { ok: true, data: { ...book, orders: book.orders.map(o => (o.chat ? { ...o, chat: { ...o.chat, who: who.get(o.chat.contact) ?? null } } : o)) } };
  } catch (error) {
    return thrown(error, "The sales orders could not be read.");
  }
}

/**
 * The CRM customers an order may be linked to, as the reader's CRM lists them: what is typed, or — nothing typed — the ones
 * it is most likely of (Won with no order, its salesperson's, a word of its customer's name), then the latest.
 */
export async function findContsCustomers(brand: SourceBrand, query: string, order: { customer: string; seller: string }): Promise<MemberOutcome<ContsCustomer[]>> {
  try {
    const account = await getAccountUser();
    if (!account?.is_active) throw new Error("Sign in with an active work account.");
    if (!canDo(account, "crm", "edit", "own")) throw new Error("Linking an order needs the CRM in your title's permissions.");
    const accounts = brand === "conts" || brand === "dc" ? accountsOf(brand) : [];
    if (!accounts.length) throw new Error("Choose a valid department.");
    const db = (await createClient()) as unknown as SupabaseClient;
    type Ask = PromiseLike<{ data: unknown; error: { message: string } | null }>;
    const read = async (ask: Ask | null) => { if (!ask) return []; const { data, error } = await ask; if (error) throw new Error(error.message); return (data ?? []) as ContsContactRow[]; };
    const from = () => db.from("crm_contacts").select(CONTACT).in("account_id", accounts);
    const typed = irqCustomerFilter(query), named = order.customer.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1).slice(0, 5);
    const [lists, people] = await Promise.all([
      Promise.all(typed.or ? [read(from().or(typed.or).order(typed.byName ? "name" : "created_at", { ascending: typed.byName }).limit(typed.limit) as Ask)] : [
        read(from().eq("status", "won").is("won_amount", null).order("created_at", { ascending: false }).limit(40) as Ask),
        read(named.length ? (from().or(named.map(w => `name.ilike.%${w}%`).join(",")).order("created_at", { ascending: false }).limit(20) as Ask) : null),
        read(from().order("created_at", { ascending: false }).limit(30) as Ask),
      ]),
      db.rpc("crm_people"),
    ]);
    const rows = [...new Map(lists.flat().map(r => [r.id, r])).values()], names = await adNamesOf(db, rows);
    const staff = new Map(((people.data as { people?: { id: string; name: string }[] } | null)?.people ?? []).map(p => [p.id, p.name]));
    return { ok: true, data: (typed.or ? rows : nearestFirst(rows, order).slice(0, 40)).map(r => ({
      id: r.id, ...whoFromRow(r, names), phone: r.phone ?? "", status: r.status, holder: r.assigned_to ? staff.get(r.assigned_to) ?? null : null, linked: r.won_amount != null,
    })) };
  } catch (error) {
    return thrown(error, "The CRM's customers could not be read.");
  }
}
