import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCommissionInput } from "@/app/(portal)/revenue/_lib/commission-input";
import { buildCommissionWorkbench, workbenchStaffIds } from "@/lib/commission/workbench";
import { fetchByKeys } from "@/lib/paginate";
import { earnedBy, type Earned } from "./income";

/**
 * Everything that can change what somebody earns in a month: each table Comm Cal's engine reads for it. A month that is kept
 * stands until a row of any of these is added, changed or taken away. The engine reading one that is not here is noticed as it
 * runs (`noting`), and then nothing is kept.
 */
export const COMMISSION_TABLES = [
  // the bills, what was sold on them, and what was decided about them
  "sales_import_batches", "sales_orders", "sales_order_lines", "sales_order_shares", "sales_order_half_comm", "sales_order_no_comm", "sales_order_comm_ratios",
  "comm_upsales", "comm_order_releases",
  // the rules
  "comm_schemes", "comm_ranks", "comm_rank_defs", "comm_item_groups", "comm_kpi_items", "comm_kpi_thresholds", "comm_margin_bands", "comm_brands",
  "comm_cost_ratios", "comm_cost_ratio_brands", "comm_brand_cost_ratios", "catalogue_gwp", "catalogue_gwp_items", "erp_fabrics", "erp_products",
  // who is in the team, and who heads it
  "comm_hierarchy", "comm_sub_department_directors", "comm_director_pay", "hr_staff_costs", "titles",
  // what was paid, closed or settled before
  "comm_salesperson_closes", "comm_runs", "comm_statements", "comm_cutovers", "erp_feed_settings",
] as const;
/** The functions it asks (the second only where a director's pay has a sales threshold). What they read, the database takes out of their bodies. */
export const COMMISSION_FUNCTIONS = ["sales_order_special_money", "revenue_month_orders"] as const;

type Answer = { kept?: { one: Earned | null } | null; stamp?: string; tables?: string[] };

/**
 * What one person earns in a sub-department's month as Comm Cal's engine has it now; null when nothing has been imported for
 * that month yet (2027-01-02, PR 7c of the database's lightening). The engine works out everybody's at once, out of some 37
 * reads, and that is kept for the next who asks, until something it is made of changes (mig 20270103080000).
 *
 * Read with the service role, and only after `member_income_context` said whose month the caller may read.
 */
export async function earnedInMonth(admin: SupabaseClient, subDepartmentId: string, first: string, staffId: string): Promise<Earned | null> {
  const month = { p_sub_department: subDepartmentId, p_month: first };
  // Asked before anything is read: what changes in the meantime leaves the copy old, never wrong.
  const { data, error } = await admin.rpc("commission_month_kept", {
    ...month, p_build: process.env.NEXT_PUBLIC_APP_VERSION ?? "", p_tables: [...COMMISSION_TABLES], p_functions: [...COMMISSION_FUNCTIONS], p_staff: staffId,
  });
  if (error) console.error(`[commission] the kept month could not be asked for: ${error.message.slice(0, 200)}`);
  const answer = (error ? {} : data ?? {}) as Answer;
  if (answer.kept !== undefined) return answer.kept && (answer.kept.one ?? earnedBy(null));

  const seen = noting(admin);
  const board = await liveWorkbench(seen.client, subDepartmentId, first);
  const people = board && Object.fromEntries(board.people.map(p => [p.staffId, earnedBy(p)]));
  if (answer.stamp && seen.sound()) {
    const { error: lost } = await admin.rpc("commission_month_keep", { ...month, p_stamp: answer.stamp, p_tables: answer.tables, p_people: people });
    if (lost) console.error(`[commission] the month could not be kept: ${lost.message.slice(0, 200)}`);
  }
  return people && (people[staffId] ?? earnedBy(null));
}

/**
 * The same client, noting what is read through it, a table named inside another's `select` too, and whether every answer came.
 * A reader of the engine may take a read that failed for nothing there and say no word of it (the feed's window does): that
 * month is wrong, for this one opening as it always was, and must not be handed to the next.
 */
function noting(db: SupabaseClient) {
  const read = new Set<string>();
  let missed = false;
  /** Each step of a query hands on the query; it is asked when it is waited for, and its answer is looked at on the way. */
  const watched = <T extends object>(query: T): T => new Proxy(query, { get: (it, key) => {
    const value: unknown = Reflect.get(it, key, it);
    if (typeof value !== "function") return value;
    if (key === "then") {
      return (done?: (answer: unknown) => unknown, failed?: (error: unknown) => unknown) => value.call(it, (answer: { error?: unknown } | null) => {
        if (answer?.error) missed = true;
        return done ? done(answer) : answer;
      }, failed);
    }
    return (...args: unknown[]) => { const next: unknown = value.apply(it, args); return next && typeof next === "object" ? watched(next) : next; };
  } });
  const client = {
    from: (table: string) => {
      read.add(table);
      return { select: (columns?: string, options?: object) => {
        for (const [, inside] of (columns ?? "").matchAll(/(\w+)(?:!\w+)*\s*\(/g)) read.add(inside);
        return watched(db.from(table).select(columns, options));
      } };
    },
    rpc: (fn: string, args?: unknown, options?: object) => { read.add(fn); return watched(db.rpc(fn, args as never, options)); },
  } as unknown as SupabaseClient;
  /** Whether what was made of it may be kept: every answer came, and the list has every table. */
  const sound = () => {
    const strange = [...read].filter(name => !([...COMMISSION_TABLES, ...COMMISSION_FUNCTIONS] as string[]).includes(name));
    if (strange.length) console.error(`[commission] the engine reads ${strange.join(", ")}, which COMMISSION_TABLES does not have: the month is not kept`);
    if (missed) console.error("[commission] a read of the month failed: it is not kept");
    return !missed && strange.length === 0;
  };
  return { client, sound };
}

/**
 * A month as Comm Cal's engine works it out now, for the whole sub-department
 * — null when nothing has been imported for it yet. It carries what Comm Cal
 * carries (lib/commission/carry.ts): a bill of an earlier month only once that
 * month is closed for its salesperson, so the live month never counts the one
 * still being closed a second time.
 */
export async function liveWorkbench(client: SupabaseClient, subDepartmentId: string, first: string) {
  const run = await client.from("comm_runs").select("id").eq("sub_department_id", subDepartmentId).eq("period_month", first).maybeSingle();
  if (run.error) throw new Error(run.error.message);
  let loaded: Awaited<ReturnType<typeof loadCommissionInput>>;
  try {
    loaded = await loadCommissionInput(first, subDepartmentId, client, { replayRunId: (run.data as { id: string } | null)?.id });
  } catch (error) {
    if (/Nothing has been imported/i.test(error instanceof Error ? error.message : "")) return null;
    throw error;
  }
  const { input } = loaded;
  const people = await fetchByKeys<{ id: string; employee_name: string }, string>(workbenchStaffIds(input), keys =>
    client.from("hr_staff_costs").select("id, employee_name").in("id", keys));
  return buildCommissionWorkbench(input, { people: people.map(p => ({ staffId: p.id, name: p.employee_name })) });
}
