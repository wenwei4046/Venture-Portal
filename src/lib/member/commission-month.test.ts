import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { filteredRows, type Row } from "@/test/filtered-rows";
import { recordingSupabase } from "@/test/recording-supabase";

// A sub-department's month is worked out when something it is made of changed, not at every opening (2027-01-02, PR 7c of the
// database's lightening). The engine is the real one, over two bills of a leader's team; what the database says of the month
// comes with the rest of My income (incomeFacts) and is stood in for (tests/member-sql/validate-commission-month-kept.mjs and
// validate-today-asks-less.mjs hold the functions).
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { COMMISSION_FUNCTIONS, COMMISSION_TABLES, earnedInMonth, incomeFacts, liveWorkbench } from "./commission-month";
import { earnedBy } from "./income";

const SUB = "sub", MONTH = "2026-09-01", SELLER = "seller", LEADER = "leader", STRANGER = "stranger";
const bill = (id: string, staff: string, total: number, cost: number): [Row, Row] => [
  { id, order_no: id, staff_id: staff, order_date: MONTH, event_date: MONTH, period_month: MONTH, order_total: total, paid_amount: total, manual_margin_pct: null, brand_code: "AKEMI", batch_id: "batch", cancelled: false },
  { id: `line-${id}`, order_id: id, item_group: "MATTRESS", product_code: "M-1", qty: 1, line_amount: total, cost_amount: cost, brand_code: "AKEMI" },
];
const BILLS = [bill("SO-1", SELLER, 3333.33, 1200.1), bill("SO-2", SELLER, 1999.99, 900), bill("SO-3", LEADER, 5000, 2000)];
const seat = (staff: string, upline: string | null, rank: string): Row => ({
  id: `seat-${staff}`, scheme_id: "scheme", staff_id: staff, upline_staff_id: upline, rate_mode: "fixed", title_id: `title-${rank}`, comm_ranks: { rank_key: rank }, effective_from: "2026-01-01", effective_to: null,
});
const rank = (key: string, rate: number): Row => ({
  id: `rank-${key}`, scheme_id: "scheme", rank_key: key, title_id: `title-${key}`, titles: { name: key }, label: key, product_rate: rate, can_recruit: true, sort_order: 1, consecutive_months: 1,
});
const tables = (): Record<string, Row[]> => ({
  comm_schemes: [{
    id: "scheme", sub_department_id: SUB, is_active: true, effective_to: null, override_includes_kpi: false, deposit_threshold_pct: 0.3, default_rate_mode: "fixed",
    enable_product_revenue: true, enable_kpi: true, enable_override: true, enable_margin_penalty: false, enable_margin_incentive: false,
  }],
  sales_import_batches: [{ id: "batch", sub_department_id: SUB, period_month: MONTH, status: "committed" }],
  comm_ranks: [rank("five", 0.05), rank("nine", 0.09)],
  comm_hierarchy: [seat(LEADER, null, "nine"), seat(SELLER, LEADER, "five")],
  comm_item_groups: [{ id: "group", scheme_id: "scheme", item_group: "MATTRESS", commissionable: true }],
  sales_orders: BILLS.map(([order]) => order),
  sales_order_lines: BILLS.map(([, line]) => line),
  hr_staff_costs: [{ id: SELLER, employee_name: "A Seller" }, { id: LEADER, employee_name: "A Leader" }],
});

type Said = Parameters<typeof earnedInMonth>[4];
const STAMPED: Said = { stamp: "how it stood", tables: ["what", "it", "read"] };
let broken = "", rows = tables(), says: Said, asked: string[], kept: Record<string, unknown>[];
/** As loadMemberIncome asks: with what the database said of the month beforehand. */
const earned = (db: SupabaseClient, staff: string) => earnedInMonth(db, SUB, MONTH, staff, says);
function server(): SupabaseClient {
  const r = recordingSupabase(
    ({ table, chain, single }) => {
      asked.push(table);
      if (table === broken) return { error: { message: "canceling statement due to statement timeout" } };
      // `sales_import_batches.status` on a bill: one carried in from an earlier month, and there is none.
      const found = filteredRows(rows[table] ?? [], chain).filter(row => chain.every(([m, col, v]) => m !== "lt" || String(row[col as string]) < String(v)));
      return { data: single ? found[0] ?? null : found };
    },
    (fn, args) => {
      asked.push(fn);
      if (fn === "commission_month_keep") kept.push(args as Record<string, unknown>);
      return {};
    });
  return r.client as unknown as SupabaseClient;
}
const engine = async (staff: string) => earnedBy((await liveWorkbench(server(), SUB, MONTH))!.people.find(p => p.staffId === staff) ?? null);

