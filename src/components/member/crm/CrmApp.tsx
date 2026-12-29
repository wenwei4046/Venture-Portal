"use client";

/**
 * The redesigned CRM (Claude Design handoff, docs/design_handoff_crm_roles,
 * 2026-10-09). Salespeople — Senior TL, TL, TA, SRS, RS — get the salesperson
 * CRM (design 3b); the Principal and the Revenue Director get the Control
 * panel (design 1a), the Director with a My CRM toggle into their own. The
 * screens' markup is generated from the design (sales/Sales*.tsx); their
 * behaviour is sales/vm/*.ts; every change is saved first (sales/actions.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { crmChatsOf, syncCrm } from "@/app/(member)/member/crm-actions";
import { canFromRole, type CrmData, type CrmPerson } from "@/lib/member/crm-data";
import { nextStore, type CrmStore } from "@/lib/member/crm-sync";
import { crmDemoData } from "@/lib/member/crm-demo-data";
import H from "./crm.module.css";
import { KEYFRAMES } from "./keyframes";
import { personOf } from "./shared/people";
import { makeSalesActions } from "./sales/actions";
import { initialSalesUi, type SalesRefs, type SalesTab, type SalesUi } from "./sales/ui";
import { emptyAdd } from "./sales/vm/add-customer";
import { type SalesCtx } from "./sales/vm/common";
import { lastAt } from "./sales/vm/inbox";
import SalesScreens from "./sales/SalesScreens";
import SalesShellBanners from "./sales/SalesShellBanners";
import { shellVM } from "./sales/vm/header";
import { byTeam, downlineOf, jobTitle } from "./shared/people";
import PanelScreens from "./panel/PanelScreens";
import DeskScreens from "./desk/DeskScreens";
import { DeskLoading } from "./desk/DeskLoading";
import { ordersOf } from "@/lib/member/crm-orders";
import { inView, personInView, teamsInView } from "@/lib/member/crm-view";
import { brandOf, type SourceBrand } from "@/lib/member/crm-source";
import type { DeskApp as DeskAppFrame } from "./desk/vm/ctx";
import D from "./desk/desk.module.css";
import { makePanelActions } from "./panel/actions";
import { initialPanelUi, type PanelTab, type PanelUi } from "./panel/ui";
import { teamsOf, type PanelCtx } from "./panel/vm/common";
import { useSwipeToClose } from "./shared/swipe-close";
import { keepSending } from "./shared/pending";
import { MediaViewer } from "./shared/viewer";
import { loadSnapshot, saveSnapshot } from "./shared/snapshot";
import { photosAhead, warmPhotos } from "./shared/media-cache";
import { MessageMenu } from "./shared/msg-menu";
import { AttachSheetHost } from "./shared/attach-sheet";
import { ActionSheetHost } from "./shared/action-sheet";
import { CustomerPickHost } from "./shared/customer-pick";
import { InviteAskHost } from "./shared/won-files";
import { WonLaterHost } from "./shared/won-later";
import { LinkSoHost } from "./shared/link-so-sheet";
import { NotifSummaryHost } from "./shared/notif-summary";
import { answerOnScreen, closeNotices } from "@/components/pwa/notice-screen";
import { paintStatusBar, topColorOf } from "@/components/pwa/status-bar";
import { crmChatTag } from "@/lib/push/notices";
import { setUrgencyThresholds } from "@/lib/member/crm";
import { useNavHistory, type NavFrame } from "./shared/nav-history";
import { phonePlaceAfterUpdate, usePhoneUpdate } from "./shared/update-place";
import { CHAT_LEFT, LEAD_LEFT, navFrameOf, type NavSnap } from "./shared/nav-frame";
import { useKeepInboxScroll } from "./shared/inbox-scroll";
import type { CrmViewSwap } from "./shared/view-swap";
import { useIrSimple } from "./shared/ir-simple";
import { closedDays } from "./shared/won";
import { roomUnsaved } from "./panel/vm/rooms";

/** Where a tapped phone notice opens the CRM (2026-10-14, lib/push/notices noticeUrl): a customer's chat, or the notifications. */
export type CrmOpen = { chat: string } | { notifs: true };

/**
 * The desktop's Mine keeps the page: the Control panel's page → one's CRM page. (The phone's round Team | Mine button sits
 * on each side's first page alone since 2026-10-14 and goes first page ⇄ first page: Mine's Inbox ⇄ Team's Insight.)
 */
const MINE_TAB: Record<PanelTab, SalesTab> = { overview: "insight", inbox: "inbox", calendar: "calendar", profile: "profile", assign: "inbox", ads: "insight", activity: "inbox" };

/** On demo data (/member/preview) the Control panel is looked at with ?crmAs=boss or ?crmAs=hod. */
const demoViewer = () => (typeof window === "undefined" ? undefined : new URLSearchParams(window.location.search).get("crmAs") ?? undefined);

