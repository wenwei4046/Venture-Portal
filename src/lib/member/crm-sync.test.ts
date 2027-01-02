/**
 * A CRM screen is sent only what changed (2026-12-25): what it holds after any run of changes is what one whole read of
 * the database would give. A small database is played here — rows stamped by the transaction that wrote them, as
 * PostgreSQL's xmin, and a reader who sees some of the customers — and changed at random, both ways of reading side by side.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { crmDataFromRows, eventFromRow, type CrmContactRowX, type CrmData, type CrmDataRows, type CrmEventRow, type CrmMessageRowX } from "./crm-data";
import { applyAnswer, JOURNEY_EVENTS, LISTED_EVENTS, nextStore, REFRESH_MS, seenOf, wireCustomer, wireMessages, WHOLE_MS, type CrmAnswer, type CrmAsk, type CrmKnown, type CrmRest, type CrmStore } from "./crm-sync";

type Stamped<T> = T & { tx: number };
type Contact = CrmContactRowX & { fb_blocked?: boolean };
const T0 = Date.parse("2026-12-01T00:00:00Z");
const hex = (n: number) => (n * 2654435761 % 4294967296).toString(16).padStart(8, "0");
const uuid = (kind: number, n: number) => `${hex(n)}-0000-4000-8000-${String(kind).padStart(4, "0")}${String(n).padStart(8, "0")}`;

/** The database: rows with the transaction that wrote each, who has which customer, and the lists beside them. */
class Db {
  tx = 100;
  at = T0;
  contacts = new Map<string, Stamped<Contact>>();
  messages = new Map<string, Stamped<CrmMessageRowX>>();
  events = new Map<number, Stamped<CrmEventRow>>();
  adNames: { ad_source_id: string; name: string; source: string }[] = [{ ad_source_id: "AD1", name: "Skyline", source: "manual" }];
  visits: { id: string; contact_id: string }[] = [];
  restTx = 1; accessTx = 1;
  /** Whose customers the reader sees; null = everybody's. */
  sees: Set<string> | null = null;
  asks: string[] = [];
  /** Somebody writes after the stamps were taken and before the rows are read. */
  between: (() => void) | null = null;

  iso(ms = this.at) { return new Date(ms).toISOString().replace("Z", "+00:00"); }
  visible = (id: string) => { const c = this.contacts.get(id); return !!c && (!this.sees || this.sees.has(c.assigned_to ?? "")); };
  put(c: Partial<Contact> & { id: string }) { this.tx++; const old = this.contacts.get(c.id); this.contacts.set(c.id, { ...(old ?? { channel: "whatsapp", account_id: "A", external_id: c.id, name: "", phone: "60123", ad_source_id: null, ad_headline: null, status: "follow_up", lost_reason: null, lost_note: null, previous_status: null, assigned_to: "s1", team_id: null, unread: 0, created_at: this.iso() }), ...c, tx: this.tx } as Stamped<Contact>); }
  say(m: Partial<CrmMessageRowX> & { id: string; contact_id: string }) { this.tx++; const old = this.messages.get(m.id); this.messages.set(m.id, { ...(old ?? { direction: "in", kind: "text", body: "hi", auto: false, sent_by: null, sent_at: this.iso() }), ...m, tx: this.tx } as Stamped<CrmMessageRowX>); }
  happen(e: Omit<CrmEventRow, "at" | "data"> & { data?: Record<string, unknown> }) { this.tx++; this.events.set(e.id, { data: null, ...e, at: this.iso(), tx: this.tx }); }
  drop(id: string) { this.tx++; this.contacts.delete(id); for (const [k, m] of this.messages) if (m.contact_id === id) this.messages.delete(k); for (const [k, e] of this.events) if (e.contact_id === id) this.events.delete(k); }

