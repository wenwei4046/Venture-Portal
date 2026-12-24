/**
 * The desktop CRM's one view model (CRM Desktop rev 1): every binding the generated markup (../DeskApp.tsx) reads —
 * the prototype's own names (CrmFrame.dc.html; vm/proto-logic.ts is its logic, verbatim, for the pixel comparison) —
 * from the CRM's data, the phone's writes and permissions, and the desktop's own (PROPOSALS.md B1–B9). Each page is worked
 * out only when the markup reads it (pages.ts, 2026-12-25): a new part goes in as a `page`, never spread straight in, and
 * what is asked on every page — which one is open — stands in frame.ts and open.ts.
 */
import { deskLabelsVM } from "./labels";
import { labelSheetVM, type ChatLabelSheet } from "../../shared/label-sheet";
import type { DeskCtx } from "./ctx";
import { frameVM } from "./frame";
import { leaveCalData } from "../../shared/leave-cal-data";
import { peopleBook } from "../../shared/people-book";
import { upNextOpen } from "../../shared/up-next-data";
import { jobTitle } from "../../shared/people";
import { frame4aVM, heads4a } from "./frame4a";
import { deskDealsVM } from "./deals";
import { activityPeriod, clistVM, insightCompareVM, insightVM } from "./insight";
import { deskOverviewVM } from "./overview";
import { alertsVM, assignVM, chatMenuVM, infoVM, inboxVM, moveHolder, teamPaneVM } from "./inbox";
import { answerOf, formV2 } from "./form";
import { initials } from "./data";
import { calendarVM } from "./calendar";
import { assignPageVM } from "./assign";
import { assignV2VM } from "./assign-v2";
import { peopleVM } from "./people";
import { formPageVM } from "./formpage";
import { auditVM } from "./audit";
import { channelsVM } from "./channels";
import { showroomsVM } from "./showrooms";
import { notificationsVM, settingsVM } from "./settings";
import { adsPerfVM } from "./adsperf";
import { reportsVM } from "./reports-page";
import { chatLogVM, chatProgressVM } from "./chatprogress";
import { chatVM } from "./chat";
import { railVM } from "./rail";
import { openVM } from "./open";
import { atOnce, lay, learning, whenRead, type Names, type PageOf } from "./pages";
import { bookVM, customerFormVM, historyVM, noteVM } from "./extras";
import { adHref } from "../../shared/AdLink";
import { lastReal, urgencyOf } from "../../sales/vm/common";
import { avatarTint } from "../../shared/palette";
import { FB_BLOCKED, FB_BLOCKED_NOTE, isFbBlocked } from "../../shared/fb-blocked";
import { openCustomerPick } from "../../shared/customer-pick";
import { bookedIds, REPLY_MARK, replyStateOf } from "../../shared/reply-groups";

/** The chat head's defaults (4a frame 02), spread first so each kind's head and the chat's wait lay over them. */
const PH_BASE = { avBg: undefined, avFg: undefined, status: "", statusColor: "var(--crm-muted)", clock: false, reply: null };

/** v4 notes/24 §4: Customer info's short dates — First contact and Last chat as "8 Nov, 1:34 pm" (the form's own answers stay). */
export function shortDateOf(c: DeskCtx["data"]["customers"][number], id: string): string | null {
  if (id !== "first" && id !== "last") return null;
  const at = id === "first" ? c.createdAt : lastReal(c)?.at;
  if (!at) return "—";
  const d = new Date(at), MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getDate()} ${MON[d.getMonth()]}, ${d.toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit" })}`;
}

/** The names each page gives, learnt when the desktop is first drawn: a CRM without customers has them all and costs nothing. */
const NAMES: Names = new Map();
function learn(ctx: DeskCtx) {
  const names: Names = new Map(), from = (data: DeskCtx["data"]) => made({ ...ctx, data }, learning(names));
  try { from({ ...ctx.data, customers: [], visits: [], events: [] }); } catch { from(ctx.data); }
  names.forEach((v, k) => NAMES.set(k, v));
}

/** What the screen draws, the open page worked out and no other. `opened` hears which pages were (app.pages.test.tsx). */
export function deskVM(ctx: DeskCtx, opened?: (page: string, readFor: string) => void) {
  if (!NAMES.size) learn(ctx);
  return made(ctx, whenRead(NAMES, opened));
}
/** The same, every page worked out at once — what the one above must always show (app.pages.test.tsx). */
export const deskVMAtOnce = (ctx: DeskCtx) => made(ctx, atOnce);

