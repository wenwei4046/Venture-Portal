import type { ContsBook, ContsOrder, ContsStep } from "@/lib/member/conts-book";
import { pctLabel } from "@/lib/member/share-requests";
import { initials, klDate, klLongTime, longDayLabel, ordinal, rm, rm2, shortDay } from "../../format";
import type { Tone } from "../ladder";
import type { InsightPeriod } from "../period";

/**
 * Insight for IR and DC (2026-12-26 — the user: "IR 跟 DC 那边暂时不需要开放 track margins，只需要 track：1. Sales order
 * 2. Sales amount 3. Payment status … First payment 搞掂后，才能 pay commission · 第四个 payment 搞掂后，才可以 pay balance
 * commission"): their orders are The Conts ERP's (`member_conts_orders`), each paid in the parts its terms set. A sale is
 * the order as signed, from the day it is signed; what is paid of it says when its commission may be. No margin, no KPI.
 */

/** `RM 11,000`; `RM 55,855.50` when there are sen. */
export const money = (n: number): string => (Math.round(n * 100) % 100 === 0 ? rm(n) : rm2(n));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sen = (n: number) => Math.round(n * 100) / 100;

/** An order the ERP counts: not cancelled, not on hold. */
export const counts = (o: ContsOrder): boolean => !o.stopped;
const within = (o: ContsOrder, p: InsightPeriod) => o.month >= p.from && o.month <= p.through;
/** What of an order is these people's: all of it for a whole sub-department (`who` null), else their holders' parts. */
const partOf = (o: ContsOrder, who: ReadonlySet<string> | null) => (who ? o.holders.reduce((s, h) => s + (who.has(h.id) ? h.part : 0), 0) : 1);
const heldBy = (o: ContsOrder, who: ReadonlySet<string> | null) => partOf(o, who) > 0;

/** `1st payment` for the ERP's "1ST PAYMENT"; its place when it names none. */
export function stepName(step: Pick<ContsStep, "label">, i: number): string {
  const said = step.label.toLowerCase();
  return said ? said.charAt(0).toUpperCase() + said.slice(1) : `${ordinal(i + 1)} payment`;
}

export interface ContsFigures {
  /** Signed, and what of it has come in — these people's part of each order. */
  sales: number;
  received: number;
  orders: ContsOrder[];
  /** The orders whose first payment is in, and the ones paid in full. */
  first: ContsOrder[];
  full: ContsOrder[];
  /** `4th payment` when every order has four; `Last payment` when their terms differ. */
  lastLabel: string;
}
/** What these people sold over the period (`who` null: everybody). */
export function contsFigures(book: ContsBook | null, period: InsightPeriod, who: ReadonlySet<string> | null): ContsFigures {
  const orders = (book?.orders ?? []).filter(o => counts(o) && within(o, period) && heldBy(o, who));
  const sum = (f: (o: ContsOrder) => number) => sen(orders.reduce((s, o) => s + f(o) * partOf(o, who), 0));
  const steps = new Set(orders.map(o => o.steps.length).filter(n => n > 0));
  const n = steps.size === 1 ? [...steps][0] : 0;
  return { sales: sum(o => o.total), received: sum(o => o.paid), orders, first: orders.filter(o => o.firstIn), full: orders.filter(o => o.paidUp), lastLabel: n > 1 ? `${ordinal(n)} payment` : "Last payment" };
}

/** Where an order stands, in a few words. */
export function standing(o: ContsOrder): { text: string; tone: Tone } {
  if (o.stopped) return { text: /hold/i.test(o.stopped) ? "On hold" : "Cancelled", tone: "neutral" };
  if (o.paidUp) return { text: "Paid in full", tone: "good" };
  if (o.firstIn) return { text: `${o.steps.filter(s => s.received).length} of ${o.steps.length} payments in`, tone: "good" };
  const first = o.steps[0];
  if (!first) return { text: "No payment terms", tone: "warn" };
  if (first.waiting > 0 && first.paid + first.waiting >= first.amount) return { text: "1st payment being confirmed", tone: "warn" };
  return { text: first.paid + first.waiting > 0 ? "1st payment part paid" : "Waiting for 1st payment", tone: "warn" };
}

/** How much of each payment is in, 0–1; an order with no terms is one bar of the whole. */
const barOf = (o: ContsOrder): number[] => (o.steps.length ? o.steps.map(s => (s.received ? 1 : s.amount > 0 ? Math.min(1, s.paid / s.amount) : 0))
  : [o.total > 0 ? Math.min(1, o.paid / o.total) : 0]);

export interface ContsRowVM {
  doc: string;
  customer: string;
  sub: string;
  amount: string;
  muted: boolean;
  status: string;
  tone: Tone;
  bar: number[];
  /** `Your 50% · RM 5,500` on a shared order. */
  part: string | null;
  /** The ad that brought the customer it is linked to (their CRM name first, where it is another one); what to do when it has none — the reader's to link, or not. */
  chat: { text: string; state: "linked" | "link" | "none" } | null;
}
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const chatLine = (o: ContsOrder): ContsRowVM["chat"] => (o.chat
  ? { text: o.chat.who ? [sameName(o.chat.who.name, o.customer) ? "" : o.chat.who.name, o.chat.who.ad || "No ad"].filter(Boolean).join(" · ") : "Linked", state: "linked" }
  : o.stopped ? null : o.canLink ? { text: "Link to chat", state: "link" } : { text: "No chat linked", state: "none" });