  private stamp(rows: Iterable<{ tx: number }>) { let n = 0, s = 0; for (const r of rows) { n++; s += r.tx; } return `${n}.${s}`; }
  pulse(): CrmKnown { return { me: "u", tx: this.tx + 1, at: this.iso(), contacts: this.stamp(this.contacts.values()), messages: this.stamp(this.messages.values()), events: this.stamp(this.events.values()), rest: `${this.restTx}`, access: `${this.accessTx}` }; }
  rows(kinds: string[]): CrmDataRows {
    return {
      people: { me: "s1", role: "rs", people: [] } as unknown as CrmDataRows["people"], can: null,
      contacts: [...this.contacts.values()].filter(c => this.visible(c.id)).sort((a, b) => a.created_at.localeCompare(b.created_at) || (a.id < b.id ? -1 : 1)),
      messages: [...this.messages.values()].filter(m => this.visible(m.contact_id)).sort((a, b) => a.sent_at.localeCompare(b.sent_at) || (a.id < b.id ? -1 : 1)),
      events: [...this.events.values()].filter(e => kinds.includes(e.kind) && this.visible(e.contact_id)),
      visits: this.visits.filter(v => this.visible(v.contact_id)).map(v => ({ ...v, showroom: "kl", start_at: this.iso(T0), minutes: 60, state: "booked" as const })),
      messengerBlocked: [...this.contacts.values()].filter(c => c.fb_blocked && this.visible(c.id)).sort((a, b) => a.created_at.localeCompare(b.created_at) || (a.id < b.id ? -1 : 1)).map(c => c.id),
      adNames: this.adNames, rooms: [], prefs: [], hides: [], labels: [], contactLabels: [], quickReplies: [], autoReplies: [], invites: [], shares: [], staffPrefs: [], adRules: [], ftRules: [],
    };
  }
  /** crm-actions.ts › syncCrm and crmChatsOf, as they read this database. */
  ask: CrmAsk = {
    sync: async (known, opts) => {
      const now = this.pulse(), write = this.between; this.between = null; write?.();
      const whole = !known, kinds = opts.journey ? [...LISTED_EVENTS, ...JOURNEY_EVENTS] : LISTED_EVENTS, r = this.rows(kinds);
      const scope = whole || !!opts.refresh || !!opts.every || now.access !== known.access, every = whole || !!opts.every, since = (x: { tx: number }) => !known || x.tx >= known.tx;
      const contacts = every ? r.contacts : now.contacts !== known!.contacts ? r.contacts.filter(c => since(c as Stamped<Contact>)) : null;
      const messages = whole || now.messages !== known.messages ? r.messages.filter(m => since(m as Stamped<CrmMessageRowX>)) : null;
      const events = whole || now.events !== known.events ? r.events.filter(e => since(e as Stamped<CrmEventRow>)) : null;
      const rest = scope || now.rest !== known.rest;
      this.asks.push([whole ? "whole" : "", opts.every ? "every" : "", rest ? "rest" : "", contacts ? `contacts ${contacts.length}` : "", messages ? `messages ${messages.length}` : "", events ? `events ${events.length}` : ""].filter(Boolean).join(" · ") || "nothing");
      const answer: CrmAnswer = {
        known: now, ...(whole ? { whole: true } : {}), ...(rest ? { rest: this.rest() } : {}),
        ...(contacts ? { customers: contacts.map(wireCustomer), ...(every ? { everyCustomer: true } : {}) } : {}),
        ...(!whole && (scope || now.contacts !== known.contacts) ? { seen: seenOf(r.contacts.map(c => c.id)) } : {}),
        ...(messages ? { messages: wireMessages(messages, this.contacts) } : {}), ...(events ? { events: events.map(eventFromRow) } : {}),
      };
      return { ok: true, answer: JSON.parse(JSON.stringify(answer)) };
    },
    chats: async (ids, opts) => {
      this.asks.push(`chats of ${ids.length}`);
      const r = this.rows(opts.journey ? [...LISTED_EVENTS, ...JOURNEY_EVENTS] : LISTED_EVENTS);
      return { ok: true, chats: JSON.parse(JSON.stringify({ rest: this.rest(), messages: wireMessages(r.messages.filter(m => ids.includes(m.contact_id)), this.contacts), events: r.events.filter(e => ids.includes(e.contact_id)).map(eventFromRow) })) };
    },
  };
  rest(): CrmRest { const d: Partial<CrmData> = crmDataFromRows({ ...this.rows([]), contacts: [], messages: [], events: [], messengerBlocked: [] }); delete d.customers; delete d.events; delete d.messengerBlocked; return d as CrmRest; }
  /** The whole CRM as one read makes it (crmDataFromRows, what every look did until 2026-12-25), its events newest first. */
  asOneRead(journey: boolean): CrmData {
    const d = crmDataFromRows(this.rows(journey ? [...LISTED_EVENTS, ...JOURNEY_EVENTS] : LISTED_EVENTS));
    const first = [...d.events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
    return JSON.parse(JSON.stringify({ ...d, events: [...first.filter(e => LISTED_EVENTS.includes(e.kind)), ...first.filter(e => !LISTED_EVENTS.includes(e.kind))] }));
  }
}
const plain = (d: CrmData) => JSON.parse(JSON.stringify(d));
const look = async (db: Db, was: CrmStore | null, now: number, journey = true): Promise<CrmStore> => { const r = await nextStore(was, db.ask, { journey, now }); if (!r.ok) throw new Error(r.error); return r.store; };

/** Two customers of s1 with a chat each, one of s2. */
function small() {
  const db = new Db();
  db.put({ id: uuid(1, 1), name: "Sam", assigned_to: "s1", ad_source_id: "AD1", ad_headline: "Chat with us" });
  db.say({ id: uuid(2, 1), contact_id: uuid(1, 1), body: "Could you provide the plan" });
  db.at += 60_000;
  db.put({ id: uuid(1, 2), name: "Ruxin", assigned_to: "s1" });
  db.say({ id: uuid(2, 2), contact_id: uuid(1, 2), body: "Hello" });
  db.at += 60_000;
  db.put({ id: uuid(1, 3), name: "Tan", assigned_to: "s2" });
  db.say({ id: uuid(2, 3), contact_id: uuid(1, 3), body: "Hi" });
  db.happen({ id: 1, kind: "assigned", contact_id: uuid(1, 3), actor: null, owner: "s2" });
  db.at += 60_000;
  return db;
}

describe("one look at the CRM", () => {
  it("the first reads everything; one that finds nothing new asks one small question and hands on the very same data", async () => {
    const db = small(), first = await look(db, null, 0);
    expect(plain(first.data)).toEqual(db.asOneRead(true));
    const again = await look(db, first, 5_000);
    expect(db.asks).toEqual(["whole · rest · contacts 3 · messages 3 · events 1", "nothing"]);
    expect(again.data).toBe(first.data);
  });

  it("a new message brings that message and its customer alone; nobody else's object moves", async () => {
    const db = small(), was = await look(db, null, 0);
    db.asks = [];
    db.say({ id: uuid(2, 9), contact_id: uuid(1, 1), body: "Thanks" });
    db.put({ id: uuid(1, 1), unread: 1 });
    const now = await look(db, was, 5_000);
    expect(db.asks).toEqual(["contacts 1 · messages 1"]);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
    const [sam, ruxin, tan] = now.data.customers;
    expect([sam.messages.map(m => m.text), sam.unread, sam.ad]).toEqual([["Could you provide the plan", "Thanks"], 1, "Skyline"]);
    expect([ruxin === was.data.customers[1], tan === was.data.customers[2], now.data.visits === was.data.visits, now.data.events === was.data.events]).toEqual([true, true, true, true]);
    // …and it is not asked for again.
    await look(db, now, 10_000);
    expect(db.asks.at(-1)).toBe("nothing");
  });

  it("a message read or changed later replaces its earlier self, in its place", async () => {
    const db = small(), was = await look(db, null, 0);
    db.say({ id: uuid(2, 1), contact_id: uuid(1, 1), status: "read", direction: "out" });
    const now = await look(db, was, 5_000);
    expect(now.data.customers[0].messages).toHaveLength(1);
    expect(now.data.customers[0].messages[0].status).toBe("read");
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });

  it("an ad named, or a list changed, is read with the rest — and names its customers", async () => {
    const db = small(), was = await look(db, null, 0);
    db.asks = []; db.adNames = [{ ad_source_id: "AD1", name: "Renamed", source: "manual" }]; db.restTx++;
    const now = await look(db, was, 5_000);
    expect(db.asks).toEqual(["rest"]);
    expect(now.data.customers[0].ad).toBe("Renamed");
    expect(now.data.customers[1]).toBe(was.data.customers[1]);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });
});

describe("a salesperson's screen follows whose the customers are", () => {
  it("one handed to somebody else leaves it — chat, events, visit and all", async () => {
    const db = small(); db.sees = new Set(["s1"]); db.visits = [{ id: "v1", contact_id: uuid(1, 2) }];
    const was = await look(db, null, 0);
    expect(was.data.customers.map(c => c.name)).toEqual(["Sam", "Ruxin"]);
    db.asks = []; db.put({ id: uuid(1, 2), assigned_to: "s2" });
    const now = await look(db, was, 5_000);
    // The change is not theirs to read any more: only the count says somebody left.
    expect(db.asks).toEqual(["contacts 0", "every · rest · contacts 1"]);
    expect([now.data.customers.map(c => c.name), now.data.visits, now.messages.has(uuid(1, 2))]).toEqual([["Sam"], [], false]);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });

  it("one handed to them comes with the whole chat, though none of its messages changed", async () => {
    const db = small(); db.sees = new Set(["s1"]); db.visits = [{ id: "v1", contact_id: uuid(1, 3) }];
    const was = await look(db, null, 0);
    db.at += 5_000; db.asks = []; db.put({ id: uuid(1, 3), assigned_to: "s1" });
    const now = await look(db, was, 5_000);
    expect(db.asks).toEqual(["contacts 1", "chats of 1"]);
    expect([now.data.customers[2].messages.map(m => m.text), now.data.events.length, now.data.visits.length]).toEqual([["Hi"], 1, 1]);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });

  it("a new lead needs no second question: their chat began after the last look", async () => {
    const db = small(); db.sees = new Set(["s1"]);
    const was = await look(db, null, 0);
    db.at += 5_000; db.asks = [];
    db.put({ id: uuid(1, 8), name: "New", assigned_to: "s1" }); db.say({ id: uuid(2, 80), contact_id: uuid(1, 8) });
    const now = await look(db, was, 5_000);
    expect(db.asks).toEqual(["contacts 1 · messages 1"]);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });

  it("a chart or a permission moved: the same customers, or others with none of them changed", async () => {
    const db = small(); db.sees = new Set(["s1"]);
    const was = await look(db, null, 0);
    db.asks = []; db.accessTx++;
    const same = await look(db, was, 5_000);
    expect(db.asks).toEqual(["rest"]);
    expect(same.data).toBe(was.data);
    db.asks = []; db.accessTx++; db.sees = new Set(["s1", "s2"]);
    const wider = await look(db, same, 10_000);
    expect(db.asks).toEqual(["rest", "every · rest · contacts 3", "chats of 1"]);
    expect(plain(wider.data)).toEqual(db.asOneRead(true));
    db.accessTx++; db.sees = new Set(["s2"]);
    expect(plain((await look(db, wider, 15_000)).data)).toEqual(db.asOneRead(true));
  });

  it("very many come into view at once: everything is read, not their chats", async () => {
    const db = small(); db.sees = new Set(["s1"]);
    for (let n = 20; n < 130; n++) db.put({ id: uuid(1, n), assigned_to: "s2" });
    db.at += 60_000;
    const was = await look(db, null, 0);
    db.asks = []; db.accessTx++; db.sees = null;
    const now = await look(db, was, 5_000);
    expect(db.asks.at(-1)).toMatch(/^whole/);
    expect(plain(now.data)).toEqual(db.asOneRead(true));
  });
});

describe("what a look does when it cannot, and on its own clock", () => {
  it("a read that fails changes nothing held; the next one brings what it missed", async () => {
    const db = small(), was = await look(db, null, 0);
    db.say({ id: uuid(2, 9), contact_id: uuid(1, 1), body: "Thanks" });
    const bad = await nextStore(was, { ...db.ask, sync: async () => ({ ok: false, error: "timeout" }) }, { journey: true, now: 5_000 });
    expect(bad).toEqual({ ok: false, error: "timeout" });
    expect(plain((await look(db, was, 10_000)).data)).toEqual(db.asOneRead(true));
  });
  it("all but the chats is read again every 10 minutes, everything every hour — drawing nothing when it is the same", async () => {
    const db = small(), was = await look(db, null, 0);
    db.asks = [];
    const ten = await look(db, was, REFRESH_MS);
    const soon = await look(db, ten, REFRESH_MS + 5_000);
    const hour = await look(db, soon, WHOLE_MS);
    expect(db.asks).toEqual(["rest", "nothing", "whole · rest · contacts 3 · messages 3 · events 1"]);
    expect([ten.data === was.data, soon.data === was.data, hour.data === was.data]).toEqual([true, true, true]);
    expect(hour.wholeAt).toBe(WHOLE_MS);
  });
  it("what is written while a look is reading comes with the next one", async () => {
    const db = small(), was = await look(db, null, 0);
    db.say({ id: uuid(2, 9), contact_id: uuid(1, 1), body: "first" });
    // Their customer's row, and a message in another chat, land after the stamps.
    db.between = () => { db.put({ id: uuid(1, 1), unread: 1 }); db.say({ id: uuid(2, 10), contact_id: uuid(1, 2), body: "second" }); };
    const mid = await look(db, was, 5_000);
    expect(mid.data.customers[0].unread).toBe(0);
    expect(plain((await look(db, mid, 10_000)).data)).toEqual(db.asOneRead(true));
  });
  it("two messages of one second stand as the database has them, whichever way they came", () => {
    const m = (id: string, at: string) => ({ id, from: "lead" as const, kind: "text", text: id, at });
    const known = small().pulse();
    const s = applyAnswer(null, { known, whole: true, rest: small().rest(), everyCustomer: true, customers: [wireCustomer([...small().contacts.values()][0])],
      messages: { [uuid(1, 1)]: [m("b", "2026-12-01T00:00:52.300000+00:00"), m("a", "2026-12-01T00:00:52+00:00"), m("c", "2026-12-01T00:00:52.300500+00:00")] }, events: [] }, 0).store;
    expect(s.data.customers[0].messages.map(x => x.id)).toEqual(["a", "b", "c"]);
  });
});

describe("any run of changes", () => {
  /** A small fixed-seed generator, so a failure repeats. */
  const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  it.each([1, 2, 3, 4, 5, 6])("leaves the screen as one whole read would (run %i)", async seed => {
    const r = rng(seed), db = new Db(), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)], staff = ["s1", "s2", "s3", null as unknown as string];
    let nc = 0, nm = 0, ne = 0;
    const lead = () => { nc++; db.put({ id: uuid(1, nc), name: `C${nc}`, assigned_to: pick(staff), ad_source_id: r() < 0.5 ? "AD1" : null, ...(r() < 0.1 ? { fb_blocked: true } : {}) }); };
    const talk = (c: string) => { nm++; db.say({ id: uuid(2, nm), contact_id: c, body: r() < 0.1 ? null : `m${nm}`, direction: r() < 0.5 ? "in" : "out", auto: r() < 0.1 }); };
    for (let i = 0; i < 12; i++) { lead(); db.at += 1_000; for (let k = 0; k < 3; k++) { talk(uuid(1, nc)); db.at += 700; } }
    if (seed % 2) db.sees = new Set(["s1"]);
    let store: CrmStore | null = null, clock = 0;
    const changes = (step: number) => {
      for (let n = Math.floor(r() * 4); n > 0; n--) {
        db.at += Math.floor(r() * 3_000);
        const c = pick([...db.contacts.keys()]), x = r();
        if (x < 0.12) { lead(); talk(uuid(1, nc)); }
        else if (x < 0.4 && c) { talk(c); db.put({ id: c, unread: Math.floor(r() * 5) }); }
        else if (x < 0.55 && db.messages.size) { const m = pick([...db.messages.values()]); db.say({ id: m.id, contact_id: m.contact_id, status: pick(["sent", "delivered", "read", "failed"]) }); }
        else if (x < 0.68 && c) db.put({ id: c, assigned_to: pick(staff) });
        else if (x < 0.76 && c) { ne++; db.happen({ id: ne, kind: pick([...LISTED_EVENTS, ...JOURNEY_EVENTS]) as CrmEventRow["kind"], contact_id: c, actor: null, owner: null }); }
        else if (x < 0.82 && c) db.put({ id: c, fb_blocked: r() < 0.5 });
        else if (x < 0.87 && c) { db.visits.push({ id: `v${step}${n}`, contact_id: c }); db.restTx++; }
        else if (x < 0.92) { db.adNames = [{ ad_source_id: "AD1", name: `Ad ${step}`, source: "manual" }]; db.restTx++; }
        else if (x < 0.96) { db.sees = r() < 0.4 ? null : new Set([pick(["s1", "s2", "s3"]), pick(["s1", "s2", ""])]); db.accessTx++; }
        else if (c && db.contacts.size > 5) db.drop(c);
      }
    };
    for (let step = 0; step < 150; step++) {
      changes(step);
      // One look in four is caught by a write between its stamps and its rows; the next look has it.
      if (r() < 0.25) { db.between = () => changes(step + 1_000); clock += 5_000; store = await look(db, store, clock); }
      clock += 5_000 + (r() < 0.02 ? REFRESH_MS : 0);
      store = await look(db, store, clock);
      expect(plain(store.data), `step ${step}`).toEqual(db.asOneRead(true));
    }
    // And it was not by reading everything each time.
    expect(db.asks.filter(a => a.startsWith("whole")).length).toBeLessThan(8);
  });
});

