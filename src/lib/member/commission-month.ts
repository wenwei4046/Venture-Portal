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

/** What the database says of a kept month (commission_month_kept): one person's part of it; or under which stamp a new one may be kept. */
type KeptMonth = { kept?: { one: Earned | null } | null; stamp?: string; tables?: string[] };
type Num = number | string | null;

/** What stands beside the engine for one person's month, in one question (member_income_facts, mig 20270103200000): it was ten. */
export interface IncomeFacts<Payroll, Staff, Close> {
  /** The first month the portal paid this sub-department. */
  firstPaid: string | null;
  close: Close | null;
  scheme: Record<string, boolean | string | null> | null;
  staff: Staff | null;
  /** The last thirteen months, newest first. */
  payroll: Payroll[];
  lines: { kind: string; description: string | null; amount: number | string }[];
  runs: { period_month: string; paid_at: string }[];
  closedElsewhere: { sub: string; name: string | null; amount: Num }[];
  liveElsewhere: { sub: string; name: string | null }[];
  /** By sub-department: the live months, as the database has them. */
  kept: Record<string, KeptMonth>;
}

/** Read with the service role, and only after `member_income_context` said whose month the caller may read. */
export async function incomeFacts<Payroll, Staff, Close>(admin: SupabaseClient, subDepartmentId: string, first: string, staffId: string) {
  // A GET, as the reads it stands for were: supabase-js asks it again when the connection drops, and never a POST.
  const { data, error } = await admin.rpc("member_income_facts", {
    p_sub_department: subDepartmentId, p_month: first, p_staff: staffId,
    p_build: process.env.NEXT_PUBLIC_APP_VERSION ?? "", p_tables: [...COMMISSION_TABLES], p_functions: [...COMMISSION_FUNCTIONS],
  }, { get: true });
  if (error) throw new Error(error.message);
  return data as IncomeFacts<Payroll, Staff, Close>;
}

/**
 * What one person earns in a sub-department's month as Comm Cal's engine has it now; null when nothing has been imported for
 * that month yet (2027-01-02, PR 7c of the database's lightening). The engine works out everybody's at once, out of some 37
 * reads, and that is kept for the next who asks, until something it is made of changes (mig 20270103080000).
 *
 * `answer`: what the database said of it (incomeFacts), asked before anything is read here: what changes in the meantime leaves the
 * copy old, never wrong. Read with the service role, and only after `member_income_context` said whose month the caller may read.
 */
export async function earnedInMonth(admin: SupabaseClient, subDepartmentId: string, first: string, staffId: string, answer: KeptMonth = {}): Promise<Earned | null> {
  if (answer.kept !== undefined) return answer.kept && (answer.kept.one ?? earnedBy(null));

  const { board, sound } = await workedOut(admin, subDepartmentId, first);
  const people = board && Object.fromEntries(board.people.map(p => [p.staffId, earnedBy(p)]));
  if (answer.stamp && sound()) {
    const { error: lost } = await admin.rpc("commission_month_keep", {
      p_sub_department: subDepartmentId, p_month: first, p_stamp: answer.stamp, p_tables: answer.tables, p_people: people,
    });
    if (lost) console.error(`[commission] the month could not be kept: ${lost.message.slice(0, 200)}`);
  }
  return people && (people[staffId] ?? earnedBy(null));
}

/**
 * So many of the engine's reads at once, on this server, and the next waits for one of them (2027-01-02 — Loo: "do it"). A month is
 * some thirty reads asked in one moment, and three months for somebody with a seat in three sub-departments: every one of the
 * busiest seconds of 2 January, ninety requests and more, was that. Each opens a connection, and a connection is 26 MB of a
 * database that has 1.8 GB.
 */
const AT_ONCE = 6;
/** The database gives a read up after eight seconds: one not back by now may never come, and its turn goes on without it. */
const TURN_MS = 10_000;
let asking = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(read: () => PromiseLike<T>): Promise<T> {
  if (asking < AT_ONCE) asking++;
  else await new Promise<void>(go => waiting.push(go));
  // Handed to whoever waits longest, so nobody who comes meanwhile takes it.
  let held = true;
  const handOn = () => {
    if (!held) return;
    held = false;
    const next = waiting.shift();
    if (next) next();
    else asking--;
  };
  const late = setTimeout(handOn, TURN_MS);
  try {
    return await read();
  } finally {
    clearTimeout(late);
    handOn();
  }
}

/**
 * The same client, its reads taken in turn, noting what is read through it, a table named inside another's `select` too, and whether every answer came.
 * A reader of the engine may take a read that failed for nothing there and say no word of it (the feed's window does): that
 * month is wrong, for this one opening as it always was, and must not be handed to the next.
 */
function noting(db: SupabaseClient) {
  const read = new Set<string>();
  let missed = false;
  let givenUp = false;
  /** Each step of a query hands on the query; it is asked when it is waited for, and its answer is looked at on the way. */
  const watched = <T extends object>(query: T): T => new Proxy(query, { get: (it, key) => {
    const value: unknown = Reflect.get(it, key, it);
    if (typeof value !== "function") return value;
    if (key === "then") {
      return (done?: (answer: unknown) => unknown, failed?: (error: unknown) => unknown) => inTurn(
        // Its month given up while it waited, it is not sent: nobody is there for the answer, and others wait for the turn.
        () => givenUp ? Promise.resolve({ data: null, error: { message: "The month was given up." } })
          : new Promise<{ error?: unknown } | null>((came, threw) => { value.call(it, came, threw); }),
      ).then(answer => {
        if (answer?.error) missed = true;
        return answer;
      }).then(done, failed);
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
  return { client, sound, giveUp: () => { givenUp = true; } };
}

/**
 * A month as Comm Cal's engine works it out now, for the whole sub-department
 * — null when nothing has been imported for it yet. It carries what Comm Cal
 * carries (lib/commission/carry.ts): a bill of an earlier month only once that
 * month is closed for its salesperson, so the live month never counts the one
 * still being closed a second time.
 */
export async function liveWorkbench(client: SupabaseClient, subDepartmentId: string, first: string) {
  return (await workedOut(client, subDepartmentId, first)).board;
}

/** …and whether what was made of it may be kept (`noting`). */
async function workedOut(db: SupabaseClient, subDepartmentId: string, first: string) {
  const { client, sound, giveUp } = noting(db);
  try {
    return { board: await worked(client, subDepartmentId, first), sound };
  } catch (error) {
    giveUp();
    throw error;
  }
}

async function worked(client: SupabaseClient, subDepartmentId: string, first: string) {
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