function rowOf(o: ContsOrder, who: ReadonlySet<string> | null, opts: { seller: boolean; whose: string }): ContsRowVM {
  const st = standing(o), part = partOf(o, who);
  return {
    doc: o.doc, customer: o.customer || "No name", amount: money(o.total), muted: !counts(o), status: st.text, tone: st.tone, bar: barOf(o), chat: chatLine(o),
    sub: [o.doc, shortDay(o.date), opts.seller ? o.seller.name : ""].filter(Boolean).join(" · "),
    part: part < 1 ? `${opts.whose} ${pctLabel(part)} · ${money(sen(o.total * part))}` : null,
  };
}

/** `1st payment` · `0 of 3` · what it lets be paid · `3 waiting`. */
export interface ContsTileVM { label: string; value: string; pays: string; sub: string; done: boolean }
export interface ContsMainVM {
  sales: { label: string; right: string; amount: string; bar: number; sub: string };
  /** The first payment lets its commission be paid; the last, the balance of it. */
  first: ContsTileVM;
  last: ContsTileVM;
  rows: ContsRowVM[];
  /** Signed before the period, and still being paid. */
  earlier: ContsRowVM[];
  updated: string | null;
}
export interface ContsInput {
  book: ContsBook;
  period: InsightPeriod;
  /** Whose: the reader's own or a person's (their staff id); null, the whole sub-department. */
  who: string | null;
  label: string;
  /** Whose a shared order's part is said to be: "Your", "HECTOR’s". */
  whose?: string;
  today: string;
}

const updatedLine = (at: string | null, today: string): string | null => {
  if (!at) return null;
  const said = klLongTime(at);
  return said ? `Updated ${klDate(at) === today ? said.split(", ")[1] : said}` : null;
};
const byDate = (a: ContsOrder, b: ContsOrder) => b.date.localeCompare(a.date) || b.doc.localeCompare(a.doc);

/** Insight's Personal tab — or a person's page, or the whole sub-department's first tab. */
export function contsMain({ book, period, who, label, whose = "Your", today }: ContsInput): ContsMainVM {
  const mine = who ? new Set([who]) : null, f = contsFigures(book, period, mine), n = f.orders.length;
  const row = (o: ContsOrder) => rowOf(o, mine, { seller: !who, whose });
  const held = book.orders.filter(o => heldBy(o, mine)).sort(byDate);
  const tile = (label: string, pays: string, done: number): ContsTileVM => ({ label, pays, value: n ? `${done} of ${n}` : "—", sub: !n ? "No sales orders yet" : done < n ? `${n - done} waiting` : "All in", done: n > 0 && done === n });
  return {
    sales: { label, right: plural(n, "sales order"), amount: money(f.sales), bar: f.sales > 0 ? Math.min(100, (f.received / f.sales) * 100) : 0,
      sub: n ? `${money(f.received)} received · ${money(sen(f.sales - f.received))} to come` : "No sales orders yet" },
    first: tile("1st payment", "Commission", f.first.length), last: tile(f.lastLabel, "Balance commission", f.full.length),
    rows: held.filter(o => within(o, period)).map(row),
    earlier: held.filter(o => o.month < period.from && counts(o) && !o.paidUp).map(row),
    updated: updatedLine(book.syncedAt, today),
  };
}

export interface ContsTeamRow { id: string; ini: string; name: string; title: string; sales: string; meta: string; mine: boolean; open: boolean }
export interface ContsTeamVM {
  sales: ContsMainVM["sales"];
  members: { value: string; sub: string };
  first: { value: string; sub: string };
  rows: ContsTeamRow[];
}
export interface ContsPerson { id: string; name: string; title: string; mine?: boolean }

/**
 * Insight's My team: the reader and everybody under them — or, `whole`, everybody of the sub-department, whoever sold and is
 * on no list of its people (its director) with them.
 */
