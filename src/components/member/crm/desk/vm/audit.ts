/**
 * Audit log (CRM Desktop v2, README › 8; the sidebar's last page, CRM · Manage — it took over rev 1's Settings ›
 * History): every change in three tabs —
 *   Chat flow  — the CRM's journey events (crm_events): a lead assigned or reassigned, a chat moved up, a teammate
 *                invited, a visit booked / changed / cancelled, won and lost, a reminder sent;
 *   Marketing  — Ads to teams: a new ad seen (its first lead), every split saved (audit_changes › crm_ad_assign);
 *   Management — Full time lead allocation, Member work type, Showrooms, Customer form, Cold lead templates, Channels
 *                (audit_changes on their tables).
 * The same rows each page's own Audit log shows (assign-v2.ts), so they never disagree. Today | Last 7 days | This month,
 * a search, Who chips, a table TIME · WHO · WHAT · DETAIL grouped by day with its columns dragged to size.
 */
import type { DeskCtx, HistRow } from "./ctx";
import { arrayDrag } from "./columns";
import { MON } from "./figures";
import { officeStamp } from "@/lib/member/crm-data";
import { brandOf } from "@/lib/member/crm-source";
import { personInView } from "@/lib/member/crm-view";
import type { AuditLine, AuditTone } from "../../shared/audit-timeline";
import { auditWhen } from "../../shared/audit-when";
import { money } from "../../sales/vm/common";

const DAY = 86_400_000;
const CAT: Record<string, [string, string, string]> = { chat: ["Chat flow", "var(--crm-rust)", "var(--crm-tint-attention)"], marketing: ["Marketing", "var(--crm-ink-soft)", "var(--crm-tint-cold)"], management: ["Management", "var(--crm-ink-soft)", "var(--crm-tint-new)"] };
type E = { cat: "chat" | "marketing" | "management"; at: string; who: string; action: string; target: string; detail: string };
const AREA: Record<string, string> = { crm_fulltime_rules: "Full time days set", crm_staff: "Work type changed", crm_showrooms: "Showroom changed", crm_forms: "Form edited", crm_templates: "Template changed", crm_channels: "Channel changed" };