beforeEach(() => { broken = ""; rows = tables(); says = STAMPED; asked = []; kept = []; vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "dpl_A"); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("a month's commission, kept", () => {
  it("nothing kept yet: the engine's own figures, and everybody's kept under how the tables stood before it read them", async () => {
    const seller = await engine(SELLER), leader = await engine(LEADER);
    expect([seller.commission, leader.override > 0, seller.bills.length]).toEqual([266.67, true, 2]);
    asked = [];
    expect(await earned(server(), SELLER)).toEqual(seller);
    expect(asked.at(-1)).toBe("commission_month_keep");
    expect(kept).toEqual([{ p_sub_department: SUB, p_month: MONTH, p_stamp: "how it stood", p_tables: ["what", "it", "read"], p_people: { [SELLER]: seller, [LEADER]: leader } }]);
  });

  it("kept: the same figures, and nothing else is asked", async () => {
    const seller = await engine(SELLER);
    asked = [];
    // As it comes back from the database: JSON, and one person's part.
    says = { kept: { one: JSON.parse(JSON.stringify(seller)) } };
    expect(await earned(server(), SELLER)).toEqual(seller);
    expect(asked).toEqual([]);
  });

  it("somebody with no part in the month earns nothing, kept or not", async () => {
    const nothing = await earned(server(), STRANGER);
    expect(nothing).toMatchObject({ state: "live", commission: 0, bills: [], overrides: [] });
    says = { kept: { one: null } };
    expect(await earned(server(), STRANGER)).toEqual(nothing);
  });

  it("a month nobody has imported is none, and kept as none", async () => {
    rows.sales_import_batches = [];
    expect(await earned(server(), SELLER)).toBeNull();
    expect(kept).toMatchObject([{ p_stamp: "how it stood", p_people: null }]);
    says = { kept: null };
    expect(await earned(server(), SELLER)).toBeNull();
  });

  it.each([
    ["the database did not say", undefined],
    ["nothing may be kept", {}],
  ])("%s: worked out, as ever, and not kept", async (_name, answer) => {
    const seller = await engine(SELLER);
    says = answer;
    expect(await earned(server(), SELLER)).toEqual(seller);
    expect(kept).toEqual([]);
  });

  it("the engine reading a table the list does not have: worked out, not kept, and said in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const list = COMMISSION_TABLES as unknown as string[], at = list.indexOf("comm_rank_defs");
    list.splice(at, 1);
    try {
      expect((await earned(server(), SELLER))?.commission).toBe(266.67);
      expect([kept, log.mock.calls.flat().join(" ")]).toEqual([[], expect.stringContaining("the engine reads comm_rank_defs")]);
    } finally { list.splice(at, 0, "comm_rank_defs"); }
  });

  it("a read that failed: whatever it made of the month is not kept, whichever read it was", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await earned(server(), SELLER);
    const reads = [...new Set(asked.filter(name => name !== "commission_month_keep"))];
    expect(reads.length).toBeGreaterThan(20);
    const opened: string[] = [];
    for (broken of reads) {
      kept = [];
      const all = await earned(server(), SELLER).catch(() => null);
      expect([broken, kept]).toEqual([broken, []]);
      if (all) opened.push(broken);
    }
    // The one that says nothing of it (row-origins.ts › loadFeedFloor): the opening goes on as ever, the log says so, the next asks again.
    expect(opened).toEqual(["erp_feed_settings"]);
    expect(log.mock.calls.flat().join(" ")).toContain("a read of the month failed: it is not kept");
    broken = "";
    await earned(server(), SELLER);
    expect(kept).toHaveLength(1);
  });
});

describe("what stands beside the engine, in one question", () => {
  it("names the month, the person, the tables and which build asks: another build works the month out itself", async () => {
    const asks: unknown[] = [], facts = { firstPaid: null, kept: {} };
    const db = { rpc: async (...ask: unknown[]) => { asks.push(ask); return { data: facts, error: null }; } } as unknown as SupabaseClient;
    expect(await incomeFacts(db, SUB, MONTH, SELLER)).toBe(facts);
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", undefined);
    await incomeFacts(db, SUB, MONTH, SELLER);
    expect(asks).toEqual(["dpl_A", ""].map(p_build => ["member_income_facts", {
      p_sub_department: SUB, p_month: MONTH, p_staff: SELLER, p_build, p_tables: [...COMMISSION_TABLES], p_functions: [...COMMISSION_FUNCTIONS],
    }, { get: true }])); // a GET is asked again when the connection drops
  });

  it("not answered, there is no month to show: an error, never nothing earned", async () => {
    const db = { rpc: async () => ({ data: null, error: { message: "canceling statement due to statement timeout" } }) } as unknown as SupabaseClient;
    await expect(incomeFacts(db, SUB, MONTH, SELLER)).rejects.toThrow("canceling statement due to statement timeout");
  });
});