export function contsTeam({ book, period, people, whole, label, canOpen }: {
  book: ContsBook; period: InsightPeriod; people: readonly ContsPerson[]; whole?: string; label: string; canOpen?: ReadonlySet<string>;
}): ContsTeamVM {
  const all = contsFigures(book, period, whole ? null : new Set(people.map(p => p.id))), n = all.orders.length;
  const known = new Set(people.map(p => p.id));
  const others = whole ? [...new Map(all.orders.flatMap(o => o.holders).filter(h => h.id && !known.has(h.id)).map(h => [h.id, { id: h.id, name: h.name, title: "" }])).values()] : [];
  const rows = [...people, ...others].map((p: ContsPerson) => ({ p, f: contsFigures(book, period, new Set([p.id])) }))
    .sort((a, b) => b.f.sales - a.f.sales || a.p.name.localeCompare(b.p.name));
  return {
    sales: { label, right: plural(n, "sales order"), amount: money(all.sales), bar: all.sales > 0 ? Math.min(100, (all.received / all.sales) * 100) : 0,
      sub: n ? `${money(all.received)} received · ${money(sen(all.sales - all.received))} to come` : "No sales orders yet" },
    members: { value: String(rows.length), sub: whole ? `Everybody in ${whole}` : people.length <= 1 ? "Just you" : `You + ${plural(people.length - 1, "downline")}` },
    first: { value: n ? `${all.first.length} of ${n}` : "—", sub: n ? `${plural(n - all.first.length, "order")} waiting` : "No sales orders yet" },
    rows: rows.map(({ p, f }) => ({
      id: p.id, ini: initials(p.name), name: p.mine ? `${p.name} (you)` : p.name, title: p.title, sales: money(f.sales), mine: !!p.mine,
      meta: f.orders.length ? `1st payment ${f.first.length} of ${f.orders.length}` : "No orders", open: !p.mine && !!canOpen?.has(p.id),
    })),
  };
}

export interface ContsStepVM {
  name: string;
  pct: string;
  amount: string;
  state: "in" | "part" | "due";
  /** `RM 3,000 in · RM 9,839.10 to come`, `RM 18,000 being confirmed`. */
  line: string | null;
  /** What its commission waits on it for. */
  pays: string | null;
}
export interface ContsSheetVM {
  doc: string;
  /** Its bill on Comm Cal, for Share order and the rest. */
  id: string | null;
  where: string;
  sold: string;
  status: string;
  tone: Tone;
  /** Each payment, 0–1 of it in. */
  bar: number[];
  own: boolean;
  total: string;
  received: string;
  toCome: string;
  steps: ContsStepVM[];
  /** Said in place of the payments while the ERP has no terms for it. */
  noTerms: string | null;
  payments: { on: string; amount: string }[];
  shared: { line: string; sub: string | null } | null;
  /** The customer it is linked to: their name, where they came from. */
  chat: { contact: string; name: string; sub: string; seen: boolean } | null;
  canLink: boolean;
  order: ContsOrder;
}

function stepVM(s: ContsStep, i: number, n: number): ContsStepVM {
  const left = sen(s.amount - s.paid - s.waiting);
  return {
    name: stepName(s, i), pct: s.bp ? pctLabel(s.bp / 10_000) : "", amount: money(s.amount), state: s.received ? "in" : s.paid > 0 || s.waiting > 0 ? "part" : "due",
    line: s.received ? null : [s.paid > 0 ? `${money(s.paid)} in` : "", s.waiting > 0 ? `${money(s.waiting)} being confirmed` : "", (s.paid > 0 || s.waiting > 0) && left > 0 ? `${money(left)} to come` : ""].filter(Boolean).join(" · ") || null,
    pays: i === 0 ? "Commission" : i === n - 1 ? "Balance commission" : null,
  };
}

/** One order: what was signed, each payment of its terms, and the chat it came from. */
export function contsSheet(o: ContsOrder, opts: { who: string | null; whose?: string }): ContsSheetVM {
  const st = standing(o), part = opts.who ? partOf(o, new Set([opts.who])) : 1, who = o.chat?.who ?? null;
  return {
    doc: o.doc, id: o.id, where: [o.customer || "No name", o.project && o.project !== o.customer ? o.project : ""].filter(Boolean).join(" · "),
    sold: [o.seller.name, longDayLabel(o.date).split(" ").slice(1).join(" ")].filter(Boolean).join(" · "),
    status: st.text, tone: st.tone, bar: barOf(o), own: !!opts.who && o.seller.id === opts.who,
    total: money(o.total), received: money(o.paid), toCome: money(Math.max(0, o.balance)),
    steps: o.steps.map((s, i) => stepVM(s, i, o.steps.length)),
    noTerms: o.steps.length || o.paidUp || o.stopped ? null : "The Conts ERP has no payment terms for this order yet, so no payment counts as its 1st.",
    payments: [...o.payments].sort((a, b) => a.on.localeCompare(b.on)).map(p => ({ on: longDayLabel(p.on).split(" ").slice(1).join(" "), amount: money(p.amount) })),
    shared: o.holders.length > 1 ? { line: o.holders.map(h => `${h.name} ${pctLabel(h.part)}`).join(" · "), sub: part > 0 && part < 1 ? `${opts.whose ?? "Your"} part ${money(sen(o.total * part))}` : null } : null,
    chat: o.chat ? {
      contact: o.chat.contact, name: who?.name ?? "A CRM customer", seen: !!who,
      sub: who ? [who.channel === "messenger" ? "Messenger" : "WhatsApp", who.ad || "No ad", `since ${shortDay(klDate(who.since))}`].join(" · ") : `Linked by ${o.chat.by || "a colleague"}`,
    } : null,
    canLink: o.canLink && !(o.stopped && !o.chat), order: o,
  };
}
