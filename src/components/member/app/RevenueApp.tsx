"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode, type RefObject } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { MemberCatalogue, MemberCatalogueModel, MemberData, MemberMembership, MemberOrgMap, MemberProduct, MemberReadContext, QuoteInput } from "@/lib/member/types";
import type { ProductListAccess } from "@/lib/member/product-access";
import type { ChangeViewRow } from "@/lib/marketing/change-view";
import { crmOnlyClosed, NOTHING_CLOSED, requestPageOf, type AppClosed } from "@/lib/member/app-pages";
import { allowedRoute, landing, requestPage, sends, shows } from "./app-access";
import { setViewAs } from "@/components/layout/view-as-actions";
import PushAsk from "@/components/pwa/PushAsk";
import { useStatusBar } from "@/components/pwa/status-bar";
import { useIrLook } from "./look";
import { reportPushTrouble } from "@/lib/push/actions";
import { savePushFromBrowser } from "@/components/pwa/portal-push";
import type { MemberOrderBook } from "@/lib/member/order-book";
import { arenaRankings, marginBrandCodes, ownSchemeBrandCodes, ownSchemeKpiQty, type MemberArenaSnapshot } from "@/lib/member/arena";
import { championshipMonth, championshipStandings } from "@/lib/member/championship";
import base from "./base.module.css";
import s from "./shell.module.css";
import { firstName, greeting, initials, klToday, longDayLabel, monthName, quarterLabel } from "./format";
import { greetingName } from "@/lib/person-name";
import { PRODUCTS_PATH, appHref, productsHref, showsFigures, useRoute, visitPath, type Board, type InsightView, type Route, type Screen } from "./route";
import { usePageScroll, usePageScrollStore } from "./shell/page-scroll";
import { useVisits } from "./shell/useVisits";
import { departmentSource } from "./department-source";
import { productListSub } from "@/lib/member/product-view";
import { ProductShellContext, type ProductShell } from "./product-shell";
import { addMonths, isLiveMonth, monthPeriod, periodOf, periodOptions, workingMonth, type MonthState, type PeriodKind } from "./insight/period";
import { useInsightData } from "./insight/useInsightData";
import { usePersonData } from "./insight/usePersonData";
import PersonPage from "./insight/PersonPage";
import { billsView, brandPage, insightMain, kpiView, orderSheet, type InsightInput } from "./insight/insight-model";
import InsightMain, { type InsightTab } from "./insight/InsightMain";
import BillsPage, { type BillsStatus } from "./insight/BillsPage";
import KpiPage from "./insight/KpiPage";
import BrandPage from "./insight/BrandPage";
import { DateSheet, OrderSheet, TiersSheet } from "./insight/InsightSheets";
import ContsInsight, { ContsOrders } from "./insight/conts/ContsInsight";
import ContsOrderSheet from "./insight/conts/ContsOrderSheet";
import LinkChatSheet from "./insight/conts/LinkChatSheet";
import { contsFigures, contsMain, contsSheet, contsTeam } from "./insight/conts/conts-model";
import type { ContsBook, ContsChat, ContsCustomer, ContsOrder } from "@/lib/member/conts-book";
import type { OrderActions } from "./insight/OrderMenu";
import ShareOrderSheet from "./insight/share/ShareOrderSheet";
import ShareRequestSheet from "./insight/share/ShareRequestSheet";
import { useShareRequests } from "./insight/share/useShareRequests";
import type { ShareRequest } from "@/lib/member/share-requests";
import type { NotMineRequest } from "@/lib/member/not-mine-requests";
import NotMineSheet from "./insight/notmine/NotMineSheet";
import CommRatioSheet from "./insight/ratio/CommRatioSheet";
import type { CommRatioSaved } from "@/lib/member/comm-ratio";
import NotMineRequestSheet from "./insight/notmine/NotMineRequestSheet";
import { useNotMineRequests } from "./insight/notmine/useNotMineRequests";
import { notMineStatus } from "@/lib/member/not-mine-requests";
import { shareStatus, type ShareSendInput } from "@/lib/member/share-requests";
import ArenaHub from "./arena/ArenaHub";
import ArenaBoard from "./arena/ArenaBoard";
import ArenaRecord from "./arena/ArenaRecord";
import { ChampSheet, FairsSheet, boardThemeClass } from "./arena/ArenaSheets";
import { arenaKey, boardModel, hubModel, recordModel, tracked, type ArenaSub } from "./arena/arena-model";
import { useArenaData } from "./arena/useArenaData";
import { useMonthArena } from "./arena/useMonthArena";
import { ask, createLiveSource, demoSource, settleRead, type RevenueSource, type TrackRead } from "./source";
import type { MemberWaitingForm } from "@/lib/member/server";
import { useKeyedRead } from "./useKeyedRead";
import { useWanted } from "./useWanted";
import { BottomNav, DeskAside, DeskHeader, MobileHeader, ViewingAsBar, type Me, type ModuleId } from "./shell/Chrome";
import { ViewSwitchCurtain } from "./shell/ViewSwitchCurtain";
import { useCrmUnread } from "./shell/useCrmUnread";
import { useLiveBell } from "./shell/useLiveBell";
import PullRefresh from "./shell/PullRefresh";
import { RETURN_REFRESH_MS, isStaleAppError, reloader } from "./shell/pull-refresh";
import StatusBar from "./shell/StatusBar";
import Today from "./today/Today";
import { hideIncome, todayModel, type TodayTodo } from "./today/today-model";
import SubDeptSheet, { subDeptAbbr, type SubDeptOption } from "./overlays/SubDeptSheet";
import BrandPicker, { type BrandOption } from "./overlays/BrandPicker";
import Notifications from "./notifications/Notifications";
import { notifGroups, notifications, notifSummary, type NotifItem, type NotifTab, type SettledResults } from "./notifications/notify-model";
import type { AppFixture } from "./fixtures/proto";
import { useQuote } from "./quote/useQuote";
import { catalogFromProducts, itemsText, type QCatalog } from "./quote/quote-model";
import { customerQuote } from "./quote/calc-model";
import { tableCalc } from "./quote/table-calc";
import QuoteProducts from "./quote/QuoteProducts";
import QuoteCalc, { CalcDock, DeskCalc, ProductsDock, type CalcProps } from "./quote/QuoteCalc";
import ProductSheet from "./quote/ProductSheet";
import { AllModelsSheet, CartSheet, CustomerQuoteSheet, type CustomerQuote } from "./quote/QuoteSheets";
import qs from "./quote/quote.module.css";
import ProfileMain, { ProfileMini } from "./profile/ProfileMain";
import ViewAsPage from "./profile/ViewAsPage";
import { CommissionSheet, IncomeOrdersPage, IncomePage, PickSomebody } from "./profile/IncomePages";
import { incomeOrdersVM, incomeVM } from "./profile/income-model";
import { honourWindow, honoursVM } from "./profile/honours-model";
import type { MemberHonours } from "@/lib/member/server";
import { snapshotIncome, type DepartmentIncome, type IncomeMonth, type MemberIncome } from "@/lib/member/income";
import HonoursPage, { HonourSheet } from "./profile/HonoursPage";
import BrandWeeksPage from "./profile/BrandWeeksPage";
import SchemeSheet from "./profile/SchemeSheet";
import PasswordSheet from "./profile/PasswordSheet";
import EmailSheet from "./profile/EmailSheet";
import type { RequestEmailActions } from "@/components/account/use-request-email";
import type { ChangePassword } from "@/components/account/use-change-password";
import { schemeVM } from "./profile/scheme-model";
import { brandWeeksVM } from "./profile/brand-weeks-model";
import TeamPage, { PersonSheet } from "./profile/TeamPage";
import RequestsPage, { RequestSheet, type RequestFilter } from "./profile/RequestsPage";
import TrackPage, { RequestInfoSheet, type TrackSegment } from "./profile/TrackPage";
import RoomsPage, { RoomBookSheet, RoomViewSheet } from "./profile/RoomsPage";
import { useMemberRooms } from "./profile/useMemberRooms";
import DocsPage from "./profile/DocsPage";
import TestsPage from "./profile/TestsPage";
import LibraryPage from "./profile/LibraryPage";
import { liveTrainingApi } from "./profile/training-live";
import { fixtureTrainingApi } from "@/lib/rev-training/fixture";
import { NO_RIGHTS, type TrainingRights } from "@/lib/rev-training/api";
import { libraryUnseen } from "@/lib/rev-training/model";
import { useMemberDocs } from "./profile/useMemberDocs";
import ItPage, { type ItFilter } from "./profile/ItPage";
import ItRequestForm from "./profile/ItRequestForm";
import ItRequestSheet from "./profile/ItRequestSheet";
import { useItRequests } from "./profile/useItRequests";
import { editChanges, editProblem, revisionForm } from "@/lib/member/request-edit";
import type { WaitingQueue } from "@/lib/member/waiting-queue";
import RequestForm, { type FormOptions, type SubmitOutcome } from "./profile/RequestForm";
import MemosPage, { MemoSheet, type MemoTab } from "./profile/MemosPage";
import { claimClosedMonth, claimWeeks, memoVM, profileMainVM, replaceable, requestCode, requestDetailVM, requestKindOf, requestRowsVM, teamVM, trackVM, vaGroupsVM, waitingChoices, type RequestEvent } from "./profile/profile-model";
import { foodOpenTo, transportPartsFor, type ClaimRates } from "@/lib/member/claim-rules";
import type { HonourKind, MemoVM, RequestKindVM, WorkKey } from "./profile/profile-vm";
import { protoVaGroups } from "./fixtures/proto-profile";
import CrmApp, { type CrmOpen } from "../crm/CrmApp";
import { IrSimple } from "../crm/shared/ir-simple";
import { DeskLoading } from "../crm/desk/DeskLoading";
import { crmBrandsOfView, crmViewSwitch } from "@/lib/member/crm-view";
import type { CrmViewSwap } from "../crm/shared/view-swap";
import type { SourceBrand } from "@/lib/member/crm-source";
import { IrQuoteScreen, IrQuoteSettingsScreen, type IrQuoteNav } from "./irq/IrQuoteScreens";
import { useBackStep } from "./useBackStep";
import { openIrqPreview } from "./irq/open-preview";
import { crmOpenTarget, type Notices } from "@/lib/push/notices";
import { readNotices } from "@/lib/push/actions";

export type Device = "live" | "ios" | "android" | "desktop";

export interface RevenueAppProps {
  initialData: MemberData;
  /** The page's query string, so the first render matches the server's — read from the URL when absent. */
  initialSearch?: string;
  /**
   * The page the server rendered inside the app: the Product List on
   * `/member/products` (2026-10-08). The app's own screens ignore it.
   */
  children?: ReactNode;
  /** Shows the Product List in the sidebar — only for an account holding `product_list`. */
  productList?: ProductListAccess | null;
  /**
   * The CRM — Today's chat button, the desktop sidebar's CRM row: the account holds CRM · View (2026-10-10). Previews
   * keep it.
   */
  crm?: boolean;
  /**
   * The pages and sends their ticks close (2026-10-11, lib/member/app-pages.ts): a closed page is
   * neither shown nor reachable, a closed send leaves its page sending nothing. Previews close none.
   */
  closed?: AppClosed;
  /** What the database told them (2026-10-11, mig 20261011180000) — the bell's UPDATES. None for the Principal. */
  notices?: Notices;
  /** The member's own share and Not my order requests, brought by the page (2027-01-02, lib/member/opening.ts); absent, the app reads them. */
  shareRequests?: ShareRequest[];
  notMineRequests?: NotMineRequest[];
  /**
   * Profile › Change password (2026-10-12): the portal's own action (lib/account/actions.ts), handed in by the layout
   * only for a login that is a person's own, never a shared account (lib/account/personal-login.ts). Absent on the
   * previews.
   */
  changePassword?: ChangePassword;
  /**
   * Profile › Request to change email (2026-10-16): the portal's own actions (lib/account/actions.ts), handed in by the
   * layout on Change password's terms — a login of their own only. Absent on the previews.
   */
  requestEmail?: RequestEmailActions;
  /**
   * The Principal's own memos (2026-10-12 — the user: a memo reaches its person in every view and is acknowledged
   * once): their People record's, handed in by the layout for a Principal whose login a record names. While they view
   * nobody, Profile › Memos and the bell are these; acknowledging one is the login's receipt, as in the portal.
   */
  own?: { memos: MemberData["memos"] };
  /**
   * IT requests (2026-10-20): the ACCOUNT holds IT requests · View — everybody's requests, the sidebar's row under
   * `group` (PRINCIPAL, else MANAGEMENT); `edit` = notes and statuses. Absent: IT support is one's own only.
   */
  itDesk?: { group: string; edit: boolean } | null;
  /**
   * Free test & Library (2026-11-16): the ACCOUNT's Free test & Library cells — View opens Manage (every test, its
   * scores), Create / Edit write them. Absent: taking the tests and reading the Library only (IR's team).
   */
  training?: TrainingRights | null;
  /**
   * A bill's commission ratio (2026-11-27): the ACCOUNT holds Commission ratio · Edit — a bill's ⋯ › Adjust commission on
   * a bill that is not theirs (a team member's, the whole sub-department's). Absent: no such item.
   */
  commRatio?: boolean;
  /** Change view (2026-11-11, lib/marketing/change-view.ts): a Marketing login the CRM was opened to — the CRM's
   *  desktop module menu lists Marketing and the CRM, and goes back to Marketing. */
  crossViews?: readonly ChangeViewRow[];
  /** A preview draws the prototype's device around the app. */
  device?: Device;
  /** Fixtures: a fixed "today" and the source the preview reads. */
  today?: string;
  source?: RevenueSource;
  /** Design preview only: the prototype's screens as data, laid over the real ones. */
  fixture?: AppFixture;
}

type Sheet = "sd" | "brand" | null;

const SETTLED = new Set(["applied", "locked"]);
/** Longest the first reads wait for the phone's kept answers to load. */
const MEMORY_WAIT_MS = 300;
/** After the open's reads, how long before the Quote's catalogue is read in the background (a phone that kept none). */
const CATALOGUE_WARM_MS = 1500;

/** The catalogue is read in the background by the live app only, and only when the phone kept none to show. */
function catalogueNeedsWarm(source: RevenueSource, live: boolean, demo: boolean, fixture: boolean): boolean {
  return live && !demo && !fixture && !!source.catalogue && source.peek?.(ask.catalogue()) === undefined;
}
const NO_PRODUCTS: MemberProduct[] = [];
const NO_MODELS: MemberCatalogueModel[] = [];
const BRAND_NAMES: Record<string, string> = { AKEMI: "Akemi", ERGOTEX: "Ergotex", DUNLOP: "Dunlopillo", ZANOTTI: "Zanotti" };
const BRAND_ORDER = ["AKEMI", "ERGOTEX", "DUNLOP", "ZANOTTI"];

export { requestCode };

/**
 * A Principal's Arena marks nobody as `self` (the RPC is read-only for them):
 * mark the person being viewed, so every board finds "you" the same way.
 */
function viewedAs(snapshot: MemberArenaSnapshot, staffId: string | undefined): MemberArenaSnapshot {
  if (snapshot.selfId || !staffId) return snapshot;
  return { ...snapshot, selfId: staffId, people: snapshot.people.map(p => ({ ...p, self: p.id === staffId })) };
}

function useStoredBool(key: string, initial: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try { setValue(localStorage.getItem(key) === "true"); } catch { /* private mode: keep the default */ }
  }, [key]);
  const set = useCallback((next: boolean) => {
    setValue(next);
    try { localStorage.setItem(key, String(next)); } catch { /* private mode */ }
  }, [key]);
  return [value, set];
}

/**
 * Width of the app itself, so a 414px preview lays out as a phone in any window — and whether it has been measured: the
 * server, and the page until its scripts run, cannot know it and draw a phone. It is measured before the first paint after
 * hydration (a layout effect), so only the server's drawing goes unmeasured (the CRM's wrapper, below, and shell.module.css).
 */
function useDesk(ref: RefObject<HTMLDivElement | null>): [desk: boolean, measured: boolean] {
  const [desk, setDesk] = useState(false);
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setDesk(el.getBoundingClientRect().width >= 1024);
    setMeasured(true);
    const observer = new ResizeObserver(entries => setDesk((entries[0]?.contentRect.width ?? 0) >= 1024));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return [desk, measured];
}

const NO_NOTICES: Notices = { unread: 0, items: [] };

/** The CRM's way back to the app — its house, a button the CRM draws itself (crm/sales/SalesInbox, crm/panel). */
const CRM_HOUSE = '[aria-label="Back to Revenue app"], [title="Back to Revenue app"]';

const NO_CROSS_VIEWS: readonly ChangeViewRow[] = [];