/** A table the screens read and the pulse does not watch would show its changes 10 minutes late. */
describe("crm_pulse watches every table the CRM is read from", () => {
  const actions = readFileSync(resolve(process.cwd(), "src/app/(member)/member/crm-actions.ts"), "utf8").replace(/\r\n/g, "\n");
  const migration = (name: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", name), "utf8").replace(/\r\n/g, "\n");
  const sql = migration("20261225050500_crm_only_what_changed.sql"), orders = migration("20261226060000_a_sales_order_names_its_chat.sql"), phones = migration("20270103150000_a_sales_order_finds_its_chat_by_phone.sql");
  /** All but the chats is one function (2027-01-02): its tables and the functions it calls are in its body, the last one there is. */
  const rest = readdirSync(resolve(process.cwd(), "supabase/migrations")).sort().map(migration).filter(m => m.includes("FUNCTION public.crm_rest()")).at(-1)!;
  const body = rest.slice(rest.indexOf("$function$"), rest.lastIndexOf("$function$"));
  const reading = actions.slice(actions.indexOf("/* ── Reading the CRM"), actions.indexOf("export async function syncCrm"));
  /** What the functions it calls read (production's bodies, 2026-12-25). */
  const BEHIND: Record<string, string[]> = {
    crm_people: ["crm_staff", "crm_role_map", "crm_settings", "crm_sub_settings", "hr_staff_costs", "titles", "users", "comm_hierarchy", "comm_schemes", "comm_sub_departments", "comm_sub_department_directors", "user_crm_brands", "user_sub_department_reach", "permission_template_grants", "user_permission_cells"],
    crm_my_can: ["permission_templates", "permission_template_grants", "permission_key_actions", "permission_cell_keys", "role_default_permissions", "title_permissions", "user_permissions", "user_permission_cells"],
    crm_settings_read: ["crm_settings", "crm_sub_settings"], crm_appt_types_read: ["crm_sub_settings"], crm_partner_links_read: ["crm_partner_links"], crm_showroom_drafts_read: ["crm_showroom_drafts"],
    crm_sales_orders: ["conts_orders", "conts_salespeople", "conts_order_chats", "conts_order_phones", "sales_orders", "sales_order_shares"],
    crm_contacts_since: ["crm_contacts"], crm_messages_since: ["crm_messages"], crm_events_since: ["crm_events"],
  };
  it("the tables it names, and those behind the functions it calls", () => {
    const tables = [...reading.matchAll(/\.from\("([a-z_]+)"\)/g), ...body.matchAll(/FROM public\.([a-z_]+)/g)].map(m => m[1]);
    const calls = [...reading.matchAll(/\.rpc\("([a-z_]+)"/g), ...body.matchAll(/public\.([a-z_]+)\(\)/g)].map(m => m[1]).filter(c => c !== "crm_rest");
    expect(reading).toContain('db.rpc("crm_rest")');
    expect([new Set(tables).size, new Set(calls).size]).toEqual([24, 10]);
    expect(calls.filter(c => !(c in BEHIND))).toEqual([]);
    const pulse = sql.slice(sql.indexOf("FUNCTION public.crm_pulse()"), sql.indexOf("-- ── What was written since a look"))
      // …and what 20261226060000 swapped into it.
      + orders.slice(orders.indexOf("swap_all('public.crm_pulse()'"))
      // …and 20270103150000.
      + phones.slice(phones.indexOf("swap_all('public.crm_pulse()'"));
    const watched = new Set([...pulse.matchAll(/FROM public\.([a-z_]+)/g)].map(m => m[1]));
    expect([...new Set([...tables, ...calls.flatMap(c => BEHIND[c] ?? [])])].filter(t => !watched.has(t))).toEqual([]);
  });
  it("and is asked before anything is read: what is written in between comes again with the next look", () => {
    const sync = actions.slice(actions.indexOf("export async function syncCrm"));
    expect(sync.indexOf('rpc("crm_pulse")')).toBeGreaterThan(0);
    expect(sync.indexOf('rpc("crm_pulse")')).toBeLessThan(sync.indexOf("readRest(db)"));
  });
});
