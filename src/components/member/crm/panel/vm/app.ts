/**
 * The Control panel's one view model (rev 1011): the groups PanelApp.tsx — the prototype's markup, generated — binds
 * to, each the vm/*.ts of that screen, plus the rev 1011 additions grouped as the prototype groups them. A group is
 * worked out only while its screen is on (show.*), as the prototype does; the always-mounted ones (rooms, overlays,
 * the bottom bar, the customer form) every time.
 */
import { headVM } from "./head";
import { readsAds, settingsRooms } from "@/lib/member/crm-data";
import { upNextAdsOf, upNextBookOf, upNextOpen } from "../../shared/up-next-data";
import { leaveCalData } from "../../shared/leave-cal-data";
import { peopleBook } from "../../shared/people-book";
import { bellVM } from "./bell";
import { overviewVM } from "./overview";
import { inboxVM } from "./inbox";
import { leadVM } from "./lead";
import { adsVM } from "./ads";
import { assignVM } from "./assign";
import { calendarVM } from "./calendar";
import { profileVM } from "./profile";
import { roomsVM } from "./rooms";
import { overlaysVM } from "./overlays";
import { navVM } from "./nav";
import { calendarInfoVM, calendarListVM } from "./calendar-list";
import { notifsVM } from "./notifs";
import { assignExtraVM } from "./assign-1011";
import { memberWorkTypeVM, templatesVM } from "./profile-1011";
import { jobTitle, teamName, teamOf } from "../../shared/people";
import { teamMineSwap } from "../../shared/team-mine";
import { customerForm } from "../../sales/vm/customer";
import { DAY, day0 } from "../../sales/vm/common";
import { openCustomerPick } from "../../shared/customer-pick";
import type { KeyboardEvent } from "react";
import { allClosedDeals, dealsView, countedIn } from "../../sales/vm/deals";
import { createClient } from "@/lib/supabase/client";
import { DIRECTOR, first, ini, periodRange, type PanelCtx } from "./common";
import type { PhoneOverviewProps } from "../../shared/phone-overview";
import { FEE_PREF, feeFixedOf } from "../../desk/vm/adsperf";

/** The ad editor's numbers (rev 1011 §8): Enter moves to the next visible number box and selects it; on the last one the
 * keyboard closes. Never a submit. The prototype's own handler, over the page (the app has no screen-label root). */
export function enterNext(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const list = [...document.querySelectorAll<HTMLInputElement>("input[data-num-step]")].filter(x => x.offsetParent !== null);
  const nx = list[list.indexOf(e.currentTarget) + 1];
  if (nx) { nx.focus(); nx.select(); } else e.currentTarget.blur();
}

/** A group whose screen is off: never read by the markup (it sits behind show.*), typed as the group. */
const off = <T,>() => undefined as unknown as T;

/** v3 T06 · the Team side's Profile: the avatar centred, View as, MANAGE (CRM · Manage) and ME. */
function profile6(ctx: PanelCtx, house: boolean) {
  const { me, patch, data } = ctx, boss = me.role === "boss" && !ctx.viewingAs;
  const n = (k: number) => (k ? String(k) : "");
  const notifs = notifsVM(ctx).notifUnread;
  return {
    ini: ini(me.name), name: boss ? "Principal" : me.name,
    sub: `${boss ? "Principal" : jobTitle(me)} · ${data.can.viewAll ? "everyone" : teamName(teamOf(me.id, data.people)) || "my team"}`,
    house, exit: () => ctx.exitApp(), viewAs: () => patch({ viewAs: true }),
    // ME first, then MANAGE; no Auto-reply on the Team side (the owner, 2026-10-23: "principal 在team的時候不會有auto reply
    // 就不用；然後me 和manage 調換，me在上面"). Member work type lives on Assignment alone ("Member work type 只需要在assignment").
    groups: [{ title: "Me", rows: [
      { label: "Notifications", icon: "bell" as const, open: () => patch({ nfOpen: true }), n: notifs ? String(notifs) : "", badge: true },
    ] }, { title: "Manage", rows: data.can.manage ? [
      { label: "Showrooms", icon: "map-pin" as const, open: () => patch({ roomsOpen: true }), n: n(settingsRooms(data.rooms).length), badge: false },
      { label: "Cold lead templates", icon: "message-square-text" as const, open: () => { patch({ tplOpen: true }); void ctx.act.refreshTemplates(); }, n: n((data.templates ?? []).length), badge: false },
      { label: "Ads Performance", icon: "arrow-up-right" as const, open: () => patch({ tab: "ads", lead: null }), n: "", badge: false },
      // IR Quote's settings (the handoff: "CRM → Profile → below Ads performance → Quotation settings").
      ...(ctx.openQuoteSettings ? [{ label: "Quotation settings", icon: "file-text" as const, open: ctx.openQuoteSettings, n: "", badge: false }] : []),
    ] : [] }, { title: "Sales", rows: [
      // Closed deals: every sales order the Team side reads, each with who sold it (the owner, 2026-11-20: "principal 也能看到").
      { label: "Closed deals", icon: "trending-up" as const, open: () => patch({ pDeals: true }), n: n(countedIn(allClosedDeals(data))), badge: false },
    ] }],
  };
}

