import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberDemo } from "@/lib/member/demo";
import type { MemberData } from "@/lib/member/types";
import type { RevenueSource } from "./source";
import { RETURN_REFRESH_MS } from "./shell/pull-refresh";
import { PROFILE_VIEWS, readRoute, showsFigures } from "./route";
import RevenueApp from "./RevenueApp";

// What is not on the screen is not read (2027-01-02, Loo: "只读现在看的 tab，其他 tab 打开才读"). Until then the app read the
// sub-department's figures and worked out the month's commission whatever it was opened on, and again at every return to it: for
// somebody answering a customer in the CRM, or pricing a quote, all of it for nothing.
const nav = vi.hoisted(() => ({ router: { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/member",
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => nav.router,
}));
vi.mock("../crm/CrmApp", () => ({ default: () => <p>The CRM</p> }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const channel = { on: () => channel, subscribe: () => channel };
    return { realtime: { setAuth: async () => {} }, getChannels: () => [], channel: () => channel, removeChannel: async () => "ok" };
  },
}));
vi.mock("@/app/(member)/member/actions", () => ({}));
vi.mock("@/app/(member)/member/rooms-actions", () => ({}));
vi.mock("@/app/(member)/member/docs-actions", () => ({}));
vi.mock("@/app/(member)/member/it-actions", () => ({}));
vi.mock("@/app/(member)/member/share-actions", () => ({}));
vi.mock("@/app/(member)/member/not-mine-actions", () => ({}));
vi.mock("@/app/(member)/member/comm-ratio-actions", () => ({}));
vi.mock("@/app/(member)/member/arena-actions", () => ({}));
vi.mock("@/app/(member)/member/kpi-summary-actions", () => ({}));
vi.mock("@/app/(member)/member/batch-actions", () => ({}));
class NoResize { observe() {} unobserve() {} disconnect() {} }

const TODAY = "2026-10-05";
/** `settled`: their September is paid, so the bell has news of it. */
const member = (settled = false): MemberData => {
  const demo = memberDemo();
  return { ...demo, demo: false, memos: [], requests: [], incomes: settled ? [{ ...demo.incomes[0], schemeId: "fair-scheme", period: "2026-09", status: "applied" }] : [] };
};

let opened = {} as RevenueSource;
function open(search: string, data = member(), kept = 0) {
  const reads: string[] = [];
  const no = { ok: false as const, error: "not in this test" };
  const say = (what: string) => vi.fn(async () => { reads.push(what); return no; });
  const source = {
    refresh: vi.fn(async () => { reads.push("snapshot"); return { ok: true as const, data }; }),
    insight: say("insight"), kpi: say("kpi"), income: say("income"), insightRange: say("range"),
    orderBook: vi.fn(async (_sub: string, from: string, until: string) => { reads.push("book"); return { ok: true as const, data: { from, through: until, asOf: "", paysFrom: "2026-09", closedMonths: [], brandWeeks: {}, orders: [] } }; }),
    arena: vi.fn(async (_m: string, period: string, _w: string, _c?: unknown, options?: { history?: boolean }) => { reads.push(`arena ${period}${options?.history === false ? " places" : ""}`); return no; }),
    crmUnread: vi.fn(async () => { reads.push("unread"); return { ok: true as const, data: 3 }; }),
    orgMap: say("map"), quote: say("quote"), memo: say("memo"), requestHistory: say("history"), submitRequest: say("submit"), cancelRequest: say("cancel"),
    claimRates: say("rates"), honours: say("honours"), departmentIncome: say("department"), memoReceipts: say("receipts"),
    // The phone's kept answers load first, as in the live app: nothing is asked before.
    ready: Promise.resolve(), peek: () => undefined, keep: () => {}, kept: () => kept,
  } as unknown as RevenueSource;
  opened = source;
  window.history.replaceState({}, "", `/member${search}`);
  render(<RevenueApp initialData={data} initialSearch={search} today={TODAY} source={source} />);
  return reads;
}
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
/** To another of the app's screens, as Back and a link do. */
const go = async (search: string) => {
  await act(async () => { window.history.pushState({}, "", `/member${search}`); window.dispatchEvent(new PopStateEvent("popstate")); });
  await settle();
};
const away = async (ms: number) => {
  const at = (state: string) => act(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state }); document.dispatchEvent(new Event("visibilitychange")); });
  at("hidden");
  vi.setSystemTime(Date.now() + ms);
  at("visible");
  await settle();
};
const since = (reads: string[]) => { const was = reads.splice(0); return was.sort(); };