/**
 * `desk`: the Revenue app is on a computer (2026-10-12, the user: My leads & appointments opens a desktop version on a
 * computer, the phone's on a phone). The Control panel then opens as panel/desk/PanelDesk — the same data, writes and
 * view models, laid out wide; the salesperson CRM stays the phone's until its desktop is built on the same frame.
 */
export default function CrmApp({ live, salesperson, onExit, desk = false, deskApp, open = null, onReady, onQuoteSettings, view = null, viewSub = null, onViewOf, viewSwap = null }: { live: boolean; salesperson: string; onExit: () => void; desk?: boolean; deskApp?: DeskAppFrame; open?: CrmOpen | null; onReady?: () => void; onQuoteSettings?: () => void; /** The Revenue app's view's brands (lib/member/crm-view.ts › crmBrandsOfView: IR → The Conts, DC → Dream Crafter, Fair → none); null — no view, every brand one holds. */ view?: SourceBrand[] | null;
  /** The view's sub-department (its membership's id): whose Management — settings, showrooms, forms, templates, booking link — the CRM reads and writes (mig 20261124210000). */
  viewSub?: string | null;
  /** A tapped notice of a customer another view holds: the Revenue app moves to that brand's view (false — it has none of it). */
  onViewOf?: (brand: SourceBrand) => boolean;
  /** IR ⇄ DC in the place of both Inboxes' bell, for whoever has both CRM views (shared/view-swap.ts); null — the bell. */
  viewSwap?: CrmViewSwap | null }) {
  const [data, setData] = useState<CrmData | null>(() => (live ? null : crmDemoData(salesperson)));
  // Any bottom sheet closes when pulled down (user 2026-10-13).
  useSwipeToClose();
  const [problem, setProblem] = useState("");
  const [now, setNow] = useState(() => new Date());
  // Loaded again for a new release (shared/update-place.ts): the phone opens on the tab it stood on.
  const [stood] = useState(() => (live && !desk ? phonePlaceAfterUpdate() : null));
  const [ui, setUi] = useState<SalesUi>(() => ({ ...initialSalesUi(), ...(stood ? { tab: stood.tab } : {}) }));
  const [viewing, setViewing] = useState<string | null>(stood?.viewing ?? null);
  // The Principal and the Director: the Control panel, or (the Director) their own CRM.
  const [panelUi, setPanelUi] = useState<PanelUi>(() => ({ ...initialPanelUi(), ...(stood ? { tab: stood.ptab } : {}) }));
  // Team (the Control panel) or Mine (one's own CRM): null until chosen — the Director opens on Team, a leader on Mine.
  const [hodMode, setHodMode] = useState<"panel" | "crm" | null>(stood?.hodMode ?? null);
  // View as somebody who leads: their Team side (the Control panel as they see it), or null for their CRM.
  const [teamAs, setTeamAs] = useState<string | null>(stood?.teamAs ?? null);
  const [slotCounts, setSlotCounts] = useState<Record<string, number>>({});
  // One's recent emoji in this visit, one list for Mine's chat and the Team side's (neither saves over the other's picks).
  const [recentList, setRecentList] = useState<string[] | null>(null);
  const recents = useMemo(() => ({ list: recentList, keep: setRecentList }), [recentList]);
  const refs = useRef<SalesRefs>({}).current;
  const dataRef = useRef<CrmData | null>(data);
  dataRef.current = data;
  // The Revenue app's view holds the CRM to its own sub-department (2026-11-23 — the owner: "IR 的 view 就只可以看到 IR，DC 就只
  // 可以看到 DC，同等的 fair 也只能看到 fair"; lib/member/crm-view.ts): every screen below reads the view's customers, their
  // chats, visits and journey, its ads and its people alone. Kept by the view's brands, not the array the app hands in anew.
  const viewKey = view ? view.join(",") : null;
  const shownAll = useMemo(() => (data ? inView(data, viewKey === null ? null : viewKey ? (viewKey.split(",") as SourceBrand[]) : [], viewSub) : null), [data, viewKey, viewSub]);
  // IR's Won is counted by the day a deal closed, on the computer and the phone alike (shared/won.ts).
  const byClose = useIrSimple(), closed = useMemo(() => (byClose && shownAll ? closedDays(shownAll) : undefined), [byClose, shownAll]);
  // Its writes name it too (panel/actions.ts › makePanelActions' `sub`): read when they run, so a switch needs no new actions.
  const subRef = useRef<string | null>(null);
  // Add customer keeps a customer on the view's brand's WhatsApp number (sales/actions.ts › viewAccount).
  const viewBrandsRef = useRef<SourceBrand[] | null>(view);
  viewBrandsRef.current = view;
  const viewBrands = useCallback(() => viewBrandsRef.current, []);
  subRef.current = shownAll?.view?.sub ?? null;
  // Settings › Reply targets: the urgency lines every screen below draws by (lib/member/crm.ts › replyUrgency) — the view's own.
  setUrgencyThresholds(shownAll?.settings ?? data?.settings);
  // A chat's templates read in another view are that one's sub-department's: read again in this one.
  useEffect(() => { setUi(u => (u.templates == null ? u : { ...u, templates: null })); }, [viewKey, viewSub]);
  // The Inbox's filters that name the old view's things go with it (2026-11-27, the view switch in the bell's place): Mine's
  // ads (another view has none of them — its list would read empty) and Team's people (its teams are the view's). Statuses,
  // Unread and a search are any view's and stay. Only on a change of view, never as the CRM first opens.
  const viewWas = useRef(`${viewKey}|${viewSub}`);
  useEffect(() => {
    const key = `${viewKey}|${viewSub}`;
    if (viewWas.current === key) return;
    viewWas.current = key;
    setUi(u => (u.adSel.length || u.adSheet ? { ...u, adSel: [], adSheet: null } : u));
    setPanelUi(u => (u.inbPeople?.length || u.inbTeam || u.inbWho || u.inbSheet ? { ...u, inbPeople: [], inbTeam: "", inbWho: "", inbSheet: null } : u));
  }, [viewKey, viewSub]);
  // Drawn — its kept copy, its first read, or the reason it could not read: the Revenue app's curtain may lift
  // (2026-10-17, shell/ViewSwitchCurtain — it never lifts onto an empty screen). Keep it: without it every switch to
  // the CRM holds about 8s on the curtain (CrmApp.ready.test.tsx).
  const readyCall = useRef(onReady);
  readyCall.current = onReady;
  useEffect(() => {
    if (data || problem) readyCall.current?.();
  }, [data, problem]);

  // The phone's status bar in this page's own top colour (2026-10-17, the owner: "for the top bar, should be same colour
  // with the apps. with all tab as well"): the colour crm.module.css draws at .app's top for the page on screen — white
  // (Mine, a chat), cream (the Team side), the glow's peach (either Profile) — written after every drawing.
  const appRef = useRef<HTMLDivElement>(null);
  // Back from a chat, the Inbox is where it was (the owner, 2026-11-09).
  useKeepInboxScroll(appRef);
  const paintsBar = live && !desk;
  useLayoutEffect(() => {
    if (paintsBar && appRef.current) paintStatusBar(topColorOf(appRef.current));
  });
  useEffect(() => () => paintStatusBar(null), []);

  // The last answer is kept on the phone (2026-10-14, the owner: "當我進入時，我看到的還是上次的畫面，那你的後台系統可以再
  // 計算"): the CRM opens on it at once and the read below replaces it when it lands — the Revenue app's own store
  // (read-memory.ts), which /login forgets with everything else, so a phone handed on keeps nobody's chats.
  const snapKey = desk ? "desk" : "phone";
  useEffect(() => {
    if (!live) return;
    let current = true;
    void loadSnapshot(snapKey).then(d => { if (current && d) setData(prev => prev ?? d); });
    return () => { current = false; };
  }, [live, snapKey]);
  // Live: everything is read once on opening, under the member's own session; then, every 5 s while on screen and at once on
  // coming back, only what changed since (user 2026-10-09: 我發送 receive 但是 crm inbox 收不到 — the screen had read once; 2026-12-25:
  // it read every chat again each time, 63% of the database's work — lib/member/crm-sync.ts). Never two looks at a time, and
  // one begun before a change of our own is dropped, so it cannot put back what that change just replaced: nothing it
  // brought is kept, and the next look asks for it again.
  // `readFresh`: the network's answer has landed — the kept copy above may be older than a chat a tapped notice opens.
  const readFresh = useRef(!live);
  useEffect(() => {
    if (!live) return;
    let busy = false, stopped = false, held: CrmStore | null = null;
    const pull = async () => {
      if (busy || stopped || (held && document.visibilityState !== "visible")) return;
      busy = true;
      const started = Date.now();
      try {
        // The desktop also reads every customer's journey (Chat progress, CRM Desktop rev 1).
        const r = await nextStore(held, { sync: syncCrm, chats: crmChatsOf }, { journey: desk, now: started });
        if (stopped) return;
        if (!r.ok) { if (!held) setProblem(r.error); return; }
        if (held && started < (refs.localAt ?? 0)) return;
        // A look that finds nothing new draws nothing (user 2026-10-13: "整個畫面要順化一點").
        const same = held?.data === r.store.data;
        held = r.store;
        if (same) return;
        readFresh.current = true;
        setProblem("");
        setData(prev => keepSending(prev, r.store.data));
        saveSnapshot(desk ? "desk" : "phone", r.store.data);
      } catch { /* the line dropped: the next look asks again */ } finally { busy = false; }
    };
    // The app is drawn as a phone until its width is measured, just after (RevenueApp › useDesk): the first look waits for
    // that, or a computer read everything twice.
    const first = setTimeout(() => void pull(), 0);
    const t = setInterval(() => void pull(), 5_000);
    const back = () => void pull();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { stopped = true; clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, [live, refs, desk]);
  // Demo only: whose eyes, after the first paint (the server cannot read the address's ?crmAs).
  // Every chat's newest photos are fetched onto the phone ahead of being opened (shared/media-cache.ts › warmPhotos).
  useEffect(() => { if (live && data) warmPhotos(photosAhead(data.customers)); }, [live, data]);
  useEffect(() => { const v = demoViewer(); if (!live && v) setData(crmDemoData(salesperson, v)); }, [live, salesperson]);
  // The clock behind the colours: every minute the waits grow.
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);

  const toast = useCallback((text: string) => {
    setUi(u => ({ ...u, toast: text }));
    clearTimeout(refs.toastT);
    refs.toastT = setTimeout(() => setUi(u => (u.toast === text ? { ...u, toast: "" } : u)), 4000);
  }, [refs]);
  const setDataSafe = useCallback((f: SetStateAction<CrmData>) => { refs.localAt = Date.now(); setData(d => (d ? (typeof f === "function" ? f(d) : f) : d)); }, [refs]);
  const act = useMemo(() => makeSalesActions({ live, me: data?.viewerId ?? "", data: () => dataRef.current!, setData: setDataSafe, toast, viewBrands }), [live, data?.viewerId, setDataSafe, toast, viewBrands]);
  const panelToast = useCallback((text: string) => {
    setPanelUi(u => ({ ...u, toast: text }));
    clearTimeout(refs.panelToastT);
    refs.panelToastT = setTimeout(() => setPanelUi(u => (u.toast === text ? { ...u, toast: "" } : u)), 4000);
  }, [refs]);
  // The panel's own copy of the chat's actions, so what they say (a failed send, a 4 MB file) shows on the panel.
  const panelAct = useMemo(() => makePanelActions(
    makeSalesActions({ live, me: data?.viewerId ?? "", data: () => dataRef.current!, setData: setDataSafe, toast: panelToast, viewBrands }),
    { live, data: () => dataRef.current!, setData: setDataSafe, sub: () => subRef.current }), [panelToast, live, data?.viewerId, setDataSafe, viewBrands]);

  // Book visit greys a full slot: the showroom's booked counts around the chosen day — of the view's showrooms, as the sheet lists them.
  const book = ui.book, rooms = shownAll?.rooms.filter(r => r.active) ?? [];
  const bookRoom = book ? (rooms[book.room] ?? rooms[0])?.id : undefined;
  const bookMonth = book ? `${new Date(book.day).getFullYear()}-${new Date(book.day).getMonth()}` : "";
  useEffect(() => {
    if (!bookRoom || !book) return;
    const d = new Date(book.day), from = new Date(d.getFullYear(), d.getMonth() - 1, 1), to = new Date(d.getFullYear(), d.getMonth() + 2, 1);
    let current = true;
    void act.slotCounts(bookRoom, from, to).then(c => { if (current) setSlotCounts(c); });
    return () => { current = false; };
    // Re-read when the room or the month changes (and after a booking changes the visits).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- book.day only matters through bookMonth
  }, [bookRoom, bookMonth, act, data?.visits.length]);

  // The phone's notices (2026-10-14, the user: a customer's message on one's own chat pops up as a chat app's does).
  // The chat open on the screen — set as the screens are chosen below — is the one being read: the service worker
  // does not announce it over itself, and its notice leaves the phone's shade, now and on coming back to the app.
  const onScreenChat = useRef<string | null>(null);
  useEffect(() => {
    if (!live) return;
    const stop = answerOnScreen(tag => !!onScreenChat.current && tag === crmChatTag(onScreenChat.current));
    const back = () => { if (document.visibilityState === "visible" && onScreenChat.current) void closeNotices(crmChatTag(onScreenChat.current)); };
    document.addEventListener("visibilitychange", back);
    return () => { stop(); document.removeEventListener("visibilitychange", back); };
  }, [live]);
  useEffect(() => {
    if (live && onScreenChat.current) void closeNotices(crmChatTag(onScreenChat.current));
  }, [live, ui.chat, panelUi.lead, hodMode, viewing, teamAs]);
  // A tapped notice — or a sales order's chat, from Insight (2026-12-26) — opens its place once the customers are read: one's own
  // chat in Mine; another's (CRM · View at All, a leader's own line) on the Team side; an invitation, Mine's notifications.
  // A chat the phone's kept copy does not have yet — a new lead's first message, a customer handed over since that
  // copy (2026-10-17, the user: a tapped notice did not open the chat) — is looked for again in the network's answer.
  const opened = useRef(false);
  useEffect(() => {
    if (!data || !open || opened.current) return;
    const me = personOf(data.viewerId, data.people);
    if (!me) return;
    if ("notifs" in open) {
      opened.current = true;
      setViewing(null); setTeamAs(null); setHodMode("crm");
      setUi(u => ({ ...initialSalesUi(), toast: u.toast, tab: "profile", profSub: "notif", nTab: "unread" }));
      return;
    }
    const c = data.customers.find(x => x.id === open.chat);
    if (!c) {
      if (readFresh.current) opened.current = true;
      return;
    }
    // Another view's customer (2026-11-23 — each view holds its own): the Revenue app moves to the customer's view first, and
    // this opens it there (viewKey below); a view one cannot switch to leaves it where it is.
    const brand = brandOf(c.accountId);
    if (viewKey !== null && !(brand && viewKey.split(",").includes(brand))) {
      if (brand && onViewOf?.(brand)) return;
      opened.current = true;
      return;
    }
    opened.current = true;
    if (c.assignedTo === me.id || data.shares.some(s => s.staffId === me.id && s.customerId === c.id)) {
      setViewing(null); setTeamAs(null); setHodMode("crm");
      setUi(u => ({ ...initialSalesUi(), toast: u.toast, tab: "inbox", chat: c.id }));
      act.openChat(c.id);
    } else if (data.can.viewAll || (shownAll ?? data).people.some(p => p.uplineId === me.id)) {
      setViewing(null); setTeamAs(null); setHodMode("panel");
      setPanelUi(u => ({ ...u, tab: "inbox", lead: c.id, nfOpen: false }));
    }
  }, [data, shownAll, open, act, viewKey, onViewOf]);

  // The phone's Back steps back through the CRM (2026-10-20, shared/nav-history.ts): every screen — the side, its tab,
  // a chat, a sub-page, a sheet — is a step, and Back puts the one before it back. The desktop keeps desk/nav.ts.
  const navFrame = useMemo<NavFrame<NavSnap> | null>(() => (desk ? null : navFrameOf(ui, panelUi, hodMode, viewing, teamAs)), [desk, ui, panelUi, hodMode, viewing, teamAs]);
  // Back on a showroom with unsaved changes asks first (frame 4a·3, notes/10 §4): the leave sheet opens, the page stays; a
  // Back with the sheet open is Keep editing. Only Save draft or Discard changes then step back.
  const panelNow = useRef(panelUi);
  panelNow.current = panelUi;
  const panelShown = useRef(false);
  const beforeBack = useCallback(() => {
    const u = panelNow.current, d = dataRef.current;
    if (!panelShown.current || !d || !u.roomsOpen) return false;
    if (u.rmLeave) { setPanelUi(x => ({ ...x, rmLeave: false })); return true; }
    if (roomUnsaved(u, d)) { setPanelUi(x => ({ ...x, rmLeave: true })); return true; }
    return false;
  }, []);
  useNavHistory(navFrame, snap => {
    setHodMode(snap.hodMode); setViewing(snap.viewing); setTeamAs(snap.teamAs);
    setUi(u => ({ ...u, ...snap.sales, ...(u.chat !== snap.sales.chat ? CHAT_LEFT : {}) }));
    setPanelUi(u => ({ ...u, ...snap.panel, ...(u.lead !== snap.panel.lead ? LEAD_LEFT : {}) }));
  }, "crmNav", beforeBack);
  usePhoneUpdate(live ? navFrame : null, ui, panelUi);
  // …and the chat that was open over that tab, once the customers are read: a step of its own, so Back leads to the list.
  const reopened = useRef(false);
  useEffect(() => {
    if (!stood || reopened.current || !data) return;
    const id = stood.chat ?? stood.lead;
    if (id && !data.customers.some(c => c.id === id) && !readFresh.current) return; // the kept copy may lack it
    reopened.current = true;
    if (!id || !data.customers.some(c => c.id === id)) return;
    if (stood.chat) { setUi(u => ({ ...u, chat: id })); if (!stood.viewing) act.openChat(id); }
    else setPanelUi(u => ({ ...u, lead: id }));
  }, [stood, data, act]);

  const shell = (body: React.ReactNode, extra = "", so?: Omit<React.ComponentProps<typeof LinkSoHost>, "data">) => (
    // data-revenue-app: the portal's display serif stays off the CRM's headings (globals.css).
    <div ref={appRef} className={extra ? `${H.app} ${extra}` : H.app} data-revenue-app="">
      <style>{KEYFRAMES}</style>
      {body}
      <MediaViewer />
      <MessageMenu />
      <AttachSheetHost />
      <ActionSheetHost />
      <CustomerPickHost />
      <InviteAskHost />
      <WonLaterHost />
      {so && <LinkSoHost data={shownAll} {...so} />}
      <NotifSummaryHost />
    </div>
  );
  // A line instead of the CRM (loading, not in it): on a computer in the page, not in a phone-sized box.
  const notice = (line: React.ReactNode) => (desk ? <div className={D.desk}><p className={H.loading}>{line}</p></div> : shell(<p className={H.loading}>{line}</p>));
  onScreenChat.current = null;
  panelShown.current = false;
  // On a computer, waiting for the first answer is the CRM's own frame with nothing in it yet (desk/DeskLoading — the owner,
  // 2026-11-27: "relaod time , change to crm frame"), as the Revenue app's loading drew it before; not a line in its page.
  if (!data || !shownAll) return desk ? <DeskLoading line={problem || "Loading your customers…"} /> : notice(problem || "Loading your customers…");
  // The view's own (above): Dream Crafter's view, Dream Crafter's customers alone (2026-11-17); IR's, The Conts'; Fair's, none.
  const shownData = shownAll;
  const me = personOf(shownData.viewerId, shownData.people);
  if (!me) return notice(shownData.setup === "no_role"
    ? "Your job title has no role in the CRM. The CRM is for the Revenue team; if you should be in it, ask your administrator to check your title in People."
    : "Your login is not linked to your employee record in People yet. Once your administrator links them, your customers appear here.");

  // Whoever holds CRM · View at All sees everyone: the Control panel, and anyone's own CRM from it
  // (2026-10-10: the permission matrix decides — the Principal and the Revenue Director by their templates).
  const full = shownData.can.viewAll;
  // Everybody in the CRM has their own CRM beside the Control panel — the Principal too since 2026-10-13 (the user:
  // "Principal 也要有 mine 的功能"): Mine is the customers given to the CEO's own record, answered and booked there.
  const sells = true;
  // A leader (STL / TL / TA with a downline, rev 1011): the Control panel scoped to their whole downline — the database
  // already gives them only their line — beside their own CRM.
  const leads = !full && shownData.people.some(p => p.uplineId === me.id);
  // On a computer a leader opens on their Team side's desktop, as the Director does (2026-10-26); on a phone, their own CRM.
  // A Revenue Specialist too opens on a desktop of their own (the owner, 2026-10-29: "revenue specialist 也要做") — the same
  // screens on their own customers, none of CRM · Manage's pages.
  const mode = hodMode ?? (full || (desk && !!deskApp) ? "panel" : "crm");
  // View as's cross-team viewers (2026-11-12 — the owner: "不能view as" Josiah and Wei Jie, Marketing's managers given
  // CRM · View): never in data.people; opened on their own Team side, read-only, with their own cells.
  const viewers = full ? shownData.viewers ?? [] : [];
  const viewerOf = (id: string | null | undefined) => (id ? viewers.find(v => v.id === id) : undefined);
  const viewerPerson = (id: string): CrmPerson | undefined => {
    const v = viewerOf(id);
    return v ? { id: v.id, name: v.name, role: "boss", uplineId: null, fullTime: false, title: v.title, login: true } : undefined;
  };
  const viewerList = viewers.map(v => viewerPerson(v.id)!);
  const nameOf = (id: string | null | undefined) => personOf(id, shownData.people)?.name ?? "—";
  const openCrmOf = (staffId: string, customerId?: string) => {
    if (viewerOf(staffId)) { setViewing(staffId); setTeamAs(staffId); setPanelUi(u => ({ ...u, tab: "overview", lead: null })); return; }
    setTeamAs(null);
    if (staffId === me.id && sells) { setViewing(null); setHodMode("crm"); } else setViewing(staffId);
    setUi(u => ({ ...initialSalesUi(), toast: u.toast, chat: customerId ?? null }));
  };
  // Who has a Team side: the Director, and anyone with somebody below them (rev 1011).
  // Whose CRM may be on screen: one's own, or someone below (View my team) — anyone, for the Principal and the Director.
  // …of the view: somebody without its brand is in no list of it (2026-11-23).
  const below = (full ? shownData.people.filter(p => p.id !== me.id && ["hod", "stl", "tl", "ta", "rs"].includes(p.role)).map(p => p.id) : downlineOf(me.id, shownData.people))
    .filter(id => personInView(shownData, id));
  const switchList = byTeam(below.map(id => personOf(id, shownData.people)!).filter(Boolean), shownData.people);
  const hasTeamSide = (p: { id: string; role: string }) => p.role === "hod" || shownData.people.some(q => q.uplineId === p.id);
  const viewed = viewing ? personOf(viewing, shownData.people) ?? viewerPerson(viewing) : undefined;
  const panelFor = viewed && teamAs === viewed.id ? viewed : !viewing && (full || leads || (desk && !!deskApp)) && (!sells || mode === "panel") ? me : undefined;
  if (panelFor) {
    // Their own view: the Director (or whoever holds View at All) every team; a leader their own line.
    const vw = panelFor.id === me.id ? undefined : viewerOf(panelFor.id);
    const wide = panelFor.id === me.id ? full : vw ? vw.can.viewAll : panelFor.role === "hod";
    const mine = new Set([panelFor.id, ...downlineOf(panelFor.id, shownData.people)]);
    // Viewing a leader's Team: only what THEIR session would read — their line's customers and visits — and their own
    // cells, as the database gives them when they sign in (user 2026-10-11: View as showed the whole company).
    // A cross-team viewer: what their own cells give — everybody's at View · All, else nobody's (no line, nothing given
    // to them); never the signed-in account's Edit or Manage.
    const pdata: CrmData = vw ? { ...shownData, viewerId: vw.id, can: vw.can, ...(vw.can.viewAll ? {} : { customers: [], visits: [], orders: [] }) }
      : panelFor.id === me.id || wide ? shownData : (() => {
      const shared = new Set(shownData.shares.filter(s => mine.has(s.staffId)).map(s => s.customerId));
      const customers = shownData.customers.filter(c => (c.assignedTo && mine.has(c.assignedTo)) || (c.teamId && mine.has(c.teamId)) || shared.has(c.id));
      const ids = new Set(customers.map(c => c.id));
      return { ...shownData, viewerId: panelFor.id, can: canFromRole(panelFor.role), customers, visits: shownData.visits.filter(v => ids.has(v.customerId)),
        orders: ordersOf(shownData.orders, mine) };
    })();
    // The teams as the view has them (2026-11-23): each with its people of the view's brand — Dream Crafter's view, Team
    // Stanley is LIM YAU WEI — and none drawn with nobody of it (the dealer gives none of its leads there).
    const teams = teamsInView(pdata, wide ? teamsOf(pdata) : teamsOf(pdata).filter(t => mine.has(t.id) || t.people.some(p => p.id === panelFor.id)));
    const pctx: PanelCtx = {
      data: pdata, closed, me: panelFor, now, live, ui: panelUi, set: setPanelUi, patch: p => setPanelUi(u => ({ ...u, ...p })), act: panelAct, nameOf, teams,
      directors: wide ? shownData.people.filter(p => p.role === "hod" && personInView(shownData, p.id)).sort((a, b) => a.name.localeCompare(b.name)) : [],
      teamOfStaff: id => { const tl = id ? teams.find(t => t.id === id || t.people.some(p => p.id === id)) : undefined; return tl; },
      openCrmOf, viewingAs: panelFor.id !== me.id, viewers: panelFor.id === me.id ? viewerList : [], wideView: panelFor.id !== me.id && wide,
      // Mine: one's own CRM — or, viewing somebody, back to theirs — on `tab` (the phone's button: Mine's Inbox), else the
      // same page (the desktop).
      toMyCrm: panelFor.id !== me.id ? (tab?: SalesTab, sub?: "notif" | "auto" | "quick") => { setTeamAs(null); setUi(u => ({ ...u, tab: tab ?? MINE_TAB[panelUi.tab], chat: null, profSub: sub ?? null, qrDraft: null })); }
        : sells ? (tab?: SalesTab, sub?: "notif" | "auto" | "quick") => { openCrmOf(me.id); setUi(u => ({ ...u, tab: tab ?? MINE_TAB[panelUi.tab], profSub: sub ?? null, qrDraft: null })); } : undefined,
      // Team › Contacts' + (the owner, 2026-12-08: "手机版也要有可以加contact"): a customer added by hand is one's own, so it
      // opens Mine's Contacts with its Add customer sheet — one flow (Name · Phone · Source · Won, then Customer info).
      addContact: panelFor.id === me.id && shownData.can.editOwn ? () => {
        openCrmOf(me.id); setPanelUi(u => ({ ...u, pcOpen: false, pcQ: "" }));
        setUi(u => ({ ...u, tab: "contacts", chat: null, profSub: null, qrDraft: null, cSwipe: null, rename: null, cAdd: emptyAdd() }));
      } : undefined,
      exitApp: onExit, openQuoteSettings: onQuoteSettings, slotCounts, recents,
      // IR ⇄ DC in the Inbox's bell's place — on one's own Team side, never while viewing somebody's.
      viewSwap: panelFor.id === me.id ? viewSwap : null,
      // A chat's ⋮ Assign to, by what the SIGNED-IN account may do (2026-10-23, Mine's rule): CRM · Manage gives anyone,
      // whoever's Team is on screen; a TL / STL / TA on their own Team side, their own people; else none.
      assign: vw ? undefined : shownData.can.manage ? "any" : panelFor.id === me.id && ["tl", "stl", "ta"].includes(me.role) ? "team" : undefined,
    };
    // On a computer, whoever holds View at All (the Principal and the Director — user 2026-10-12) gets the desktop
    // Control panel: CRM Desktop rev 1, built to its prototype (2026-10-13), on the same data and writes. A leader too
    // (the owner, 2026-10-26: "team leader 的desktop 版本，畫面跟principal, Revenue director一樣，只是權限上有差別"): the same
    // screens on their own line — the database gives them only that — and none of CRM · Manage's pages (MANAGE_TABS).
    // View as a team member on a computer (the owner, 2026-10-29: "view as 是要看他们的 desktop 版"): somebody who leads opens on
    // THEIR desktop — their line's customers and their own cells, as they see it — with a strip to leave; a salesperson, whose
    // CRM on a computer is the phone's screens, opens on those (below), with the phone's Switch · Exit banner.
    if (desk && deskApp) {
      const own = panelFor.id === me.id;
      return (
        <DeskScreens key={panelFor.id} data={pdata} closed={closed} me={panelFor} now={now} live={live} act={panelAct} setData={setDataSafe} teams={teams} directors={pctx.directors}
          nameOf={nameOf} app={deskApp} exit={onExit} toMine={own && (full || leads) ? pctx.toMyCrm : undefined} problem={problem} actToast={panelUi.toast}
          viewAs={own ? { people: [...switchList, ...viewerList].map(p => ({ id: p.id, name: p.name, title: jobTitle(p) })),
            open: id => { const p = personOf(id, shownData.people) ?? viewerPerson(id); setViewing(id); setTeamAs(p ? id : null); setUi(u => ({ ...initialSalesUi(), toast: u.toast })); } } : undefined}
          viewing={own ? undefined : { id: panelFor.id, name: panelFor.name, exit: () => { setTeamAs(null); setViewing(null); },
            people: [...switchList, ...viewerList].map(p => ({ id: p.id, name: p.name, title: jobTitle(p) })),
            switchTo: id => { setViewing(id); setTeamAs(id); setUi(u => ({ ...initialSalesUi(), toast: u.toast })); } }} />
      );
    }
    // Viewing somebody's Team: the same "Viewing X's CRM · Switch · Exit" banner their own CRM has (user 2026-10-11).
    // Switch stays on the Team side when the next person has one; Exit is back to one's own panel.
    const banner = panelFor.id !== me.id ? shellVM({
      ui, set: setUi, owner: panelFor, viewingOther: true, data: shownData,
      embedded: {
        rdMode: false, switchList: [...switchList, ...viewerList],
        onSwitch: (id: string) => { const p = personOf(id, shownData.people); setViewing(id); setTeamAs(viewerOf(id) || (p && hasTeamSide(p)) ? id : null); },
        exitAs: () => { setTeamAs(null); setViewing(null); },
      },
    } as unknown as SalesCtx) : null;
    onScreenChat.current = panelUi.lead;
    panelShown.current = true;
    return shell(<>
      {problem && <p className={H.problem}>{problem}</p>}
      {banner && <SalesShellBanners v={banner} />}
      <PanelScreens ctx={pctx} />
    </>, H.panel, { act: panelAct, staffId: panelFor.id, readOnly: panelFor.id !== me.id, chat: !!panelUi.lead, form: !!(panelUi.pForm || panelUi.pBook) });
  }

  const owner = (viewing && below.includes(viewing) ? personOf(viewing, shownData.people) : undefined) ?? me;
  const hidden = (id: string) => !!(shownData.prefs[id]?.hidden);
  const shared = new Set(shownData.shares.filter(s => s.staffId === owner.id).map(s => s.customerId));
  const mine = shownData.customers.filter(c => (c.assignedTo === owner.id || shared.has(c.id)) && (owner.id !== me.id || !hidden(c.id)))
    .sort((a, b) => lastAt(b) - lastAt(a));
  const patch = (p: Partial<SalesUi>) => setUi(u => ({ ...u, ...p }));
  const ctx: SalesCtx = {
    data: shownData, closed, me, owner, viewingOther: owner.id !== me.id, now, live, ui, set: setUi, patch, act, refs, slotCounts, mine, recents,
    nameOf,
    embedded: {
      // The Director's own CRM carries Control panel | My CRM.
      rdMode: full && sells,
      toPanel: () => { setHodMode("panel"); setViewing(null); },
      // Team | Mine (rev 1010 §7.3): the Director to the Control panel.
      // Viewing somebody who leads: their Team, as they see it (user 2026-10-11).
      // On Team's Inbox, where Team keeps its three round buttons since 2026-10-16 (the owner: "換到 Inbox 那頁") — Inbox ⇄
      // Inbox; until then first page ⇄ first page, Team's Insight (2026-10-14).
      toTeam: owner.id !== me.id ? (hasTeamSide(owner) ? () => { setTeamAs(owner.id); setPanelUi({ ...initialPanelUi(), tab: "inbox" }); } : undefined)
        : (full && sells) || leads ? () => { setHodMode("panel"); setViewing(null); setPanelUi(u => ({ ...u, tab: "inbox", lead: null })); } : undefined,
      switchList,
      // IR ⇄ DC in the Inbox's bell's place — on one's own CRM, never while viewing somebody's.
      viewSwap: owner.id === me.id ? viewSwap : null,
      // Assign to somebody: assignment is CRM · Manage's.
      assignTo: shownData.can.manage ? (customerId, staffId) => panelAct.sendTo(customerId, staffId) : undefined,
      onSwitch: id => { setViewing(id); setUi(u => ({ ...u, tab: "inbox", chat: null, filter: null, profSub: null })); },
      // Leaving someone's CRM goes back where it was opened: the Control panel, or one's own Profile.
      exitAs: () => { setViewing(null); setUi(u => ({ ...u, tab: full ? "inbox" : "profile", chat: null, filter: null })); },
    },
  };
  onScreenChat.current = ui.chat;
  return shell(<>
    {problem && <p className={H.problem}>{problem}</p>}
    <SalesScreens ctx={ctx} onExit={onExit} />
  </>, "", { act, staffId: owner.id, readOnly: owner.id !== me.id, chat: !!ui.chat, form: !!(ui.cAdd || ui.cform || ui.book) });
}
