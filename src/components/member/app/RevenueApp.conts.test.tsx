import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberDemo } from "@/lib/member/demo";
import type { ContsBook, ContsCustomer } from "@/lib/member/conts-book";
import type { MemberData, MemberInsightBlock, MemberMembership } from "@/lib/member/types";
import type { RevenueSource } from "./source";
import { LIM, STAN, book, order } from "./insight/conts/conts-orders.fixture";
import RevenueApp from "./RevenueApp";

// IR's and DC's Insight is over The Conts ERP's sales orders (2026-12-26 — the user: "只需要 track：1. Sales order 2. Sales
// amount 3. Payment status"), and an order's ⋯ links it to the CRM's chat ("去 linkage with 其中一个 chat 或者 contact").
const nav = vi.hoisted(() => ({ router: { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/member", useSearchParams: () => new URLSearchParams(window.location.search), useRouter: () => nav.router }));
vi.mock("@/app/(member)/member/actions", () => ({}));
vi.mock("@/app/(member)/member/rooms-actions", () => ({}));
vi.mock("@/app/(member)/member/docs-actions", () => ({}));
vi.mock("@/app/(member)/member/it-actions", () => ({}));
vi.mock("@/app/(member)/member/share-actions", () => ({}));
vi.mock("@/app/(member)/member/not-mine-actions", () => ({}));
vi.mock("@/app/(member)/member/comm-ratio-actions", () => ({}));
vi.mock("@/app/(member)/member/arena-actions", () => ({}));
vi.mock("@/app/(member)/member/kpi-summary-actions", () => ({}));
const crm = vi.hoisted(() => ({ opened: [] as unknown[] }));
vi.mock("../crm/CrmApp", () => ({ default: ({ open, onExit }: { open?: unknown; onExit: () => void }) => { crm.opened.push(open); return <button onClick={onExit}>Leave the CRM</button>; } }));
class NoResize { observe() {} unobserve() {} disconnect() {} }

const dc: MemberMembership = {
  id: "dc", schemeId: "s-dc", name: "DC", code: "DC", title: "Team Leader", rank: "Rank B", rate: 0.08, calculator: false, effective: "2026-01-01", capacity: 10, occupied: 2,
  people: [{ id: LIM, name: "LIM YAU WEI", title: "Team Leader", rank: "Rank B", parentId: null, self: true }, { id: STAN, name: "STANLEY", title: "Revenue Specialist", rank: "Rank E", parentId: LIM, self: false }],
};
const member = (over: Partial<MemberData> = {}): MemberData => ({ ...memberDemo(), demo: false, memos: [], requests: [], incomes: [], profile: { id: LIM, userId: "u-lim", name: "LIM YAU WEI", email: "lim@x", salary: 3500 }, memberships: [dc], ...over });
const principal = () => member({ principalView: true, profile: { id: "principal", userId: "u-p", name: "Principal", email: "p@x", salary: null } });
const block: MemberInsightBlock = {
  membershipId: "dc", schemeId: "s-dc", department: "DC", title: "Team Leader", rank: "Rank B", rankSort: 40, target: null, boards: [], orders: [],
  me: { staffId: LIM, name: "LIM YAU WEI", sales: 0, held: 0, orders: 0, kpiQty: 0, marginRevenue: 0, marginCost: 0, blindOrders: 0, lastOrder: null },
  downline: [{ staffId: STAN, name: "STANLEY", title: "Revenue Specialist", uplineId: LIM, depth: 1, sales: 0, held: 0, orders: 0, kpiQty: 0, marginRevenue: 0, marginCost: 0, blindOrders: 0, lastOrder: null }],
};
const WONG: ContsCustomer = { id: "c-wong", name: "Mr Wong", channel: "whatsapp", ad: "Video ad · Skyline launch", since: "2026-12-03T02:00:00Z", phone: "60123", status: "won", holder: "LIM YAU WEI", linked: false };

function source(over: { link?: { ok: true; data: unknown } | { ok: false; error: string }; books?: ContsBook[] } = {}) {
  const none = vi.fn(async () => ({ ok: false as const, error: "not in this test" }));
  const books = [...(over.books ?? [book()])];
  return {
    refresh: vi.fn(async () => ({ ok: true as const, data: member() })),
    insight: vi.fn(async () => ({ ok: true as const, data: { period: "2026-12", asOf: "2026-12-26T04:00:00Z", live: true, blocks: [block] } })),
    contsBook: vi.fn(async (sub: string, context?: { staffId: string }, whole?: boolean) => { void sub; void context; void whole; return { ok: true as const, data: books.length > 1 ? books.shift()! : books[0] }; }),
    contsCustomers: vi.fn(async (brand: string, query: string) => { void brand; return { ok: true as const, data: query === "nobody" ? [] : [WONG] }; }),
    contsLink: vi.fn(async (doc: string, contact: string | null) => { void doc; void contact; return over.link ?? { ok: true as const, data: {} }; }),
    shareSend: none, notMineSend: none, teamBook: none, teamKpi: none,
    kpi: none, orderBook: none, orgMap: none, insightRange: none, arena: none, quote: none, memo: none, requestHistory: none, cancelRequest: none, income: none, departmentIncome: none,
    departmentInsight: none, departmentBook: none, departmentArena: none, honours: none, claimRates: none, memoReceipts: vi.fn(async () => ({ ok: true as const, data: [] })), submitRequest: none,
  } satisfies RevenueSource;
}

beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); crm.opened = []; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function open(search: string, data: MemberData, live = source(), props: { crm?: boolean } = { crm: true }) {
  window.history.replaceState({}, "", `/member${search}`);
  render(<RevenueApp initialData={data} initialSearch={search} today="2026-12-26" source={live} {...props} />);
  await act(async () => {});
  return live;
}
const sheet = (name: string) => within(screen.getByRole("dialog", { name }));

describe("IR's and DC's Insight", () => {
  it("is the ERP's sales orders: the sales, the 1st and last payments, each order — and no margin, no KPI", async () => {
    const live = await open("?page=insight&department=dc", member());
    expect(live.contsBook).toHaveBeenCalledWith("dc", undefined, false);
    expect(screen.getByText("My sales")).toBeInTheDocument();
    expect(screen.getByText("RM 141,449.50")).toBeInTheDocument();
    expect(screen.getByText("Balance commission")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Wong, TC-SO-2612-008, RM 85,594, 1st payment part paid/ })).toBeInTheDocument();
    expect(screen.queryByText(/margin/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/KPI/)).not.toBeInTheDocument();
  });

  it("opens an address of a page it has none of — My sales orders, a brand's margin — on the same page", async () => {
    await open("?page=insight&view=brand&department=dc", member());
    expect(screen.getByRole("heading", { name: "Insight" })).toBeInTheDocument();
    expect(screen.getByText("My sales")).toBeInTheDocument();
  });

  it("My team lists the people under the reader, and a tap opens that person's orders", async () => {
    await open("?page=insight&department=dc", member());
    fireEvent.click(screen.getByRole("button", { name: "My team" }));
    expect(screen.getByText("RM 183,379.50")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View STANLEY" }));
    await act(async () => {});
    expect(screen.getByRole("heading", { name: "STANLEY" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ms Mei Fong, TC-SO-2612-005/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "My team" }));
    expect(screen.getByRole("button", { name: "View STANLEY" })).toBeInTheDocument();
  });

  it("the Principal viewing nobody reads everybody's; a sub-department with no ERP of its own keeps its Insight", async () => {
    const live = await open("?page=insight&department=dc", principal());
    expect(live.contsBook).toHaveBeenCalledWith("dc", undefined, true);
    expect(screen.getByText("DC sales")).toBeInTheDocument();
    cleanup();
    const fair = await open("?page=insight&department=fair", member({ memberships: [{ ...dc, id: "fair", code: "FAIR", name: "Fair" }] }));
    expect(fair.contsBook).not.toHaveBeenCalled();
  });

  it("says the orders could not be read, never no sales", async () => {
    const live = source();
    live.contsBook.mockResolvedValue({ ok: false, error: "x" } as never);
    await open("?page=insight&department=dc", member(), live);
    expect(screen.getByText(/could not be read/)).toBeInTheDocument();
  });
});

describe("Link to chat", () => {
  it("from an order's ⋯: the likely customers, one picked, linked — and the sheet says whose it is before the next read", async () => {
    let answer: (v: unknown) => void = () => {};
    const live = source();
    await open("?page=insight&department=dc", member(), live);
    fireEvent.click(screen.getByRole("button", { name: /^Wong, TC-SO-2612-008/ }));
    fireEvent.click(sheet("Sales order").getByRole("button", { name: "More actions" }));
    live.contsBook.mockImplementation(() => new Promise(r => { answer = r as never; }) as never);
    fireEvent.click(sheet("Sales order").getByRole("menuitem", { name: "Link to chat" }));
    const pick = await waitFor(() => sheet("Link to chat").getByRole("radio", { name: /Mr Wong/ }));
    expect(live.contsCustomers).toHaveBeenCalledWith("dc", "", { customer: "Wong", seller: LIM });
    expect(pick).toHaveTextContent("WhatsApp · 3 Dec · Video ad · Skyline launch");
    expect(sheet("Link to chat").getByRole("button", { name: "Pick the customer" })).toBeDisabled();
    fireEvent.click(pick);
    await act(async () => { fireEvent.click(sheet("Link to chat").getByRole("button", { name: "Link to Mr Wong" })); });
    expect(live.contsLink).toHaveBeenCalledWith("TC-SO-2612-008", "c-wong");
    // Its sheet again, with the chat — the read that follows has not answered yet.
    expect(sheet("Sales order").getByRole("button", { name: "Open Mr Wong’s chat" })).toHaveTextContent("WhatsApp · Video ad · Skyline launch · since 3 Dec");
    await act(async () => { answer({ ok: true, data: book([order({ doc: "TC-SO-2612-008", total: 85_594, chat: { contact: "c-wong", by: "LIM YAU WEI", at: "", who: { name: "Mr Wong (CRM)", channel: "whatsapp", ad: "", since: "2026-12-03T02:00:00Z" } } })]) }); });
    expect(sheet("Sales order").getByRole("button", { name: "Open Mr Wong (CRM)’s chat" })).toBeInTheDocument();
  });

  it("searches as it is typed; a refusal is said in words and nothing changes", async () => {
    const live = await open("?page=insight&department=dc", member(), source({ link: { ok: false, error: "This order is from Dream Crafter. Link one of its own customers." } }));
    fireEvent.click(screen.getAllByRole("button", { name: "Link to chat" })[0]);
    const link = sheet("Link to chat");
    fireEvent.change(link.getByRole("searchbox"), { target: { value: "nobody" } });
    await waitFor(() => expect(link.getByText("No customer by that name or phone.")).toBeInTheDocument());
    fireEvent.change(link.getByRole("searchbox"), { target: { value: "wong" } });
    fireEvent.click(await waitFor(() => link.getByRole("radio", { name: /Mr Wong/ })));
    await act(async () => { fireEvent.click(link.getByRole("button", { name: "Link to Mr Wong" })); });
    expect(link.getByText(/Link one of its own customers/)).toBeInTheDocument();
    expect(live.contsBook).toHaveBeenCalledTimes(1);
  });

  it("an order already linked: its ⋯ changes the chat or takes it off, and a tap opens the chat in the CRM once", async () => {
    const chat = { contact: "c-wong", by: "LIM YAU WEI", at: "2026-12-20T00:00:00Z", who: { name: "Mr Wong", channel: "whatsapp" as const, ad: "", since: "2026-12-03T02:00:00Z" } };
    const live = await open("?page=insight&department=dc", member(), source({ books: [book([order({ doc: "TC-SO-2612-008", total: 85_594, chat })])] }));
    fireEvent.click(screen.getByRole("button", { name: /^Wong, TC-SO-2612-008/ }));
    fireEvent.click(sheet("Sales order").getByRole("button", { name: "More actions" }));
    expect(sheet("Sales order").getAllByRole("menuitem").map(m => m.textContent)).toEqual(["Change chat", "Remove link", "Share order", "Not my order"]);
    await act(async () => { fireEvent.click(sheet("Sales order").getByRole("menuitem", { name: "Remove link" })); });
    expect(live.contsLink).toHaveBeenCalledWith("TC-SO-2612-008", null);
  });

  it("opens the linked customer's chat in the CRM, and the CRM opened again later opens on nobody", async () => {
    const chat = { contact: "c-wong", by: "LIM YAU WEI", at: "2026-12-20T00:00:00Z", who: { name: "Mr Wong", channel: "whatsapp" as const, ad: "", since: "2026-12-03T02:00:00Z" } };
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    await open("?page=insight&department=dc", member(), source({ books: [book([order({ doc: "TC-SO-2612-008", total: 85_594, chat })])] }));
    fireEvent.click(screen.getByRole("button", { name: /^Wong, TC-SO-2612-008/ }));
    fireEvent.click(sheet("Sales order").getByRole("button", { name: "Open Mr Wong’s chat" }));
    await waitFor(() => expect(crm.opened.length).toBeGreaterThan(0), { timeout: 3000 });
    expect(crm.opened.at(-1)).toEqual({ chat: "c-wong" });
  });

  it("View as shows whom an order may be linked to and links nothing", async () => {
    const live = await open(`?page=insight&department=dc&staff=${LIM}`, principal());
    expect(live.contsBook).toHaveBeenCalledWith("dc", { staffId: LIM, subDepartmentId: "dc" }, false);
    fireEvent.click(screen.getAllByRole("button", { name: "Link to chat" })[0]);
    const pick = await waitFor(() => sheet("Link to chat").getByRole("radio", { name: /Mr Wong/ }));
    fireEvent.click(pick);
    expect(sheet("Link to chat").getByRole("button", { name: "Read-only while viewing as" })).toBeDisabled();
    expect(live.contsLink).not.toHaveBeenCalled();
  });
});

describe("Today and the Arena for IR and DC", () => {
  it("Today's tiles are the sales and the two payments; no Margin nor KPI board", async () => {
    await open("?department=dc", member());
    const tile = screen.getByRole("button", { name: /1st payment/ });
    expect(tile).toHaveTextContent("0 of 2");
    expect(screen.getByRole("button", { name: /RM 141.4/ })).toHaveTextContent("2 sales orders");
    expect(screen.queryByText("Margin")).not.toBeInTheDocument();
    expect(screen.queryByText("KPI")).not.toBeInTheDocument();
    fireEvent.click(tile);
    expect(screen.getByRole("heading", { name: "Insight" })).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get("view")).toBeNull();
  });
  it("the Arena keeps Sales and Championship; an old address of the Margin board opens Sales", async () => {
    await open("?page=arena&department=dc", member());
    expect(screen.getByText("Championship")).toBeInTheDocument();
    expect(screen.queryByText("Margin")).not.toBeInTheDocument();
    cleanup();
    await open("?page=arena&view=board&board=margin&department=dc", member());
    expect(screen.queryByText(/My margin incentive/)).not.toBeInTheDocument();
  });
});