/** Profile › Closed deals on the Team side: every deal the panel reads, Everyone or one seller, a tap into the Team chat. */
function deals6(ctx: PanelCtx) {
  const { ui, patch, data } = ctx;
  return dealsView({ deals: allClosedDeals(data), per: ui.pDealsPer ?? "all", setPer: k => patch({ pDealsPer: k }), now: ctx.now,
    roomName: id => data.rooms.find(r => r.id === id)?.name ?? "", back: () => patch({ pDeals: false }), ownBack: true,
    fileUrl: async path => {
      if (!ctx.live || path.startsWith("blob:")) return path;
      const r = await createClient().storage.from("crm-media").createSignedUrl(path, 3600);
      return r.error || !r.data?.signedUrl ? null : r.data.signedUrl;
    },
    openChat: id => (data.customers.some(c => c.id === id) ? () => patch({ pDeals: false, lead: id }) : null),
    nameOf: ctx.nameOf, who: ui.pDealsWho ?? null, setWho: id => patch({ pDealsWho: id }) });
}

/** v3 T01 · Insight's head, on both of its sides. */
/**
 * Insight › Overview's props on the phone (2026-11-17): the CRM's data, Insight's period and the one before it (a whole
 * month against the month before, else the same number of days before), the teams with their colours. The figures are
 * worked out in shared/phone-overview.tsx (shared/insight-overview.ts — the desktop's own).
 */
export function phoneOverviewProps(ctx: PanelCtx): PhoneOverviewProps {
  const { ui, now, patch } = ctx, r = periodRange(ui.period, ui.ovRange, now);
  const whole = ui.period === "month";
  // The date sheet's Compare to, when one is picked (Team performance and Ads read the same ui.cmp, 2026-11-17).
  const prev = ui.cmp ? ui.cmp : whole ? { a: new Date(new Date(r.a).getFullYear(), new Date(r.a).getMonth() - 1, 1).getTime(), b: new Date(new Date(r.a).getFullYear(), new Date(r.a).getMonth(), 0).getTime() }
    : { a: r.a - (r.b - r.a + DAY), b: r.a - DAY };
  return { data: ctx.data, closed: ctx.closed, r, prev, now, teams: ctx.teams.map(t => ({ id: t.id, name: t.name, c: t.c, people: t.people })), directors: ctx.directors,
    directorTeam: "Revenue Director", directorColour: DIRECTOR.c, live: ctx.live, money: readsAds(ctx.data.can),
    openAds: readsAds(ctx.data.can) ? () => patch({ ovSum: false, ovAds: true, ovUp: false, ovAct: false }) : undefined,
    openTeam: () => patch({ ovSum: false, ovAds: false, ovUp: false, ovAct: false }),
    all: !!ui.ovAll, setAll: (on: boolean) => patch({ ovAll: on }),
    openList: (title: string, ids: string[]) => patch({ cLs: "ad", cLsAd: { title, ids }, calInfo: null }),
    // The viewer's own marketing fee (2026-11-27), saved per person as the desktop's — the same figure on both.
    fee: { value: feeFixedOf(ctx.data.uiPrefs), save: ctx.viewingAs ? undefined : (n: number) => ctx.act.saveUiPref(FEE_PREF, n) } };
}