function made(ctx: DeskCtx, page: PageOf) {
  const { ui, patch, data } = ctx;
  const fr = frameVM(ctx);
  const op = fr.opItem;
  const chat = chatVM(ctx, ui.chat);
  const clist = page("clist", () => clistVM(ctx)), team = page("team", () => teamPaneVM(ctx)), info = page("info", () => infoVM(ctx));
  const cur = ui.chat ? data.customers.find(c => c.id === ui.chat) : undefined;
  // The pane's head (the prototype's `ph`), per kind.
  const heads = {
    chat: chat.head ?? { avatar: "", title: "", sub: "", subColor: "var(--crm-brown)", menu: false },
    alerts: { avatar: "", title: "CRM alerts", sub: "Assign · Move · Share · Won · Lost · Overdue 9 h+", subColor: "var(--crm-muted)", menu: false },
    section: { avatar: "", title: op, sub: ui.tab === "assignment" ? "Assignment · CRM · Manage" : "Settings · CRM · Manage", subColor: "var(--crm-muted)", menu: false },
    assign: { avatar: "", title: "Assign to", sub: cur ? `${cur.name} · ${cur.ad}` : "", subColor: "var(--crm-muted)", menu: false },
    // v2's Move / Share heads. A Move is a request (2026-10-23) — to whose direct upline, as chatMenuVM lists them.
    move: { avatar: "", title: "Move", sub: cur ? `${cur.name} · a request to ${moveHolder(ctx, cur) === ctx.me.id ? "your" : `${ctx.nameOf(moveHolder(ctx, cur))}'s`} direct upline` : "", subColor: "var(--crm-muted)", menu: false },
    share: { avatar: "", title: ctx.me.role === "boss" ? "Share · invite your team" : "Share", sub: cur ? `${cur.name}${ctx.me.role === "boss" ? " · they join the chat with you" : " · invite a teammate · same team only"}` : "", subColor: "var(--crm-muted)", menu: false },
    metrics: { avatar: "", title: "Customise metrics", sub: ui.mFor === "cards" ? "Pick the cards for Insight" : ui.mFor === "chart" ? "Pick up to 6 metrics for the chart" : "Pick the columns for Ads Performance", subColor: "var(--crm-muted)", menu: false },
    get clist() { return { avatar: "", ...clist.clistHead, subColor: "var(--crm-muted)", menu: false }; },
    get info() { return { avatar: "", ...info.infoHead, subColor: "var(--crm-muted)", menu: false }; },
    get team() { return { avatar: "", ...team.teamHead, subColor: "var(--crm-muted)", menu: false }; },
    book: { avatar: "", title: "Appointment", sub: cur ? `${cur.name} · showroom visit` : "", subColor: "var(--crm-muted)", menu: false },
    note: { avatar: "", title: "Notes", sub: cur?.name ?? "", subColor: "var(--crm-muted)", menu: false },
    form: { avatar: "", title: "Edit customer", sub: data.customers.find(c => c.id === (ui.infoId ?? ""))?.name ?? "", subColor: "var(--crm-muted)", menu: false },
    partner: { avatar: "", title: "Partner booking", sub: "", subColor: "var(--crm-muted)", menu: false },
  };
  const as = page("assign", () => assignPageVM(ctx, op)), ins = page("insight", () => insightVM(ctx)), ads = page("adsperf", () => adsPerfVM(ctx));
  const awC = ui.awChat ? data.customers.find(c => c.id === ui.awChat) : undefined;
  const pp = page("people", () => peopleVM(ctx)), cal = page("calendar", () => calendarVM(ctx));
  const v2 = page("assignV2", () => assignV2VM(ctx, op, as, { sheetW: fr.sheetW, isAdsOp: fr.isAdsOp, isFtOp: fr.isFtOp, isMwtOp: fr.isMwtOp, sheetMode: fr.sheetMode, perfW: fr.perfW }));
  const sets = page("settings", () => settingsVM(ctx, op));
  const insAds = ui.tab === "insight" && ui.insTab === "ads";
  const undoOn = !!ui.undo && ui.undo.until > ctx.now.getTime();
  const out = lay(
    fr, ins, clist, team, info,
    page("inbox", () => inboxVM(ctx)), page("assignTo", () => assignVM(ctx)), page("alerts", () => alertsVM(ctx)),
    cal, as,
    v2,
    page("showrooms", () => showroomsVM(ctx, op)), sets, page("notifications", () => notificationsVM(ctx)),
    pp, page("rail", () => railVM(ctx, pp, cal)),
    page("forms", () => formPageVM(ctx)), page("audit", () => auditVM(ctx)), page("channels", () => channelsVM(ctx)),
    ads, page("reports", () => reportsVM(ctx)),
    // Workspace (2026-10-27): one's own Weekly / Monthly reports (DeskWorkspace.tsx, vm/workspace-report.ts).
    // Closed deals (2026-11-20): the phone Profile's page, under REPORTS (DeskDeals.tsx, vm/deals.ts).
    // Calendar and Assignment › People (docs/design_handoff_crm): one leave record, one Pause, one Lock (shared/leave-cal*).
    page("leaveCal", () => ({ leaveCal: leaveCalData({ data, me: ctx.me, now: ctx.now, act: ctx.act, teams: ctx.teams, directors: ctx.directors,
      // Book appt (the owner, 2026-11-19): a customer picked opens their Appointment sheet beside the calendar.
      bookAppt: () => openCustomerPick({ customers: data.customers, title: "Book appointment", pick: c => patch({ pane: "docked", chat: c.id, kind: "book", book: null, visit: null, infoId: null, menu: false }) }),
      openAppt: a => patch({ pane: "docked", kind: "info", visit: a.visitId, infoId: null }) }) })),
    // Team activity (docs/design_handoff_crm): its own page, on the people book Calendar and People read.
    page("activity", () => ({ activity: { data, book: peopleBook(data, ctx.teams, ctx.directors), live: ctx.live, who: ui.actWho ?? null, nameOf: ctx.nameOf,
      // v4 notes/22: under Insight the head's period is Team activity's (its own Today / Week / Month / Custom went).
      period: ui.tab === "insight" ? activityPeriod(ui, ctx.now) : undefined,
      roleOf: (id: string) => { const p = data.people.find(x => x.id === id); return p ? jobTitle(p) : ""; },
      openChat: (id: string) => patch({ tab: "inbox", pane: "docked", kind: "chat", chat: id, ibListW: null, ibInfoW: null, ibCpW: null, ibCp: null }) } })),
    page("workspace", () => ({ workspace: { customers: data.customers, visits: data.visits, adNames: data.adNames ?? {}, nameOf: ctx.nameOf, now: ctx.now, live: ctx.live,
      teams: ctx.teams.map(t => ({ id: t.id, name: t.name, people: t.people.map(p => p.id) })), view: data.view } })),
    page("chatProgress", () => chatProgressVM(ctx, op)), page("chatLog", () => chatLogVM(ctx)), page("chatMenu", () => chatMenuVM(ctx, chat)),
    page("panes", () => ({ book: bookVM(ctx, cur), note: noteVM(ctx, cur), cform: customerFormVM(ctx, data.customers.find(c => c.id === (ui.infoId ?? ui.chat ?? ""))) })), page("history", () => ({ history: historyVM(ctx) })),
    openVM(ctx, op),
    {
    // Closed deals and Overview: null unless they are the page on screen.
    deals: deskDealsVM(ctx),
    kWorkspace: false, // My reports left Reports (2026-11-09); a stored "workspace" tab shows Reports
    // Insight › Overview (2026-11-17): ads + team on one page, Insight's first tab (DeskOverview.tsx, vm/overview.ts).
    kInsOv: ui.tab === "insight" && (ui.insTab ?? "overview") === "overview",
    overview: ui.tab === "insight" && (ui.insTab ?? "overview") === "overview" ? deskOverviewVM(ctx) : null,
    kActivity: ui.tab === "activity" || (ui.tab === "insight" && ui.insTab === "activity" && upNextOpen(data, ctx.me.id)),
    // Insight's head: "+ Compare" and the dates are Ads performance's own on its tab, Custom's Compare with on the others (2026-11-17).
    get insCmp() { return insAds ? ads.insCmp : insightCompareVM(ctx); }, get insightSub() { return (insAds && ads.insightSub) || ins.insightSub; },
    // Ads to teams' "Add ad": its window, and the button in that page's head.
    get addAd() { return ui.addAdOpen || ui.tab === "assignment" ? v2.addAd : undefined; },
    // A template's editor, beside Settings › Cold lead templates.
    get cltOpen() { return op === "Cold lead templates" && sets.cltOpen; },
    // …and the counts the heads of Contacts and Showrooms say.
    ppCount: data.customers.length, showroomCount: data.rooms.filter(r => !r.virtual).length,
    // 4a's chat head (frame 02): the avatar in the customer's tint and, for a chat, the wait in oxblood ("Attention ·
    // waiting 6 h") or its status in the muted line's colour.
    ph: { ...(PH_BASE as { avBg?: string; avFg?: string; status: string; statusColor: string; clock: boolean; reply: { label: string; color: string } | null }), ...(heads[ui.kind] ?? heads.chat),
      ...(ui.kind === "chat" && cur ? (() => { const u = urgencyOf(cur, ctx.now), [avBg, avFg] = avatarTint(cur.name);
        // The reply mark after our template (2026-11-28, "打开的聊天室顶部"): Won · Appt · Replied · No reply, else none.
        const rs = replyStateOf(cur, bookedIds(data.visits)), reply = rs ? REPLY_MARK[rs] : null;
        // Blocked on Facebook (2026-11-08, shared/fb-blocked.ts) is said in place of the wait, muted.
        if (isFbBlocked(cur, data)) return { avBg, avFg, status: FB_BLOCKED, statusColor: "var(--crm-muted)", reply };
        // v4 notes/24 §7: plain text, no pill — a 12px clock and "Waiting 6 h", 600 13px oxblood, before ⋮.
        return { avBg, avFg, status: u.level !== "none" ? `Waiting ${Math.floor(u.waitingMinutes / 60)} h` : "", statusColor: "var(--crm-oxblood)", clock: u.level !== "none", reply }; })() : {}) },
    // …and the composer gives way to one line (desk-4a.cjs' composer patch).
    fbBlocked: !!cur && isFbBlocked(cur, data), fbBlockedNote: FB_BLOCKED_NOTE,
    chatOwner: chat.owner, chatReply: chat.reply, msgs: chat.msgs, firstDay: chat.firstDay, draft: chat.draft, setDraft: chat.setDraft, draftKey: chat.draftKey, send: chat.send, micD: chat.micD, sendTitle: chat.sendTitle, photo: chat.photo,
    pinShown: chat.pinShown, pinText: chat.pinText, unpinMsg: chat.unpinMsg, replyOn: chat.replyOn, replyWho: chat.replyWho, replyText: chat.replyText, cancelReply: chat.cancelReply,
    attachOpen: chat.attachOpen, attachToggle: chat.attachToggle, attachClose: chat.attachClose, attachOpts: chat.attachOpts,
    // CRM v4 notes/11: the WhatsApp cold warning row and the grey Send (desk-4a.cjs's composer patch).
    waShut: chat.waShut, warnText: chat.warnText, warnBtn: chat.warnBtn, alertIcon: chat.alertIcon, openTpl: chat.openTpl,
    sendBg: chat.sendBg, sendCursor: chat.sendCursor, sendSh: chat.sendSh, sendCls: chat.sendCls, chatPadB: chat.chatPadB, replyBottom: chat.replyBottom,
    emojiOpen: chat.emojiOpen, emojiToggle: chat.emojiToggle, emojiFg: chat.emojiFg, emoji: chat.emoji,
    // The design's one-message chat bindings, unused live (desk-chat-v2.cjs draws every message): the sample's values.
    sysLines: [] as { text: string; at: string }[], msgShown: false, chatIn: false, chatOut: false, chatText: "", chatTime: "", chatAppt: false,
    // Inbox's Customer info column (v2): the Customer form's sections — what the CRM fills and what was asked (vm/form.ts).
    ibInfo: (() => { const c = cur; const secs = formV2(data);
      return { name: c?.name ?? "", ini: c ? initials(c.name) : "", groups: c ? secs.map(sec => ({ label: sec.label,
        rows: sec.fields.filter(fl => fl.id !== "name").map((fl, i) => { const val = shortDateOf(c, fl.id) ?? answerOf(data, c, fl, ctx.nameOf);
          // The salesperson's name opens Team activity on them (docs/design_handoff_crm, 2026-11-08 — the person report's place).
          const who = fl.id === "sp" && c.assignedTo && upNextOpen(data, ctx.me.id) ? c.assignedTo : null;
          return { k: fl.label.replace(/ (RM)$/, ""), v: val, href: fl.id === "ad" ? adHref(c.adUrl) : null, go: who ? () => patch({ tab: "activity", pane: "closed", chat: null, actWho: who }) : null, bt: i ? "1px solid var(--crm-field)" : "0", w: val === "—" ? 400 : 650, c: val === "—" ? "var(--crm-faint)" : "var(--crm-ink)" }; }) })) : [] }; })(),
    awInfo: () => { if (awC) patch({ awMenuOpen: false, tab: ui.tab, pane: "overlay", kind: "info", infoId: awC.id, visit: null }); },
    awBook: () => { if (awC) patch({ awMenuOpen: false, pane: "overlay", kind: "book", chat: awC.id, book: null }); },
    // 4a Customer info's Book a visit (frame 02): the chat's own Appointment, as its ⋮ menu opens it.
    ibBook: () => { if (ui.chat) patch({ menu: false, kind: "book", book: null }); },
    openNote: () => { if (ui.chat) patch({ menu: false, kind: "note" }); },
    editInfo: () => patch({ kind: "form", cform: null }),
    ibLabels: deskLabelsVM(ctx, cur),
    // v4 notes/15: ⋮ › Label and Customer info's + Add open the Label sheet — the phone's own (shared/label-sheet.ts).
    labelSheet: ui.labPop && cur ? ({ ...labelSheetVM({ data, act: ctx.act, customerId: cur.id, form: ui.labPop.form,
      put: p => ctx.set(u => (u.labPop ? { ...u, labPop: { view: p.view ?? u.labPop.view, form: "form" in p ? p.form ?? null : u.labPop.form } } : u)) }),
      list: ui.labPop.view === "labels", editing: ui.labPop.view === "labelEdit", done: () => patch({ labPop: null }) } as ChatLabelSheet) : null,
    openLabels: () => patch({ labPop: { view: "labels", form: null } }),
    // v4 notes/24 §4: Customer info's sections fold, each on its own (kept while the desktop is open).
    infoFold: ui.infoFold ?? [], toggleInfoFold: (label: string) => ctx.set(u => ({ ...u, infoFold: (u.infoFold ?? []).includes(label) ? (u.infoFold ?? []).filter(x => x !== label) : [...(u.infoFold ?? []), label] })),
    kBook: ui.kind === "book", kNote: ui.kind === "note", kForm: ui.kind === "form",
    cyclePeriod: () => { const order = ["month", "week", "day"] as const, i = order.indexOf(ui.insPer as (typeof order)[number]); patch({ insPer: order[(i + 1) % order.length], insRange: null, insCmpRange: null }); },
    periodOpts: (["day", "week", "month", "custom"] as const).map((k, i) => ({ label: ["Today", "This week", "This month", "Custom"][i], on: ui.insPer === k, off: ui.insPer !== k,
      // Custom opens the shared picker (any From and To, earlier months too); Apply sets the range (voice-and-dates.md §2).
      pick: () => (k === "custom" ? patch({ insPer: "custom", insPick: true, insRange: ui.insRange ?? { a: new Date(ctx.now.getFullYear(), ctx.now.getMonth(), 1).getTime(), b: ctx.now.getTime() } }) : patch({ insPer: k, insRange: null, insCmpRange: null, insPick: false, insCmpPick: false })) })),
    insPicker: ui.insPick ? { allFrom: data.customers.reduce((m, c) => Math.min(m, new Date(c.createdAt).getTime() || m), ctx.now.getTime()), value: ui.insRange, apply: (r: { a: number; b: number }) => patch({ insPer: "custom", insRange: r, insPick: false }), cancel: () => patch({ insPick: false }) } : null,
    periodNow: ({ day: "Today", week: "This week", month: "This month", custom: "Custom" } as const)[ui.insPer],
    // The toast's Undo (30 s): a Send to goes back to whoever had the customer; a delete brings the notifications back.
    canUndo: undoOn,
    undoSend: () => { const u = ui.undo; if (!u) return; patch({ undo: null, toast: "" });
      if (u.kind === "send" && u.customerId) void (u.prev ? ctx.act.sendTo(u.customerId, u.prev) : Promise.resolve(false));
      if (u.kind === "delete" && u.ids) void ctx.deskAct.restoreNotifs(u.ids); },
    toastText: ui.toast,
    // Meta Ads is not connected yet (PROPOSALS.md C): its columns read "—" and the line says why.
    metaSync: "Meta Ads not connected yet", metaDot: "var(--crm-faint)",
    });
  // 4a's frame (2026-10-18): the Revenue sidebar, the CRM nav, the top bar and each page's head — vm/frame4a.ts.
  return lay(out, { f4: frame4aVM(ctx, out, heads4a(ctx, out)) });
}
export type DeskVM = ReturnType<typeof deskVM>;