const CRM = "?page=account&view=crm";
/** What Today shows: the two months' bills, this month's figures, KPI and boards, and the commission worked out. */
const TODAYS = ["arena 2026-10", "book", "income", "insight", "kpi"];

beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});

describe("the app reads what is on the screen", () => {
  it("Today: everything it shows, each once", async () => {
    const reads = open("");
    await settle();
    expect(since(reads)).toEqual([...TODAYS, "unread"].sort());
  });

  it.each([["the CRM", CRM], ["the Quote", "?page=quote"], ["the calculator", "?page=calc"], ["Profile", "?page=account"], ["the memos", "?page=account&view=memos"]])(
    "opened on %s: none of it, nor the month's commission, and none at a return after a while", async (_name, search) => {
      const reads = open(search);
      await settle();
      expect(since(reads).filter(r => r !== "unread")).toEqual([]);
      await away(RETURN_REFRESH_MS + 1);
      expect(since(reads).filter(r => r !== "unread")).toEqual(["snapshot"]);
    });

  it("from the CRM to Today: read as it is opened, once; to and fro, not again", async () => {
    const reads = open(CRM);
    await settle(); since(reads);
    await go("");
    expect(since(reads).filter(r => r !== "unread")).toEqual(TODAYS);
    await go(CRM); await go(""); await go("?page=quote"); await go("");
    expect(since(reads).filter(r => r !== "unread")).toEqual([]);
  });

  it("back after a while on the CRM: nothing behind it; Today then reads afresh", async () => {
    const reads = open("");
    await settle();
    await go(CRM); since(reads);
    await away(RETURN_REFRESH_MS + 1);
    expect(since(reads).filter(r => r !== "unread")).toEqual(["snapshot"]);
    await go("");
    expect(since(reads).filter(r => r !== "unread")).toEqual(TODAYS);
  });

  it("says so while it reads what a screen shows, opened from the CRM over what the phone kept", async () => {
    const land: (() => void)[] = [];
    open(CRM, member(), 5);
    await settle();
    expect(screen.queryByText("Refreshing…")).toBeNull();
    vi.mocked(opened.insight!).mockImplementation(() => new Promise(r => { land.push(() => r({ ok: false, error: "not in this test" })); }));
    await go("");
    expect(screen.getByText("Refreshing…")).toBeInTheDocument();
    land.forEach(l => l());
    await settle();
    expect(screen.queryByText("Refreshing…")).toBeNull();
  });

  it("the Arena and Insight read the figures they show, never the commission, which is Today's and My income's", async () => {
    for (const search of ["?page=arena", "?page=insight"]) {
      const reads = open(search);
      await settle();
      const asked = since(reads);
      expect(asked).toEqual(expect.arrayContaining(["arena 2026-10", "book", "kpi"]));
      expect(asked).not.toContain("income");
      cleanup();
    }
  });

  it("My income after Today: this month's commission is worked out once for the two; opened alone, once", async () => {
    const reads = open("");
    await settle(); since(reads);
    await go("?page=account&view=income");
    expect(since(reads)).not.toContain("income");
    cleanup();
    const alone = open("?page=account&view=income");
    await settle();
    expect(since(alone).filter(r => r === "income")).toHaveLength(1);
  });

  it("the settled month's places are read while they are news, without the fairs; marked read, only as the bell opens", async () => {
    const first = open(CRM, member(true));
    await settle();
    expect(since(first)).toContain("arena 2026-09 places");
    cleanup();
    localStorage.setItem(`rv-results-read-${member().profile.userId}-2026-09`, "true");
    const again = open(CRM, member(true));
    await settle(); await settle();
    expect(since(again).filter(r => r !== "unread")).toEqual([]);
  });

  it("every page of Profile's says whether it shows them", () => {
    const shown = PROFILE_VIEWS.filter(pf => showsFigures({ screen: "account", pf }));
    expect(shown.sort()).toEqual(["brandWeeks", "honours", "incOrders", "income", "requests", "team"]);
    expect(showsFigures(readRoute("?page=account"))).toBe(false);
    expect(["", "?page=insight", "?page=arena"].every(s => showsFigures(readRoute(s)))).toBe(true);
  });
});
