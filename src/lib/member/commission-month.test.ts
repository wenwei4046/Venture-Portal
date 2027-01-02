import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { filteredRows, type Row } from "@/test/filtered-rows";
import { recordingSupabase } from "@/test/recording-supabase";

// A sub-department's month is worked out when something it is made of changed, not at every opening (2027-01-02, PR 7c of the
// database's lightening). The engine is the real one, over two bills of a leader's team; the two functions of mig
// 20270103080000 are stood in for (tests/member-sql/validate-commission-month-kept.mjs holds them).
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { COMMISSION_TABLES, earnedInMonth, liveWorkbench } from "./commission-month";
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

let broken = "", rows = tables(), says: { data?: unknown; error?: { message: string } } = {}, asked: string[], kept: Record<string, unknown>[];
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
      return fn === "commission_month_kept" ? says : {};
    });
  return r.client as unknown as SupabaseClient;
}
const engine = async (staff: string) => earnedBy((await liveWorkbench(server(), SUB, MONTH))!.people.find(p => p.staffId === staff) ?? null);

beforeEach(() => { broken = ""; rows = tables(); says = { data: { stamp: "how it stood", tables: ["what", "it", "read"] } }; asked = []; kept = []; vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "dpl_A"); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("a month's commission, kept", () => {
  it("nothing kept yet: the engine's own figures, and everybody's kept under how the tables stood before it read them", async () => {
    const seller = await engine(SELLER), leader = await engine(LEADER);
    expect([seller.commission, leader.override > 0, seller.bills.length]).toEqual([266.67, true, 2]);
    asked = [];
    expect(await earnedInMonth(server(), SUB, MONTH, SELLER)).toEqual(seller);
    expect([asked[0], asked.at(-1)]).toEqual(["commission_month_kept", "commission_month_keep"]);
    expect(kept).toEqual([{ p_sub_department: SUB, p_month: MONTH, p_stamp: "how it stood", p_tables: ["what", "it", "read"], p_people: { [SELLER]: seller, [LEADER]: leader } }]);
  });

  it("kept: the same figures, and nothing else is asked", async () => {
    const seller = await engine(SELLER);
    asked = [];
    // As it comes back from the database: JSON, and one person's part.
    says = { data: { kept: { one: JSON.parse(JSON.stringify(seller)) } } };
    expect(await earnedInMonth(server(), SUB, MONTH, SELLER)).toEqual(seller);
    expect(asked).toEqual(["commission_month_kept"]);
  });

  it("somebody with no part in the month earns nothing, kept or not", async () => {
    const nothing = await earnedInMonth(server(), SUB, MONTH, STRANGER);
    expect(nothing).toMatchObject({ state: "live", commission: 0, bills: [], overrides: [] });
    says = { data: { kept: { one: null } } };
    expect(await earnedInMonth(server(), SUB, MONTH, STRANGER)).toEqual(nothing);
  });

  it("a month nobody has imported is none, and kept as none", async () => {
    rows.sales_import_batches = [];
    expect(await earnedInMonth(server(), SUB, MONTH, SELLER)).toBeNull();
    expect(kept).toMatchObject([{ p_stamp: "how it stood", p_people: null }]);
    says = { data: { kept: null } };
    expect(await earnedInMonth(server(), SUB, MONTH, SELLER)).toBeNull();
  });

  it.each([
    ["the database cannot say", { error: { message: "canceling statement due to statement timeout" } }],
    ["it is older than the app", { error: { message: "Could not find the function public.commission_month_kept" } }],
    ["nothing may be kept", { data: {} }],
  ])("%s: worked out, as ever, and not kept", async (_name, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const seller = await engine(SELLER);
    says = answer;
    expect(await earnedInMonth(server(), SUB, MONTH, SELLER)).toEqual(seller);
    expect(kept).toEqual([]);
  });

  it("the engine reading a table the list does not have: worked out, not kept, and said in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const list = COMMISSION_TABLES as unknown as string[], at = list.indexOf("comm_rank_defs");
    list.splice(at, 1);
    try {
      expect((await earnedInMonth(server(), SUB, MONTH, SELLER))?.commission).toBe(266.67);
      expect([kept, log.mock.calls.flat().join(" ")]).toEqual([[], expect.stringContaining("the engine reads comm_rank_defs")]);
    } finally { list.splice(at, 0, "comm_rank_defs"); }
  });

  it("a read that failed: whatever it made of the month is not kept, whichever read it was", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await earnedInMonth(server(), SUB, MONTH, SELLER);
    const reads = [...new Set(asked.filter(name => !name.startsWith("commission_month")))];
    expect(reads.length).toBeGreaterThan(20);
    const opened: string[] = [];
    for (broken of reads) {
      kept = [];
      const earned = await earnedInMonth(server(), SUB, MONTH, SELLER).catch(() => null);
      expect([broken, kept]).toEqual([broken, []]);
      if (earned) opened.push(broken);
    }
    // The one that says nothing of it (row-origins.ts › loadFeedFloor): the opening goes on as ever, the log says so, the next asks again.
    expect(opened).toEqual(["erp_feed_settings"]);
    expect(log.mock.calls.flat().join(" ")).toContain("a read of the month failed: it is not kept");
    broken = "";
    await earnedInMonth(server(), SUB, MONTH, SELLER);
    expect(kept).toHaveLength(1);
  });

  it("says which build asks: another works the month out itself", async () => {
    const db = server(), rpc = vi.spyOn(db, "rpc");
    await earnedInMonth(db, SUB, MONTH, SELLER);
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", undefined);
    await earnedInMonth(db, SUB, MONTH, SELLER);
    expect(rpc.mock.calls.filter(([fn]) => fn === "commission_month_kept").map(([, args]) => (args as { p_build: string }).p_build)).toEqual(["dpl_A", ""]);
  });
});
