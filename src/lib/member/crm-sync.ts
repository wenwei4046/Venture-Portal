/**
 * The CRM's screens hold what they have read and are sent only what changed since (2026-12-25, mig 20261225050500; the
 * owner: "WhatsApp 那些怎么办？它那些聊天记录不是会越滚越多"). Until then every screen read everything it may see again every 5
 * seconds — every chat, 43 queries — and that was 63% of all the database's work.
 *
 * A screen asks whether anything changed (crm_pulse), hands back what it knew (`CrmKnown`), and gets the customers,
 * messages and events written since, and the rest of the CRM whole when a table of it moved. This file lays an answer over
 * what is held and makes the screens' CrmData of it — the same CrmData one whole read makes (crm-sync.test.ts plays both
 * side by side). The reads are crm-actions.ts › syncCrm / crmChatsOf, under the member's own session and row policies.
 */
import { chatMessage, customerFromRow, type CrmChatMessage, type CrmContactRowX, type CrmCustomer, type CrmData, type CrmEvent, type CrmMessageRowX } from "./crm-data";

/** What the phone lists of crm_events; the desktop also reads a customer's journey (CRM Desktop rev 1, B1). */
export const LISTED_EVENTS = ["won", "lost", "moved", "shared", "share_declined", "move_declined", "reminded"];
export const JOURNEY_EVENTS = ["assigned", "first_reply", "appt_booked", "appt_changed", "appt_cancelled", "visit", "status", "order"];

/** crm_pulse()'s answer, kept by the screen and handed back: each part's stamp, and the transaction to read on from. */
export interface CrmKnown { me: string | null; tx: number; at: string; contacts: string; messages: string; events: string; rest: string; access: string }

/** Everything but the customers, their messages and their events: re-read whole when any table of it moves. */
export type CrmRest = Omit<CrmData, "customers" | "events" | "messengerBlocked">;
/** A customer as they travel: without their messages (those go by themselves), their ad by Meta's headline, and whether Facebook blocked them. */
export type CrmWireCustomer = Omit<CrmCustomer, "messages"> & { fbBlocked?: true };

export interface CrmAnswer {
  known: CrmKnown;
  /** Everything one may see (a first read, the hourly one): what is held gives way to it. */
  whole?: true;
  rest?: CrmRest;
  /** The customers written since — or every one of them (`everyCustomer`): whoever is not among them is no longer seen. */
  customers?: CrmWireCustomer[];
  everyCustomer?: true;
  /** By customer. */
  messages?: Record<string, CrmChatMessage[]>;
  events?: CrmEvent[];
  /** Which customers one sees now (crm_contacts_seen), to be told from the ones held. */
  seen?: string;
}
/** The chats of customers come into view (crmChatsOf), and the rest of the CRM as it is with them. */
export type CrmChats = Pick<CrmAnswer, "messages" | "events" | "rest">;

interface Row { from: CrmWireCustomer; messages: CrmChatMessage[]; to: CrmCustomer }
export interface CrmStore {
  known: CrmKnown;
  /** When everything was last read, and when all but the chats was. */
  wholeAt: number;
  freshAt: number;
  rest: CrmRest;
  customers: Map<string, CrmWireCustomer>;
  messages: Map<string, CrmChatMessage[]>;
  events: Map<number, CrmEvent>;
  rows: Map<string, Row>;
  /** What the screens draw. The same object while nothing they show has changed; an unchanged customer is the same object. */
  data: CrmData;
}

/* ── The rows, as they travel ──────────────────────────────────────────── */

export function wireCustomer(row: CrmContactRowX & { fb_blocked?: boolean | null }): CrmWireCustomer {
  const c: CrmWireCustomer & { messages?: unknown } = customerFromRow(row, []);
  delete c.messages;
  return row.fb_blocked ? { ...c, fbBlocked: true } : c;
}