function insightHead(ctx: PanelCtx, house: boolean, adsOn: boolean, up: boolean, act = false, sum = false) {
  // "Principal" is the signed-in Boss's own word; viewing somebody (a cross-team viewer is a Boss too) names them.
  const { me, patch } = ctx, boss = me.role === "boss" && !ctx.viewingAs, ads = readsAds(ctx.data.can);
  return {
    greet: `Hello, ${boss ? "Principal" : first(me.name)}`, // the owner, 2026-10-18: "改成 hello"
    sub: `${boss ? "Principal" : jobTitle(me)} · ${ctx.data.can.viewAll ? "All access" : teamName(teamOf(me.id, ctx.data.people)) || "My team"}`,
    ini: ini(me.name), house, exit: () => ctx.exitApp(),
    // Team · Activity · Ads · Up next — Activity is Team activity (the owner, 2026-11-09: "team activity 放到 insight 的 team 中，可以和
    // team performance 開多一個分頁"; it was the bottom bar's).
    // Overview first (2026-11-17, the owner: ads + team performance on one page), so the switch is always there.
    sw: { sum, sumPick: () => patch({ ovSum: true, ovAds: false, ovUp: false, ovAct: false }),
      ads: adsOn, up, act, canAds: ads, canUp: upNextOpen(ctx.data, me.id), canAct: upNextOpen(ctx.data, me.id),
      team: () => patch({ ovSum: false, ovAds: false, ovUp: false, ovAct: false }), adsPick: () => patch({ ovSum: false, ovAds: true, ovUp: false, ovAct: false }), upPick: () => patch({ ovSum: false, ovUp: true, ovAds: false, ovAct: false }),
      actPick: () => patch({ ovSum: false, ovAct: true, ovAds: false, ovUp: false }) },
  };
}

