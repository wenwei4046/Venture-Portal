import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberDemo } from "@/lib/member/demo";
import type { MemberArenaSnapshot } from "@/lib/member/arena";
import type { MemberOrderBook } from "@/lib/member/order-book";
import type { MemberData, MemberInsightBlock, MemberMembership } from "@/lib/member/types";
import type { RevenueSource } from "./source";
import { useProductShell } from "./product-shell";
import RevenueApp from "./RevenueApp";

const nav = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/member/products",
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => nav.router,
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

class NoResize { observe() {} unobserve() {} disconnect() {} }

const seat = (id: string, name: string, rank: string, rate: number): MemberMembership => ({
  id, schemeId: `s-${id}`, name, code: name.toUpperCase(), title: "Revenue Director", rank, rate, calculator: id === "fair",
  effective: "2026-01-01", capacity: id === "fair" ? 28 : null, occupied: 25, director: true,
  people: [{ id: "anna", name: "ANNA", title: "Team Leader", rank: "Rank A", parentId: null, self: false }],
});

function peter(): MemberData {
  return { ...memberDemo(), demo: false, memos: [], requests: [], incomes: [],
    profile: { id: "peter", userId: "u-peter", name: "PETER", email: "peter@x", salary: 3000 },
    memberships: [seat("dc", "DC", "", 0), seat("fair", "Fair", "Rank SS", 0.12), seat("ir", "IR", "", 0)] };
}

const block: MemberInsightBlock = {
  membershipId: "fair", schemeId: "s-fair", department: "Fair", title: "Revenue Director", rank: "Rank SS", rankSort: 70, director: true,
  me: { staffId: "peter", name: "PETER", sales: 0, held: 0, orders: 0, kpiQty: 0, marginRevenue: 0, marginCost: 0, blindOrders: 0, lastOrder: null },
  team: { sales: 930_294, held: 0, orders: 170, kpiQty: 0, marginRevenue: 900_000, marginCost: 560_000, blindOrders: 0 },
  target: null, boards: [], downline: [], orders: [],
};

function book(from: string, through: string): MemberOrderBook {
  return { from, through, asOf: "2026-10-14T04:00:00Z", paysFrom: "2026-09", closedMonths: [], brandWeeks: {}, orders: [] };
}

function arena(membershipId: string, period: string): MemberArenaSnapshot {
  const score = { held: 0, orders: 3, kpiQty: 0, blindOrders: 0, brands: {} };
  return {
    principalView: false, membershipId, department: "Fair", selfId: "peter",
    period, window: "monthly", from: `${period}-01`, through: `${period}-14`, asOf: "2026-10-14T04:00:00Z", live: true,
    people: [{ id: "anna", name: "ANNA", self: false, sales: 120_000, marginRevenue: 100_000, marginCost: 60_000, ...score },
      { id: "ben", name: "BEN", self: false, sales: 90_000, marginRevenue: 90_000, marginCost: 50_000, ...score }],
    brands: [], brandWeeks: null, weekLocks: [], tiers: [],
    history: { asOf: "2026-10-14T04:00:00Z", provisional: true, events: [], unassignedOrders: 0, unassignedSales: 0, championship: { status: "pending", reason: "" } },
  };
}

function source() {
  const none = vi.fn(async () => ({ ok: false as const, error: "not in this test" }));
  return {
    refresh: vi.fn(async () => ({ ok: true as const, data: peter() })),
    insight: vi.fn(async () => ({ ok: true as const, data: { period: "2026-10", asOf: "2026-10-14T04:00:00Z", live: true, blocks: [block] } })),
    kpi: none, orgMap: none, insightRange: none, quote: none, memo: none, requestHistory: none,
    cancelRequest: none, income: none, departmentIncome: none, honours: none, claimRates: none,
    memoReceipts: vi.fn(async () => ({ ok: true as const, data: [] })),
    orderBook: vi.fn(async (_sub: string, from: string, until: string) => ({ ok: true as const, data: book(from, until) })),
    arena: vi.fn(async (membershipId: string, period: string) => ({ ok: true as const, data: arena(membershipId, period) })),
    submitRequest: vi.fn(async (form: FormData) => { void form; return { ok: false as const, error: "not in this test" }; }),
  } satisfies RevenueSource;
}


beforeEach(() => { nav.router.push.mockReset(); nav.router.replace.mockReset(); vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// The Product List is the view's own (2026-12-26 — the user: "分开 DC View, IR view, fair view"): the address names the view.
function List() {
  const shell = useProductShell();
  return <><output aria-label="List of">{shell.department}</output><button onClick={() => shell.setDraft({ dirty: true, saving: false })}>Type a price</button></>;
}
async function open(search: string, data = peter()) {
  window.history.replaceState({}, "", `/member/products${search}`);
  const live = { ...source(), refresh: vi.fn(async () => ({ ok: true as const, data })) };
  render(<RevenueApp initialData={data} initialSearch={search} today="2026-10-14" source={live} productList={{ group: "PRINCIPAL", audience: "Principal only" }}><List /></RevenueApp>);
  await act(async () => {});
}
const listOf = () => screen.getByRole("status", { name: "List of" }).textContent;
async function pick(name: string) {
  fireEvent.click(screen.getAllByRole("button", { name: "Switch sub-department" })[0]);
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
  await act(async () => {});
}

describe("the Product List by view", () => {
  it("opens another view's list when the view is switched", async () => {
    await open("?department=fair&tab=combos");
    expect(listOf()).toBe("fair");
    expect(nav.router.replace).not.toHaveBeenCalled();
    await pick("IR");
    expect(nav.router.push).toHaveBeenCalledExactlyOnceWith("/member/products?department=ir", { scroll: false });
    expect(listOf()).toBe("ir");
  });

  it("asks first when a price is not saved, and stays when told to", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await open("?department=fair");
    fireEvent.click(screen.getByRole("button", { name: "Type a price" }));
    await pick("IR");
    expect(confirm).toHaveBeenCalledOnce();
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(listOf()).toBe("fair");
  });

  it("reads a bare link as Fair's, and as their own for somebody not in Fair", async () => {
    await open("?tab=modular");
    expect(listOf()).toBe("fair");
    expect(nav.router.replace).toHaveBeenLastCalledWith("/member/products?tab=modular&department=fair", { scroll: false });
    cleanup();
    await open("", { ...peter(), memberships: [seat("ir", "IR", "", 0)] });
    expect(listOf()).toBe("ir");
    expect(nav.router.replace).toHaveBeenLastCalledWith("/member/products?department=ir", { scroll: false });
  });
});