/** Messages by customer, as the chat draws them — a file by our own route, never Meta's address (crm-data.ts › chatMessage). */
export function wireMessages(rows: CrmMessageRowX[], contacts: ReadonlyMap<string, Pick<CrmContactRowX, "channel" | "account_id" | "external_id" | "phone">>): Record<string, CrmChatMessage[]> {
  const out: Record<string, CrmChatMessage[]> = {};
  for (const m of rows) {
    const c = contacts.get(m.contact_id);
    (out[m.contact_id] ??= []).push(chatMessage(m, c?.channel, c && { page: c.account_id, psid: c.external_id, phone: c.phone }));
  }
  return out;
}

/** Which customers these are, as crm_contacts_seen() says it: how many, and the sum of their ids' first eight digits. */
export function seenOf(ids: Iterable<string>): string {
  let n = 0, sum = 0;
  for (const id of ids) { n++; sum += parseInt(id.slice(0, 8), 16); }
  return `${n}:${sum}`;
}

/* ── Laying an answer over what is held ────────────────────────────────── */

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** By time, to the microsecond; two of one instant by id, as the database lists them. */
const byTime = (a: { at: string; id: string }, b: { at: string; id: string }) =>
  Date.parse(a.at) - Date.parse(b.at) || (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A chat with these messages put in: a changed one in its place, a new one by its time — the very same list when none is new. */
function laid(held: CrmChatMessage[] | undefined, sent: CrmChatMessage[]): CrmChatMessage[] {
  const by = new Map((held ?? []).map(m => [m.id, m]));
  let moved = !held;
  for (const m of sent) if (!by.has(m.id) || !same(by.get(m.id), m)) { by.set(m.id, m); moved = true; }
  return moved ? [...by.values()].sort(byTime) : held!;
}
/** The map held, when it says the same as the new one. */
function kept<K, V>(held: Map<K, V> | undefined, next: Map<K, V>): Map<K, V> {
  if (!held || held.size !== next.size) return next;
  for (const [k, v] of next) if (held.get(k) !== v) return next;
  return held;
}

const NO_MESSAGES: CrmChatMessage[] = [];
/** The newest first: what the phone lists, then the journey — as the two reads handed them over. */
function listed(events: Map<number, CrmEvent>): CrmEvent[] {
  const all = [...events.values()].map(e => ({ e, t: Date.parse(e.at) })).sort((a, b) => b.t - a.t || b.e.id - a.e.id).map(x => x.e);
  return [...all.filter(e => LISTED_EVENTS.includes(e.kind)), ...all.filter(e => !LISTED_EVENTS.includes(e.kind))];
}

export interface Applied {
  store: CrmStore;
  /** Customers come into view with chats this answer does not carry (handed over, a chart changed): crmChatsOf brings them. */
  missing: string[];
  /** The customers held are not the ones one sees now: somebody left the list, or came into it unchanged. Ask for every one. */
  lost: boolean;
}

export function applyAnswer(was: CrmStore | null, a: CrmAnswer, now: number): Applied {
  // A whole answer stands by itself; what was held only lends the objects that did not change.
  const held = a.whole ? null : was;
  const rest = a.rest ? (was && same(was.rest, a.rest) ? was.rest : a.rest) : held!.rest;

  const customers = new Map(a.everyCustomer ? [] : held?.customers);
  for (const c of a.customers ?? []) {
    const old = was?.customers.get(c.id);
    customers.set(c.id, old && same(old, c) ? old : c);
  }
  const seen = (id: string) => !a.everyCustomer || customers.has(id);

  const messages = new Map([...(held?.messages ?? [])].filter(([id]) => seen(id)));
  for (const [id, sent] of Object.entries(a.messages ?? {})) {
    const before = was?.messages.get(id), after = laid(held?.messages.get(id), sent);
    // Read whole again and nothing new in it: the list held stays.
    messages.set(id, before && before !== after && same(before, after) ? before : after);
  }

  const events = new Map([...(held?.events ?? [])].filter(([, e]) => seen(e.customerId)));
  for (const e of a.events ?? []) {
    const old = was?.events.get(e.id);
    events.set(e.id, old && same(old, e) ? old : e);
  }

  // Somebody new to the screen whose first message came before the last look: their chat is older than this answer.
  const missing = !held ? [] : (a.customers ?? []).filter(c => !held.customers.has(c.id) && !(Date.parse(c.createdAt) > Date.parse(held.known.at))).map(c => c.id);
  const store = drawn(was, {
    known: a.known, wholeAt: a.whole ? now : held!.wholeAt, freshAt: a.rest ? now : held!.freshAt,
    rest, customers: kept(was?.customers, customers), messages: kept(was?.messages, messages), events: kept(was?.events, events),
  });
  return { store, missing, lost: !!a.seen && a.seen !== seenOf(customers.keys()) };
}

/** The screens' data made of what is held, every object that says the same as before handed on as it was. */
function drawn(was: CrmStore | null, s: Omit<CrmStore, "rows" | "data">): CrmStore {
  if (was && s.rest === was.rest && s.customers === was.customers && s.messages === was.messages && s.events === was.events) return { ...s, rows: was.rows, data: was.data };
  const rows = new Map<string, Row>();
  const order = [...s.customers.values()].map(c => ({ c, t: Date.parse(c.createdAt) })).sort((a, b) => a.t - b.t || (a.c.id < b.c.id ? -1 : 1));
  for (const { c } of order) {
    // An ad by its name where it has one (crm_ad_names), as crmDataFromRows gives it.
    const ad = (c.adId && s.rest.adNames?.[c.adId]?.name) || c.ad, m = s.messages.get(c.id) ?? NO_MESSAGES, old = was?.rows.get(c.id);
    if (old && old.from === c && old.messages === m && old.to.ad === ad) { rows.set(c.id, old); continue; }
    const to: CrmCustomer & { fbBlocked?: true } = { ...c, ad, messages: m };
    delete to.fbBlocked;
    rows.set(c.id, { from: c, messages: m, to });
  }
  const customers = [...rows.values()].map(r => r.to);
  const one = was && was.data.customers.length === customers.length && customers.every((c, i) => c === was.data.customers[i]);
  return { ...s, rows, data: {
    ...s.rest,
    customers: one ? was.data.customers : customers,
    events: was && s.events === was.events ? was.data.events : listed(s.events),
    messengerBlocked: one ? was.data.messengerBlocked : order.filter(x => x.c.fbBlocked).map(x => x.c.id),
  } };
}

/* ── One look ──────────────────────────────────────────────────────────── */

type Answer<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface CrmAsk {
  sync(known: CrmKnown | null, opts: { journey?: boolean; refresh?: boolean; every?: boolean }): Promise<Answer<{ answer: CrmAnswer }>>;
  chats(ids: string[], opts: { journey?: boolean }): Promise<Answer<{ chats: CrmChats }>>;
}

/** All but the chats is read again after 10 minutes, whatever the stamps say (a list may be held to "the last 62 days"); everything, after an hour. */
export const REFRESH_MS = 10 * 60_000, WHOLE_MS = 60 * 60_000;
/** More customers than this come into view at once (a permission widened): everything is read instead of their chats one by one. */
const CHATS_AT_MOST = 100;

/** What a screen holds after one look at the database: what it held, with what changed laid over it. */
export async function nextStore(was: CrmStore | null, ask: CrmAsk, opts: { journey: boolean; now: number }): Promise<Answer<{ store: CrmStore }>> {
  const { journey, now } = opts;
  const whole = async (): Promise<Answer<{ store: CrmStore }>> => {
    const r = await ask.sync(null, { journey });
    return r.ok ? { ok: true, store: applyAnswer(was, r.answer, now).store } : r;
  };
  if (!was || now - was.wholeAt >= WHOLE_MS) return whole();
  let r = await ask.sync(was.known, now - was.freshAt >= REFRESH_MS ? { journey, refresh: true } : { journey });
  if (!r.ok) return r;
  let next = applyAnswer(was, r.answer, now);
  if (next.lost) {
    r = await ask.sync(was.known, { journey, every: true });
    if (!r.ok) return r;
    next = applyAnswer(was, r.answer, now);
  }
  if (next.missing.length > CHATS_AT_MOST) return whole();
  if (next.missing.length) {
    const c = await ask.chats(next.missing, { journey });
    if (!c.ok) return c;
    next = applyAnswer(next.store, { known: next.store.known, ...c.chats }, now);
  }
  return { ok: true, store: next.store };
}