/** Every change the Audit log knows, newest first. */
export function auditEvents(ctx: DeskCtx): E[] {
  const { data, nameOf } = ctx, out: E[] = [];
  const cust = (id: string) => data.customers.find(c => c.id === id);
  for (const e of data.events) {
    const c = cust(e.customerId), who = e.actor ? nameOf(e.actor) : "System", to = e.data.to ? nameOf(String(e.data.to)) : e.owner ? nameOf(e.owner) : "—", name = c?.name ?? "A customer", k = e.kind as string;
    const from = e.data.from ? nameOf(String(e.data.from)) : null;
    const add = (action: string, target: string, detail: string) => out.push({ cat: "chat", at: e.at, who, action, target, detail });
    if (k === "assigned") add(e.actor ? "Lead reassigned" : "Lead assigned", `${name} → ${to}`, c?.ad ?? "");
    // A customer CRM · Manage handed on at once writes `moved` too (crm_send_to, by_manager) — its `assigned` row above is
    // the record; "Chat moved up" is only a Move, a request the direct upline accepted (2026-10-23).
    else if (k === "moved" && !e.data.by_manager) add("Chat moved up", `${name}: ${from ?? "—"} → ${to}`, "Direct upline");
    else if (k === "shared") add("Teammate invited", `${to} joined chat with ${name}`, c?.ad ?? "");
    else if (k === "appt_booked") add("Appointment booked", `${name} · ${String(e.data.when ?? "")}`, String(e.data.room ?? ""));
    else if (k === "appt_changed") add("Appointment changed", `${name} · ${String(e.data.when ?? "")}`, String(e.data.room ?? ""));
    else if (k === "appt_cancelled") add("Appointment cancelled", name, String(e.data.room ?? ""));
    else if (k === "won") add("Marked as won", name, e.data.amount != null ? money(Number(e.data.amount)) : "");
    else if (k === "lost") add("Marked as lost", name, String(e.data.note ?? e.data.reason ?? ""));
    else if (k === "order") add(e.data.on === false ? "Sales order unlinked" : "Sales order linked", `${name} · ${String(e.data.doc ?? "")}`, [e.data.amount != null ? money(Number(e.data.amount)) : "", e.data.quote ? "from their quotation" : ""].filter(Boolean).join(" · "));
    else if (k === "reminded") add("Reminder sent", `${to} · reply to ${name}`, "");
  }
  // Marketing: an ad's first lead ("New ad found"), then every split saved.
  const firstOf = new Map<string, { at: string; ad: string; ch: string }>();
  for (const c of data.customers) if (c.adId) { const f = firstOf.get(c.adId); if (!f || c.createdAt < f.at) firstOf.set(c.adId, { at: c.createdAt, ad: c.ad, ch: c.channel === "whatsapp" ? "WhatsApp" : "Messenger" }); }
  for (const [id, f] of firstOf) out.push({ cat: "marketing", at: f.at, who: "System", action: "New ad found", target: f.ad, detail: `${f.ch} · ${data.adRules.some(r => r.adId === id) ? "split set" : "no split yet"}` });
  for (const h of ctx.ui.history ?? []) if (histInView(data, h)) out.push(...histEvent(h));
  // Insight › Up next (mig 20261108120000): who, when, before → after; shown under Assignment.
  for (const e of data.upNextEvents ?? []) {
    const adName = e.ad && e.ad !== "all" ? cust2(data, e.ad) : e.ad === "all" ? "All ads" : "";
    const leave = (l: Record<string, unknown> | null) => (l ? `${String(l.reason ?? "")} · ${fmtAt(l.from)} – ${fmtAt(l.to)}` : "none");
    const pinned = (l: Record<string, unknown> | null) => (l?.pinned ? nameOf(String(l.pinned)) : "the split");
    const [action, detail] = UP_ACTIONS[e.action]?.(e.before, e.after, leave, pinned) ?? [e.action, ""];
    out.push({ cat: "marketing", at: e.at, who: e.actor ? nameOf(e.actor) : "System", action, target: [e.staff ? nameOf(e.staff) : "", adName].filter(Boolean).join(" · "), detail });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

const fmtAt = (v: unknown) => { const s = officeStamp(typeof v === "string" ? v : null); return s ? `${Number(s.slice(8, 10))} ${MON[Number(s.slice(5, 7)) - 1].slice(0, 3)} ${s.slice(11)}` : "—"; };
const cust2 = (d: DeskCtx["data"], ad: string) => d.adNames?.[ad]?.name ?? d.customers.find(c => c.adId === ad)?.ad ?? `Ad ${ad}`;
type UpRow = Record<string, unknown> | null;
const UP_ACTIONS: Record<string, (b: UpRow, a: UpRow, leave: (l: UpRow) => string, pinned: (l: UpRow) => string) => [string, string]> = {
  skip: () => ["Up next · skipped", "This one lead goes to the next person"],
  access: (b, a) => ["Up next · may act on their people", `${b?.mayAct ? "On" : "Off"} → ${a?.mayAct ? "On" : "Off"}`],
  pause: () => ["Up next · paused", "In turn → Paused"],
  resume: () => ["Up next · resumed", "Paused → In turn"],
  give: (b, a, _l, p) => ["Up next · next lead given", `${p(b)} → ${p(a)}`],
  undo: (b, a, _l, p) => ["Up next · pin undone", `${p(b)} → ${p(a)}`],
  leave_added: (b, a, l) => ["Leave added", `${l(b)} → ${l(a)}`],
  leave_changed: (b, a, l) => ["Leave changed", `${l(b)} → ${l(a)}`],
  leave_removed: (b, a, l) => ["Leave removed", `${l(b)} → ${l(a)}`],
};

/**
 * Whether a change is the Revenue app's view's (2026-11-23 — the owner: the Audit log too, "IR 是 IR，DC 是 DC"): an ad's split
 * of one of its ads, a person's work type or Full time days of one of its people, a Page or number of its brand. With no
 * view, every change. (The journey's events and Up next's are the view's already — CrmData.view.)
 */
export function histInView(d: DeskCtx["data"], h: HistRow): boolean {
  if (!d.view) return true;
  const v = (k: string) => (typeof h.row[k] === "string" ? (h.row[k] as string) : "");
  if (h.table === "crm_ad_assign") { const ad = v("ad_source_id"); return !!d.adNames?.[ad] || d.adRules.some(r => r.adId === ad); }
  if (h.table === "crm_staff") return personInView(d, v("staff_id"));
  if (h.table === "crm_fulltime_rules") return personInView(d, v("tl_id"));
  if (h.table === "crm_channels") { const b = brandOf(v("external_id")); return !!b && d.view.brands.includes(b); }
  // A sub-department's Management (mig 20261124210000): its showrooms, forms, templates and settings — a row from before
  // them, or the CRM's own settings row, is IR's (the CRM's own).
  const sub = d.view.sub;
  if (sub && ["crm_showrooms", "crm_forms", "crm_templates", "crm_sub_settings"].includes(h.table)) return (v("sub_department_id") || d.scope || "") === sub;
  if (sub && h.table === "crm_settings") return sub === d.scope;
  return true;
}

function histEvent(h: HistRow): E[] {
  const change = h.changes.map(x => `${x.field}: ${x.from} → ${x.to}`).join(" · ");
  if (h.table === "crm_ad_assign") {
    const mode = h.row.mode === "even" ? "Evenly" : "By team";
    return [{ cat: "marketing", at: h.at, who: h.who, action: h.op === "DELETE" ? "Split removed" : h.op === "INSERT" ? "Split set" : "Split changed", target: String(h.row.ad_label ?? h.what), detail: change || mode }];
  }
  if (h.table === "crm_staff") {
    const on = !!h.row.full_time;
    if (h.op === "UPDATE" && !h.changes.some(c => c.field === "Full time")) return [];
    return [{ cat: "management", at: h.at, who: h.who, action: "Work type changed", target: h.what, detail: on ? "Part time → Full time" : "Full time → Part time" }];
  }
  const action = AREA[h.table];
  if (!action) return [];
  return [{ cat: "management", at: h.at, who: h.who, action: h.op === "INSERT" ? action.replace(/changed|edited|set/, "added") : h.op === "DELETE" ? action.replace(/changed|edited|set/, "removed") : action,
    target: h.what, detail: change || (h.op === "INSERT" ? "Added" : h.op === "DELETE" ? "Removed" : "") }];
}

/** 4a's columns (frame 11): the page an event belongs to, the change named, and its before → after where it has one. */
const AREAS = ["Inbox", "Calendar", "Assignment", "Showrooms", "Customer form", "Channels"];
export function facet(e: E): { area: string; change: string; before: string; after: string } {
  const area = e.cat === "marketing" ? "Assignment" : e.cat === "chat" ? (/^Appointment/.test(e.action) ? "Calendar" : "Inbox")
    : /^(Full time|Work type)/.test(e.action) ? "Assignment" : /^Showroom/.test(e.action) ? "Showrooms" : /^Form/.test(e.action) ? "Customer form" : "Channels";
  const m = /^(.*?): (.*) → (.*)$/.exec(e.target), arrow = /^(.*) → (.*)$/.exec(e.target), one = /^([^·]*?): ([^·]*) → ([^·]*)$/.exec(e.detail);
  if (m) return { area, change: `${e.action} · ${m[1]}`, before: m[2], after: m[3] };
  if (arrow) return { area, change: `${e.action} · ${arrow[1]}`, before: "—", after: arrow[2] };
  if (one) return { area, change: `${e.action} · ${e.target} · ${one[1]}`, before: one[2], after: one[3] };
  const two = /^(.*) → (.*)$/.exec(e.detail);
  if (two && !e.detail.includes("·")) return { area, change: `${e.action} · ${e.target}`, before: two[1], after: two[2] };
  return { area, change: e.target ? `${e.action} · ${e.target}` : e.action, before: "—", after: e.detail || "—" };
}

/** The dot (notes/24 §5): oxblood for a cancel, a block, a delete, a loss; green for a reply, an appointment, a show-up, a win; ink for the rest. */
export function auditTone(action: string): AuditTone {
  if (/cancel|block|delet|remov|lost|declin/i.test(action)) return "oxblood";
  if (/repl|appointment booked|visit booked|show|check|won|first reply/i.test(action)) return "green";
  return "ink";
}

/** Settings › Audit log as the D4b timeline: the change as the title, "before → after" (or what it became) and who · where under it. */
export function auditLines(rows: E[]): AuditLine[] {
  return rows.slice().reverse().map((e, i) => {
    const f = facet(e), change = f.before !== "—" ? `${f.before} → ${f.after}` : f.after !== "—" ? f.after : "";
    return { key: `${e.at}-${i}`, ...auditWhen(e.at), title: f.change, tone: auditTone(e.action), detail: [change, `${e.who} · ${f.area}`].filter(Boolean).join(" · ") };
  });
}

export function auditVM(ctx: DeskCtx) {
  const { ui, set, patch, now } = ctx;
  const all = ui.tab === "auditlog" ? auditEvents(ctx) : [];
  const T = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const custom = ui.auPer === "custom" && ui.auRange ? ui.auRange : null;
  const lo = custom ? custom.a : ui.auPer === "today" ? T : ui.auPer === "7d" ? T - 6 * DAY : new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const hi = custom ? custom.b : Infinity;
  const cat = ui.auCat, q = ui.auQ.trim().toLowerCase(), who = ui.auWho;
  // 4a: every area on one list, narrowed by the Area menu (production's three tabs, Chat flow · Marketing · Management, are its areas).
  const area = ui.auArea, inCat = all.filter(e => area === "all" || facet(e).area === area);
  void cat;
  const rows = inCat.filter(e => new Date(e.at).getTime() >= lo && new Date(e.at).getTime() <= hi && (who === "all" || e.who === who) && (!q || `${e.action} ${e.target} ${e.detail} ${e.who}`.toLowerCase().includes(q)));
  const ppl = [...new Set(all.map(e => e.who))];
  const c = CAT[cat];
  const dayLbl = (t: number) => { const d = new Date(t), s = `${d.getDate()} ${MON[d.getMonth()].slice(0, 3)}`; const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return d0 === T ? `Today · ${s}` : d0 === T - DAY ? `Yesterday · ${s}` : s; };
  let prev = "";
  const w0 = ui.auCols ?? [76, 220, 320], mk = arrayDrag(set, "auCols", w0, [60, 120, 140], 600);
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit" });
  return {
    auTabs: Object.entries(CAT).map(([k, m]) => ({ label: m[0], n: all.filter(e => e.cat === k && new Date(e.at).getTime() >= T - 6 * DAY).length, on: k === cat, off: k !== cat,
      pick: () => patch({ auCat: k as typeof ui.auCat, auWho: "all" }) })),
    auPers: ([["today", "Today"], ["7d", "Last 7 days"], ["month", "This month"]] as const).map(([k, label]) => ({ label, on: k === ui.auPer, off: k !== ui.auPer, pick: () => patch({ auPer: k }) })),
    auWhoOpts: [{ label: "Anyone", on: who === "all", pick: () => patch({ auWho: "all" }) }, ...ppl.map(n => ({ label: n, on: who === n, pick: () => patch({ auWho: n }) }))]
      .map(o => ({ ...o, bg: o.on ? "var(--crm-ink)" : "var(--crm-card)", fg: o.on ? "var(--crm-on)" : "var(--crm-ink)", bd: o.on ? "var(--crm-ink)" : "var(--crm-line)" })),
    auQ: ui.auQ, setAuQ: (e: { target: { value: string } }) => patch({ auQ: e.target.value }),
    auStats: [["Changes", String(rows.length), ui.auPer === "today" ? "today" : ui.auPer === "7d" ? "last 7 days" : "this month"], ["People", String(new Set(rows.map(e => e.who)).size), "made a change"],
      ["Last change", rows[0] ? `${dayLbl(new Date(rows[0].at).getTime()).replace(/^(Today|Yesterday) · /, "")} · ${time(rows[0].at)}` : "—", rows[0]?.who ?? ""]].map(([k, v, sub]) => ({ k, v, sub })),
    auRows: rows.map(e => { const d = dayLbl(new Date(e.at).getTime()), showD = d !== prev; prev = d; const sys = e.who === "System" || e.who === "The CRM";
      return { day: showD ? d : "", showDay: showD, time: time(e.at), who: e.who, ini: sys ? "S" : e.who.split(/\s+/).map(w => w[0] ?? "").join("").slice(0, 2).toUpperCase(),
        avBg: sys ? "var(--crm-field)" : c[2], avFg: sys ? "var(--crm-ink-soft)" : c[1], action: e.action, target: e.target, detail: e.detail }; }),
    auGrid: `${w0[0]}px ${w0[1]}px ${w0[2]}px minmax(160px, 1fr)`,
    auDrag0: mk(0), auDrag1: mk(1), auDrag2: mk(2), auReset: () => patch({ auCols: null }),
    // 4a's Export CSV (2026-10-18): the rows on screen — this filter, this search — as a CSV the browser saves.
    auCount: rows.length,
    auditCsv: () => {
      const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
      const lines = [["When", "Who", "Change", "Area", "Before → after"], ...rows.map(e => [new Date(e.at).toISOString(), e.who, e.action, e.target, e.detail ?? ""])];
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.map(l => l.map(x => esc(String(x))).join(",")).join("\n")], { type: "text/csv" }));
      a.download = "CRM audit log.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    au4: {
      open: ui.auOpen, toggle: (k: "who" | "area" | "per") => patch({ auOpen: ui.auOpen === k ? null : k }), close: () => patch({ auOpen: null }),
      whoLabel: who === "all" ? "Everyone" : who, areaLabel: area === "all" ? "All areas" : area,
      perLabel: ui.auPer === "today" ? "Today" : ui.auPer === "7d" ? "Last 7 days" : ui.auPer === "custom" ? "Custom" : "This month",
      who: [{ label: "Everyone", on: who === "all", pick: () => patch({ auWho: "all", auOpen: null }) }, ...ppl.map(n => ({ label: n, on: who === n, pick: () => patch({ auWho: n, auOpen: null }) }))],
      areas: [{ label: "All areas", on: area === "all", pick: () => patch({ auArea: "all", auOpen: null }) }, ...AREAS.map(a => ({ label: a, on: area === a, pick: () => patch({ auArea: a, auOpen: null }) }))],
      pers: ([["today", "Today"], ["7d", "Last 7 days"], ["month", "This month"], ["custom", "Custom"]] as const).map(([k, label]) => ({ label, on: k === ui.auPer, pick: () => patch(k === "custom" ? { auPer: k, auOpen: null, auDates: true } : { auPer: k, auOpen: null }) })),
      picker: ui.auDates ? { value: ui.auRange ?? { a: lo, b: now.getTime() }, apply: (r: { a: number; b: number }) => patch({ auPer: "custom", auRange: r, auDates: false }), cancel: () => patch({ auDates: false }) } : null,
      rows: rows.map(e => { const f = facet(e), d = dayLbl(new Date(e.at).getTime()), sys = e.who === "System" || e.who === "The CRM";
        return { time: time(e.at).replace(/\s?(am|pm)$/i, ""), day: d.replace(/ · .*$/, "").replace(/^(\d+ \w+)$/, (x) => { const t = new Date(e.at); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getDay()]} ${x}`; }),
          who: e.who, sys, ...f }; }),
    },
    // v4 notes/24 §5: the same rows as the D4b timeline — oldest first, so the newest is at the bottom (auditLines).
    auLines: auditLines(rows),
    auEmpty: !rows.length, auHas: rows.length > 0, auClear: () => patch({ auWho: "all", auQ: "", auArea: "all" }),
  };
}