export function panelAppVM(ctx: PanelCtx) {
  const { ui, set, now } = ctx, tab = ui.tab, lead = !!ui.lead;
  // v3 T01: Insight's Ads performance side is the Ads Performance page under Insight's head (CRM · Manage, as that page).
  const ovAds = tab === "overview" && !lead && ui.ovAds && readsAds(ctx.data.can);
  const ovUp = tab === "overview" && !lead && !!ui.ovUp && !ovAds && upNextOpen(ctx.data, ctx.me.id);
  const ovAct = tab === "overview" && !lead && !!ui.ovAct && !ovAds && !ovUp && upNextOpen(ctx.data, ctx.me.id);
  const show = { up: ovUp, ov: tab === "overview" && !lead && !ovAds && !ovUp && !ovAct, ib: tab === "inbox" && !lead, ld: lead, ad: tab === "ads" || ovAds, as: tab === "assign" && !lead, cal: false, lc: tab === "calendar" && !lead, act: ovAct, pf: tab === "profile" };
  const ld = show.ld ? leadVM(ctx) : off<ReturnType<typeof leadVM>>();
  const cf = customerForm({
    form: ui.pForm, data: ctx.data, saveDetails: ctx.act.saveDetails,
    setForm: f => set(u => ({ ...u, pForm: typeof f === "function" ? (u.pForm ? f(u.pForm) : null) : f })),
    onSaved: (c, edit) => set(u => ({ ...u, pForm: null, pBook: edit ? u.pBook : { customerId: c.id, room: 0, day: day0(now) + DAY, slot: null, view: "month" } })),
  });
  const hd0 = headVM(ctx), bl = bellVM(ctx);
  // Assignment: a section open → the top back link reads "‹ Assignment" and returns to the overview (rev 1011 §6.1).
  // 4a (T03): Assignment's sections are tabs under its title, so no "‹ Assignment" bar.
  const hd = hd0;
  const as0 = show.as ? assignVM(ctx) : undefined;
  const x = assignExtraVM(ctx, as0);
  const as = as0 ? { ...as0, adRows: x.adRows, ae: { ...as0.ae, ...x.aeApply, ...(x.aeSave ?? {}) } } : undefined;
  const cal = show.cal ? calendarVM(ctx) : undefined;
  // Insight › Overview (2026-11-17): Team performance's own screen (its head and period row) drawing ads + team instead.
  const ovSum = show.ov && ui.ovSum !== false;
  const ov0 = show.ov ? { ...overviewVM(ctx), sum: ovSum ? phoneOverviewProps(ctx) : null } : undefined;
  // The top bar shows only for a back link ("‹ Profile" on Ads Performance, "‹ Assignment" in a section). The bell — the
  // prototype's bellIn / bellTop — with the house and Team | Mine left of it, sits on Insight alone, the first page of the
  // bottom bar, as the Revenue app keeps its header to Today (2026-10-14, the owner: "principal view … 只存在于 Insight 界面";
  // it was in every page's title row, and the top bar beside a back link). Team | Mine (rev 1011: the Director, and leaders
  // with a downline) goes to Mine's first page, the Inbox (shared/team-mine.ts); it had a top row of its own on every page
  // (round 2, §8). Never in a chat.
  const toMine = ctx.toMyCrm;
  return {
    show, hd, bl, cf,
    topBar: !!hd.showHead,
    tm: teamMineSwap("team", lead || !toMine ? undefined : () => toMine("inbox")),
    // On the Inbox since 2026-10-16 (the owner: "換到 Inbox 那頁"), beside Contacts; Insight's title row keeps only the avatar.
    bellIn: !!bl.showBell && show.ib, bellTop: false,
    // The house on Insight too, the page Team opens on (2026-10-16, the owner) — left of the avatar.
    houseOv: !!bl.showBell && show.ov,
    // Insight's head (v3 T01): the avatar left, the greeting, the house right, then Team performance | Ads performance.
    th: insightHead(ctx, !!bl.showBell, ovAds, ovUp, ovAct, ovSum),
    // Calendar (appointments + leave) and Assignment › People, and Team activity (docs/design_handoff_crm): the desktop's
    // view models, drawn as the prototypes' phone frames (shared/PhoneLeaveCal.tsx, shared/PhoneTeamActivity.tsx).
    // Assignment › Leave on the phone (2026-11-09): the same leave records, Pause and Lock as the desktop's.
    leaveCalP: show.as && ui.asSec === "Lv" ? leaveCalData({ data: ctx.data, me: ctx.me, now, act: ctx.act, teams: ctx.teams, directors: ctx.directors, readOnly: !!ctx.viewingAs, openAppt: () => {} }) : null,
    leaveCal: show.lc ? leaveCalData({ data: ctx.data, me: ctx.me, now, act: ctx.act, teams: ctx.teams, directors: ctx.directors, readOnly: !!ctx.viewingAs,
      // Book appt (the owner, 2026-11-19): a customer picked opens their chat on Book visit.
      bookAppt: () => openCustomerPick({ customers: ctx.data.customers, pick: c => set(u => ({ ...u, calInfo: null, lead: c.id, pMenu: false, pInfo: false, pForm: null, pBook: { customerId: c.id, room: 0, day: day0(now) + DAY, slot: null, view: "month" } })) }),
      openAppt: a => set(u => ({ ...u, calInfo: a.customerId })) }) : null,
    activity: show.act ? { data: ctx.data, book: peopleBook(ctx.data, ctx.teams, ctx.directors), live: ctx.live, who: null, nameOf: ctx.nameOf,
      roleOf: (id: string) => { const p = ctx.data.people.find(x => x.id === id); return p ? jobTitle(p) : ""; },
      // The chat opens over Insight, so Back comes to Team activity as it was left (the owner, 2026-11-09).
      openChat: (id: string) => set(u => ({ ...u, lead: id })) } : null,
    upNext: ovUp ? { live: ctx.live, book: upNextBookOf(ctx.teams, ctx.nameOf, ctx.data), ads: upNextAdsOf(ctx.data, ctx.now), line: ctx.viewingAs && !ctx.wideView ? ctx.me.id : null, canAct: !ctx.viewingAs } : null,
    // v3 T06 · Profile as the prototype draws it (the owner, 2026-10-23: "我的profile 應該長這樣才對").
    pf6: show.pf ? profile6(ctx, !!bl.showBell) : null,
    deals6: show.pf && ctx.ui.pDeals ? deals6(ctx) : null,
    // Ads performance on the phone, as the desktop's, simpler (shared/phone-ads-perf.tsx; the owner, 2026-10-24).
    adp: { closed: ctx.closed, customers: ctx.data.customers, visits: ctx.data.visits, adNames: ctx.data.adNames ?? {}, now, live: ctx.live, manage: readsAds(ctx.data.can), view: ctx.data.view,
      fee: { value: feeFixedOf(ctx.data.uiPrefs), save: ctx.viewingAs ? undefined : (n: number) => ctx.act.saveUiPref(FEE_PREF, n) },
      // Insight's period and its sheet (the owner, 2026-10-24: "日曆顏色有點突兀，換成跟insight 一樣的 … 無法自定義要對比的時間段").
      range: periodRange(ui.period, ui.ovRange, now), cmp: ui.cmp,
      chips: (([["day", "Today"], ["week", "This week"], ["month", "This month"]] as const).map(([k, label]) => ({ label, on: ui.period === k, pick: () => set(u => ({ ...u, period: k, ovRange: null })) }))),
      custom: ui.period === "custom",
      openDates: () => set(u => ({ ...u, ovSheet: { a: periodRange(u.period, u.ovRange, now).a, b: periodRange(u.period, u.ovRange, now).b, per: u.period === "custom" ? null : (u.period as "day" | "week" | "month"), ca: u.cmp?.a ?? null, cb: u.cmp?.b ?? null, tab: "a", only: false, cm: [new Date(periodRange(u.period, u.ovRange, now).a).getFullYear(), new Date(periodRange(u.period, u.ovRange, now).a).getMonth()], step: 0 } })),
      openCompare: () => set(u => { const r = periodRange(u.period, u.ovRange, now), c = u.cmp; return { ...u, ovSheet: { a: r.a, b: r.b, per: u.period === "custom" ? null : (u.period as "day" | "week" | "month"), ca: c?.a ?? null, cb: c?.b ?? null, tab: "b", only: true, cm: c ? [new Date(c.a).getFullYear(), new Date(c.a).getMonth()] : [new Date(r.a).getMonth() ? new Date(r.a).getFullYear() : new Date(r.a).getFullYear() - 1, (new Date(r.a).getMonth() + 11) % 12], step: 0 } }; }),
      clearCompare: () => set(u => ({ ...u, cmp: null })),
      // An ad's "N leads" / "N appts" (the owner, 2026-11-27: "手机版也可以吗？") open the list sheet, each row to Customer info.
      openList: (title: string, ids: string[]) => set(u => ({ ...u, cLs: "ad", cLsAd: { title, ids }, calInfo: null })) },
    // The house left of the bell (switch-back.cjs, 2026-10-14); Profile's card is gone.
    exitCrm: () => ctx.exitApp(), enterNext,
    // The Insight line: "All access" for whoever sees everybody, else their team (a leader on the Team side).
    accessLbl: ctx.data.can.viewAll ? "All access" : teamName(teamOf(ctx.me.id, ctx.data.people)) || "My team",
    // Member work type, Showrooms, Cold lead templates, Ads Performance: CRM · Manage only.
    pfAdmin: ctx.data.can.manage,
    chromeBg: "var(--crm-page)",
    // An ad's leads or appointments, opened from Ads Performance (2026-11-27), in the same list sheet.
    cl: calendarListVM(ctx, cal ?? (ui.cLs === "ad" && ui.cLsAd ? { cLeadIds: ui.cLsAd.ids, cUpV: [], cCameV: [], cRangeBtn: "" } : undefined) ?? (ov0 && ui.cLs === "leads" ? { cLeadIds: ui.cLsWho ? ov0.leadIds.filter(id => { const w = ctx.data.customers.find(c => c.id === id)?.assignedTo; return !!w && ui.cLsWho!.includes(w); }) : ov0.leadIds, cUpV: [], cCameV: [], cRangeBtn: ov0.heroLabel } : undefined)), ci: calendarInfoVM(ctx),
    ov: ov0 ?? off<ReturnType<typeof overviewVM>>(),
    ib: show.ib ? inboxVM(ctx) : off<ReturnType<typeof inboxVM>>(),
    ld,
    ad: show.ad ? adsVM(ctx) : off<ReturnType<typeof adsVM>>(),
    as: as ?? off<NonNullable<typeof as>>(),
    asx: x.asx, ftx: x.ftx, bp: x.bp, hl: x.hl,
    fts: memberWorkTypeVM(ctx), tp: templatesVM(ctx),
    cal: cal ?? off<ReturnType<typeof calendarVM>>(),
    pf: show.pf ? profileVM(ctx) : off<ReturnType<typeof profileVM>>(),
    rm: roomsVM(ctx), ol: overlaysVM(ctx), nv: navVM(ctx),
    // In the prototype the chat keeps a toast of its own (ld.toast); here both read ui.toast, so with a chat open only the
    // chat's shows — not the same words twice (user 2026-10-11).
    toast: show.ld && ld?.onLead ? "" : ui.toast, toastBottom: lead ? "92px" : "78px",
    // A chat open has no bottom bar, as Mine's (the owner, 2026-10-14).
    // …nor Showrooms (v4 turn-4 frames 4a–4a·3 draw no tab bar: its own Save draft · Publish bar stands at the bottom).
    navOn: !lead && !ui.roomsOpen,
  };
}
export type PanelAppVM = ReturnType<typeof panelAppVM>;
