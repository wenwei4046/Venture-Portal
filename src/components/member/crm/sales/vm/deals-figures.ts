// What a closed deal is and whose it is (deals.ts hands these on), apart from the page that opens its files.
import type { CrmCustomer, CrmData, CrmVisit } from "@/lib/member/crm-data";
import { signedAt } from "@/lib/member/crm-orders";

/**
 * A closed deal is a sales order of The Conts ERP (2026-12-26 — "那边的 figure 就会显示从 The Conts ERP 那边拉过来的 total figure"):
 * its day, its total and who sold it, with the CRM customer it is linked to once it is. A customer marked Won with no sales
 * order linked stands with the amount the salesperson typed when they won it, until 26 Dec 2026, when Won stopped asking for one
 * (the user, 2026-12-28: "旧单显示以前填的金额并算进总数"); the ERP's takes its place once an order is linked. With none typed they
 * are listed apart, without an amount.
 */
export interface ClosedDeal {
  /** The ERP's number, else the customer's id. */
  key: string;
  /** The ERP's number; null: marked Won, no sales order linked yet. */
  doc: string | null;
  /** The CRM customer; null: no chat linked. */
  customerId: string | null;
  name: string;
  /** What of the order's total is of the people listed: all of it, but for a shared one. */
  amount: number | null;
  /** `amount` is what the salesperson typed in the CRM, not the ERP's. */
  typed?: true;
  /** The day it was signed; of a customer with no order, when they were won. */
  at: string;
  sellers: { id: string; name: string; part: number }[];
  /** The visit it was won at. */
  visit: CrmVisit | null;
  /** The customer's first contact (their chat's start) — how long the deal took (the owner, 2026-11-23). */
  firstAt?: string;
  /** Unit size and where the lead came from, for the desktop's table (2026-11-23). */
  unit?: string; ad?: string;
}
type Read = Pick<CrmData, "customers" | "visits" | "events" | "orders">;

const cents = (n: number) => Math.round(n * 100) / 100;
export const partsOf = (d: Pick<ClosedDeal, "sellers">) => d.sellers.reduce((s, x) => s + x.part, 0);

/** What was typed when they were last won with an amount (crm_events, kind won); null: never. */
function typedAmount(data: Read, customerId: string): number | null {
  const said = data.events.filter(e => e.customerId === customerId && e.kind === "won" && Number(e.data?.amount) > 0).sort((a, b) => b.at.localeCompare(a.at))[0];
  return said ? cents(Number(said.data!.amount)) : null;
}

/** Every sales order the CRM reads, and every Won customer with none, newest first (the Team side's Closed deals, 2026-11-20). */
export function allClosedDeals(data: Read): ClosedDeal[] {
  const customers = new Map(data.customers.map(c => [c.id, c])), orders = (data.orders ?? []).filter(o => !o.stopped);
  const wonAt = (id: string) => data.visits.filter(v => v.customerId === id && v.outcome === "won").sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
  const from = (c: CrmCustomer) => ({ customerId: c.id, name: c.name, visit: wonAt(c.id), firstAt: c.createdAt, unit: c.details?.size || "", ad: c.ad || "" });
  const sold = orders.map((o): ClosedDeal => {
    const c = o.contact ? customers.get(o.contact) : undefined;
    return { customerId: null, name: o.customer || o.doc, visit: null, ...(c ? from(c) : {}), key: o.doc, doc: o.doc, amount: cents(o.total * partsOf({ sellers: o.holders })), at: signedAt(o), sellers: o.holders };
  });
  const linked = new Set(orders.map(o => o.contact)), stopped = new Set((data.orders ?? []).filter(o => o.stopped).map(o => o.contact));
  const waiting = data.customers.filter(c => c.status === "won" && c.wonAmount == null && !linked.has(c.id)).flatMap((c): ClosedDeal[] => {
    // Whoever held the customer when they were won (the journey names them as `owner`), else whoever holds them now.
    const ev = data.events.filter(e => e.customerId === c.id && (e.kind === "won" || (e.kind === "status" && e.data?.to === "won"))).sort((a, b) => b.at.localeCompare(a.at))[0];
    const about = from(c), at = ev?.at ?? about.visit?.start, seller = ev?.owner ?? c.assignedTo;
    // Of a customer whose order the ERP cancelled or holds, nothing typed counts: the ERP has said what became of it.
    const typed = stopped.has(c.id) ? null : typedAmount(data, c.id);
    return at ? [{ ...about, key: c.id, doc: null, amount: typed, ...(typed != null ? { typed: true as const } : {}), at, sellers: seller ? [{ id: seller, name: "", part: 1 }] : [] }] : [];
  });
  return [...sold, ...waiting].sort((a, b) => b.at.localeCompare(a.at) || b.key.localeCompare(a.key));
}

/** These people's, each at their part. */
export function dealsOf(deals: ClosedDeal[], who: ReadonlySet<string>): ClosedDeal[] {
  return deals.flatMap(d => {
    const sellers = d.sellers.filter(s => who.has(s.id)), all = partsOf(d), part = partsOf({ sellers });
    return part ? [{ ...d, sellers, amount: d.amount == null ? null : cents((d.amount * part) / all) }] : [];
  });
}
export const closedDeals = (data: Read, ownerId: string): ClosedDeal[] => dealsOf(allClosedDeals(data), new Set([ownerId]));

/** How many sales orders a list holds. */
export const ordersIn = (deals: Pick<ClosedDeal, "doc">[]) => deals.filter(d => d.doc).length;

/** How many deals a list's total is of: its sales orders, and the older deals at the amount typed for them. */
export const countedIn = (deals: Pick<ClosedDeal, "amount">[]) => deals.filter(d => d.amount != null).length;

/** How long a deal took, first contact to won: "Same day", "1 day", "18 days". */
export function tookOf(firstAt: string | undefined, at: string): string {
  if (!firstAt) return "";
  const a = new Date(firstAt), b = new Date(at);
  const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86_400_000);
  return days <= 0 ? "Same day" : days === 1 ? "1 day" : `${days} days`;
}
