import { payoutStepsOf, type PayoutStep } from "@/lib/commission/payout-steps";

/**
 * The Conts ERP's sales orders in the Revenue app (2026-12-26, mig 20261226060000 — the user, of IR and DC: "只需要 track：
 * 1. Sales order 2. Sales amount 3. Payment status"; and of where a sale came from: "Sales Person 可以选择已经开了单的 Sales
 * Order，去 linkage with 其中一个 chat 或者 contact"): what `member_conts_orders` answers, checked and shaped, and the CRM
 * customer each order is linked to as the reader's own CRM shows them. No margin and no cost is in it.
 */
export interface ContsStep {
  /** The ERP's own word for it ("1ST PAYMENT"). */
  label: string;
  /** Its part of the order, in hundredths of a per cent (1500 = 15%). */
  bp: number | null;
  amount: number;
  /** What finance has confirmed on it, and what it has yet to confirm. */
  paid: number;
  waiting: number;
  received: boolean;
}
export interface ContsHolder { id: string; name: string; part: number }
/** The customer of a linked order, as the reader's CRM names them. */
export interface ContsChatWho {
  name: string;
  channel: "whatsapp" | "messenger";
  /** "Video ad · Skyline launch"; empty when they came from no ad. */
  ad: string;
  /** Their first message. */
  since: string;
}
export interface ContsChat {
  contact: string;
  by: string;
  at: string;
  /** Null: linked, to a customer who is not in the reader's CRM. */
  who: ContsChatWho | null;
}
export interface ContsOrder {
  /** The ERP's number — the order's identity here. */
  doc: string;
  /** Its bill on Comm Cal, for Share order and the rest; null while it has none. */
  id: string | null;
  date: string;
  /** 'YYYY-MM': the month it counts in. */
  month: string;
  customer: string;
  project: string;
  total: number;
  paid: number;
  balance: number;
  /** What of it finance has confirmed: what our own payment tranches are read on. */
  collected: number;
  /** Its payment terms, in order; none while the ERP has none for it. */
  steps: ContsStep[];
  payments: { on: string; amount: number }[];
  /** The first payment is in: its commission may be paid. */
  firstIn: boolean;
  firstOn: string | null;
  /** Every payment is in and nothing is owed: the balance of its commission too. */
  paidUp: boolean;
  fullOn: string | null;
  /** Why the ERP does not count it: cancelled, on hold. Listed, and no sale. */
  stopped: string | null;
  seller: { id: string; name: string };
  holders: ContsHolder[];
  chat: ContsChat | null;
  /** The reader may link it to a chat, or change its link. */
  canLink: boolean;
}
export interface ContsBook {
  /** When the ERP was last read. */
  syncedAt: string | null;
  /** How the commission is paid out as a customer pays (Rules › Scheme rules › Payment tranches); null: by the ERP's own payments. */
  tranches: PayoutStep[] | null;
  orders: ContsOrder[];
}
/** A CRM customer an order may be linked to. */
export interface ContsCustomer extends ContsChatWho {
  id: string;
  phone: string;
  status: string;
  /** Whose customer it is. */
  holder: string | null;
  /** An order is linked to them already. */
  linked: boolean;
}

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const amount = (v: unknown): number => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : 0; };
const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);

function orderFrom(r: Row): ContsOrder | null {
  const doc = text(r.doc), date = day(r.date), month = text(r.month), seller = isRow(r.seller) ? r.seller : {};
  if (!doc || !date || !/^\d{4}-\d{2}$/.test(month)) return null;
  const chat = isRow(r.chat) && text(r.chat.contact) ? r.chat : null;
  return {
    doc, id: text(r.id) || null, date, month, customer: text(r.customer), project: text(r.project),
    total: amount(r.total), paid: amount(r.paid), balance: amount(r.balance), collected: amount(r.collected ?? r.paid),
    steps: rows(r.steps).map(s => ({ label: text(s.label), bp: s.bp == null ? null : amount(s.bp), amount: amount(s.amount), paid: amount(s.paid), waiting: amount(s.waiting), received: s.received === true })),
    payments: rows(r.payments).flatMap(p => { const on = day(p.on); return on ? [{ on, amount: amount(p.amount) }] : []; }),
    firstIn: r.firstIn === true, firstOn: day(r.firstOn), paidUp: r.paidUp === true, fullOn: day(r.fullOn), stopped: text(r.stopped) || null,
    seller: { id: text(seller.id), name: text(seller.name) },
    holders: rows(r.holders).map(h => ({ id: text(h.id), name: text(h.name), part: amount(h.part) })),
    chat: chat ? { contact: text(chat.contact), by: text(chat.by), at: text(chat.at), who: null } : null,
    canLink: r.canLink === true,
  };
}

/** `member_conts_orders`' answer; null when it is not the shape this app reads. */
export function readContsBook(v: unknown): ContsBook | null {
  if (!isRow(v) || !Array.isArray(v.orders)) return null;
  return { syncedAt: text(v.syncedAt) || null, tranches: payoutStepsOf(v.tranches), orders: rows(v.orders).flatMap(r => { const o = orderFrom(r); return o ? [o] : []; }) };
}

/** What a customer's row says of where they came from. */
export interface ContsContactRow {
  id: string;
  name: string | null;
  phone: string | null;
  channel: string;
  status: string;
  ad_source_id: string | null;
  ad_headline: string | null;
  ad_media: string | null;
  created_at: string;
  assigned_to: string | null;
  won_amount: number | string | null;
}
const AD_KIND: Record<string, string> = { video: "Video ad", image: "Image ad" };

/** The customer as the CRM names them: the ad's own name where it has one, else Meta's headline, by the ad's kind. */
export function whoFromRow(r: ContsContactRow, adNames: ReadonlyMap<string, string>): ContsChatWho {
  const named = r.ad_source_id ? adNames.get(r.ad_source_id) || r.ad_headline?.trim() || "" : "";
  return {
    name: r.name?.trim() || r.phone || "Customer", channel: r.channel === "messenger" ? "messenger" : "whatsapp", since: r.created_at,
    ad: r.ad_source_id ? [AD_KIND[r.ad_media ?? ""] ?? "Ad", named].filter(Boolean).join(" · ") : "",
  };
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);
/**
 * Whom an order is most likely of, first: Won with no order yet, its salesperson's own, a word of its name; then the
 * newest.
 */
export function nearestFirst(rows: readonly ContsContactRow[], order: { customer: string; seller: string }): ContsContactRow[] {
  const said = new Set(words(order.customer));
  const score = (r: ContsContactRow) => (r.status === "won" && r.won_amount == null ? 4 : 0) + (r.assigned_to === order.seller ? 2 : 0)
    + (words(r.name ?? "").some(w => said.has(w)) ? 5 : 0) - (r.won_amount != null ? 3 : 0);
  return [...rows].map(r => ({ r, n: score(r) })).sort((a, b) => b.n - a.n || b.r.created_at.localeCompare(a.r.created_at)).map(x => x.r);
}
