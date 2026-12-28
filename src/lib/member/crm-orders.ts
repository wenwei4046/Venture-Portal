/**
 * The Conts ERP's sales orders in the CRM (2026-12-26, mig 20261226060000 — the user, of the CRM's Won: "那边的 Sales figure
 * 改成从 The Conts ERP 那边拉过来", "不要错乱，因为那边的 figure 就会显示从 The Conts ERP 那边拉过来的 total figure"): every sale the
 * CRM shows is one of these — a chat linked to it or not — dated the day it was signed, at the ERP's own total. Read as
 * `crm_sales_orders`: everybody's for whoever sees everybody's CRM, else one's own line's part of theirs.
 */
import type { CrmData } from "./crm-data";
import { brandOf, type SourceBrand } from "./crm-source";

export interface CrmOrder {
  /** The ERP's number. */
  doc: string;
  brand: SourceBrand;
  /** The day it was signed, 'YYYY-MM-DD'. */
  date: string;
  customer: string;
  project: string;
  total: number;
  paid: number;
  /** Its first payment is in; everything is. */
  firstIn: boolean;
  paidUp: boolean;
  /** Why the ERP does not count it (cancelled, on hold): no sale. */
  stopped: string | null;
  seller: string;
  sellerName: string;
  /** Who holds it, of the people one sees here, and each one's part (a shared order: half each). */
  holders: { id: string; name: string; part: number }[];
  /** The CRM customer it is linked to. */
  contact: string | null;
  /** No order of the ERP's: an older IR deal at the amount typed in the CRM (`olderSales`). */
  typed?: true;
}

const isRow = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** `crm_sales_orders`' answer; `nameAs` writes people's names as the CRM does. */
export function ordersFrom(v: unknown, nameAs: (name: string) => string = n => n): CrmOrder[] {
  return (Array.isArray(v) ? v : []).filter(isRow).flatMap((r): CrmOrder[] => {
    const doc = text(r.doc), date = text(r.date).slice(0, 10), brand = r.brand === "conts" || r.brand === "dc" ? r.brand : null;
    if (!doc || !brand || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    return [{
      doc, brand, date, customer: text(r.customer), project: text(r.project), total: num(r.total), paid: num(r.paid), firstIn: r.firstIn === true, paidUp: r.paidUp === true,
      stopped: text(r.stopped) || null, seller: text(r.seller), sellerName: nameAs(text(r.sellerName)), contact: text(r.contact) || null,
      holders: (Array.isArray(r.holders) ? r.holders : []).filter(isRow).map(h => ({ id: text(h.id), name: nameAs(text(h.name)), part: num(h.part) })),
    }];
  });
}

/** When it was signed, as an instant: that day's noon at the office, so every clock reads the same day. */
export const signedAt = (o: Pick<CrmOrder, "date">): string => `${o.date}T04:00:00.000Z`;

/** What of an order is these people's — of everybody it lists, with nobody named. */
export const partOf = (o: Pick<CrmOrder, "holders">, who: ReadonlySet<string> | null = null): number =>
  o.holders.reduce((s, h) => s + (!who || who.has(h.id) ? h.part : 0), 0);

/** These people's orders, each with their part of it alone — as the database hands them to a leader (View as one). */
export const ordersOf = (orders: readonly CrmOrder[] | undefined, who: ReadonlySet<string>): CrmOrder[] =>
  (orders ?? []).flatMap(o => { const holders = o.holders.filter(h => who.has(h.id)); return holders.length ? [{ ...o, holders }] : []; });

type Sold = Pick<CrmData, "customers" | "events" | "orders" | "older">;
const officeDay = (at: string) => new Date(Date.parse(at) + 8 * 3_600_000).toISOString().slice(0, 10);

/** The last time a customer was marked won, and who held them then (the journey's `owner`). */
export const lastWon = (data: Pick<CrmData, "events">, customerId: string) =>
  data.events.filter(e => e.customerId === customerId && (e.kind === "won" || (e.kind === "status" && e.data?.to === "won"))).sort((a, b) => b.at.localeCompare(a.at))[0];

/**
 * IR's older deals (the user, 2026-12-28: "旧单显示以前填的金额并算进总数", then of Insight "数据要统一", "只算IR的", "DC 的不要算进来"):
 * a customer won before 26 Dec 2026 with no order of the ERP's, as a sale at the amount last typed, on the day they were won,
 * whoever held them then its seller. An order linked — or one the ERP stopped — takes its place. Closed deals, Insight and
 * Reports all read them here, so their totals agree; Dream Crafter's have none.
 */
export function olderSales(data: Sold): CrmOrder[] {
  if (data.older) return data.older;
  const ordered = new Set((data.orders ?? []).map(o => o.contact));
  return data.customers.filter(c => c.status === "won" && c.wonAmount == null && brandOf(c.accountId) !== "dc" && !ordered.has(c.id)).flatMap((c): CrmOrder[] => {
    const said = (data.events ?? []).filter(e => e.customerId === c.id && e.kind === "won" && Number(e.data?.amount) > 0).sort((a, b) => b.at.localeCompare(a.at))[0];
    const won = said && lastWon(data, c.id);
    if (!won) return [];
    return [{ doc: c.id, brand: "conts", date: officeDay(won.at), customer: c.name, project: "", total: Math.round(Number(said.data!.amount) * 100) / 100, paid: 0, firstIn: false, paidUp: false, stopped: null,
      seller: "", sellerName: "", holders: [{ id: won.owner ?? c.assignedTo ?? "", name: "", part: 1 }], contact: c.id, typed: true }];
  });
}
/** Every sale the CRM counts: the ERP's orders, and IR's older deals. */
export const salesOf = (data: Sold): CrmOrder[] => [...(data.orders ?? []), ...olderSales(data)];
/** What each older deal's customer was won at — Reports' Won amount, where the ERP's (`wonAmount`) is none. */
export const olderAmounts = (data: Sold): ReadonlyMap<string, number> => new Map(olderSales(data).map(o => [o.doc, o.total]));

/** The sales of a period: the orders signed in it that the ERP counts — everybody's, or these people's part of them. `typed`: how many of them are older deals. */
export function soldIn(orders: readonly CrmOrder[] | undefined, inPeriod: (at: string) => boolean, who: ReadonlySet<string> | null = null): { sales: number; orders: number; typed?: number } {
  let sales = 0, n = 0, typed = 0;
  for (const o of orders ?? []) {
    const part = o.stopped || !inPeriod(signedAt(o)) ? 0 : partOf(o, who);
    sales += o.total * part;
    n += part;
    if (o.typed) typed += part;
  }
  return { sales: Math.round(sales * 100) / 100, orders: Math.round(n * 100) / 100, ...(typed ? { typed } : {}) };
}
