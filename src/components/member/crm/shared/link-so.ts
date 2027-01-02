/**
 * A customer's sales order, linked from the CRM (the user, 2026-12-29: "要做pop up notification, and 一个link to so"). Until then an
 * order was linked from the Revenue app's Insight alone (Link to chat), a page away from the chat. The same link and the same
 * write (conts_order_chat_set): the order's side asks whose it is, the customer's side who works them. IR's; Dream Crafter's waits.
 */
import type { CrmCustomer, CrmData } from "@/lib/member/crm-data";
import type { CrmOrder } from "@/lib/member/crm-orders";
import { brandOf } from "@/lib/member/crm-source";

type Read = Pick<CrmData, "customers" | "orders">;
type Who = Pick<CrmCustomer, "id" | "name" | "accountId" | "assignedTo">;

export const SO_ICON = "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h4";

/** The menu's Link to SO, and the pop-up, are for The Conts' customers. */
export const takesSo = (c: Pick<CrmCustomer, "accountId">) => brandOf(c.accountId) !== "dc";

/** The orders a customer has, newest first. */
export const linkedTo = (data: Pick<CrmData, "orders">, customerId: string): CrmOrder[] => (data.orders ?? []).filter(o => o.contact === customerId);

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);

/** The order's phone is this customer's (the user, 2027-01-02: "号码一样就提示，由 sales 确认才连"): pointed out, never linked by itself. */
export const isSamePhone = (o: Pick<CrmOrder, "samePhone">, customerId: string) => !!o.samePhone?.includes(customerId);

/** The orders no customer has yet: the likeliest first (the customer's phone, then its salesperson holds the customer, then a word of the name), then the newest. */
export function freeOrders(data: Pick<CrmData, "orders">, c: Who, query = ""): CrmOrder[] {
  const name = new Set(words(c.name)), q = query.trim().toLowerCase();
  const score = (o: CrmOrder) => (isSamePhone(o, c.id) ? 4 : 0) + (words(o.customer).some(w => name.has(w)) ? 2 : 0) + (c.assignedTo && (o.seller === c.assignedTo || o.holders.some(h => h.id === c.assignedTo)) ? 1 : 0);
  return (data.orders ?? [])
    .filter(o => o.brand === "conts" && !o.contact && !o.stopped && (!q || `${o.doc} ${o.customer} ${o.project} ${o.sellerName}`.toLowerCase().includes(q)))
    .map(o => ({ o, s: score(o) }))
    .sort((a, b) => b.s - a.s || b.o.date.localeCompare(a.o.date) || b.o.doc.localeCompare(a.o.doc))
    .map(x => x.o);
}

/** The orders no customer has yet with this one's phone. */
export const phoneOrders = (data: Pick<CrmData, "orders">, c: Who): CrmOrder[] => freeOrders(data, c).filter(o => isSamePhone(o, c.id));

/** What the pop-up asks for: somebody's own customers marked Won whose sale has no order yet, and any with their phone on a free one. */
export function soWaiting(data: Read, staffId: string): CrmCustomer[] {
  const has = new Set((data.orders ?? []).filter(o => !o.stopped).map(o => o.contact));
  return data.customers.filter(c => c.assignedTo === staffId && takesSo(c) && ((c.status === "won" && c.wonAmount == null && !has.has(c.id)) || phoneOrders(data, c).length > 0));
}

/** The data once an order names this customer, or nobody: what the screen shows until the next look at the server. */
export function withLink<D extends Read>(data: D, doc: string, customerId: string | null, amount: number | null): D {
  const was = data.orders?.find(o => o.doc === doc)?.contact ?? null;
  const orders = data.orders?.map(o => (o.doc === doc ? { ...o, contact: customerId } : o));
  const sum = (id: string) => (orders ?? []).filter(o => o.contact === id && !o.stopped).reduce((n, o) => n + o.total, 0) || null;
  return { ...data, orders, customers: data.customers.map(c =>
    c.id === customerId ? { ...c, status: "won" as const, wonAmount: amount ?? sum(c.id) }
      : c.id === was ? { ...c, wonAmount: sum(c.id) } : c) };
}
