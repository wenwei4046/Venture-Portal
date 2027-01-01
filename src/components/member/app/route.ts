"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Where the app is — the prototype's `screen` plus the page inside it. Kept in
 * the address bar (`?page=…&view=…`) so Back, a reload and a shared link all
 * land on the same page; sheets stay in component state.
 */
export type Screen = "today" | "quote" | "calc" | "insight" | "arena" | "account" | "products";

/**
 * The Product List (2026-10-08): a page of its own, not a `?page=` of the app —
 * the server renders it only for an account holding `product_list`. Its own
 * query (`tab`, `q`) belongs to it and survives the app's writes.
 */
export const PRODUCTS_PATH = "/member/products";
const PRODUCT_PARAMS = ["tab", "q"];
/** `it`: IT support — one's own requests; `itdesk`: everybody's, for IT requests · View (2026-10-20). */
export type ProfileView = "income" | "incOrders" | "honours" | "team" | "requests" | "track" | "rooms" | "docs" | "tests" | "library" | "crm" | "memos" | "brandWeeks" | "it" | "itdesk";
export type InsightView = "main" | "bills" | "kpi" | "brand";
export type ArenaView = "hub" | "board" | "record";
export type Board = "sales" | "margin" | "kpi" | "champ";

export interface Route {
  screen: Screen;
  /** Profile's page; null = Profile itself. */
  pf: ProfileView | null;
  ins: InsightView;
  arena: ArenaView;
  board: Board;
  /** The sub-department (`comm_sub_departments.id`); empty = the first membership. */
  department: string;
  /** Principal only: whom the app is viewed as. */
  staff: string;
  /**
   * Insight › My team › a person (2026-11-03): whose Insight pages are open — somebody the member's My team lists
   * (`?of=<staff id>`); absent = the member's own. Insight's only.
   */
  of?: string;
}

const STAFF_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Which of Profile's pages show the sub-department's own figures: its bills, Insight, the Arena (2027-01-02). A new page says
 * which it is: what it does not show is not read behind it.
 */
const FIGURES: Record<ProfileView, boolean> = {
  income: true, incOrders: true, honours: true, team: true, requests: true, brandWeeks: true,
  track: false, rooms: false, docs: false, tests: false, library: false, crm: false, memos: false, it: false, itdesk: false,
};
/** The screens that show them: they are read as one of these is opened, never behind the CRM, a quote or the Product List. */
export function showsFigures({ screen, pf }: Pick<Route, "screen" | "pf">): boolean {
  return screen === "account" ? pf !== null && FIGURES[pf] : screen === "today" || screen === "insight" || screen === "arena";
}

/** The app's screens an address can name, and Profile's pages — every one has a box in People › Permissions or a reason not to (permission-tabs-coverage.test). */
export const SCREENS: Screen[] = ["today", "quote", "calc", "insight", "arena", "account"];
export const PROFILE_VIEWS: ProfileView[] = ["income", "incOrders", "honours", "team", "requests", "track", "rooms", "docs", "tests", "library", "crm", "memos", "brandWeeks", "it", "itdesk"];
const PF = PROFILE_VIEWS;
const INS: InsightView[] = ["bills", "kpi", "brand"];
const BOARDS: Board[] = ["sales", "margin", "kpi", "champ"];
/** The old app's pages, so a bookmark or a memo link still lands. */
const LEGACY: Record<string, Partial<Route>> = {
  income: { screen: "account", pf: "income" },
  team: { screen: "account", pf: "team" },
  requests: { screen: "account", pf: "requests" },
  memos: { screen: "account", pf: "memos" },
};