export default function RevenueApp({ initialData, initialSearch, children, productList = null, crm = true, closed: closedBase = NOTHING_CLOSED, notices = NO_NOTICES, shareRequests, notMineRequests, changePassword, requestEmail, own, itDesk = null, training = null, commRatio = false, crossViews = NO_CROSS_VIEWS, device = "live", today: fixedToday, source: sourceProp, fixture }: RevenueAppProps) {
  // The live app keeps its answers on the phone, per account (2026-10-08, read-memory.ts): the next open shows them
  // at once and reads everything again behind them.
  const account = initialData.demo ? "" : initialData.profile.userId;
  const source = useMemo(() => sourceProp ?? (initialData.demo ? demoSource : createLiveSource(account)), [sourceProp, initialData.demo, account]);
  // Nothing is asked for until the phone's answers are loaded (a few ms): asked before, the first screen would wait
  // for the server after all. Never longer than MEMORY_WAIT_MS — a slow or broken store only costs that.
  const [memoryReady, setMemoryReady] = useState(() => !source.ready);
  useEffect(() => {
    if (!source.ready) { setMemoryReady(true); return; }
    let live = true;
    const timer = window.setTimeout(() => { if (live) setMemoryReady(true); }, MEMORY_WAIT_MS);
    void source.ready.then(() => { if (live) setMemoryReady(true); });
    return () => { live = false; window.clearTimeout(timer); };
  }, [source]);
  const [data, setData] = useState(initialData);
  // The server renders the app again only when the Product List refreshes after a save: what it sends
  // then is newer than what the app holds (the Quote's catalogue among it), so it is taken.
  useEffect(() => { setData(initialData); }, [initialData]);
  const searchNow = useSearchParams()?.toString() ?? "";
  const startSearch = initialSearch ?? (searchNow ? `?${searchNow}` : "");
  const [baseRoute, go] = useRoute(startSearch);
  // A sub-department one holds in the CRM alone — no seat there, not directed (2026-11-23 — the owner, of HECTOR, LIM YAU WEI and
  // KRIS, who answer Dream Crafter's customers: "give them" its view): its view is the CRM's alone. Every page that reads the
  // sub-department's sales and pay is closed in it (the database refuses them — no seat) and the app opens on Profile.
  const crmOnly = !!(data.memberships.find(m => m.id === baseRoute.department) ?? data.memberships[0])?.crm;
  const closed = useMemo(() => (crmOnly ? crmOnlyClosed(closedBase) : closedBase), [crmOnly, closedBase]);
  // The Product List is a page of its own (`/member/products`), drawn inside the app.
  const pathname = usePathname();
  const router = useRouter();
  const onProducts = pathname === PRODUCTS_PATH;
  // A page their ticks close is never drawn: the app opens where it opens instead (2026-10-11), and the
  // address follows below.
  const route = useMemo<Route>(() => (onProducts ? { ...baseRoute, screen: "products", staff: "" } : allowedRoute(baseRoute, closed)),
    [onProducts, baseRoute, closed]);
  const home = landing(closed);
  const hiddenScreens = useMemo<Screen[]>(() => (["today", "insight", "quote", "arena"] as const).filter(page => !shows(closed, page)), [closed]);
  // Free test and Library are IR's (the owner, 2026-11-16: "只给IR") — and their writers'; the database asks the same.
  const trainingRights: TrainingRights = training ?? (fixture || initialData.demo ? { view: true, create: true, edit: true } : NO_RIGHTS);
  const trainingOpen = trainingRights.view || data.memberships.some(m => m.code.toUpperCase() === "IR");
  const closedRows = useMemo<WorkKey[]>(() => [
    ...(["income", "honours", "requests", "track", "team", "rooms", "docs", "tests", "library"] as const).filter(page => !shows(closed, page)),
    ...(trainingOpen ? [] : (["tests", "library"] as const)),
  ], [closed, trainingOpen]);
  // My income closed (the user, 2026-10-11: "go with your recommendations for hidden amount"): Today's income card
  // keeps its place with the amount hidden, as the eye hides it — and no eye, nor Profile's Settings, can show it.
  const incomeShut = !shows(closed, "income");
  const requestKinds = useMemo(() => (["claim", "replacement", "waiting"] as const).filter(kind => sends(closed, requestPageOf(kind))), [closed]);
  const quoteSends = sends(closed, "quote");
  useEffect(() => {
    if (!onProducts && route !== baseRoute) go({ screen: route.screen, pf: null, ins: "main", arena: "hub" }, true);
  }, [onProducts, route, baseRoute, go]);
  const [sheet, setSheet] = useState<Sheet>(null);
  // Open from the first drawing when a tapped notice asked for it (`?bell=1`, below).
  const [nfOpen, setNfOpen] = useState(() => new URLSearchParams(startSearch).get("bell") === "1");
  const [nfTab, setNfTab] = useState<NotifTab>("all");
  const pageScroll = usePageScrollStore();
  const [hidden, setHidden] = useStoredBool("member-hide-amounts", false);
  const [android, setAndroid] = useState(device === "android");
  const appRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  // The screen itself: it steps back under the CRM's curtain, and the CRM rises in it (shell/ViewSwitchCurtain).
  const screenRef = useRef<HTMLDivElement>(null);
  const [desk, deskMeasured] = useDesk(appRef);
  const live = device === "live";
  const today = fixedToday ?? klToday();
  const period = today.slice(0, 7);
  // The app's use reaches People's Last seen and Activity as the portal's does (2026-10-22, shell/useVisits.ts) — the
  // live app only, never the preview's demo or fixtures.
  useVisits(visitPath(route), live && !initialData.demo && !fixture);

  // ── Profile: its pages' choices and the sheet each opens ──
  const [vaOpen, setVaOpen] = useState(false);
  const [vaQuery, setVaQuery] = useState("");
  const [coTab, setCoTab] = useState<"mine" | "override">("mine");
  const [coPick, setCoPick] = useState<string | null>(null);
  const [honKind, setHonKind] = useState<HonourKind>("monthly");
  const [honPlace, setHonPlace] = useState<number | null>(null);
  const [personPick, setPersonPick] = useState<string | null>(null);
  const [schemeOpen, setSchemeOpen] = useState(false);
  // Profile › Change password's sheet (2026-10-12).
  const [pwOpen, setPwOpen] = useState(false);
  // …and Request to change email's (2026-10-16).
  const [emailOpen, setEmailOpen] = useState(false);
  const [reqFilter, setReqFilter] = useState<RequestFilter>("all");
  const [reqPick, setReqPick] = useState<string | null>(null);
  const [reqForm, setReqForm] = useState<RequestKindVM | null>(null);
  const [revising, setRevising] = useState<{ id: string; detail: Record<string, unknown> } | null>(null);
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [trackSeg, setTrackSeg] = useState<TrackSegment>("waiting");
  const [memoTab, setMemoTab] = useState<MemoTab>("all");
  // A tapped memo's notice (`?memo=<id>`, below) picks it in the first drawing.
  const [memoPick, setMemoPick] = useState<string | null>(() => new URLSearchParams(startSearch).get("memo"));
  const [memoBusy, setMemoBusy] = useState(false);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [memoRead, setMemoRead] = useState<ReadonlySet<string>>(() => new Set());
  const [memoAcked, setMemoAcked] = useState<ReadonlyMap<string, string>>(() => new Map());
  // The signature before Acknowledge (2026-10-20 — the user: "签完之后再来点那个 Acknowledge button"): the pad's picture
  // for the memo open, and each acknowledged memo's signature once given here or read back.
  const [memoSig, setMemoSig] = useState<string | null>(null);
  const [memoSigned, setMemoSigned] = useState<ReadonlyMap<string, string>>(() => new Map());
  const memoSigAsked = useRef<Set<string>>(new Set());
  const [pfDateOpen, setPfDateOpen] = useState(false);
  const [incPeriod, setIncPeriod] = useState<string | null>(null);
  // IT support (2026-10-20): its list's filter, the form, and the request open — a tapped notice's (`?it=<id>`) from the
  // app's first drawing, as a memo's.
  const [itFilter, setItFilter] = useState<ItFilter>("all");
  const [itFormOpen, setItFormOpen] = useState(false);
  const [itPick, setItPick] = useState<string | null>(() => new URLSearchParams(startSearch).get("it"));
  const closeProfileSheets = useCallback(() => {
    setCoPick(null); setHonPlace(null); setPersonPick(null); setReqPick(null); setReqForm(null); setMemoPick(null); setReqError(null); setMemoError(null); setPfDateOpen(false);
    setSchemeOpen(false); setPwOpen(false); setItFormOpen(false); setItPick(null);
  }, []);

  useEffect(() => {
    if (live && /Android/i.test(navigator.userAgent)) setAndroid(true);
  }, [live]);

  // ── pull to refresh (user 2026-10-06: 除非我拉下来 refresh，它才会直接变) ──
  // Nothing on screen changes on its own — the minute's refresh is gone. A pull moves `gen`: every read below runs
  // again and keeps what is on screen until its answer lands, and the dot spins until all of them have.
  const [gen, setGen] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // The open itself (2026-10-08): while its reads run over what the phone kept, the dot spins as for a pull.
  const [booting, setBooting] = useState(true);
  // Number 0 is the open itself: its reads are collected too, so the dot can spin over the phone's kept figures.
  const pulled = useRef<{ gen: number; reads: Promise<unknown>[] }>({ gen: 0, reads: [] });
  const track = useCallback<TrackRead>((forGen, read) => {
    if (pulled.current.gen === forGen) pulled.current.reads.push(read);
    return settleRead(read);
  }, []);
  const pullRefresh = useCallback(() => {
    const next = gen + 1;
    pulled.current = { gen: next, reads: [] };
    setRefreshFailed(false);
    setRefreshing(true);
    setGen(next);
  }, [gen]);
  useEffect(() => {
    if (!refreshFailed) return;
    const timer = window.setTimeout(() => setRefreshFailed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [refreshFailed]);

  const principal = data.principalView === true;
  // The Product List opened by a bare link is Fair's, as its page reads it (2026-12-26, lib/member/product-view.ts).
  const membership: MemberMembership | undefined = onProducts ? productListSub(data.memberships, route.department)
    : data.memberships.find(m => m.id === route.department) ?? data.memberships[0];
  const membershipId = membership?.id ?? "";
  // IR's Quote is the renovation package (2026-11-05, the IR Quote handoff — .claude/rules/revenue/revenue-app.md › IR QUOTE):
  // a membership whose code is IR opens Quote on it, never the brand list.
  const irQuote = membership?.code === "IR";
  // …and IR has a look of its own (2026-12-27, look.ts): colours only, Fair and DC as they were.
  const irLook = useIrLook(irQuote);
  const [irqSettings, setIrqSettings] = useState(false);
  // Where Quotation settings were opened from (v4 notes/18-B): "crm" = CRM › Profile › Quotation settings, whose Back
  // (and the phone's) returns to the CRM on Profile; null = the Quote screen or the sidebar, as before.
  const [irqFrom, setIrqFrom] = useState<"crm" | null>(null);
  // Quote settings' Preview opens the quote in another tab on the unpublished settings (`irqPreview`).
  const irqPreview = useMemo(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("irqPreview"), []);
  // Keyed on the ids, never the membership object: a refresh hands back a new `data`, and a new context would
  // start every read below over — View as went back to "Loading…" every minute until 2026-10-05.
  const context = useMemo<MemberReadContext | undefined>(() => (principal && route.staff && membershipId
    ? { staffId: route.staff, subDepartmentId: membershipId } : undefined), [principal, route.staff, membershipId]);
  const viewed = principal && route.staff ? membership?.people.find(p => p.id === route.staff) : undefined;
  // A Revenue Director's own app (2026-10-14): the sub-department they direct, everybody in it under them — and the
  // Principal's View as of one (2026-10-23), which reads exactly what their own app does.
  const director = principal ? !!viewed?.director : !!membership?.director;

  const me: Me = useMemo(() => {
    // The greeting's name is the first name (2026-10-17, the user: "只放 first name" — "full name = loo wen wei, wen wei
    // ( first name ) , loo ( last name )"): the one People keeps, else the full name's — "Hello, WEN WEI", never "Hello, LOO WEN".
    if (viewed) return { name: viewed.name, first: greetingName(viewed.name), ini: initials(viewed.name), title: viewed.title, rank: viewed.rank };
    if (principal) return { name: data.profile.name || "Principal", first: greetingName(data.profile.name || "Principal", data.profile.firstName), ini: initials(data.profile.name || "PR"), title: "Principal", rank: "All access" };
    return { name: data.profile.name, first: greetingName(data.profile.name, data.profile.firstName), ini: initials(data.profile.name), title: membership?.title ?? "", rank: membership?.rank ?? "" };
  }, [viewed, principal, data.profile.name, membership]);

  // ── the month being worked: last month while it is still being closed ──
  // A CRM-only view (above) reads none of the sub-department's sales: the database would refuse them.
  const readable = (!principal || !!context) && memoryReady && !crmOnly;
  const markViewed = useCallback((snap: MemberArenaSnapshot) => viewedAs(snap, context?.staffId), [context?.staffId]);
  const schemeId = membership?.schemeId ?? "";
  const prevMonth = addMonths(period, -1);
  // The Principal viewing nobody (2026-10-25 — a salesperson's note the user passed on: "要看销售额的话，就是把全部的加起来
  // … 要不然一直这样漏单的话，其实很容易让人以为是出 bug"): Today, Insight and the Arena read the WHOLE sub-department
  // (department-source.ts) — every bill, everybody on the boards, nobody the reader — where they read nothing before.
  const deptView = principal && !context;
  const deptSource = useMemo(() => (deptView && membershipId && !fixture && !initialData.demo ? departmentSource(source, membershipId) : null),
    [deptView, membershipId, fixture, initialData.demo, source]);
  const boardSource = deptSource ?? source;
  // What is not on the screen is not read (2027-01-02): on the CRM or a quote every return to the app read Today's figures again
  // behind them, and worked out the month's commission with them. Now each is read as a screen that shows it is opened, over what
  // the phone kept; `gen`: a pull, or a return, asks again for what is open then.
  const whose = `${gen}|${membershipId}|${context?.staffId ?? ""}`;
  const onToday = useWanted(route.screen === "today", whose);
  const figures = useWanted(showsFigures(route), whose);
  const boardReadable = (deptSource ? memoryReady : readable) && figures;

  // Last month's and this month's bills: which months are closed, which hold bills.
  const [recent, setRecent] = useState<MemberOrderBook | null>(null);
  const [recentFailed, setRecentFailed] = useState(false);
  const recentKey = `${membershipId}|${context?.staffId ?? ""}|${prevMonth}|${period}`;
  const recentShown = useRef("");
  useEffect(() => {
    if (!membershipId || !readable || !figures) return;
    let stale = false;
    // Somebody else's or another month's book goes — the phone's copy of this one, if it kept one, stands in;
    // a pull keeps this one up until the new one lands.
    const again = recentShown.current === recentKey;
    recentShown.current = recentKey;
    if (!again) { setRecent(source.peek?.<MemberOrderBook>(ask.orderBook(membershipId, prevMonth, period, context)) ?? null); setRecentFailed(false); }
    void track(gen, source.orderBook(membershipId, prevMonth, period, context)).then(r => {
      if (stale) return;
      if (r.ok) { setRecent(r.data); setRecentFailed(false); } else if (!again) setRecentFailed(true);
    });
    return () => { stale = true; };
  }, [membershipId, prevMonth, period, readable, figures, context, source, recentKey, gen, track]);
  const monthState = useMemo<MonthState>(() => ({ paysFrom: recent?.paysFrom ?? null, closed: recent?.closedMonths ?? [] }), [recent]);
  const working = useMemo(() => {
    if (fixture?.insight) return fixture.insight.month;
    if (recent) return workingMonth(period, monthState, [...new Set(recent.orders.map(o => o.recognitionMonth))]);
    return recentFailed || data.demo ? period : null;
  }, [fixture, recent, recentFailed, data.demo, period, monthState]);

  // ── Today: the CURRENT month, always (user 2026-10-06: "on live date, not showing last month") ──
  // The other pages open on last month while it is still being closed; Today never does. Its income
  // is Comm Cal's engine for this month, as on My income (live until HR closes them): the member's
  // own, a Principal's view of somebody's, or — viewing nobody — the whole sub-department's, never
  // last month's statement. The design preview keeps the statements its fixture carries.
  // Everything Today shows is asked for at once (2026-10-08) — the income, this month's Insight block,
  // KPI and Arena, and the two-month book — so it leaves as ONE request: Server Actions run one at a
  // time, and this month's figures used to wait for the book to say which month is being worked (a
  // second round trip, ~1 s on prod). Last month's figures are read only by the pages that show them.
  const viewStaff = context?.staffId ?? "";
  const todayKey = fixture || data.demo || !membershipId || crmOnly ? "" : `${membershipId}|${deptView ? "*" : viewStaff}|${period}`;
  // Ids, not the `context` object: a refresh rebuilds it, and this runs the engine. A pull reads it again and
  // keeps the figure on screen until the new one lands. On Today alone: the engine is the heaviest thing the app
  // asks for (some 45 requests a sub-department), and Server Actions run one at a time.
  const ownContext = useMemo(() => (viewStaff ? { staffId: viewStaff, subDepartmentId: membershipId } : undefined), [viewStaff, membershipId]);
  // My income opens on this month too: the same read, so the month's commission is worked out once for the two pages (2027-01-02).
  const incMonth = incPeriod ?? period;
  const onIncome = route.screen === "account" && (route.pf === "income" || route.pf === "incOrders");
  const todayDept = useKeyedRead<DepartmentIncome>(todayKey, !!todayKey && deptView && onToday && memoryReady, gen,
    () => source.departmentIncome(membershipId, period), track, () => source.peek?.<DepartmentIncome>(ask.departmentIncome(membershipId, period)));
  const todayOwn = useKeyedRead<MemberIncome>(todayKey, !!todayKey && !deptView && (onToday || (onIncome && incMonth === period)) && memoryReady, gen,
    () => source.income(membershipId, period, ownContext), track, () => source.peek?.<MemberIncome>(ask.income(membershipId, period, ownContext)));
  const todayIncome = useMemo<{ month?: IncomeMonth; dept?: DepartmentIncome; failed?: boolean } | null>(() => {
    if (!todayKey) return null;
    if (deptView) return todayDept.value ? { dept: todayDept.value } : todayDept.error ? { failed: true } : null;
    return todayOwn.value ? { month: todayOwn.value.month } : todayOwn.error ? { failed: true } : null;
  }, [todayKey, deptView, todayDept.value, todayDept.error, todayOwn.value, todayOwn.error]);
  // This month's Insight block, KPI and bills (cut from the two-month book), and its Arena — the boards,
  // this week's fair and the brand weeks still to save.
  const curPeriod = useMemo(() => monthPeriod(period, period), [period]);
  // The whole sub-department reads no two-month book (its every bill): a month's bills are read when Insight shows them.
  const now = useInsightData({ source: boardSource, membershipId, schemeId, context, readable: boardReadable, period: curPeriod,
    recent: deptSource ? null : recent, recentFrom: prevMonth, recentUntil: period, recentFailed: recentFailed || !!deptSource,
    withBook: !deptSource || route.screen === "insight", gen, track });
  const arenaCur = useMonthArena({ source: boardSource, membershipId, context, readable: boardReadable, month: period, mark: markViewed, gen, track });
  // IR and DC (2026-12-26 — the user: "只需要 track：1. Sales order 2. Sales amount 3. Payment status"): Today and Insight are
  // over The Conts ERP's sales orders — every month's at once, an order being paid for months — and no margin.
  const contsBrand = !fixture && !data.demo && source.contsBook ? crmBrandsOfView(membership?.code || membership?.name)?.[0] ?? null : null;
  const contsRead = useKeyedRead<ContsBook>(`conts|${membershipId}|${deptView ? "*" : viewStaff}`,
    !!contsBrand && boardReadable && !onProducts && (route.screen === "today" || route.screen === "insight"), gen,
    () => source.contsBook!(membershipId, ownContext, deptView), track, () => source.peek?.<ContsBook>(ask.contsBook(membershipId, ownContext, deptView)));
  // An order just linked shows its chat at once, until the read that follows lands.
  const [linkedNow, setLinkedNow] = useState<{ read: ContsBook | null; chats: Record<string, ContsChat | null> }>({ read: null, chats: {} });
  const contsBook = useMemo(() => {
    const read = contsRead.value;
    return read && linkedNow.read === read ? { ...read, orders: read.orders.map(o => (o.doc in linkedNow.chats ? { ...o, chat: linkedNow.chats[o.doc] } : o)) } : read;
  }, [contsRead.value, linkedNow]);
  // Last month while it is still being worked: its Arena is read by the pages that show it — the claim
  // form's weekends, the team map — and not on every open. (My brand weeks reads this month's: its history
  // carries the two months before too.)
  const workPages = route.screen === "account" && (route.pf === "requests" || route.pf === "team");
  const arenaWork = useMonthArena({ source, membershipId, context, readable, month: working && working !== period && workPages ? working : null,
    mark: markViewed, gen, track });
  const arenaToday = arenaCur.snapshot;
  // The month being worked, and this month while another is: what brand weeks, claims and the team read.
  const arena = working && working !== period ? arenaWork.snapshot : arenaCur.snapshot;
  const arenaNow = working && working !== period ? arenaCur.snapshot : null;
  // Last month once it is closed, for the claim form alone (2026-10-25 — the user: "关月后还能 claim"): its weekends stay
  // claimable, paid in the payroll still open.
  const arenaClosed = useMonthArena({ source, membershipId, context, readable,
    month: route.screen === "account" && route.pf === "requests" ? claimClosedMonth(period, working) : null, mark: markViewed, gen, track });

  const incomes = useMemo(() => data.incomes.filter(i => i.schemeId === schemeId).sort((a, b) => b.period.localeCompare(a.period)), [data.incomes, schemeId]);
  const income = useMemo(() => (!todayKey ? incomes[0]
    : todayIncome?.month ? snapshotIncome(todayIncome.month, schemeId)
    : todayIncome?.dept ? { period: todayIncome.dept.period, status: "computed", total: todayIncome.dept.commission }
    : undefined), [todayKey, incomes, todayIncome, schemeId]);
  const incomeStatus = !todayKey ? undefined : !todayIncome ? "loading" as const : todayIncome.failed ? "failed" as const : undefined;
  const todaySalary = todayIncome?.month ? todayIncome.month.basic : principal ? null : data.profile.salary;
  // The newest settled month, while it is news (the month just gone, or the one before it).
  const settled = useMemo(() => {
    const candidate = incomes.find(i => SETTLED.has(i.status));
    if (!candidate) return undefined;
    const [y, m] = period.split("-").map(Number);
    const prev = (n: number) => { const d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
    return candidate.period === prev(1) || candidate.period === prev(2) ? candidate : undefined;
  }, [incomes, period]);

  // Keyed on the month: each refresh rebuilds `settled`, and the same month is not read again. Its places are the bell's news:
  // read while they are news, and — marked read — once the bell is opened (2027-01-02); never the fairs with them.
  const settledPeriod = settled?.period ?? null;
  const readKey = `rv-results-read-${data.profile.userId}-${settled?.period ?? ""}`;
  const [readAll, setReadAll] = useStoredBool(readKey, false);
  const settledWanted = useWanted(memoryReady && (!readAll || nfOpen), `${whose}|${settledPeriod ?? ""}`); // `readAll` is this phone's: known by then
  const settledArena = useMonthArena({ source, membershipId, context, readable, month: settledWanted ? settledPeriod : null, mark: markViewed, history: false, gen, track }).snapshot;

  // A memo to a sub-department shows on its page; one addressed to people (Documentation, 2026-10-11) is the member's own —
  // the Principal sees it only while viewing one of its recipients. Viewing nobody, a Principal whose login a People record
  // names reads their OWN memos here (2026-10-12), as in the portal's every view and the HR app.
  const ownMode = principal && !viewed && !!own;
  const memos = useMemo(() => (ownMode && own ? own.memos : data.memos.filter(m => (m.departments.length ? m.departments.includes(membership?.name ?? "")
    : !principal || (!!viewed && (m.recipients ?? []).includes(viewed.id))))), [ownMode, own, data.memos, membership?.name, principal, viewed]);
  const requests = data.requests;

  // ── the bell ──
  const results: SettledResults | null = useMemo(() => {
    if (!settled || !settledArena) return null;
    const rank = (metric: "sales" | "margin") => arenaRankings(settledArena.people, metric).find(r => r.self)?.position ?? null;
    return { period: settled.period, subName: membership?.name ?? "", ranked: arenaRankings(settledArena.people, "sales").filter(r => r.position).length,
      sales: rank("sales"), margin: rank("margin"), champ: null };
  }, [settled, settledArena, membership?.name]);
  // Live (2026-10-14, the owner: "change to on live as well"): whatever moves the bell reaches the phone at once and is read
  // silently (shell/useLiveBell). A memo or a request moving reads the snapshot again and takes only those two from it —
  // nothing else on the screen changes.
  const bellSnapshot = useCallback(() => {
    void source.refresh().then(r => { if (r.ok) setData(d => ({ ...d, memos: r.data.memos, requests: r.data.requests })); });
  }, [source]);
  const liveNotices = useLiveBell({ enabled: live && !data.demo && !fixture && !principal, account, initial: notices, source, gen, track,
    onSnapshot: bellSnapshot });
  // A memo's notice (2026-10-12) is not listed twice: the memo itself is the bell's item, and opening it reads its notice.
  const appNotices = useMemo(() => liveNotices.items.filter(n => n.refKind !== "memo"), [liveNotices.items]);
  // ── Share order (2026-10-21): the share requests the member sent and was sent, read again when a share notice comes in ──
  // View as reads the viewed member's, and sends nothing. A tapped notice's (`?share=<id>`) opens over the first drawing.
  const shareSignal = useMemo(() => liveNotices.items.filter(n => n.refKind === "share_request").map(n => n.id).join(","), [liveNotices.items]);
  const shareStaff = viewed?.id ?? data.profile.id;
  const shares = useShareRequests({ source, opened: crmOnly ? undefined : shareRequests, on: live && !data.demo && !fixture && readable, context, staffId: shareStaff, gen, signal: shareSignal });
  const [sharePick, setSharePick] = useState<string | null>(() => new URLSearchParams(startSearch).get("share"));
  const [shareOrder, setShareOrder] = useState<string | null>(null);
  // ── Not my order (2026-11-14): the requests the member sent, read again when HR's answer comes in; a tapped notice's
  // (`?notmine=<id>`) opens over the first drawing. View as reads the viewed member's, and sends nothing.
  const notMineSignal = useMemo(() => liveNotices.items.filter(n => n.refKind === "not_mine_request").map(n => n.id).join(","), [liveNotices.items]);
  const notMines = useNotMineRequests({ source, opened: crmOnly ? undefined : notMineRequests, on: live && !data.demo && !fixture && readable, context, gen, signal: notMineSignal });
  const [notMinePick, setNotMinePick] = useState<string | null>(() => new URLSearchParams(startSearch).get("notmine"));
  const [notMineOrder, setNotMineOrder] = useState<string | null>(null);
  // ── A bill's commission ratio (2026-11-27): the bill whose Adjust commission sheet is open ──
  const [ratioOrder, setRatioOrder] = useState<string | null>(null);
  // ── Link to chat (2026-12-26): the sales order (The Conts ERP's number) whose sheet is open ──
  const [linkDoc, setLinkDoc] = useState<string | null>(null);
  // The bell's dot counts what the database told them since they last opened it; opening it reads those, and they stay
  // marked new in the list until it opens again. One coming in after that counts again.
  const [seenNew, setSeenNew] = useState<ReadonlySet<string>>(() => new Set());
  const unseen = useMemo(() => (principal ? [] : appNotices.filter(n => !n.read && !seenNew.has(n.id))), [principal, appNotices, seenNew]);
  const shownNotices = useMemo(() => (seenNew.size ? appNotices.map(n => (seenNew.has(n.id) ? { ...n, read: false } : n)) : appNotices),
    [appNotices, seenNew]);
  const nf = useMemo(() => notifications({ now: new Date(), memos: principal && !viewed && !ownMode ? [] : memos, requests: principal && !viewed ? [] : requests,
    settled, salary: data.profile.salary, results, readAll, requestCode,
    // News about a page their ticks close is not shown (2026-10-11).
    opens: go => go.to === "memo" || go.to === "none" || go.to === "it" || go.to === "share" || go.to === "notMine"
      || (go.to === "requests" ? requestPage(closed, go.kind ?? "claim") !== null : go.to === "bill" ? shows(closed, "insight") : shows(closed, go.to)),
    notices: principal ? [] : shownNotices,
    shares: shares.waiting, staffId: shareStaff,
  }), [memos, requests, settled, data.profile.salary, results, readAll, principal, viewed, ownMode, closed, shownNotices, shares.waiting, shareStaff]);
  const unseenNotices = unseen.length;
  const seeNotices = useCallback(() => {
    if (!unseen.length) return;
    setSeenNew(new Set(unseen.map(n => n.id)));
    void readNotices(unseen.map(n => n.id));
  }, [unseen]);
  const settledMonth = settled ? monthName(settled.period) : null;

  // ── Today's CRM chat button (2026-10-14, the refresh handoff §2): the account's own chats' unread messages, live ──
  // Read with the open and every pull, and between them whenever a customer's row changes (Realtime, silently) — the
  // phone's header and the desktop sidebar's CRM row.
  const onCrm = route.screen === "account" && route.pf === "crm";
  const crmUnread = useCrmUnread({ enabled: crm, live: live && !data.demo && !fixture, ready: memoryReady, source, gen, track,
    account, onCrm, fixture: fixture?.crmUnread });

  // ── the Quote's catalogue (2026-10-08): no longer in the snapshot every open waited for ──
  // Read when the Quote or its brand list opens — what the phone kept shows at once — and once in the
  // background when the phone has none yet, so the first tap on Quote is not a wait. A server render of
  // the app (a Product List save) asks again: its key carries the snapshot's time.
  const [catalogueWarm, setCatalogueWarm] = useState(false);
  const catalogueNeed = live && !data.demo && !fixture && !onProducts && memoryReady && !!source.catalogue && !irQuote
    && (route.screen === "quote" || route.screen === "calc" || sheet === "brand" || catalogueWarm);
  const catalogueRead = useKeyedRead<MemberCatalogue>(`catalogue|${initialData.refreshedAt}`, catalogueNeed, gen,
    () => source.catalogue!(), track, () => source.peek?.<MemberCatalogue>(ask.catalogue()));
  // The preview's demo and an older snapshot still carry the catalogue themselves.
  const products = catalogueRead.value?.products ?? (data.products?.length ? data.products : NO_PRODUCTS);
  const catalogueModels = catalogueRead.value?.catalogueModels ?? data.catalogueModels ?? NO_MODELS;
  const catalogueWaiting = catalogueNeed && !catalogueRead.value && !catalogueRead.error && !data.products?.length;

  // ── brands this sub-department quotes ──
  const brands: BrandOption[] = useMemo(() => {
    if (!membership?.calculator) return [];
    const byBrand = new Map<string, { models: Set<string>; sofa: boolean }>();
    for (const p of products) {
      if (!p.brand || !p.available) continue;
      const entry = byBrand.get(p.brand) ?? { models: new Set<string>(), sofa: false };
      entry.models.add(p.modelId ?? p.name);
      if ((p.kind ?? p.category).toUpperCase().includes("SOFA")) entry.sofa = true;
      byBrand.set(p.brand, entry);
    }
    const names = new Map((arenaToday?.brands ?? []).map(b => [b.code, b.name]));
    return [...byBrand.entries()]
      .sort(([a, x], [b, y]) => Number(x.sofa) - Number(y.sofa) || (BRAND_ORDER.indexOf(a) + 99) % 99 - (BRAND_ORDER.indexOf(b) + 99) % 99 || a.localeCompare(b))
      .map(([code, v]) => ({ code, name: names.get(code) ?? BRAND_NAMES[code] ?? code, sofa: v.sofa, models: v.models.size }));
  }, [membership?.calculator, products, arenaToday?.brands]);
  const brandList = fixture?.brands ?? brands;

  // ── Quote: one brand's catalogue, the cart, and the calculator ──
  const catalogs = useMemo<Record<string, QCatalog>>(() => {
    if (fixture?.quote) return fixture.quote.catalogs;
    return Object.fromEntries(brands.map(b => [b.code, catalogFromProducts(products, b.code, b.name, [], catalogueModels)]));
  }, [fixture, brands, products, catalogueModels]);
  const quoteCalc = useCallback((input: QuoteInput) => {
    const fx = fixture?.quote;
    if (!fx) return source.quote(input);
    // Every brand of the prototype climbs the same ladder.
    return Promise.resolve(tableCalc(input, fx.prices, fx.costDivisor, fx.bands));
  }, [fixture, source]);
  const quote = useQuote({
    catalogs,
    fallbackBrand: brandList[0]?.code ?? "",
    schemeId,
    bands: fixture?.quote?.bands ?? data.bands,
    storeKey: fixture || data.demo ? null : `${data.profile.userId}-${membershipId}`,
    // View as reads it; an account whose ticks close the Quote's Create looks at its products only.
    readOnly: (principal && !!route.staff) || !quoteSends,
    calc: quoteCalc,
    pricing: route.screen === "calc" || (desk && route.screen === "quote"),
    initial: fixture?.quote?.initial,
  });

  // ── the Product List's page, inside the app ──
  // What it has not saved yet: the app asks before leaving it for one of its own screens, as its own
  // links and a reload do (ProductWorkspace).
  const productDraft = useRef({ dirty: false, saving: false });
  const mayLeaveProducts = useCallback(() => {
    if (!onProducts) return true;
    const draft = productDraft.current;
    if (draft.saving) return false;
    return !draft.dirty || window.confirm("Discard your unsaved Product List changes and leave this page?");
  }, [onProducts]);

  // ── navigation ──
  const goScreen = useCallback((screen: Screen, extra: Partial<Route> = {}) => {
    if (!mayLeaveProducts()) return;
    setSheet(null);
    setNfOpen(false);
    setDateOpen(false);
    setSoPick(null);
    setLinkDoc(null);
    setShareOrder(null);
    setSharePick(null);
    setNotMineOrder(null);
    setNotMinePick(null);
    setTiersOpen(false);
    setFairsOpen(false);
    setChampOpen(false);
    pageScroll.to(0);
    setVaOpen(false);
    closeProfileSheets();
    setIrqSettings(false);
    if (screen !== "quote" && screen !== "calc") { quote.closeSheet(); quote.setCartOpen(false); quote.setAllOpen(false); }
    quote.setPreviewOpen(false);
    const next: Partial<Route> = { screen, pf: null, ins: "main", arena: "hub", of: "", ...extra };
    if (onProducts) {
      // From the Product List's page back to the app's own: the router changes the page, the app its screen.
      go(next, false, false);
      router.push(appHref({ ...baseRoute, ...next }, window.location.origin), { scroll: false });
      return;
    }
    go(next);
    if (mainRef.current) mainRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the quote's setters are stable
  }, [go, closeProfileSheets, mayLeaveProducts, onProducts, router, baseRoute]);
  const openProducts = useCallback(() => {
    if (onProducts) return;
    setSheet(null);
    setNfOpen(false);
    setVaOpen(false);
    closeProfileSheets();
    quote.closeSheet(); quote.setCartOpen(false); quote.setAllOpen(false); quote.setPreviewOpen(false);
    // The list is the view's own (2026-12-26): the address names it, and the app keeps to it.
    go({ department: membershipId }, false, false);
    router.push(productsHref({ department: membershipId }), { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the quote's setters are stable
  }, [onProducts, closeProfileSheets, router, go, membershipId]);
  // The view switched on the Product List: another page of the server's, not a screen of the app's.
  const pickView = useCallback((id: string) => {
    setSheet(null);
    if (!onProducts) { go({ department: id, staff: principal ? route.staff : "" }); return; }
    if (id === membershipId || !mayLeaveProducts()) return;
    go({ department: id }, false, false);
    router.push(productsHref({ department: id }), { scroll: false });
  }, [onProducts, go, principal, route.staff, membershipId, mayLeaveProducts, router]);
  // An address naming no view of theirs (a portal link, an old bookmark) is put right, so the page and the app agree.
  useEffect(() => {
    if (!onProducts || !membershipId || baseRoute.department === membershipId) return;
    const url = new URL(window.location.href);
    if (url.pathname !== PRODUCTS_PATH || url.searchParams.get("department") === membershipId) return;
    url.searchParams.set("department", membershipId);
    go({ department: membershipId }, true, false);
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  }, [onProducts, membershipId, baseRoute.department, go, router]);
  // IR Quote's settings: the computer's sidebar row and, on a phone, CRM › Profile › Quotation settings open them.
  const openIrqSettings = useCallback(() => {
    setSheet(null); setNfOpen(false); setVaOpen(false); closeProfileSheets();
    if (onProducts) router.push(appHref({ ...baseRoute, screen: "quote" }, window.location.origin), { scroll: false });
    setIrqFrom(null);
    setIrqSettings(true);
  }, [onProducts, closeProfileSheets, router, baseRoute]);
  // The Product List's page, however it was reached, closes them: both rows of the sidebar were lit (2026-12-28).
  useEffect(() => { if (onProducts) setIrqSettings(false); }, [onProducts]);
  // From the CRM (a phone): the settings open OVER the CRM, which stays drawn under them — its Profile, its scroll, its
  // Back steps — so their Back puts it back as it was (v4 notes/18-B; it dropped the person outside the CRM).
  const openIrqFromCrm = useCallback(() => { openIrqSettings(); setIrqFrom("crm"); }, [openIrqSettings]);
  // The phone's Back over them does what their ‹ does: back to the CRM's Profile (one history step of ours while open).
  useBackStep("irqSettings", () => setIrqSettings(false), irqSettings && irqFrom === "crm" && onCrm && !desk);
  const irqNav = useCallback((to: IrQuoteNav | "Quote") => {
    setIrqSettings(false);
    goScreen(to === "Today" ? "today" : to === "Insight" ? "insight" : to === "Arena" ? "arena" : to === "Profile" ? "account" : "quote");
  }, [goScreen]);
  const irqPreviewOpen = useCallback(() => {
    const url = new URL(appHref({ ...baseRoute, screen: "quote", pf: null }, window.location.origin), window.location.origin);
    url.searchParams.set("irqPreview", "1");
    return openIrqPreview(url.toString());
  }, [baseRoute]);
  // The module switcher: the portal's other modules are the Principal's views of it (setViewAs) — every view since
  // 2026-10-27, as every switcher lists them; a team member is viewed with Profile's View as, not the portal's picker.
  const [, startSwitch] = useTransition();
  const pickModule = useCallback((id: ModuleId) => {
    // The design preview draws the menu and goes nowhere, as the prototype's does.
    if (id === "revenue_member" || device !== "live" || !mayLeaveProducts()) return;
    const form = new FormData();
    form.set("role", id);
    startSwitch(async () => { await setViewAs(form); });
  }, [mayLeaveProducts, device]);
  /** `of`: a person's pages (Insight › My team › a person, 2026-11-03); empty = the reader's own. */
  const toInsight = useCallback((view: InsightView, status: BillsStatus = "counted", of = "") => {
    if (view === "bills") setBillStatus(status);
    goScreen("insight", { ins: view, of });
  }, [goScreen]);
  // A board from Today or the bell opens on its month, as the prototype's `go('arena', { period: 'monthly', sub: 'total' })`:
  // the bell's results on the settled month they are about, anything else on the current month.
  const openBoard = useCallback((board: Board, month: string | null = null) => {
    setArKind("monthly"); setArFrom(month); setArSub("total");
    goScreen("arena", { arena: "board", board });
  }, [goScreen]);
  const openNotif = useCallback(() => { setSheet(null); setNfOpen(true); seeNotices(); }, [seeNotices]);
  const toggleNotif = useCallback(() => { setSheet(null); setNfOpen(open => !open); seeNotices(); }, [seeNotices]);
  // A tapped push about a manpower request opens the app at `?bell=1` (lib/push/notices noticeUrl): the bell, once —
  // open from the first drawing (`nfOpen` above, 2026-10-17: opened here, it waited for the app's first reads, as the
  // CRM's chat did below); here it is seen, and the address drops it.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("bell") !== "1") return;
    q.delete("bell");
    window.history.replaceState(null, "", window.location.pathname + (q.toString() ? `?${q}` : ""));
    seeNotices();
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A tapped push about a CRM chat or invitation opens the CRM there (`/member?page=account&view=crm&chat=…` or
  // `&crm=notifs`, lib/push/notices noticeUrl): the CRM opens that chat, or its notifications, once. Read from the
  // address the app starts on, in its first drawing (2026-10-17): set by an effect after it, the CRM was handed it only
  // once the app's first reads had all come back — seconds on a phone, the chat seemingly never opening. The address
  // then drops it, so a reload opens the CRM as it was.
  // An order's chat opens it there too (2026-12-26, below); leaving the CRM forgets it.
  const [crmOpen, setCrmOpen] = useState<CrmOpen | null>(() => crmOpenTarget(startSearch));
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has("chat") && !q.has("crm")) return;
    q.delete("chat"); q.delete("crm");
    window.history.replaceState(window.history.state, "", window.location.pathname + (q.toString() ? `?${q}` : ""));
  }, []);
  const openSheet = useCallback((next: Sheet) => { setNfOpen(false); setSheet(next); }, []);
  // The CRM from Today's chat button (2026-10-14) or the desktop sidebar's CRM row (2026-10-16): its way back leads to
  // where it was opened; any other way out of the CRM forgets that.
  const [crmFrom, setCrmFrom] = useState<Screen | null>(null);
  // On a phone the CRM comes in behind a curtain (2026-10-17 — the user: "when revenue app, press switch to crm, i want
  // is have a motion"; the handoff "Peach · Context", shell/ViewSwitchCurtain): from Today's chat button. Going in,
  // `switching` holds where its way back leads until the curtain has lifted — a tap meanwhile changes nothing. The
  // curtain lifts once the CRM has drawn (`crmReady`, CrmApp's onReady). Every way out of the CRM goes behind the mirror
  // curtain (the user: "也做一个反方向的幕布"), the house's press with it (`press`).
  const curtained = live && !desk;
  const [switching, setSwitching] = useState<{ to: "crm"; from: Screen } | { to: "revenue"; press: HTMLElement | null } | null>(null);
  const [crmReady, setCrmReady] = useState(false);
  useEffect(() => {
    if (!onCrm && crmReady) setCrmReady(false);
  }, [onCrm, crmReady]);
  const openCrm = useCallback(() => {
    const from = route.screen;
    if (curtained) {
      setSwitching(prev => prev ?? { to: "crm", from });
      return;
    }
    goScreen("account", { pf: "crm" });
    setCrmFrom(from);
  }, [route.screen, goScreen, curtained]);
  useEffect(() => {
    if (!onCrm && crmFrom) setCrmFrom(null);
  }, [onCrm, crmFrom]);
  const wasOnCrm = useRef(onCrm);
  useEffect(() => {
    if (wasOnCrm.current && !onCrm) setCrmOpen(null);
    wasOnCrm.current = onCrm;
  }, [onCrm]);
  /** The customer a sales order is linked to (IR's and DC's Insight): their chat, in the CRM. */
  const openChat = (contact: string) => { setSoPick(null); setCrmOpen({ chat: contact }); openCrm(); };
  // The CRM's way out: back where it was opened, else — a tapped notice opened it — home. Profile leads to it no more
  // (its My leads & appointments row went on 2026-10-20), so its way back is not Profile's either.
  const leaveCrm = () => {
    if (crmFrom) {
      setCrmFrom(null);
      goScreen(crmFrom);
    } else goScreen(home);
  };
  // What the finger last pressed in the CRM on a phone: its house is the CRM's own button, so the way back's press is
  // found here (a capture listener — nothing in the CRM can stop it).
  const pressed = useRef<Element | null>(null);
  useEffect(() => {
    if (!curtained || !onCrm) return;
    const note = (e: PointerEvent) => { pressed.current = e.target instanceof Element ? e.target : null; };
    document.addEventListener("pointerdown", note, true);
    return () => document.removeEventListener("pointerdown", note, true);
  }, [curtained, onCrm]);
  const exitCrm = () => {
    if (!curtained) return leaveCrm();
    const press = pressed.current?.closest<HTMLElement>(CRM_HOUSE) ?? null;
    setSwitching(prev => prev ?? { to: "revenue", press });
  };

  const todo = (t: TodayTodo) => {
    if (t.target === "memos") goScreen("account", { pf: "memos" });
    else if (t.target === "requests") goScreen("account", { pf: requestPage(closed, t.requestKind ?? "claim") ?? "requests" });
    // A bill shared with them (2026-10-21): its request, open over Today.
    else if (t.target === "share") setSharePick(t.shareId ?? null);
    else goScreen("account", { pf: "brandWeeks" });
  };
  const openNotifItem = (n: NotifItem) => {
    setNfOpen(false);
    if (n.go.to === "memo") { goScreen("account", { pf: "memos" }); if (n.go.memoId) openMemo(n.go.memoId); }
    else if (n.go.to === "requests") goScreen("account", { pf: requestPage(closed, n.go.kind ?? "claim") ?? "requests" });
    // A settled month's news opens on that month: the app itself opens on the current one.
    else if (n.go.to === "income") { setIncPeriod(settled?.period ?? null); goScreen("account", { pf: "income" }); }
    else if (n.go.to === "rooms") goScreen("account", { pf: "rooms" });
    // An IT request (2026-10-20): IT support, the request open.
    else if (n.go.to === "it") { goScreen("account", { pf: "it" }); setItPick(n.go.requestId); }
    // A share request (2026-10-21): its sheet, over whatever page is open.
    else if (n.go.to === "share") setSharePick(n.go.requestId);
    // A Not my order request HR answered (2026-11-14): its sheet, over whatever page is open.
    else if (n.go.to === "notMine") setNotMinePick(n.go.requestId);
    // A bill whose commission a Revenue Director adjusted (2026-11-27): My sales orders, its sheet once the book holds it.
    else if (n.go.to === "bill") { goScreen("insight", { ins: "bills" }); setSoPick(n.go.orderId); }
    else if (n.go.to === "none") return;
    else openBoard("sales", settled?.period ?? null);
  };

  // A sub-department somebody directs (2026-10-14) reads as their title and rung; a seat as Home (the first) or Member.
  // One held in the CRM alone (2026-11-23) reads CRM.
  const subOptions: SubDeptOption[] = data.memberships.map((m, i) => ({
    id: m.id, name: m.name, abbr: subDeptAbbr(m.name),
    meta: m.crm ? "CRM" : m.director ? [m.title, m.rank].filter(Boolean).join(" · ")
      : i === 0 ? ["Home", m.title, m.rank].filter(Boolean).join(" · ") : ["Member", m.title].filter(Boolean).join(" · "),
  }));
  // One sub-department to be in → no switch at all (2026-11-24, the owner: "他只有 IR，那他的 apps 就只有 IR，不需要切换"):
  // the headers name it and press nothing. The Principal keeps the switch whatever the list holds.
  const openSubDept = principal || subOptions.length > 1 ? () => openSheet("sd") : undefined;

  // The CRM is the view's (2026-11-23, lib/member/crm-view.ts): a tapped notice of another view's customer moves the app to
  // the view whose brand it is — the CRM stays open and opens the chat there. False: no view of that brand to move to.
  const crmViewOf = useCallback((brand: SourceBrand) => {
    const to = data.memberships.find(m => crmBrandsOfView(m.code || m.name)?.includes(brand));
    if (!to || to.id === membership?.id) return false;
    go({ department: to.id, staff: principal ? route.staff : "" });
    return true;
  }, [data.memberships, membership?.id, go, principal, route.staff]);
  // The phone CRM's view switch in its Inboxes' bell's place (2026-11-27 — the owner: "change this icon of notification with
  // change view, for ir & dc ( those have crm servcice connected )"): IR ⇄ DC, the views with a CRM of their own, as the
  // sub-department sheet moves the app — the CRM stays open on the other one. None with one such view, or in Fair's.
  const crmSwitch = crmViewSwitch(data.memberships, membership?.id);
  const viewWord = (m: { code: string; name: string }) => (m.code || "").trim().toUpperCase() || subDeptAbbr(m.name);
  const crmViewSwap: CrmViewSwap | null = crmSwitch ? { label: viewWord(crmSwitch.current), to: viewWord(crmSwitch.next),
    swap: () => go({ department: crmSwitch.next.id, staff: principal ? route.staff : "" }) } : null;

  // ── this month's Championship, for Today's board ──
  // The KPI rule is the scheme's (Rules), not a month's: this month's summary says it.
  const kpiRule = useMemo(() => ({ enabled: !!now.kpi?.enabled, threshold: now.kpi?.threshold ?? null }), [now.kpi?.enabled, now.kpi?.threshold]);
  const selfId = arenaToday?.selfId || context?.staffId || "";
  // The reader's place — and, for a reader on no board (a director, the Principal viewing nobody), the standings whose
  // leader and points the Championship card names, as the Arena's does.
  const champ = useMemo(() => {
    if (!arenaToday) return null;
    const month = championshipMonth({ month: arenaToday.period, people: arenaToday.people, brands: arenaToday.brands.map(b => b.code), marginBrands: marginBrandCodes(arenaToday.brands), tiers: arenaToday.tiers, history: arenaToday.history ?? null, kpi: kpiRule });
    const standings = championshipStandings([month]);
    return { rank: standings.find(s => s.id === selfId)?.position ?? null, standings };
  }, [arenaToday, kpiRule, selfId]);
  // On no board: a director (2026-10-14), or the Principal viewing nobody (2026-10-25).
  const onNoBoard = director || !!deptSource;

  const todayPay = todayIncome?.month?.pay ?? null;
  // IR's and DC's tiles: the reader's own orders — the whole sub-department's for a reader on no board.
  const contsNow = useMemo(() => (!contsBrand ? undefined : contsBook ? contsFigures(contsBook, curPeriod, onNoBoard ? null : new Set([shareStaff])) : contsRead.error ? "failed" as const : "loading" as const),
    [contsBrand, contsBook, contsRead.error, curPeriod, onNoBoard, shareStaff]);
  const model = useMemo(() => todayModel({
    today, first: me.first, title: me.title, rank: me.rank, income, incomeStatus, salary: todaySalary, pay: todayPay, hidden: hidden || incomeShut,
    department: principal && !viewed && !fixture ? membership?.name ?? "the department" : undefined,
    team: onNoBoard ? membership?.name : undefined,
    insight: now.block ?? undefined, kpi: now.kpi, arena: arenaToday, book: now.book, bands: data.bands, memos, requests, requestCode,
    metricsLoading: now.loading && !now.block && !data.demo, arenaLoading: arenaCur.loading && !data.demo, shares: shares.waiting,
    ...(contsNow !== undefined ? { conts: contsNow } : {}),
  }, champ?.rank ?? null, champ?.standings ?? null), [contsNow, today, me, income, incomeStatus, todaySalary, todayPay, hidden, incomeShut, principal, viewed, fixture, membership?.name, now.block, now.kpi, arenaToday, now.book,
    now.loading, arenaCur.loading, data.demo, data.bands, memos, requests, champ, onNoBoard, shares.waiting]);

  // ── Insight: Month / Quarter / Year, opening on the current month ──
  const [insKind, setInsKind] = useState<PeriodKind>("monthly");
  const [insFrom, setInsFrom] = useState<string | null>(null);
  const [insTab, setInsTab] = useState<InsightTab>("personal");
  const [billStatus, setBillStatus] = useState<BillsStatus>("counted");
  const [billWeek, setBillWeek] = useState<string | null>(null);
  const [insBrand, setInsBrand] = useState("");
  const [dateOpen, setDateOpen] = useState(false);
  // A tapped commission-ratio notice (2026-11-27, `?so=<bill>` on My sales orders) opens that bill's sheet once its book
  // holds it (below: the sheet waits for its bill).
  const [soPick, setSoPick] = useState<string | null>(() => (route.screen === "insight" ? new URLSearchParams(startSearch).get("so") : null));
  const [tiersOpen, setTiersOpen] = useState(false);
  // The current month unless another is picked (user 2026-10-06: "也开在当月") — the month still being
  // closed is in the date sheet, marked Live.
  const insPeriod = useMemo(() => periodOf(insKind, insFrom ?? period, period), [insKind, insFrom, period]);
  // This month is already read for Today; any other period is read when picked — last month's bills
  // are cut from the two-month book, its block and KPI read on their own.
  const sameAsNow = insPeriod.kind === "monthly" && insPeriod.from === period;
  const picked = useInsightData({ source: boardSource, membershipId, schemeId, context, readable: boardReadable, period: sameAsNow ? null : insPeriod,
    recent: deptSource ? null : recent, recentFrom: prevMonth, recentUntil: period, recentFailed: recentFailed || !!deptSource, gen, track });
  const ins = sameAsNow ? now : picked;
  const insMonthly = insPeriod.kind === "monthly";
  // The whole sub-department (2026-10-25): everybody's bills, and a tap on a member views them — anybody View as lists.
  const whole = deptSource ? membership?.name ?? "the department" : undefined;
  const canView = useMemo(() => (deptSource ? new Set((membership?.people ?? []).map(p => p.id)) : undefined), [deptSource, membership?.people]);
  const insDownline = useMemo(() => (insMonthly ? ins.block?.downline : ins.range?.downline) ?? [], [insMonthly, ins.block, ins.range]);
  // Insight › My team › a person (2026-11-03 — the user, over STANLEY's *Team members*: "i need them can press their team
  // member than can view their order as well like this"): a row of a member's My team opens that person's own Insight,
  // read-only — everybody it lists, every level down; the Principal viewing somebody, through View as's context. The
  // whole sub-department keeps its own tap (View as them, above); the preview's fixtures open nobody.
  const teamOpens = !deptSource && !fixture && !data.demo && (principal ? !!context : !!source.teamBook);
  const teamOpenIds = useMemo(() => (teamOpens ? new Set(insDownline.map(d => d.staffId).filter(Boolean)) : undefined), [teamOpens, insDownline]);
  // My team's KPI hit (2026-11-14): each person's units of a brand on its own scheme (2990s), from the same month's
  // Arena — its per-brand scores — so a brand's own units count toward no threshold of the sub-department's.
  const insOwnSchemeKpi = useMemo(() => {
    const snap = insMonthly ? [arena, arenaToday].find(s => s?.period === insPeriod.from) ?? null : null;
    const codes = snap ? ownSchemeBrandCodes(snap.brands) : [];
    return snap && codes.length ? new Map(snap.people.map(p => [p.id, ownSchemeKpiQty(p, codes)])) : undefined;
  }, [insMonthly, arena, arenaToday, insPeriod.from]);
  const insightInput = useMemo<InsightInput>(() => ({
    period: insPeriod,
    book: ins.book,
    me: (insMonthly ? ins.block?.me : ins.range?.me) ?? null,
    downline: insDownline,
    target: insMonthly ? ins.block?.target ?? null : null,
    kpi: insMonthly ? ins.kpi : null,
    kpiEnabled: now.kpi?.enabled,
    bands: data.bands,
    name: me.name,
    title: me.title,
    ...(whole ? { whole, canView } : teamOpenIds ? { canView: teamOpenIds } : {}),
    ...(insOwnSchemeKpi ? { ownSchemeKpi: insOwnSchemeKpi } : {}),
  }), [insPeriod, ins, insMonthly, insDownline, now.kpi?.enabled, data.bands, me.name, me.title, whole, canView, teamOpenIds, insOwnSchemeKpi]);
  const insMain = useMemo(() => fixture?.insight?.main ?? (ins.book ? insightMain(insightInput) : null), [fixture, ins.book, insightInput]);
  const insBills = useMemo(() => fixture?.insight?.bills ?? (ins.book ? billsView(insightInput) : null), [fixture, ins.book, insightInput]);
  const insKpi = useMemo(() => fixture?.insight?.kpi ?? (ins.book ? kpiView(insightInput, membership?.name ?? "this sub-department") : null), [fixture, ins.book, insightInput, membership?.name]);
  const insBrandVM = useMemo(() => {
    if (fixture?.insight) return fixture.insight.brands[insBrand] ?? Object.values(fixture.insight.brands)[0] ?? null;
    return ins.book ? brandPage(insightInput, insBrand) : null;
  }, [fixture, ins.book, insightInput, insBrand]);
  // …the person open (`?of=`): their bills and KPI items, the period Insight shows; their name and title as My team
  // lists them — kept while another period's team is read.
  const personId = route.screen === "insight" && teamOpens ? route.of ?? "" : "";
  const personRow = useMemo(() => (personId ? insDownline.find(d => d.staffId === personId) ?? null : null), [personId, insDownline]);
  const [personSeen, setPersonSeen] = useState<{ id: string; name: string; title: string } | null>(null);
  useEffect(() => { if (personRow) setPersonSeen({ id: personRow.staffId, name: personRow.name, title: personRow.title }); }, [personRow]);
  const personName = personRow?.name ?? (personSeen?.id === personId ? personSeen.name : "");
  const personTitle = personRow?.title ?? (personSeen?.id === personId ? personSeen.title : "");
  const personWho = personName ? firstName(personName) : "";
  // Only somebody My team lists is read — known from the team on screen, or kept from it while another period's is read.
  // An address naming anybody else opens nothing (the database would refuse a member anyway; the Principal viewing
  // somebody may read anybody).
  const teamRead = insMonthly ? !!ins.block : !!ins.range;
  const personOff = !!personId && teamRead && !personName;
  const person = usePersonData({ source, membershipId, schemeId, staffId: personName && !contsBrand ? personId : "", period: personId ? insPeriod : null,
    viewAs: principal && !!context, gen, track });
  const personInput = useMemo<InsightInput | null>(() => (personId && personWho ? {
    period: insPeriod, book: person.book, me: null, downline: [], target: null,
    kpi: insMonthly ? person.kpi : null, kpiEnabled: now.kpi?.enabled, bands: data.bands,
    name: personName, title: personTitle, of: personWho,
  } : null), [personId, personWho, insPeriod, person.book, insMonthly, person.kpi, now.kpi?.enabled, data.bands, personName, personTitle]);
  const personMain = useMemo(() => (personInput?.book ? insightMain(personInput).personal : null), [personInput]);
  const personBills = useMemo(() => (personInput?.book ? billsView(personInput) : null), [personInput]);
  const personKpi = useMemo(() => (personInput?.book ? kpiView(personInput, membership?.name ?? "this sub-department") : null), [personInput, membership?.name]);
  const personBrand = useMemo(() => (personInput?.book ? brandPage(personInput, insBrand) : null), [personInput, insBrand]);
  // ── IR's and DC's Insight (2026-12-26): the reader's own orders, their team's, a person's — or, whole, everybody's ──
  const contsSelf = deptSource ? null : shareStaff;
  const contsMine = useMemo(() => (contsBrand && contsBook ? contsMain({ book: contsBook, period: insPeriod, who: contsSelf, label: whole ? `${whole} sales` : "My sales", today }) : null),
    [contsBrand, contsBook, insPeriod, contsSelf, whole, today]);
  const contsPeople = useMemo(() => (contsBrand && contsBook && teamRead ? contsTeam({
    book: contsBook, period: insPeriod, whole, label: whole ? `${whole} sales` : "Team sales", canOpen: deptSource ? canView : teamOpenIds,
    people: [...(contsSelf ? [{ id: contsSelf, name: me.name, title: me.title, mine: true }] : []), ...insDownline.map(d => ({ id: d.staffId, name: d.name, title: d.title }))],
  }) : null), [contsBrand, contsBook, teamRead, insPeriod, whole, deptSource, canView, teamOpenIds, contsSelf, me.name, me.title, insDownline]);
  const contsPerson = useMemo(() => (contsBrand && contsBook && personId && personWho ? contsMain({ book: contsBook, period: insPeriod, who: personId, label: "Sales", whose: `${personWho}’s`, today }) : null),
    [contsBrand, contsBook, personId, personWho, insPeriod, today]);
  const contsOrder = useMemo(() => (contsBrand && soPick ? contsBook?.orders.find(o => o.doc === soPick || o.id === soPick) ?? null : null), [contsBrand, contsBook, soPick]);
  const contsSo = useMemo(() => (contsOrder ? contsSheet(contsOrder, { tranches: contsBook?.tranches, ...(personId ? { who: personId, whose: `${personWho}’s` } : { who: contsSelf }) }) : null), [contsOrder, contsBook, personId, personWho, contsSelf]);
  /** The bill on show, as Comm Cal knows it: what Share order, Not my order and Adjust commission name. */
  const soBill = contsBrand ? contsOrder?.id ?? null : soPick;
  // Link to chat: View as reads the CRM's customers and links nothing.
  const linkReadOnly = principal && !!context;
  const linkOrder = linkDoc ? contsBook?.orders.find(o => o.doc === linkDoc) ?? null : null;
  const findChats = useCallback((query: string, order: ContsOrder) => (contsBrand && source.contsCustomers
    ? settleRead(source.contsCustomers(contsBrand, query, { customer: order.customer, seller: order.seller.id })) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source, contsBrand]);
  const linkChat = useCallback((doc: string, contact: string | null) => (source.contsLink
    ? settleRead(source.contsLink(doc, contact)) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source]);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  useEffect(() => { setUnlinkError(null); }, [soPick]);
  // Linked, or taken off: its sheet says so at once, and every read runs again — the CRM's customer moved with it.
  const chatLinked = (doc: string, customer: ContsCustomer | null) => {
    const read = contsRead.value, chat: ContsChat | null = customer && { contact: customer.id, by: me.name, at: new Date().toISOString(), who: { name: customer.name, channel: customer.channel, ad: customer.ad, since: customer.since } };
    setLinkedNow(was => ({ read, chats: { ...(was.read === read ? was.chats : {}), [doc]: chat } }));
    setLinkDoc(null);
    setSoPick(doc);
    pullRefresh();
  };
  const unlinkChat = async (doc: string) => {
    const res = await linkChat(doc, null);
    if (res.ok) chatLinked(doc, null); else setUnlinkError(res.error);
  };
  const soVM = useMemo(() => {
    if (!soPick || contsBrand) return null;
    if (fixture?.insight) return fixture.insight.orders[soPick] ?? null;
    // A person's bill reads as theirs, and shares nothing (below).
    if (personId) return personInput ? orderSheet(personInput, soPick) : null;
    return orderSheet(insightInput, soPick);
  }, [fixture, soPick, contsBrand, insightInput, personId, personInput]);
  // Share order (2026-10-21): the bill's open request, the share sheet's reads and writes — each answer replaces the
  // request in the list at once. A person's bill is never the reader's to share.
  const soRequest = soBill && !personId ? shares.onBill(soBill) : null;
  const sharePickVM = sharePick ? shares.find(sharePick) : null;
  const sharePut = shares.put;
  const loadShare = useCallback((orderId: string) => (source.shareContext
    ? settleRead(source.shareContext(orderId, context)) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source, context]);
  const sendShare = useCallback(async (input: ShareSendInput) => {
    if (!source.shareSend) return { ok: false as const, error: "Preview data only." };
    const res = await settleRead(source.shareSend(input));
    if (res.ok) sharePut(res.data);
    return res;
  }, [source, sharePut]);
  const answerShare = useCallback(async (id: string, accept: boolean, note: string | null) => {
    if (!source.shareAnswer) return { ok: false as const, error: "Preview data only." };
    const res = await settleRead(source.shareAnswer(id, accept, note));
    if (res.ok) sharePut(res.data);
    return res;
  }, [source, sharePut]);
  const withdrawShare = useCallback(async (id: string) => {
    if (!source.shareCancel) return { ok: false as const, error: "Preview data only." };
    const res = await settleRead(source.shareCancel(id));
    if (res.ok) sharePut(res.data);
    return res;
  }, [source, sharePut]);
  // Not my order (2026-11-14): the bill's request still with HR, the sheet's read and writes — each replaces the request in
  // the list at once. A person's bill is never the reader's to send.
  const soNotMine = soBill && !personId ? notMines.onBill(soBill) : null;
  const notMinePickVM = notMinePick ? notMines.find(notMinePick) : null;
  const notMinePut = notMines.put;
  const loadNotMine = useCallback((orderId: string) => (source.notMineContext
    ? settleRead(source.notMineContext(orderId, context)) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source, context]);
  const sendNotMine = useCallback(async (orderId: string, reason: string) => {
    if (!source.notMineSend) return { ok: false as const, error: "Preview data only." };
    const res = await settleRead(source.notMineSend(orderId, reason));
    if (res.ok) notMinePut(res.data);
    return res;
  }, [source, notMinePut]);
  const withdrawNotMine = useCallback(async (id: string) => {
    if (!source.notMineCancel) return { ok: false as const, error: "Preview data only." };
    const res = await settleRead(source.notMineCancel(id));
    if (res.ok) notMinePut(res.data);
    return res;
  }, [source, notMinePut]);
  // A bill's commission ratio (2026-11-27 — the user: a Revenue Director "点三个点后可以调动 commission"): on a bill that
  // is not theirs — a team member's (`?of=`), or the whole sub-department's (the Principal viewing nobody). View as shows
  // it only on a Revenue Director's app, and changes nothing.
  const adjustOpen = commRatio && !fixture && !data.demo && !!source.commRatioSet
    && (principal ? (context ? !!viewed?.director && !!personId : !!deptSource) : !!personId);
  const adjustReadOnly = principal && !!context;
  const loadRatio = useCallback((orderId: string) => (source.commRatioContext
    ? settleRead(source.commRatioContext(orderId)) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source]);
  const saveRatio = useCallback((orderId: string, ratio: number | null, note: string | null) => (source.commRatioSet
    ? settleRead(source.commRatioSet(orderId, ratio, note)) : Promise.resolve({ ok: false as const, error: "Preview data only." })), [source]);
  // Saved: the bill's sheet again, and every read once more — its commission and its sales moved.
  const ratioSaved = useCallback((saved: CommRatioSaved) => {
    setRatioOrder(null);
    setSoPick(saved.orderId);
    if (saved.changed) pullRefresh();
  }, [pullRefresh]);
  const insDateLabel = fixture?.insight?.dateLabel ?? insPeriod.label;
  const dateOptions = useMemo(() => periodOptions(insKind, period, monthState), [insKind, period, monthState]);

  // ── Arena: Monthly / Quarterly / Annual, opening on the current month ──
  const [arKind, setArKind] = useState<PeriodKind>("monthly");
  const [arFrom, setArFrom] = useState<string | null>(null);
  const [arSub, setArSub] = useState<ArenaSub>("total");
  const [arBrand, setArBrand] = useState("");
  const [fairsOpen, setFairsOpen] = useState(false);
  const [champOpen, setChampOpen] = useState(false);
  const arPeriod = useMemo(() => periodOf(arKind, arFrom ?? fixture?.arena?.from[arKind] ?? period, period), [arKind, arFrom, fixture, period]);
  // A month already held: last month's when it is the one open and a page read it, else this month's (Today's) —
  // whose fair history every other window reuses.
  const knownArena = arPeriod.kind === "monthly" && arenaWork.snapshot && arPeriod.from === arenaWork.snapshot.period ? arenaWork.snapshot : arenaToday;
  const arData = useArenaData({
    source: boardSource, membershipId, context, readable: boardReadable, known: knownArena, kpi: kpiRule, mark: markViewed,
    period: route.screen === "arena" && !fixture?.arena ? arPeriod : null, gen, track,
  });
  const arInput = useMemo(() => ({
    period: arPeriod, snapshot: arData.snapshot, history: arData.history, standings: arData.standings, selfId,
    subName: membership?.name ?? "", kpiEnabled: kpiRule.enabled,
    // The whole sub-department closed (the snapshot says so); until it loads, the member's own closes.
    final: arData.snapshot?.final ?? (arPeriod.kind !== "monthly" ? arPeriod.through < period : !isLiveMonth(arPeriod.from, period, monthState)),
    openMonths: arData.snapshot?.openMonths ?? (isLiveMonth(arPeriod.from, period, monthState) ? [arPeriod.from] : []),
    current: period,
    failed: !!arData.failed,
    director: onNoBoard,
    ...(contsBrand ? { salesOnly: true } : {}),
  }), [contsBrand, arPeriod, arData.snapshot, arData.history, arData.standings, selfId, membership?.name, kpiRule.enabled, period, monthState, arData.failed, onNoBoard]);
  const hubVM = useMemo(() => fixture?.arena?.hub[arKind] ?? hubModel(arInput), [fixture, arKind, arInput]);
  /** A board IR and DC have none of, by an old address or a notice: Sales. */
  const arBoard: Board = tracked(route.board, !!contsBrand) ? route.board : "sales";
  const boardVM = useMemo(() => {
    const fx = fixture?.arena;
    if (fx) {
      const sub: ArenaSub = route.board === "sales" ? arSub : route.board === "margin" && arSub !== "fair" ? arSub : "total";
      return fx.boards[arenaKey(route.board, arKind, sub, sub === "brand" ? arBrand || "AKEMI" : "")];
    }
    return boardModel({ ...arInput, board: arBoard, sub: arSub, brand: arBrand });
  }, [fixture, route.board, arBoard, arKind, arSub, arBrand, arInput]);
  const recordVM = useMemo(() => fixture?.arena?.record ?? recordModel(arData.history, selfId, onNoBoard), [fixture, arData.history, selfId, onNoBoard]);
  const arDateLabel = fixture?.arena?.dateLabel[arKind] ?? arPeriod.label;
  const arDateOptions = useMemo(() => fixture?.arena?.dateOptions[arKind] ?? periodOptions(arKind, period, monthState), [fixture, arKind, period, monthState]);
  const setArenaKind = (kind: PeriodKind) => { setArKind(kind); setArFrom(null); };
  const todayVM = useMemo(() => {
    // The preview's figures are written out: the eye — and My income closed — hide them as todayModel does.
    const vm = fixture?.today ? (hidden || incomeShut ? hideIncome(fixture.today) : fixture.today) : model;
    const todo = vm.todo.filter(t => t.target !== "requests" || requestPage(closed, t.requestKind ?? "claim") !== null);
    return todo.length === vm.todo.length ? vm : { ...vm, todo };
  }, [fixture, model, closed, hidden, incomeShut]);
  const nfCount = fixture?.notifications.count ?? nf.count + unseenNotices;
  const nfGroupsVM = fixture?.notifications.groups ?? notifGroups(nf.items, nfTab, settledMonth);
  const nfSummaryVM = fixture?.notifications.summary ?? notifSummary(nf.count, settledMonth);

  // ── Profile ──
  const fxp = fixture?.profile;
  /** A Principal looking at somebody else's app: nothing can be sent or changed. */
  const readOnlyView = principal;
  // Book a room (2026-10-11): the schedule is everybody's — a Principal sees it without picking anybody.
  const rooms = useMemberRooms({
    active: memoryReady && route.screen === "account" && route.pf === "rooms", source, today, fixture: fixture?.rooms,
    readOnly: readOnlyView, canBook: sends(closed, "rooms"),
  });
  // Documentation (2026-10-11): read on Profile too, for its row's count of new files; a Principal reads the viewed member's.
  const docs = useMemberDocs({
    active: memoryReady && route.screen === "account" && (route.pf === null || route.pf === "docs") && !(principal && !viewed) && shows(closed, "docs"),
    onPage: route.screen === "account" && route.pf === "docs",
    source, staffId: principal && viewed ? viewed.id : undefined, fixture: fixture?.docs, readOnly: readOnlyView,
  });
  // Free test and Library (2026-11-16): the Server Actions, or — the design preview — the sample in memory.
  const trainingApi = useMemo(() => (fixture || initialData.demo ? fixtureTrainingApi() : liveTrainingApi()), [fixture, initialData.demo]);
  const [libNew, setLibNew] = useState(0);
  const libraryOn = memoryReady && route.screen === "account" && route.pf === null && trainingOpen && shows(closed, "library") && !(principal && viewed);
  useEffect(() => {
    if (!libraryOn) return;
    let live = true;
    void trainingApi.library().then(r => { if (live && r.ok) setLibNew(libraryUnseen(r.data)); });
    return () => { live = false; };
  }, [libraryOn, trainingApi]);
  // IT support (2026-10-20): the ACCOUNT's own requests while its page is open; the desk's everybody's (IT requests ·
  // View) from the open — the sidebar counts the New ones. A Principal viewing a member reads and writes nothing more
  // (View as is read-only); viewing nobody, IT support is theirs.
  const onIt = route.screen === "account" && (route.pf === "it" || route.pf === "itdesk");
  const itReadOnly = readOnlyView && !!viewed;
  const itDeskOn = !!itDesk && !data.demo && !itReadOnly;
  const it = useItRequests({ source, mineOn: memoryReady && onIt && !data.demo && !itReadOnly, deskOn: memoryReady && itDeskOn, selectedId: itReadOnly ? null : itPick, gen });
  const itPickVM = itPick && !itReadOnly ? it.find(itPick) : null;
  // A file of a request: a short link asked for at the tap, opened in a tab readied in the same tap.
  const openItFile = useCallback((id: string, mode: "view" | "download") => {
    if (!source.itOpen || itReadOnly) return;
    const win = mode === "view" ? window.open("", "_blank") : null;
    if (win) win.opener = null;
    void settleRead(source.itOpen(id, mode)).then(res => {
      if (res.ok) {
        if (win) win.location.href = res.data.url;
        else window.location.assign(res.data.url);
      } else win?.close();
    });
  }, [source, itReadOnly]);
  // A tapped notice's `it=` (lib/push/notices noticeUrl) is the first drawing's; the address then keeps only the page.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has("it")) return;
    q.delete("it");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${q}`);
  }, []);
  const nameOf = useCallback((staffId: string) => {
    for (const m of data.memberships) { const p = m.people.find(x => x.id === staffId); if (p) return p.name; }
    return null;
  }, [data.memberships]);
  // The viewed person's requests (a Principal's snapshot holds everybody's).
  const myRequests = useMemo(() => (principal ? (viewed ? requests.filter(r => r.staffId === viewed.id) : []) : requests), [principal, viewed, requests]);
  // Waiting list & replacements (2026-10-10): the member's waiting lists — a place on one shows on Requests too.
  const queueContext = principal && viewed ? { staffId: viewed.id } : undefined;
  const queueRead = useKeyedRead<WaitingQueue[]>(`queue:${viewed?.id ?? "me"}`,
    !fxp && route.screen === "account" && (route.pf === "requests" || route.pf === "track") && !(principal && !viewed) && memoryReady, gen,
    () => (source.waitingQueue ? source.waitingQueue(queueContext) : Promise.resolve({ ok: false as const, error: "Preview data only." })), track,
    () => source.peek?.<WaitingQueue[]>(ask.waitingQueue(queueContext)));
  const queues = useMemo(() => queueRead.value ?? [], [queueRead.value]);
  // View as: the memos read as the viewed person read them — their receipts, not the Principal's.
  const viewedId = viewed?.id ?? "";
  const receiptsRead = useKeyedRead(viewedId, !fxp && principal && !!viewedId && memoryReady, gen, () => source.memoReceipts(viewedId), track,
    () => source.peek?.<{ memoId: string; readAt: string | null; acknowledgedAt: string | null }[]>(ask.memoReceipts(viewedId)));
  const viewedReceipts = useMemo(() => (viewedId && receiptsRead.value
    ? { staffId: viewedId, byMemo: new Map(receiptsRead.value.map(x => [x.memoId, x])) } : null), [viewedId, receiptsRead.value]);
  const memoVMs: MemoVM[] = useMemo(() => {
    if (fxp) return fxp.memos.map(m => ({ ...m, read: m.read || memoRead.has(m.id) || memoAcked.has(m.id), acked: m.acked || memoAcked.has(m.id) }));
    // The Principal's own (2026-10-12): their receipts, as a member's are.
    if (principal && !ownMode) {
      const theirs = viewed && viewedReceipts?.staffId === viewed.id ? viewedReceipts.byMemo : new Map();
      return memos.map(m => memoVM({ ...m, readAt: theirs.get(m.id)?.readAt ?? null, acknowledgedAt: theirs.get(m.id)?.acknowledgedAt ?? null },
        { read: new Set(), acked: new Map() }));
    }
    return memos.map(m => memoVM(m, { read: memoRead, acked: memoAcked }));
  }, [fxp, principal, ownMode, viewed, viewedReceipts, memos, memoRead, memoAcked]);
  const profileVM = useMemo(() => {
    if (fxp) return principal && !viewed ? fxp.main.principal : viewed ? fxp.main.viewing[viewed.id] ?? fxp.main.me : fxp.main.me;
    return profileMainVM({ name: me.name, title: me.title, rank: me.rank, subName: principal && !viewed ? null : membership?.name ?? null,
      requests: myRequests, memos: principal && !viewed && !ownMode ? [] : memoVMs });
  }, [fxp, principal, ownMode, viewed, me, membership?.name, myRequests, memoVMs]);
  const [cancelled, setCancelled] = useState<ReadonlySet<string>>(() => new Set());
  const reqRows = useMemo(() => {
    const rows = fxp ? fxp.requests.rows : requestRowsVM(myRequests, nameOf, queues);
    return rows.map(r => (cancelled.has(r.id) ? { ...r, status: "Cancelled", tone: "none" as const } : r));
  }, [fxp, myRequests, nameOf, queues, cancelled]);
  const trackView = useMemo(() => (fxp ? fxp.track : trackVM({ requests: myRequests, queues, subDepartmentId: membership?.id ?? "", nameOf })),
    [fxp, myRequests, queues, membership?.id, nameOf]);
  // A request's history, and the pull it was read at — opened again after a pull, it is read again.
  const [history, setHistory] = useState<Record<string, { gen: number; events: RequestEvent[] }>>({});
  const reqDetail = useMemo(() => {
    if (!reqPick) return null;
    if (fxp) {
      const d = fxp.requests.details[reqPick];
      if (!d || !cancelled.has(reqPick)) return d ?? null;
      return { ...d, status: "Cancelled", tone: "none" as const, canCancel: false, facts: d.facts.map(f => (f.l === "Current step" ? { ...f, v: "Cancelled" } : f)),
        log: [...d.log.map(e => ({ ...e, dot: "past" as const })), { what: "Cancelled", who: "You", when: "Just now", note: "", dot: "bad" as const }] };
    }
    const r = myRequests.find(x => x.id === reqPick);
    // Sent under its own page's Create (2026-10-11): a claim Requests', a waiting list or replacement its own page's.
    return r ? requestDetailVM(r, history[r.id]?.events ?? null, { nameOf, readOnly: readOnlyView || !sends(closed, requestPageOf(r.kind)), queues }) : null;
  }, [reqPick, fxp, cancelled, myRequests, history, nameOf, readOnlyView, queues, closed]);
  // A waiting list or replacement opens the handoff's sheet (Edit request → Update); a claim keeps its own.
  const reqKind = fxp ? (reqPick ? fxp.requests.rows.find(r => r.id === reqPick)?.kind ?? null : null) : myRequests.find(r => r.id === reqPick)?.kind ?? null;
  // A claim's own sheet — a food claim's and an Other claim's too (the app's `food`, `other`).
  const reqIsClaim = reqKind === "claim" || reqKind === "food" || reqKind === "other";
  const vaGroups = useMemo(() => (fxp
    ? protoVaGroups(fxp.va.people, fxp.va.departments, vaQuery, viewed?.id ?? "")
    : vaGroupsVM(data.memberships, vaQuery, viewed?.id ?? "")), [fxp, data.memberships, vaQuery, viewed?.id]);
  const pickVa = useCallback((staffId: string, departmentId: string) => {
    setVaOpen(false); setVaQuery("");
    goScreen("today", { staff: staffId, department: departmentId });
  }, [goScreen]);

  // Memos: opening one is reading it; acknowledging records the member's name and time for HR. The Principal's own
  // memos (2026-10-12) are theirs to read and acknowledge — viewing a member stays read-only.
  const memoReadOnly = readOnlyView && !ownMode;
  const openMemo = useCallback((id: string) => {
    setMemoError(null);
    setMemoPick(id);
    if (memoReadOnly || memoRead.has(id)) return;
    setMemoRead(prev => new Set(prev).add(id));
    const memo = memos.find(m => m.id === id);
    if (!fxp && memo && !memo.readAt) void source.memo(id, false);
  }, [memoReadOnly, memoRead, memos, fxp, source]);
  // A memo's file (2026-10-12): a short link asked for at the tap, opened in a tab readied in the same tap.
  const openMemoFile = useCallback((id: string, mode: "view" | "download") => {
    if (!source.memoFile) return;
    setMemoError(null);
    const win = mode === "view" ? window.open("", "_blank") : null;
    if (win) win.opener = null;
    void settleRead(source.memoFile(id, mode)).then(res => {
      if (res.ok) {
        if (win) win.location.href = res.data.url;
        else window.location.assign(res.data.url);
      } else {
        win?.close();
        setMemoError(res.error);
      }
    });
  }, [source]);
  // A tapped push about a memo opens it (`/member?page=account&view=memos&memo=…`, lib/push/notices noticeUrl): its page
  // and the memo, from the app's first drawing (2026-10-17) — the page from the address (`readRoute`, which reads an older
  // notice's bare `?memo=` as that page too), the memo as `memoPick`'s first value, shown once its list has it. Opened by an
  // effect here, both waited for the app's first reads (4.8 s with one held, production). Here the address keeps the page
  // and drops the memo — through the history's own state, so Next's router does not put back the address it last knew.
  const memoFromAddress = useRef(memoPick);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has("memo")) return;
    q.delete("memo");
    if (!q.get("page")) { q.set("page", "account"); q.set("view", "memos"); }
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${q}`);
  }, []);
  // …and it is read once it is on the screen: opening one is reading it, as a tap on the list does.
  const memoOnScreen = memoPick && memos.some(m => m.id === memoPick) ? memoPick : null;
  useEffect(() => {
    if (!memoOnScreen || memoOnScreen !== memoFromAddress.current) return;
    memoFromAddress.current = null;
    openMemo(memoOnScreen);
  }, [memoOnScreen, openMemo]);
  // Another memo, or none: the pad starts clean.
  useEffect(() => { setMemoSig(null); }, [memoPick]);
  const ackMemo = useCallback(async () => {
    if (!memoPick || memoReadOnly || !memoSig) return;
    setMemoBusy(true); setMemoError(null);
    const result = fxp ? { ok: true as const, data: { acknowledgedAt: new Date().toISOString() } } : await source.memo(memoPick, true, memoSig);
    setMemoBusy(false);
    if (!result.ok) { setMemoError(result.error); return; }
    const at = result.data.acknowledgedAt ?? new Date().toISOString();
    setMemoAcked(prev => new Map(prev).set(memoPick, at));
    setMemoSigned(prev => new Map(prev).set(memoPick, memoSig));
    setMemoSig(null);
  }, [memoPick, memoReadOnly, memoSig, fxp, source]);
  const memoPickVM = memoPick ? memoVMs.find(m => m.id === memoPick) ?? null : null;
  // An acknowledged memo opened: its signature is read back once, to draw under "You acknowledged" (their own only —
  // never while viewing a member).
  const pickAcked = !!memoPickVM?.acked;
  useEffect(() => {
    if (!memoPick || !pickAcked || memoReadOnly || fxp || !source.memoSignature || memoSigAsked.current.has(memoPick)) return;
    memoSigAsked.current.add(memoPick);
    const id = memoPick;
    void settleRead(source.memoSignature(id)).then(r => {
      const png = r.ok ? r.data : null;
      if (png) setMemoSigned(prev => (prev.has(id) ? prev : new Map(prev).set(id, png)));
    });
  }, [memoPick, pickAcked, memoReadOnly, fxp, source]);

  // Requests: send one, cancel one still with HR, update one HR returned.
  const openRequest = useCallback((id: string) => {
    setReqError(null);
    setReqPick(id);
    if (fxp || history[id]?.gen === gen) return;
    void source.requestHistory(id).then(r => { if (r.ok) setHistory(prev => ({ ...prev, [id]: { gen, events: r.data } })); });
  }, [fxp, history, source, gen]);
  const submitRequest = useCallback(async (form: FormData): Promise<SubmitOutcome> => {
    if (fxp) { await new Promise(r => setTimeout(r, 250)); return { ok: true, code: "RQ-2610-004" }; }
    const result = await source.submitRequest(form);
    if (!result.ok) return result;
    void source.refresh().then(r => { if (r.ok) setData(r.data); });
    setHistory(prev => { const next = { ...prev }; delete next[result.data.id]; return next; });
    return { ok: true, code: requestCode(result.data) };
  }, [fxp, source]);
  const cancelRequest = useCallback(async () => {
    if (!reqPick || readOnlyView) return;
    if (fxp) { setCancelled(prev => new Set(prev).add(reqPick)); return; }
    setReqBusy(true); setReqError(null);
    const result = await source.cancelRequest(reqPick);
    setReqBusy(false);
    if (!result.ok) { setReqError(result.error); return; }
    setHistory(prev => { const next = { ...prev }; delete next[reqPick]; return next; });
    const refreshed = await source.refresh();
    if (refreshed.ok) setData(refreshed.data);
    void source.requestHistory(reqPick).then(r => { if (r.ok) setHistory(prev => ({ ...prev, [reqPick]: { gen, events: r.data } })); });
  }, [reqPick, readOnlyView, fxp, source, gen]);
  // Edit request → Update (2026-10-10): the three fields changed, sent again as a revision of itself.
  const editRequest = useCallback(async (values: Record<string, string>): Promise<boolean> => {
    // The design preview sends nothing: the fields just close.
    if (fxp) return true;
    const r = myRequests.find(x => x.id === reqPick);
    if (!r || readOnlyView) return false;
    if (!editChanges(r, values).length) return true;
    const problem = editProblem(r, values);
    if (problem) { setReqError(problem); return false; }
    setReqBusy(true); setReqError(null);
    const result = await source.submitRequest(revisionForm(r, values));
    setReqBusy(false);
    if (!result.ok) { setReqError(result.error); return false; }
    setHistory(prev => { const next = { ...prev }; delete next[r.id]; return next; });
    const refreshed = await source.refresh();
    if (refreshed.ok) setData(refreshed.data);
    void source.requestHistory(r.id).then(h => { if (h.ok) setHistory(prev => ({ ...prev, [r.id]: { gen, events: h.data } })); });
    return true;
  }, [fxp, myRequests, reqPick, readOnlyView, source, gen]);
  const updateRequest = useCallback(() => {
    const r = myRequests.find(x => x.id === reqPick);
    if (!r) return;
    setReqPick(null);
    setRevising({ id: r.id, detail: r.detail });
    // A food claim sent back opens the food claim's own form (2026-10-13).
    setReqForm(requestKindOf(r));
  }, [myRequests, reqPick]);

  // Team & capacity: the department's map, read when the page opens.
  const orgRead = useKeyedRead<MemberOrgMap>(context?.subDepartmentId ?? "mine", !fxp && route.screen === "account" && route.pf === "team" && readable, gen,
    () => source.orgMap(context ? { subDepartmentId: context.subDepartmentId } : undefined), track,
    () => source.peek?.<MemberOrgMap>(ask.orgMap(context ? { subDepartmentId: context.subDepartmentId } : undefined)));
  const orgMap = orgRead.value;
  const teamView = useMemo(() => {
    if (fxp) return fxp.team;
    if (!orgMap || !membership) return null;
    const staffId = viewed?.id ?? data.profile.id;
    return teamVM({
      map: orgMap, departmentId: membership.id, subName: membership.name, staffId,
      people: arena?.people ?? [], month: working ?? period, kpi: kpiRule, ownSchemeBrands: ownSchemeBrandCodes(arena?.brands ?? []),
      capacity: membership.capacity, occupied: membership.occupied,
      ranks: new Map(membership.people.map(p => [p.id, p.rank])),
    });
  }, [fxp, orgMap, membership, viewed?.id, data.profile.id, arena?.people, working, period, kpiRule]);

  // The member's own team here — in View as the viewed person's (the Principal's snapshot marks nobody
  // `self`): whom a replacement may name, and whether My income has an overriding side.
  const team = useMemo(() => replaceable(principal && viewed && membership
    ? { ...membership, people: membership.people.map(p => ({ ...p, self: p.id === viewed.id })) } : membership), [principal, viewed, membership]);
  const hasTeam = team.length > 0;
  // My income: the current month unless another is picked — live until the close, fixed after. This month's is Today's read.
  const incKey = `${membershipId}|${context?.staffId ?? ""}|${incMonth}`;
  const asToday = !!todayKey && incMonth === period;
  const inRecent = incMonth === prevMonth || incMonth === period;
  const incNeed = !fxp && onIncome && !!membershipId && readable;
  const pickedIncome = useKeyedRead<MemberIncome>(incKey, incNeed && !asToday, gen, () => source.income(membershipId, incMonth, context), track,
    () => source.peek?.<MemberIncome>(ask.income(membershipId, incMonth, context)));
  const incomeRead = asToday ? todayOwn : pickedIncome;
  // A month outside the two the app holds reads its own bills for Commission by order.
  const incBookRead = useKeyedRead<MemberOrderBook>(incKey, incNeed && !inRecent, gen, () => source.orderBook(membershipId, incMonth, incMonth, context), track,
    () => source.peek?.<MemberOrderBook>(ask.orderBook(membershipId, incMonth, incMonth, context)));
  const incData = incomeRead.value;
  const incBook = inRecent ? recent : incBookRead.value;
  const incomeView = useMemo(() => (fxp ? (hidden ? fxp.income.hidden : fxp.income.shown) : incData ? incomeVM(incData, hidden, hasTeam) : null), [fxp, hidden, incData, hasTeam]);
  const ordersView = useMemo(() => (fxp ? (hidden ? fxp.orders.hidden : fxp.orders.shown)
    : incData ? incomeOrdersVM(incData, incBook, data.bands, hidden) : null), [fxp, hidden, incData, incBook, data.bands]);
  // My honours: the period picked (the month being worked by default), and the one before it for the chip.
  const [honFrom, setHonFrom] = useState<string | null>(null);
  const honStart = periodOf(honKind, honFrom ?? working ?? period, period).from;
  const honWin = useMemo(() => honourWindow(honKind, honStart), [honKind, honStart]);
  const honRange = useMemo(() => {
    const all = [...honWin.prev, ...honWin.months].filter(m => m <= period).sort();
    return all.length ? { from: all[0], until: all[all.length - 1] } : null;
  }, [honWin, period]);
  const honKey = honRange ? `${membershipId}|${context?.staffId ?? ""}|${honRange.from}|${honRange.until}` : "";
  const honRead = useKeyedRead<MemberHonours>(honKey, !fxp && route.screen === "account" && route.pf === "honours" && !!honRange && !!membershipId && readable, gen,
    () => source.honours(membershipId, honRange?.from ?? period, honRange?.until ?? period, context), track,
    () => source.peek?.<MemberHonours>(ask.honours(membershipId, honRange?.from ?? period, honRange?.until ?? period, context)));
  const honoursView = useMemo(() => (fxp ? fxp.honours[honKind]
    : honRead.value ? honoursVM(honRead.value, honKind, honStart, period, membership?.name ?? "your sub-department") : null),
    [fxp, honKind, honRead.value, honStart, period, membership?.name]);

  // Commission scheme: the member's place in it and each brand's ladder. A Principal's view has the viewed
  // person's title and rank, the engine's rate once My income read it, and never their salary.
  const schemeView = useMemo(() => schemeVM({
    name: me.name, ini: me.ini, title: me.title, rank: me.rank,
    membership: principal ? undefined : membership,
    rate: principal ? incData?.month.rate ?? null : undefined,
    director: principal ? director : undefined,
    salary: principal ? undefined : data.profile.salary, bands: data.bands, hidden,
  }), [me.name, me.ini, me.title, me.rank, membership, principal, incData, director, data.profile.salary, data.bands, hidden]);

  // My brand weeks (read only since 2026-10-12): this month and the two before it, newest first, up to this
  // week's weekend and never a later one — where the ERP's Sales Attending puts the person read, else the
  // booth with the most of their bills. This month's Arena carries all three months' (its history's `weeks`).
  const bwMonths = useMemo(() => (arenaToday ? brandWeeksVM(arenaToday, today, arenaToday.selfId || null) : null), [arenaToday, today]);

  // The claim form's choices: the member's fair weekends, HR's rates, their team, the departments.
  // View as reads them too — the forms open on the viewed person's choices (and send nothing).
  const ratesRead = useKeyedRead<ClaimRates>("rates", !fxp && route.screen === "account" && route.pf === "requests" && !(principal && !viewed) && memoryReady, gen,
    () => source.claimRates(), track, () => source.peek?.<ClaimRates>(ask.claimRates()));
  const claimRates = ratesRead.value;
  // The waiting-list form HR set (2026-10-10): its own questions, the signed form it asks for —
  // and the replacement form (2026-10-11, round 2's README 18.5). Read wherever the request form
  // opens: Requests, or Waiting list & replacements when Requests is closed (the app follows the ticks).
  const formsWanted = !fxp && route.screen === "account" && (route.pf === "requests" || route.pf === "track") && !(principal && !viewed) && memoryReady;
  const waitFormRead = useKeyedRead<MemberWaitingForm>("waitForm", formsWanted, gen,
    () => (source.waitingForm ? source.waitingForm() : Promise.resolve({ ok: false as const, error: "Preview data only." })), track,
    () => source.peek?.<MemberWaitingForm>(ask.waitingForm()));
  const waitingForm = waitFormRead.value;
  const replFormRead = useKeyedRead<MemberWaitingForm>("replForm", formsWanted, gen,
    () => (source.replacementForm ? source.replacementForm() : Promise.resolve({ ok: false as const, error: "Preview data only." })), track,
    () => source.peek?.<MemberWaitingForm>(ask.replacementForm()));
  const replacementForm = replFormRead.value;
  // What of a transport claim their title may send (2026-10-31): Outstation by road and an Airbnb stay (HR's
  // *Transport claim* tick), a plane ticket (its *Air ticket claim* tick) — each its own. In View as, the viewed
  // person's title decides.
  const transportParts = transportPartsFor(fxp ? fxp.form.rates : claimRates, me.title);
  const canRoad = transportParts.road;
  const canPlane = transportParts.plane;
  const formOptions: FormOptions = useMemo(() => {
    // The design preview's form on the preview's own day (2026-11-01): a food claim offers last month and this month.
    if (fxp) return { ...fxp.form, today: fxp.form.today ?? today };
    return {
      subName: membership?.name ?? "",
      weeks: claimWeeks([arena, arenaNow, arenaClosed.snapshot], today),
      rates: claimRates ?? { base: "Klang Valley", perSpot: null, perPaxNight: null, groupMaxPax: 3, groupCapPerNight: null, regions: [], fairs: {} },
      members: team,
      departments: data.departments ?? [],
      departmentId: membership?.id ?? "",
      waitingList: waitingChoices(myRequests),
      waitingForm: waitingForm ?? null,
      replacementForm: replacementForm ?? null,
      // The food claim (2026-10-13): a fair day still to come cannot be claimed, nor one another of theirs holds.
      today,
      foodClaims: myRequests,
      // …and a day is claimed in its own month (2026-11-01): a weekend before a month whose fair runs into it comes too.
      foodWeeks: claimWeeks([arena, arenaNow, arenaClosed.snapshot], today, { spill: true }),
      transport: { road: canRoad, plane: canPlane },
      title: me.title ?? null,
    };
  }, [fxp, membership, arena, arenaNow, arenaClosed.snapshot, today, claimRates, team, data.departments, myRequests, waitingForm, replacementForm, canRoad, canPlane, me.title]);
  // Requests' ways to start one: a food claim only in Fair, for a title HR picked (2026-10-13) — sent under the
  // same Create as a claim. In View as, the viewed person's title decides.
  // The design preview's form carries the refresh handoff's food sample (2026-10-14), so its Requests offer it too.
  const foodOpen = foodOpenTo(fxp ? fxp.form.rates : claimRates, membership?.id, me.title);
  // …and a transport claim (Outstation, a plane ticket, an Airbnb stay) only for a title HR ticked for any of it
  // (2026-10-20; the air ticket alone since 2026-10-31).
  const transportOpen = canRoad || canPlane;
  // …and an Other claim (2026-11-07) to whoever may send a claim at all: no title list, no rates.
  const pageKinds = useMemo<RequestKindVM[]>(() => requestKinds.flatMap(k => (k === "claim"
    ? [...(transportOpen ? ["claim"] : []), ...(foodOpen ? ["food"] : []), "other"] as RequestKindVM[]
    : [k])), [requestKinds, foodOpen, transportOpen]);

  // ── pull to refresh: the end of it ──
  // Every read above has started for this pull by now (effects run in order), so everybody's snapshot — the slowest
  // read, and the client runs one Server Action at a time — goes last, behind the screen's own reads. The dot spins
  // until all of them have landed.
  const reloadable = useRef(false);
  useEffect(() => {
    if (!refreshing || pulled.current.gen !== gen) return;
    let stale = false, snapshotOk = true;
    const snapshot = source.refresh().then(r => { snapshotOk = r.ok; if (!stale && r.ok) setData(r.data); });
    void Promise.allSettled([...pulled.current.reads, snapshot]).then(results => {
      if (stale) return;
      // A newer release is live: the server no longer knows this page's actions, so no pull can read again —
      // load the new app (the browser's own pull-to-reload is off). Not over something unsaved: then the note
      // asks for another pull, from a page with nothing open.
      if (results.some(r => r.status === "rejected" && isStaleAppError(r.reason)) && reloadable.current) { reloader.reload(); return; }
      setRefreshing(false);
      // A read that threw (offline, a broken request) or no new snapshot: the page still shows the old data.
      // A read answering "not available" (KPI off, no payroll row) answered the same before — nothing went stale.
      setRefreshFailed(!snapshotOk || results.some(r => r.status === "rejected"));
    });
    return () => { stale = true; };
  }, [refreshing, gen, source]);

  // ── the open: what the phone kept is on screen, the dot spins until the open's own reads land ──
  // Effects run in order, so every read of the first screen has started by the time this runs once the phone's
  // answers are loaded. Nothing kept (a first open, a new phone): nothing to spin over — the screen fills as it did.
  const bootOverKept = booting && memoryReady && (source.kept?.() ?? 0) > 0;
  useEffect(() => {
    if (!booting || !memoryReady) return;
    if (!bootOverKept || gen > 0) { setBooting(false); return; }
    let stale = false;
    void Promise.allSettled([...pulled.current.reads]).then(() => { if (!stale) setBooting(false); });
    return () => { stale = true; };
  }, [booting, memoryReady, bootOverKept, gen]);

  // …and for a screen opened later than the app, from the CRM or a quote: its figures are read now, over what was kept.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!figures || !memoryReady || !source.kept?.()) return;
    let stale = false;
    setOpening(true);
    void Promise.allSettled([...pulled.current.reads]).then(() => { if (!stale) setOpening(false); });
    return () => { stale = true; };
  }, [figures, onToday, memoryReady, source]);

  // The catalogue in the background, once the open's reads are in — only when the phone has none to show. Once:
  // a pull reads it again only on the Quote, never for a warm (it costs the database ~0.6 s).
  const catalogueWarmed = useRef(false);
  useEffect(() => {
    if (booting || catalogueWarm || catalogueWarmed.current || !catalogueNeedsWarm(source, live, data.demo, !!fixture) || !shows(closed, "quote")) return;
    const timer = window.setTimeout(() => { catalogueWarmed.current = true; setCatalogueWarm(true); }, CATALOGUE_WARM_MS);
    return () => window.clearTimeout(timer);
  }, [booting, catalogueWarm, source, live, data.demo, fixture, closed]);
  useEffect(() => {
    if (catalogueWarm && (catalogueRead.value || catalogueRead.error)) setCatalogueWarm(false);
  }, [catalogueWarm, catalogueRead.value, catalogueRead.error]);

  // Back after a while away (2026-10-06): an app left open overnight is read again once on its return, as a pull
  // would. While somebody is looking at it, nothing changes on its own.
  const latestPull = useRef({ pullRefresh, refreshing });
  latestPull.current = { pullRefresh, refreshing };
  useEffect(() => {
    if (data.demo || fixture) return;
    let hiddenAt: number | null = null;
    const back = () => {
      if (hiddenAt !== null && Date.now() - hiddenAt >= RETURN_REFRESH_MS && !latestPull.current.refreshing) latestPull.current.pullRefresh();
      hiddenAt = null;
    };
    const visibility = () => { if (document.visibilityState === "hidden") hiddenAt = Date.now(); else back(); };
    const shown = (e: PageTransitionEvent) => { if (e.persisted) back(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pageshow", shown);
    return () => { document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pageshow", shown); };
  }, [data.demo, fixture]);

  const signOut = () => { const f = document.createElement("form"); f.method = "post"; f.action = "/member/signout"; document.body.appendChild(f); f.submit(); };

  // ── layout ──
  const quotePanel = quote.sheet !== null || quote.cartOpen || quote.allOpen || quote.previewOpen;
  const profilePanel = route.screen === "account" && (coPick !== null || honPlace !== null || personPick !== null || reqPick !== null || reqForm !== null || memoPickVM !== null || pfDateOpen || schemeOpen || pwOpen || emailOpen || itFormOpen || itPickVM !== null);
  // Change password: the login is a person's own (the layout hands the action only then), and it is their own Profile —
  // not a member viewed, not the demo.
  const ownPassword = changePassword && !viewed && !data.demo && !fixture ? changePassword : null;
  const ownEmail = requestEmail && !viewed && !data.demo && !fixture ? requestEmail : null;
  const anyPanel = sheet !== null || dateOpen || soPick !== null || tiersOpen || fairsOpen || champOpen || quotePanel || profilePanel
    || shareOrder !== null || sharePick !== null || notMineOrder !== null || notMinePick !== null;
  // A pull only from the page itself — never while a sheet is up — and never on the preview's fixtures,
  // nor on the Product List, which holds its edits until Save.
  // Nor in the CRM (`onCrm`), which reads itself every 5 s and scrolls inside its own lists: a pull listener there (a non-passive
  // touchmove) made every scroll in it wait for the page's script (the owner, 2026-10-14: "在 revenue app 很順滑，在 crm 就卡").
  const pullable = !data.demo && !fixture && !anyPanel && !nfOpen && !vaOpen && !onProducts && !onCrm;
  // A reload for a newer release loses nothing: no sheet or form open.
  reloadable.current = pullable;
  // View as takes the page column's place too (the prototype's `vaPE` opens the rail). The Product List
  // keeps the whole column and makes room inside itself instead (`shift`).
  const rail = desk && !onProducts && (nfOpen || anyPanel || (route.screen === "quote" && quoteSends && !irQuote) || vaOpen);
  const productShell = useMemo<ProductShell>(() => ({
    shift: desk && (nfOpen || sheet !== null || vaOpen),
    department: membershipId,
    closePanels: () => { setSheet(null); setNfOpen(false); setVaOpen(false); },
    setDraft: draft => { productDraft.current = draft; },
  }), [desk, nfOpen, sheet, vaOpen, membershipId]);
  // The phone's header — the sub-department, the bell, Profile — is Today's. With Today closed to them, the
  // page the app opens on carries it (2026-10-11): nowhere else on a phone switches sub-department or rings.
  const atHome = route.screen === home && route.pf === null && route.ins === "main" && route.arena === "hub";
  const showHeader = route.screen === "today" || route.screen === "calc" || (home !== "today" && atHome);
  // Profile's glow runs up into the status bar until the page scrolls (or View as covers it, or the header sits above it).
  const onCard = !irQuote && route.screen === "account" && !route.pf; // the clock stands on Profile's card, IR's on no colour
  const pastCard = usePageScroll(pageScroll, p => onCard && p.compact);
  const statusBg = onCard && !pastCard && !vaOpen && !showHeader ? "var(--rv-peach)" : "var(--rv-page)";
  // …and the phone's own status bar with it (components/pwa/status-bar.ts, 2026-10-17); the CRM paints its own while open.
  useStatusBar(statusBg, live && !desk && !onCrm);
  const screenVars = {
    "--status-bg": irQuote ? "transparent" : statusBg, // IR: the light behind the page runs up under the clock
    "--status-h": live ? "env(safe-area-inset-top, 0px)" : android ? "38px" : "54px",
  } as CSSProperties;

  // ── Quote: step 1, step 2 and the desktop calculator share one set of props ──
  const toCalc = () => { if (quote.items && !quote.readOnly) { quote.setCartOpen(false); goScreen("calc"); } };
  const calcProps: CalcProps = {
    vm: quote.vm,
    brandName: quote.catalog?.name ?? "",
    cart: quote.cart,
    fee: quote.fee,
    kpiEach: Object.fromEntries((quote.catalog?.kpis ?? []).map(k => [k.key, k.price])),
    onPress: quote.press,
    onNext: quote.applyNext,
    onBump: quote.bump,
    onFee: quote.setFee,
    onProducts: () => goScreen("quote"),
  };
  const customer: CustomerQuote | null = quote.confirmed ? customerQuote(quote.cart, quote.confirmed, quote.quotedBuild) : null;
  const onQuote = route.screen === "quote" || route.screen === "calc";

  let page: ReactNode;
  // IR Quote (2026-11-05): on a computer it fills the app's column under the app's own sidebar and top bar; on a phone it
  // is the whole screen, with the handoff's own header and bottom bar (`irqLayer`).
  const irqReadOnly = (principal && !!route.staff) || !quoteSends;
  const irqOverCrm = irqSettings && irqFrom === "crm" && onCrm && !desk && !!crm;
  const irqOn = !onProducts && !irqOverCrm && (irqSettings || (route.screen === "quote" && irQuote));
  if (irqOn && irqSettings) {
    page = (
      <div className={desk ? s.irqColumn : s.irqLayer}>
        <IrQuoteSettingsScreen phone={!desk} inApp={desk} rootH="100%" readOnly={!!viewed} offline={data.demo || fixture ? { name: me.name } : undefined}
          onNav={irqNav} onBack={() => setIrqSettings(false)} onPreview={irqPreviewOpen} />
      </div>
    );
  } else if (irqOn) {
    page = (
      <div className={desk ? s.irqColumn : s.irqLayer}>
        <IrQuoteScreen inApp={desk} rootH="100%" readOnly={irqReadOnly} preview={irqPreview} offline={data.demo || fixture ? { name: me.name } : undefined}
          onNav={irqNav} onSettings={productList ? openIrqSettings : undefined} onClosePreview={() => goScreen("quote")} />
      </div>
    );
  } else if (onProducts) {
    page = <ProductShellContext.Provider value={productShell}>{children}</ProductShellContext.Provider>;
  } else if (route.screen === "today") {
    // Today's figures are this month's: a tap opens Insight and the Arena on this month too.
    const insightThisMonth = (view: InsightView) => { setInsKind("monthly"); setInsFrom(period); setBillWeek(null); toInsight(view); };
    const arenaThisMonth = (board?: Board) => {
      setArKind("monthly"); setArFrom(period); setArSub("total");
      goScreen("arena", board ? { arena: "board", board } : {});
    };
    // A page their ticks close is not opened from here: its figures stay, Your Arena goes (2026-10-11).
    const insightOpen = shows(closed, "insight"), arenaOpen = shows(closed, "arena");
    page = <Today model={todayVM} hidden={hidden || incomeShut} actions={{
      toggleHide: incomeShut ? undefined : () => setHidden(!hidden),
      openMetric: insightOpen ? key => insightThisMonth(contsBrand ? "main" : key === "sales" ? "bills" : key === "margin" ? "brand" : "kpi") : undefined,
      openTodo: todo,
      openOrders: insightOpen ? () => insightThisMonth(contsBrand ? "main" : "bills") : undefined,
      openArena: arenaOpen ? () => arenaThisMonth() : undefined,
      openBoard: arenaOpen ? board => arenaThisMonth(board) : undefined,
    }} />;
  } else if (route.screen === "insight") {
    // A person's pages (Insight › My team › a person, 2026-11-03) go back to their page; the reader's own to Insight.
    const of = personId;
    const who = of ? personWho || undefined : undefined;
    const back = () => toInsight("main", "counted", of);
    const openDate = () => setDateOpen(true);
    const toTeam = () => { setInsTab("team"); toInsight("main"); };
    // The whole sub-department (2026-10-25 — "点按过去看全部人的"): a member's row views them on Insight — their own
    // bills of the same period, read-only, as Profile's View as. A member's My team (2026-11-03): that person's own
    // Insight, read-only, under ‹ My team.
    const openPerson = deptSource ? (staffId: string) => { setInsTab("personal"); goScreen("insight", { staff: staffId, department: membershipId }); }
      : teamOpens ? (staffId: string) => toInsight("main", "counted", staffId) : undefined;
    if (contsBrand) {
      // IR and DC have one page (2026-12-26): an address naming My sales orders, KPI items or a brand's margin opens it.
      const orders = { openOrder: setSoPick, linkOrder: setLinkDoc }, failed = !contsBook && !!contsRead.error;
      page = of ? (
        <PersonPage vm={null} name={personName} title={personTitle} dateLabel={insDateLabel} failed={failed || personOff} onBack={toTeam}
          actions={{ openDate, toBills: back, toKpi: back, toWaiting: back, openBrand: back }}>
          {contsPerson && <ContsOrders vm={contsPerson} period={insDateLabel} actions={orders} />}
        </PersonPage>
      ) : <ContsInsight vm={contsMine} team={contsPeople} tab={insTab} dateLabel={insDateLabel} failed={failed} whole={whole} actions={{ ...orders, openDate, setTab: setInsTab, openPerson }} />;
    } else if (route.ins === "bills") {
      page = <BillsPage vm={of ? personBills : insBills} dateLabel={insDateLabel} status={billStatus} week={billWeek} onStatus={setBillStatus} onWeek={setBillWeek}
        onBill={setSoPick} onBack={back} onDate={openDate} whole={of ? undefined : whole} who={who} />;
    } else if (route.ins === "kpi") {
      page = <KpiPage vm={of ? personKpi : insKpi} dateLabel={insDateLabel} onBill={setSoPick} onBack={back} onDate={openDate} who={who} />;
    } else if (route.ins === "brand") {
      page = <BrandPage vm={of ? personBrand : insBrandVM} dateLabel={insDateLabel} onBrand={code => { setInsBrand(code); setTiersOpen(false); }}
        onTiers={() => setTiersOpen(true)} onBill={setSoPick} onBack={back} onDate={openDate} who={who} />;
    } else if (of) {
      page = <PersonPage vm={personMain} name={personName} title={personTitle} dateLabel={insDateLabel} failed={person.failed || personOff}
        onBack={toTeam} actions={{
          openDate,
          toBills: () => toInsight("bills", "counted", of),
          toKpi: () => toInsight("kpi", "counted", of),
          toWaiting: () => toInsight("bills", "waiting", of),
          openBrand: code => { setInsBrand(code); toInsight("brand", "counted", of); },
        }} />;
    } else {
      page = <InsightMain vm={insMain} tab={insTab} dateLabel={insDateLabel} whole={whole} actions={{
        openDate, setTab: setInsTab,
        toBills: () => toInsight("bills"),
        toKpi: () => toInsight("kpi"),
        toWaiting: () => toInsight("bills", "waiting"),
        openBrand: code => { setInsBrand(code); toInsight("brand"); },
        openPerson,
      }} />;
    }
  } else if (route.screen === "arena") {
    const toHub = () => goScreen("arena", { arena: "hub" });
    if (route.arena === "record") {
      page = <ArenaRecord vm={recordVM} onBack={toHub} />;
    } else if (route.arena === "board" && boardVM) {
      page = <ArenaBoard vm={boardVM} kind={arKind} dateLabel={arDateLabel} actions={{
        back: toHub,
        openDate: () => setDateOpen(true),
        setKind: setArenaKind,
        setSub: setArSub,
        setBrand: setArBrand,
        openChamp: () => setChampOpen(true),
        openFairs: () => setFairsOpen(true),
        openFoot: shows(closed, "insight") ? () => toInsight("brand") : undefined,
      }} />;
    } else {
      page = <ArenaHub vm={hubVM} kind={arKind} onKind={setArenaKind}
        onBoard={board => { setArSub("total"); goScreen("arena", { arena: "board", board }); }}
        onRecord={() => goScreen("arena", { arena: "record" })} />;
    }
  } else if (onQuote && !quote.catalog) {
    page = catalogueWaiting
      ? <div className={qs.page} role="status"><p className={qs.recentEmpty}>Loading the catalogue…</p></div>
      : <div className={qs.page}><p className={qs.recentEmpty}>No brands are set up for quotes in {membership?.name ?? "this sub-department"} yet.</p></div>;
  } else if (route.screen === "quote" && quote.catalog) {
    page = <QuoteProducts catalog={quote.catalog} memory={quote.memory} onBrand={() => openSheet("brand")} onSet={quote.applySet}
      onAll={quote.openAll} onFrameOnly={quote.openFrameOnly} onAccOnly={quote.openAccOnly} />;
  } else if (route.screen === "calc" && quote.catalog) {
    page = <QuoteCalc {...calcProps} />;
  } else if (route.screen === "account") {
    const back = () => goScreen("account");
    const pf = route.pf;
    // Team & capacity too (2026-10-25): its chart is drawn round one person — viewing nobody, it said "Loading your team…"
    // for ever.
    const pick = principal && !viewed && !fxp && pf !== "memos" && pf !== "crm" && pf !== "rooms" && pf !== "tests" && pf !== "library" && pf !== "it" && pf !== "itdesk" && pf !== null;
    if (pick) {
      page = <PickSomebody title={pf === "income" || pf === "incOrders" ? "My income" : pf === "honours" ? "My honours" : pf === "brandWeeks" ? "My brand weeks" : pf === "docs" ? "Documentation" : pf === "track" ? "Waiting list & replacements" : pf === "team" ? "Team & capacity" : "Requests"}
        onBack={back} onViewAs={() => setVaOpen(true)} />;
    } else if (pf === "income") {
      page = <IncomePage vm={incomeView} hidden={hidden} message={incomeRead.error} onBack={back} onPeriod={() => setPfDateOpen(true)} onToggleHide={() => setHidden(!hidden)}
        onOrders={() => goScreen("account", { pf: "incOrders" })} onMonth={p => { setIncPeriod(p); if (mainRef.current) mainRef.current.scrollTop = 0; }} />;
    } else if (pf === "incOrders") {
      page = <IncomeOrdersPage vm={ordersView} tab={coTab} message={incomeRead.error} onTab={t => { setCoTab(t); setCoPick(null); }} onBack={() => goScreen("account", { pf: "income" })}
        onPeriod={() => setPfDateOpen(true)} onRow={setCoPick} />;
    } else if (pf === "honours") {
      page = <HonoursPage vm={honoursView} kind={honKind} message={honRead.error} onKind={k => { setHonKind(k); setHonFrom(null); setHonPlace(null); }} onBack={back}
        onPeriod={() => setPfDateOpen(true)} onPlace={setHonPlace} />;
    } else if (pf === "team") {
      page = <TeamPage vm={teamView} onBack={back} onPerson={setPersonPick} />;
    } else if (pf === "requests") {
      page = <RequestsPage rows={reqRows} filter={reqFilter} kinds={pageKinds} planeOnly={canPlane && !canRoad} onFilter={setReqFilter} onBack={back}
        onNew={k => { setRevising(null); setReqForm(k); }} onOpen={openRequest} />;
    } else if (pf === "track") {
      // A new one: on Requests, or — Requests closed to them — its form at once; neither when they may not send it.
      page = <TrackPage vm={trackView} segment={trackSeg} onSegment={setTrackSeg} onBack={back} onOpen={openRequest}
        onNew={!sends(closed, "track") ? undefined : shows(closed, "requests") ? () => goScreen("account", { pf: "requests" })
          : () => { setRevising(null); setReqForm(trackSeg); }} />;
    } else if (pf === "rooms") {
      page = <RoomsPage {...rooms.page} onBack={back} />;
    } else if (pf === "docs") {
      page = (
        <DocsPage
          docs={docs.docs}
          personal={docs.personal}
          message={docs.message}
          personalMessage={docs.personalMessage}
          opening={docs.opening}
          onBack={back}
          onOpen={docs.open}
          onOpenPersonal={docs.openPersonal}
        />
      );
    } else if (pf === "tests") {
      page = <TestsPage api={trainingApi} rights={trainingRights} readOnly={readOnlyView && !!viewed} onBack={back} />;
    } else if (pf === "library") {
      page = <LibraryPage api={trainingApi} rights={trainingRights} readOnly={readOnlyView && !!viewed} onBack={back} onSeen={setLibNew} />;
    } else if (pf === "crm" && crm) {
      // The CRM is the signed-in account's own (the Principal: the Control panel), whoever is being viewed.
      // On a computer the Control panel draws the app's frame itself (CRM Desktop rev 1): its greeting, bell and links are these.
      page = <IrSimple.Provider value={irQuote}><CrmApp live={!initialData.demo} salesperson={data.profile.name} desk={desk} open={crmOpen} onReady={() => setCrmReady(true)}
        view={crmBrandsOfView(membership?.code || membership?.name)} viewSub={membership?.id ?? null} onViewOf={crmViewOf} viewSwap={crmViewSwap}
        onExit={exitCrm} onQuoteSettings={!desk && productList ? openIrqFromCrm : undefined} deskApp={desk ? {
        greeting: fixture?.greeting ?? greeting(), subName: membership?.name ?? "", dateLine: `${longDayLabel(today)} · ${quarterLabel(today)}`,
        bellUnread: nfCount > 0 || nf.items.some(n => n.unread), notifCount: nfCount,
        go: screen => goScreen(screen), openNotifications: openNotif, openBell: toggleNotif, openSubDept, signOut,
        // The CRM's 4a frame draws this sidebar's rows itself (2026-10-18): the same screens, counts and switcher.
        hidden: hiddenScreens, crmUnread: crmUnread ?? 0,
        products: productList ? { group: productList.group, onOpen: openProducts } : null,
        modules: principal ? { current: "revenue_member", onPick: id => pickModule(id as ModuleId) }
          : crossViews.length > 1 ? { current: "crm", label: "CRM", rows: crossViews.map(v => [v.key, v.label] as const),
            onPick: id => { const to = crossViews.find(v => v.key === id); if (to && device === "live") window.location.assign(to.href); } }
          : null,
      } : undefined} /></IrSimple.Provider>;
    } else if (pf === "memos") {
      page = <MemosPage memos={memoVMs} tab={memoTab} onTab={setMemoTab} onBack={back} onOpen={openMemo} />;
    } else if (pf === "it" || pf === "itdesk") {
      const all = pf === "itdesk" && itDeskOn;
      page = <ItPage mode={all ? "all" : "mine"} mine={itReadOnly ? [] : it.mine} desk={itReadOnly ? [] : it.desk} deskOn={itDeskOn} newCount={itReadOnly ? 0 : it.newCount}
        error={itReadOnly ? "Exit View as to read and send your own requests." : all ? it.deskError : it.mineError} filter={itFilter} readOnly={itReadOnly} onFilter={setItFilter}
        onMode={m => { setItFilter("all"); goScreen("account", { pf: m === "all" ? "itdesk" : "it" }); }} onBack={back}
        onNew={() => setItFormOpen(true)} onOpen={setItPick} />;
    } else if (pf === "brandWeeks") {
      page = <BrandWeeksPage months={bwMonths} viewing={!!context} onBack={back} />;
    } else {
      page = <ProfileMain vm={docs.unseen || libNew ? { ...profileVM, badges: { ...profileVM.badges, ...(docs.unseen ? { docs: String(docs.unseen) } : {}), ...(libNew ? { library: libNew > 99 ? "99+" : String(libNew) } : {}) } } : profileVM} hidden={hidden} closedRows={closedRows} push={!data.demo && !viewed} itReadOnly={!data.demo && !fixture && !!viewed} actions={{
        open: (key: WorkKey) => goScreen("account", { pf: key }),
        scheme: shows(closed, "scheme") ? () => setSchemeOpen(true) : undefined,
        brandWeeks: shows(closed, "brandWeeks") ? () => goScreen("account", { pf: "brandWeeks" }) : undefined,
        toggleHide: incomeShut ? undefined : () => setHidden(!hidden),
        signOut,
        viewAs: principal && !viewed ? () => setVaOpen(true) : undefined,
        changePassword: ownPassword ? () => setPwOpen(true) : undefined,
        changeEmail: ownEmail ? () => setEmailOpen(true) : undefined,
        itSupport: !viewed && !data.demo && !fixture ? () => goScreen("account", { pf: "it" }) : undefined,
      }} look={irQuote ? irLook : undefined} views={live && !desk && principal && !viewed ? { current: "revenue_member", pick: pickModule } : null} />;
    }
  } else {
    page = <Pending screen={route.screen} />;
  }
  // The CRM on a phone, with Quotation settings over it when they were opened from it (v4 notes/18-B): one wrapper always,
  // so the CRM is never drawn afresh as they open and close; hidden, not unmounted, under them.
  // Until the app has measured itself it is also the server's drawing on a COMPUTER, where crm.module.css shows a phone CRM
  // as a 430px phone in the middle — the owner, 2026-11-27, a reload of the desktop CRM: "跳出来一个像中间的电话 screen 这样
  // 闪过零点几秒". `data-crm-unmeasured` keeps it from a computer's screen until then (shell.module.css); a phone shows it
  // from the first paint, as before. In its place a computer sees the CRM's own frame (crm/desk/DeskLoading — the owner,
  // the same night: "relaod time , change to crm frame"), as loading.tsx's frame drew it before and the CRM will after.
  if (onCrm && crm && !desk) {
    page = (<>
      <div style={{ display: "contents", visibility: irqOverCrm ? "hidden" : undefined }} aria-hidden={irqOverCrm || undefined} data-crm-unmeasured={deskMeasured ? undefined : ""}>{page}</div>
      {!deskMeasured && <div className={s.crmLoadingDesk}><DeskLoading line="Loading your customers…" /></div>}
      {irqOverCrm && (
        <div className={s.irqLayer}>
          <IrQuoteSettingsScreen phone inApp={false} rootH="100%" readOnly={!!viewed} offline={data.demo || fixture ? { name: me.name } : undefined}
            onNav={irqNav} onBack={() => setIrqSettings(false)} onPreview={irqPreviewOpen} />
        </div>
      )}
    </>);
  }
  // What a bill's ⋯ does. The share sheets take the bill sheet's place: it is a peek, and a tap in a sheet above it would
  // close it anyway.
  const orderActions: OrderActions = {
    canShare: !personId && !fixture && !data.demo && !!source.shareSend && !closed.sends.includes("requests"),
    request: soRequest ? { id: soRequest.id, status: shareStatus(soRequest).text } : null,
    onShare: () => { setShareOrder(soBill); setSoPick(null); }, onRequest: id => { setSharePick(id); setSoPick(null); },
    canNotMine: !personId && !fixture && !data.demo && !!source.notMineSend && !closed.sends.includes("requests"),
    notMine: soNotMine ? { id: soNotMine.id, status: notMineStatus(soNotMine).text } : null,
    onNotMine: () => { setNotMineOrder(soBill); setSoPick(null); }, onNotMineRequest: id => { setNotMinePick(id); setSoPick(null); },
    canAdjust: adjustOpen, onAdjust: () => { setRatioOrder(soBill); setSoPick(null); },
  };
  // The CRM on a computer takes the whole column, as the Product List does (2026-10-12).
  const deskCrm = desk && route.screen === "account" && route.pf === "crm" && !!crm;

  const screen = (
    <div ref={screenRef} className={`${s.screen} ${live ? s.screenLive : s.screenFramed} ${rail ? s.rail : ""}`} style={screenVars} data-platform={android ? "android" : "ios"}>
      {!live && device !== "desktop" && <StatusBar android={android} />}
      <DeskAside active={route.screen} count={nfCount} notifOpen={nfOpen} me={me} hidden={hiddenScreens} home={home} onGo={goScreen} onQuote={() => (irQuote ? goScreen("quote") : openSheet("brand"))}
        onNotif={toggleNotif} onProfile={() => goScreen("account")}
        products={productList ? { group: productList.group, onOpen: openProducts } : null}
        quoteSettings={productList ? { on: irqOn && irqSettings, onOpen: openIrqSettings } : null}
        it={itDesk && itDeskOn ? { group: itDesk.group, count: it.newCount, on: route.screen === "account" && route.pf === "itdesk", onOpen: () => goScreen("account", { pf: "itdesk" }) } : null}
        modules={principal ? { current: "revenue_member", onPick: pickModule } : null}
        crm={crm ? { unread: crmUnread ?? 0, onOpen: openCrm } : null} />
      <DeskHeader greet={fixture?.greeting ?? greeting()} me={me} subName={membership?.name ?? ""} dateLine={`${longDayLabel(today)} · ${quarterLabel(today)}`}
        unread={nfCount > 0 || nf.items.some(n => n.unread)} onSubDept={openSubDept} onNotif={toggleNotif}
        onSignOut={() => { const f = document.createElement("form"); f.method = "post"; f.action = "/member/signout"; document.body.appendChild(f); f.submit(); }} />
      {viewed && <ViewingAsBar me={me} onSwitch={() => setVaOpen(true)} onExit={() => goScreen("account", { staff: "" })} />}
      {/* The first open asks once whether this phone gets notifications (2026-10-11, the user) — not the Principal's, as Profile's row. */}
      {live && !principal && !data.demo && !fixture ? <PushAsk app="revenue" save={savePushFromBrowser} trouble={reportPushTrouble} /> : null}
      {showHeader && (
        <MobileHeader scroll={pageScroll} back={route.screen === "calc"} subName={membership?.name ?? ""} count={nfCount} me={me}
          crm={crm && route.screen !== "calc" ? { unread: crmUnread ?? 0, onOpen: openCrm } : null}
          onLogo={() => goScreen(home)} onBack={() => goScreen("quote")} onSubDept={openSubDept} onBell={openNotif}
          onProfile={() => goScreen("account")} />
      )}
      <PullRefresh target={mainRef} enabled={pullable} refreshing={refreshing || bootOverKept || opening} failed={refreshFailed} onRefresh={pullRefresh} />
      <main ref={mainRef} className={`${s.main} ${onProducts || irqOn ? s.mainProducts : ""} ${deskCrm ? s.mainCrm : ""} ${onCrm ? s.mainHeld : ""}`} onScroll={e => pageScroll.to(e.currentTarget.scrollTop)}>
        {page}
      </main>
      {route.screen === "quote" && quote.catalog && quoteSends && !irQuote && (
        <ProductsDock items={quote.items} itemsText={itemsText(quote.cart, quote.catalog.name)} open={quote.cartOpen} onBag={quote.toggleCart} onSetPrice={toCalc} />
      )}
      {route.screen === "calc" && quote.catalog && <CalcDock ready={!!customer} onPreview={() => { if (customer) quote.setPreviewOpen(true); }} />}
      <BottomNav active={route.screen} page={`${route.screen}/${route.pf ?? ""}/${route.ins}/${route.arena}/${route.board}`} android={android} live={live} hidden={hiddenScreens} onGo={goScreen} onQuote={() => (irQuote ? goScreen("quote") : openSheet("brand"))} />
      <SubDeptSheet open={sheet === "sd"} options={subOptions} current={membership?.id ?? ""} onClose={() => setSheet(null)}
        onPick={pickView} />
      <Notifications open={nfOpen} summary={nfSummaryVM} tab={nfTab} groups={nfGroupsVM}
        onTab={setNfTab} onClose={() => setNfOpen(false)} onReadAll={() => setReadAll(true)} onOpen={openNotifItem} />
      <BrandPicker open={sheet === "brand"} brands={brandList} current={quote.brand} onQuote={onQuote} cartItems={quote.items}
        onClose={() => setSheet(null)} onPick={code => { quote.setBrand(code); goScreen("quote"); }} />
      {onQuote && quote.catalog && !irQuote && (
        <>
          <DeskCalc show={desk && route.screen === "quote" && !anyPanel && !nfOpen && quoteSends} {...calcProps} />
          <AllModelsSheet open={quote.allOpen} catalog={quote.catalog} cart={quote.cart} query={quote.query} onQuery={quote.setQuery}
            onClose={() => quote.setAllOpen(false)} onModel={quote.openModel} />
          <CartSheet open={quote.cartOpen && quote.cart.length > 0} cart={quote.cart} brandName={quote.catalog.name} itemsText={itemsText(quote.cart, quote.catalog.name)}
            onClose={() => quote.setCartOpen(false)} onClear={quote.clearCart} onBump={quote.bump} onRemove={quote.remove} onSetPrice={toCalc} />
          <ProductSheet sheet={quote.sheet} catalog={quote.catalog} memory={quote.memory} cart={quote.cart} build={quote.build} readOnly={quote.readOnly}
            readOnlyLabel={principal && route.staff ? undefined : "View only"}
            actions={{
              close: quote.closeSheet, patch: quote.patch, patchFrame: quote.patchFrame, openBf: quote.openBf, editBf: quote.editBf,
              removeBf: quote.removeBf, backToMattress: quote.backToMattress, applyFrame: quote.applyFrame, add: quote.addSheet,
            }} />
          <CustomerQuoteSheet open={quote.previewOpen} quote={customer} brandName={quote.catalog.name} onClose={() => quote.setPreviewOpen(false)} />
        </>
      )}
      {route.screen === "insight" && (
        <>
          <DateSheet open={dateOpen} kind={insKind} options={fixture?.insight?.dateOptions ?? dateOptions} selected={insPeriod.from}
            onKind={kind => { setInsKind(kind); setInsFrom(null); setBillWeek(null); }}
            onPick={o => { setInsFrom(o.period.from); setBillWeek(null); setDateOpen(false); }} onClose={() => setDateOpen(false)} />
          {route.ins === "brand" && !contsBrand && <TiersSheet open={tiersOpen} vm={insBrandVM} onClose={() => setTiersOpen(false)} />}
          {contsBrand ? (
            <>
              <ContsOrderSheet open={contsSo !== null} vm={contsSo} onClose={() => setSoPick(null)} {...orderActions} error={unlinkError}
                onLink={() => { setLinkDoc(contsOrder?.doc ?? null); setSoPick(null); }}
                onUnlink={linkReadOnly || !contsOrder ? undefined : () => void unlinkChat(contsOrder.doc)} onChat={crm ? openChat : undefined} />
              <LinkChatSheet order={linkOrder} readOnly={linkReadOnly} search={findChats} onLink={linkChat} onLinked={chatLinked} onClose={() => setLinkDoc(null)} />
            </>
          ) : route.ins !== "main" && <OrderSheet open={soPick !== null && soVM !== null} vm={soVM} onClose={() => setSoPick(null)} {...orderActions} />}
        </>
      )}
      {route.screen === "arena" && route.arena === "board" && boardVM && (
        <>
          <DateSheet open={dateOpen} kind={arKind} options={arDateOptions} selected={arPeriod.from} segmented={false} ctx={boardVM.title}
            themeClass={boardThemeClass(arBoard)} onPick={o => { setArFrom(o.period.from); setDateOpen(false); }} onClose={() => setDateOpen(false)} />
          {boardVM.fair && <FairsSheet open={fairsOpen} fair={boardVM.fair} dateLabel={arDateLabel} onClose={() => setFairsOpen(false)} />}
          {route.board === "champ" && <ChampSheet open={champOpen} champ={boardVM.rank?.champ ?? null} onClose={() => setChampOpen(false)} />}
        </>
      )}
      {route.screen === "account" && !route.pf && !desk && (
        <ProfileMini scroll={pageScroll} name={profileVM.name} ini={profileVM.ini} title={profileVM.title} rank={profileVM.rank} />
      )}
      {route.screen === "account" && (
        <>
          {(route.pf === "income" || route.pf === "incOrders") && (
            <DateSheet open={pfDateOpen} kind="monthly" options={periodOptions("monthly", period, monthState)} selected={incMonth} segmented={false} ctx="My income"
              onPick={o => { setIncPeriod(o.period.from); setPfDateOpen(false); }} onClose={() => setPfDateOpen(false)} />
          )}
          {route.pf === "incOrders" && <CommissionSheet open={coPick !== null} vm={coPick ? ordersView?.sheets[coPick] ?? null : null} onClose={() => setCoPick(null)} />}
          {route.pf === "honours" && (
            <DateSheet open={pfDateOpen} kind={honKind} options={periodOptions(honKind, period, monthState)} selected={honStart} segmented={false} ctx="My honours"
              onPick={o => { setHonFrom(o.period.from); setHonPlace(null); setPfDateOpen(false); }} onClose={() => setPfDateOpen(false)} />
          )}
          {route.pf === "honours" && <HonourSheet open={honPlace !== null} place={honPlace} vm={honoursView} periodLabel={honoursView?.periodLabel ?? ""} onClose={() => setHonPlace(null)} />}
          {route.pf === "team" && <PersonSheet open={personPick !== null} vm={personPick ? teamView?.sheets[personPick] ?? null : null} onClose={() => setPersonPick(null)} />}
          {(route.pf === "requests" || route.pf === "track") && (
            <>
              <RequestSheet open={reqPick !== null && reqIsClaim} vm={reqIsClaim ? reqDetail : null} busy={reqBusy} error={reqError}
                onCancel={() => void cancelRequest()} onUpdate={updateRequest} onClose={() => setReqPick(null)} />
              <RequestInfoSheet open={reqPick !== null && reqKind !== null && !reqIsClaim} vm={!reqIsClaim ? reqDetail : null} busy={reqBusy} error={reqError}
                onSave={editRequest} onCancel={() => void cancelRequest()} onClose={() => { setReqPick(null); setReqError(null); }} />
              <RequestForm kind={reqForm} options={formOptions} revising={revising} readOnly={readOnlyView} onSubmit={submitRequest}
                formLink={fxp ? undefined : source.waitingFormLink} replFormLink={fxp ? undefined : source.replacementFormLink}
                onClose={() => { setReqForm(null); setRevising(null); }} />
            </>
          )}
          {route.pf === "rooms" && (
            <>
              <RoomBookSheet {...rooms.book} />
              <RoomViewSheet {...rooms.view} />
            </>
          )}
          {(route.pf === "it" || route.pf === "itdesk") && (
            <>
              <ItRequestForm open={itFormOpen && !itReadOnly} readOnly={itReadOnly} onSubmit={it.submit} onClose={() => setItFormOpen(false)} />
              <ItRequestSheet open={itPickVM !== null} request={itPickVM} canEdit={!!itDesk?.edit} readOnly={itReadOnly} onNote={it.note}
                sign={source.itSign} openFile={openItFile} onClose={() => setItPick(null)} />
            </>
          )}
          {route.pf === "memos" && <MemoSheet open={memoPickVM !== null} memo={memoPickVM} busy={memoBusy} readOnly={memoReadOnly} error={memoError}
            signature={memoSig} signed={memoPick && !memoReadOnly ? memoSigned.get(memoPick) ?? null : null} onSign={setMemoSig}
            onAck={() => void ackMemo()} onClose={() => setMemoPick(null)}
            onFile={memoPick && source.memoFile && !fxp ? mode => openMemoFile(memoPick, mode) : undefined} />}
          {!route.pf && shows(closed, "scheme") && <SchemeSheet open={schemeOpen} vm={schemeView} onClose={() => setSchemeOpen(false)} />}
          {!route.pf && ownPassword && <PasswordSheet open={pwOpen} onClose={() => setPwOpen(false)} change={ownPassword} />}
          {!route.pf && ownEmail && <EmailSheet open={emailOpen} onClose={() => setEmailOpen(false)} actions={ownEmail} />}
        </>
      )}
      {principal && <ViewAsPage open={vaOpen} query={vaQuery} groups={vaGroups} onQuery={setVaQuery} onPick={pickVa} onClose={() => setVaOpen(false)} />}
      <ShareOrderSheet open={shareOrder !== null} orderId={shareOrder} ownerName={me.name} readOnly={readOnlyView} load={loadShare}
        onSend={sendShare} onOpenRequest={r => { shares.put(r); setShareOrder(null); setSharePick(r.id); }} onClose={() => setShareOrder(null)} />
      <ShareRequestSheet open={sharePick !== null} request={sharePickVM} staffId={shareStaff} readOnly={readOnlyView}
        error={sharePick && !sharePickVM ? shares.error ?? (shares.list ? "That share request is not there any more." : null) : null}
        onAnswer={answerShare} onWithdraw={withdrawShare} onClose={() => setSharePick(null)} />
      <NotMineSheet open={notMineOrder !== null} orderId={notMineOrder} readOnly={readOnlyView} load={loadNotMine} onSend={sendNotMine}
        onOpenRequest={r => { notMines.put(r); setNotMineOrder(null); setNotMinePick(r.id); }} onClose={() => setNotMineOrder(null)} />
      <CommRatioSheet open={ratioOrder !== null} orderId={ratioOrder} readOnly={adjustReadOnly} load={loadRatio} onSave={saveRatio}
        onSaved={ratioSaved} onClose={() => setRatioOrder(null)} />
      <NotMineRequestSheet open={notMinePick !== null} request={notMinePickVM} readOnly={readOnlyView}
        error={notMinePick && !notMinePickVM ? notMines.error ?? (notMines.list ? "That request is not there any more." : null) : null}
        onWithdraw={withdrawNotMine} onClose={() => setNotMinePick(null)} />
    </div>
  );

  const frame = device === "ios" ? s.frameIos : device === "android" ? s.frameAndroid : device === "desktop" ? s.frameDesk : "";
  return (
    <div ref={appRef} className={`${base.root} ${s.app} ${live ? s.appLive : ""}`} data-revenue-app data-rv-look={irQuote ? "ir" : "own"} style={!live ? { width: device === "desktop" ? 1440 : device === "android" ? 410 : 414 } : undefined}>
      {live ? screen : <div className={`${s.frame} ${frame}`}>{screen}</div>}
      {switching?.to === "crm" && (
        <ViewSwitchCurtain from="Revenue" to="CRM" ready={crmReady} screen={screenRef}
          onSwap={() => {
            goScreen("account", { pf: "crm" });
            setCrmFrom(switching.from);
          }}
          onDone={() => setSwitching(null)} />
      )}
      {switching?.to === "revenue" && (
        <ViewSwitchCurtain back from="CRM" to="Revenue" ready screen={screenRef} press={switching.press}
          onSwap={leaveCrm} onDone={() => setSwitching(null)} />
      )}
    </div>
  );
}

/** Screens not rebuilt yet in this branch — replaced tab by tab. */
function Pending({ screen }: { screen: Screen }) {
  return <div style={{ padding: "24px 20px", color: "var(--rv-sub)", fontSize: "calc(14px * var(--rv-type))" }}>{screen} — being rebuilt.</div>;
}