// Every one of the busiest seconds of 2 January 2027 was this: the thirty reads of a month, asked in one moment, three times over for
// somebody with a seat in three sub-departments.
describe("the engine's reads take turns", () => {
  /** A server whose every read takes a moment, counting how many are out at once. */
  function slow() {
    const out = { now: 0, most: 0, all: 0 };
    const db = server(), from = db.from.bind(db);
    const held = (query: object): object => new Proxy(query, { get: (it, key) => {
      const value: unknown = Reflect.get(it, key, it);
      if (key === "then") {
        return (came: (answer: unknown) => unknown, threw: (error: unknown) => unknown) => {
          out.all++;
          out.most = Math.max(out.most, ++out.now);
          setTimeout(() => { out.now--; (value as (...a: unknown[]) => unknown).call(it, came, threw); }, 1);
        };
      }
      return typeof value === "function" ? (...args: unknown[]) => { const next: unknown = value.apply(it, args); return next && typeof next === "object" ? held(next) : next; } : value;
    } });
    return { out, db: { from: (table: string) => ({ select: (...args: unknown[]) => held((from(table).select as (...a: unknown[]) => object)(...args)) }), rpc: db.rpc.bind(db) } as unknown as SupabaseClient };
  }

  it("six at once and no more, whoever asks, and the same figures", async () => {
    const seller = await engine(SELLER);
    const one = slow(), two = slow();
    const all = await Promise.all([earned(one.db, SELLER), earned(one.db, SELLER), earned(two.db, SELLER), liveWorkbench(two.db, SUB, MONTH)]);
    expect(all.slice(0, 3)).toEqual([seller, seller, seller]);
    expect(one.out.all + two.out.all).toBeGreaterThan(100);
    expect(one.out.most + two.out.most).toBeGreaterThan(5);
    expect(Math.max(one.out.most, two.out.most)).toBeLessThanOrEqual(6);
  });

  it("reads that never come back give their turns up: another opening goes on without them", async () => {
    vi.useFakeTimers();
    try {
      const never: object = new Proxy({}, { get: (_, key) => (key === "then" ? () => undefined : () => never) });
      const stuck = { from: () => ({ select: () => never }) } as unknown as SupabaseClient;
      for (let i = 0; i < 6; i++) void liveWorkbench(stuck, SUB, MONTH);
      let came = false;
      const next = earned(server(), SELLER).then(month => { came = true; return month; });
      await vi.advanceTimersByTimeAsync(9_000);
      expect(came).toBe(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect((await next)?.commission).toBe(266.67);
    } finally { vi.useRealTimers(); }
  });

  it("a read that comes back late has given its turn up already: still no more than six", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      // Six months' first reads, each refused after eleven seconds.
      const late: object = new Proxy({}, { get: (_, key) => (key === "then" ? (came: (a: unknown) => void) => { setTimeout(() => came({ data: null, error: { message: "late" } }), 11_000); } : () => late) });
      for (let i = 0; i < 6; i++) void liveWorkbench({ from: () => ({ select: () => late }) } as unknown as SupabaseClient, SUB, MONTH).catch(() => undefined);
      await vi.advanceTimersByTimeAsync(12_000);
      const after = slow();
      const all = Promise.all([earned(after.db, SELLER), earned(after.db, SELLER)]);
      await vi.advanceTimersByTimeAsync(2_000);
      expect((await all).map(month => month?.commission)).toEqual([266.67, 266.67]);
      expect(after.out.most).toBe(6);
    } finally { vi.useRealTimers(); }
  });

  it("a month given up sends no more of what still waited: others need the turn", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The bills, or the cutover, are refused while two dozen reads stand in line with them: all 26 went out before.
    for (broken of ["sales_orders", "comm_cutovers"]) {
      const given = slow();
      await expect(liveWorkbench(given.db, SUB, MONTH)).rejects.toThrow();
      await new Promise(done => setTimeout(done, 60));
      expect(given.out.now).toBe(0);
      expect(given.out.all).toBeLessThan(16);
    }
  });

  it("a read that failed hands its turn on: the next opening is not kept waiting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    broken = "comm_schemes";
    for (let i = 0; i < 8; i++) await earned(server(), SELLER).catch(() => null);
    broken = "";
    expect((await earned(server(), SELLER))?.commission).toBe(266.67);
  });
});