export function readRoute(search: string): Route {
  const q = new URLSearchParams(search);
  // A tapped memo's notice from before 2026-10-17 (`/member?memo=<id>`) names no page: its page is Profile › Memos.
  const memoOnly = !q.get("page") && !!q.get("memo");
  const page = memoOnly ? "account" : q.get("page") ?? "today";
  const view = memoOnly ? "memos" : q.get("view") ?? "";
  const base: Route = { screen: "today", pf: null, ins: "main", arena: "hub", board: "sales", department: q.get("department") ?? "", staff: q.get("staff") ?? "" };
  if (LEGACY[page]) return { ...base, ...LEGACY[page] };
  const screen = (SCREENS as string[]).includes(page) ? (page as Screen) : "today";
  const board = (BOARDS as string[]).includes(q.get("board") ?? "") ? (q.get("board") as Board) : "sales";
  const of = screen === "insight" ? q.get("of") ?? "" : "";
  return {
    ...base,
    screen,
    pf: screen === "account" && (PF as string[]).includes(view) ? (view as ProfileView) : null,
    ins: screen === "insight" && (INS as string[]).includes(view) ? (view as InsightView) : "main",
    arena: screen === "arena" && (view === "board" || view === "record") ? view : "hub",
    board,
    ...(STAFF_ID.test(of) ? { of } : {}),
  };
}

export function writeRoute(route: Route, base: string): string {
  const url = new URL(base);
  const q = new URLSearchParams();
  const onProducts = url.pathname === PRODUCTS_PATH;
  if (route.screen !== "today" && route.screen !== "products") q.set("page", route.screen);
  const view = route.screen === "account" ? route.pf : route.screen === "insight" && route.ins !== "main" ? route.ins
    : route.screen === "arena" && route.arena !== "hub" ? route.arena : null;
  if (view) q.set("view", view);
  if (route.screen === "arena" && route.arena === "board") q.set("board", route.board);
  if (route.screen === "insight" && route.of) q.set("of", route.of);
  if (route.department) q.set("department", route.department);
  if (route.staff) q.set("staff", route.staff);
  const keep = new URL(base).searchParams;
  for (const key of ["device", "fixture", ...(onProducts ? PRODUCT_PARAMS : [])]) { const v = keep.get(key); if (v) q.set(key, v); }
  url.search = q.toString();
  return url.toString();
}

/** Where the app's own screen `route` lives: `/member?…`, whichever page the browser is on now. */
export function appHref(route: Route, origin: string): string {
  const url = new URL(writeRoute(route, `${origin}/member`));
  return `${url.pathname}${url.search}`;
}

/**
 * Where a visit to the app is filed (2026-10-22 — the app's use reaches Last seen and Activity, shell/useVisits.ts): its
 * screen and the page inside it, never whom it is viewed as nor the sub-department — `/member`, `/member?page=quote`,
 * `/member?page=account&view=memos`; the Product List at its own path.
 */
export function visitPath(route: Route): string {
  if (route.screen === "products") return PRODUCTS_PATH;
  const q = new URLSearchParams();
  if (route.screen !== "today") q.set("page", route.screen);
  const view = route.screen === "account" ? route.pf : route.screen === "insight" && route.ins !== "main" ? route.ins
    : route.screen === "arena" && route.arena !== "hub" ? route.arena : null;
  if (view) q.set("view", view);
  const search = q.toString();
  return search ? `/member?${search}` : "/member";
}

/** The Product List, keeping the sub-department the app is on (View as ends there: the list is the account's own). */
export function productsHref(route: Pick<Route, "department">): string {
  return route.department ? `${PRODUCTS_PATH}?department=${encodeURIComponent(route.department)}` : PRODUCTS_PATH;
}

/**
 * The route, kept in step with the address bar. `write: false` moves the app
 * without touching the address — for a move the router itself makes, leaving
 * the Product List's page for one of the app's screens.
 */
export function useRoute(initial: string): [Route, (next: Partial<Route>, replace?: boolean, write?: boolean) => void] {
  const [route, setRoute] = useState<Route>(() => readRoute(initial));
  const latest = useRef(route);
  latest.current = route;
  useEffect(() => {
    const sync = () => setRoute(readRoute(window.location.search));
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const go = useCallback((next: Partial<Route>, replace = false, write = true) => {
    const merged = { ...latest.current, ...next };
    const href = writeRoute(merged, window.location.href);
    if (write && href !== window.location.href) window.history[replace ? "replaceState" : "pushState"](window.history.state, "", href);
    latest.current = merged;
    setRoute(merged);
  }, []);
  return [route, go];
}
