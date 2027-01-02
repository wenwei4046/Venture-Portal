import type { ArenaHistorySnapshot } from "./arena-history";

/** Live Arena facts only. No sample scores or client-awarded championship points. */
export type ArenaWindow = "monthly" | "quarterly" | "annual";
export type ArenaMetric = "sales" | "margin" | "kpi";
export interface ArenaScore {
  sales: number; held: number; orders: number; kpiQty: number;
  marginRevenue: number; marginCost: number; blindOrders: number;
}
export interface ArenaPerson extends ArenaScore {
  id: string; name: string; self: boolean; brands: Record<string, ArenaScore>;
}
export type ArenaWeekBrand = "AKEMI" | "ERGOTEX" | "ZANOTTI" | "DUNLOP";
/**
 * The brand a member picked for each week of a month, keyed by the week's
 * Friday — picked from 2026-10-03 to 2026-10-12, never once saved, and read by
 * nothing since brand weeks come from the ERP's Sales Attending (the
 * history's `weeks`). The snapshot still carries the empty store.
 */
export type ArenaWeekPicks = Partial<Record<string, ArenaWeekBrand>>;
export interface ArenaBrandWeeks {
  weeks: 4 | 5;
  counts: { AKEMI: number; ERGOTEX: number; ZANOTTI: number; DUNLOP: number };
  picks?: ArenaWeekPicks;
}
/** One rung of one brand's incentive ladder, exactly as the scheme has it. */
export interface ArenaTier {
  brand: string; bandKey: string; label: string; marginPct: number; amount: number;
}
/**
 * A week of the month and the day it closes — seven days after its fair's last
 * day (2026-10-03; what a pick could no longer change while brand weeks were
 * picked). HR's grid still names the weeks by it.
 */
export interface ArenaWeekLock { week: string; closesOn: string; locked: boolean }
export interface MemberArenaSnapshot {
  principalView?: boolean; viewedStaffId?: string;
  membershipId: string; department: string; selfId: string;
  period: string; window: ArenaWindow; from: string; through: string; asOf: string; live: boolean;
  people: ArenaPerson[];
  /**
   * The scheme's brands. `ownScheme` (2026-11-12): a brand that follows its own commission scheme (2990s) — ranked on
   * the Sales, Brand and KPI boards, on no Margin board: its bills stand in no margin. Absent from an older answer.
   */
  brands: { code: string; name: string; ownScheme?: boolean }[];
  /** The old pick store (empty; see ArenaWeekPicks) — a brand week is the history's `weeks` now. */
  brandWeeks: ArenaBrandWeeks | null;
  weekLocks?: ArenaWeekLock[];
  /** Empty until the scheme configures a ladder; the board then says so. */
  tiers: ArenaTier[];
  /**
   * The window's months still moving (mig 20261004040000): one not ended yet,
   * or one with a bill of somebody on the board not closed for it.
   */
  openMonths?: string[];
  /** The window has ended and everybody on its boards is closed. */
  final?: boolean;
  /** Optional during the read-only Fair history rollout. Never replaced by fixtures. */
  history?: ArenaHistorySnapshot;
  historyError?: string;
}
/** The brands a Margin board is kept for: every brand of the scheme but one on its own commission scheme (2990s). */
export const marginBrandCodes = (brands: MemberArenaSnapshot["brands"]): string[] =>
  brands.filter(b => b.ownScheme !== true).map(b => b.code);

/** The brands on their own commission scheme (2990s): their KPI items are theirs, paid by their own tiers. */
export const ownSchemeBrandCodes = (brands: MemberArenaSnapshot["brands"]): string[] =>
  brands.filter(b => b.ownScheme === true).map(b => b.code);

/**
 * A person's units of a brand on its own scheme: what its bills found of that brand's own KPI items (a bill of 2990s
 * finds only 2990s' items). The Arena's per-brand scores carry each brand's units.
 */
export function ownSchemeKpiQty(person: { brands?: Record<string, Pick<ArenaScore, "kpiQty">> }, ownSchemeCodes: readonly string[]): number {
  return ownSchemeCodes.reduce((sum, code) => sum + (Number(person.brands?.[code]?.kpiQty) || 0), 0);
}

/**
 * The KPI units the sub-department's own threshold is read against (2026-11-14 — "one figure for two ladders", live
 * since Fair's KPI switch went on beside 2990s' items on 2026-11-13): every unit but a brand's own — 2990s' upgrades
 * are paid by 2990s' tiers and are no part of Fair's ladder, as the engine pays them. The KPI board still ranks every
 * unit.
 */
export function ladderKpiQty(person: Pick<ArenaScore, "kpiQty"> & { brands?: Record<string, Pick<ArenaScore, "kpiQty">> }, ownSchemeCodes: readonly string[]): number {
  return Math.max(0, person.kpiQty - ownSchemeKpiQty(person, ownSchemeCodes));
}
export interface ArenaRankedPerson {
  id: string; name: string; self: boolean; position: number | null; value: number | null;
  pending: boolean; hasActivity: boolean;
}
export const ARENA_WEEK_BRANDS = [
  { code: "AKEMI", name: "Akemi" }, { code: "DUNLOP", name: "Dunlopillo" },
  { code: "ZANOTTI", name: "Zanotti" }, { code: "ERGOTEX", name: "Ergotex" },
] as const;
/**
 * The weeks of a month (`YYYY-MM`), each named by its Friday — the fair
 * weekends a brand week is for. A fair belongs to the week it opens in,
 * so September 2026 is 4, 11, 18 and 25; October has five. The twin of SQL's
 * `member_arena_month_fridays`.
 */
export function arenaMonthFridays(period: string): string[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return [];
  const [year, month] = period.split("-").map(Number);
  const fridays: string[] = [];
  for (let day = 1; day <= 31; day++) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1) break;
    if (date.getUTCDay() === 5) fridays.push(date.toISOString().slice(0, 10));
  }
  return fridays;
}
/**
 * Which week of a month (`YYYY-MM`) the week named by `friday` is: 1 is its first fair weekend's — and the days after its
 * last weekend are one more, though their Friday is the next month's (2027-01-02: Mon 28 – Thu 31 December are December's
 * week 5). Null: no week of that month.
 */
export function arenaWeekNo(period: string, friday: string): number | null {
  const fridays = arenaMonthFridays(period);
  const i = fridays.indexOf(friday);
  if (i >= 0) return i + 1;
  const last = fridays[fridays.length - 1];
  if (!last) return null;
  return new Date(Date.parse(`${last}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10) === friday ? fridays.length + 1 : null;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** "13 Sep" — the day a week closes. */
export function arenaShortDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}
/** "4–6 Sep" for the weekend that starts on Friday 4 September; "30 Oct – 1 Nov" across a month. */
export function arenaWeekendLabel(friday: string): string {
  const start = new Date(`${friday}T00:00:00Z`);
  const end = new Date(start.getTime() + 2 * 86_400_000);
  const day = (date: Date) => date.getUTCDate();
  // A fixed spelling: en-GB writes September "Sept" in some runtimes and "Sep" in others.
  const month = (date: Date) => MONTHS[date.getUTCMonth()];
  return start.getUTCMonth() === end.getUTCMonth()
    ? `${day(start)}–${day(end)} ${month(end)}`
    : `${day(start)} ${month(start)} – ${day(end)} ${month(end)}`;
}
/**
 * The Friday of the fair weekend `day` (`YYYY-MM-DD`) belongs to: a week runs
 * Monday to Sunday, so Monday–Saturday look ahead to that week's Friday and a
 * Sunday looks back two days. "This week" for Today's week card and My brand weeks.
 */
export function arenaWeekFriday(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0 Sun … 6 Sat
  const offset = dow === 0 ? -2 : 5 - dow; // Sun → back to Fri; Mon–Sat → this week's Fri
  return new Date(d.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
}
/**
 * The brand weeks a member is shown: this week's and every one before it —
 * never a later weekend the ERP's Sales Attending already lists them at (the
 * user, 2026-10-12: "they only view their current and previous assign, but not
 * future"). `today` is the office's day.
 */
export function arenaWeeksSoFar<T extends { week: string }>(weeks: readonly T[], today: string): T[] {
  const friday = arenaWeekFriday(today);
  return weeks.filter(w => w.week <= friday);
}
export function arenaRankings(people: readonly ArenaPerson[], metric: ArenaMetric, brand?: string): ArenaRankedPerson[] {
  const rows = people.map(person => {
    const score = brand ? person.brands[brand] : person;
    const hasActivity = !!score && (metric === "sales" ? score.sales !== 0 : metric === "kpi" ? score.kpiQty > 0 : score.marginRevenue > 0);
    const pending = !!score && (metric === "margin" ? score.blindOrders > 0 || !Number.isFinite(score.marginRevenue) || !Number.isFinite(score.marginCost) : !Number.isFinite(metric === "sales" ? score.sales : score.kpiQty));
    const value = pending || !score ? null : metric === "sales" ? score.sales : metric === "kpi" ? score.kpiQty
      : score.marginRevenue > 0 ? ((score.marginRevenue - score.marginCost) / score.marginRevenue) * 100 : null;
    return { id: person.id, name: person.name, self: person.self, value, pending, hasActivity, position: null as number | null };
  }).sort((a, b) => a.value === null ? b.value === null ? a.name.localeCompare(b.name) : 1
    : b.value === null ? -1 : b.value - a.value || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  let previous: number | null = null;
  let position = 0;
  let ranked = 0;
  return rows.map(row => {
    if (row.value === null || !row.hasActivity) return row;
    ranked++;
    if (previous === null || row.value !== previous) position = ranked;
    previous = row.value;
    return { ...row, position };
  });
}

/** The brand a bill carries when the ERP put none on it. */
export const ARENA_UNBRANDED = "UNCLASSIFIED";

export type ArenaIncentiveBlock =
  | { reason: "no_brand" }
  | { reason: "no_cost"; brand: string };

export interface ArenaBrandStanding {
  brand: string; revenue: number; marginPct: number | null; blindOrders: number;
  /** Given away and never sold this month, its cost known (2026-10-30): no margin to read, below every tier. */
  noSales: boolean;
  /** Band keys this brand's own margin clears. */
  cleared: string[];
  /** The next rung of this brand's ladder, and how far off it is. */
  next: { label: string; marginPct: number; gap: number } | null;
}

export interface ArenaIncentive {
  brands: ArenaBrandStanding[];
  blocked: ArenaIncentiveBlock | null;
  earned: { bandKey: string; label: string; amount: number }[];
  amount: number;
}

/** What puts a brand in a person's margin: goods revenue, a bill still waiting for its cost, or a gift's cost. */
const inMargin = (score: ArenaScore): boolean => score.marginRevenue > 0 || score.blindOrders > 0 || score.marginCost > 0;

/**
 * Sold, and in no margin (2026-11-12): nothing of what they sold stands in a brand's margin, costs anything or waits
 * for a cost — a month of bills of a brand on its own scheme (2990s), which the facts answer no margin and a no-sales
 * cost of 0. Never somebody with no sales.
 */
export function arenaOwnOnly(person: ArenaPerson): boolean {
  return person.sales > 0 && !Object.values(person.brands).some(inMargin);
}

/** A brand's blended margin, or null when a bill of it has no cost. */
function brandMargin(score: ArenaScore): number | null {
  if (score.blindOrders > 0) return null;
  if (!(score.marginRevenue > 0)) return null;
  return (score.marginRevenue - score.marginCost) / score.marginRevenue;
}

/**
 * The monthly margin incentive as the ENGINE pays it, not as a ranking.
 *
 * Mirrors `marginIncentiveAcrossBrands`: thresholds follow the brand, EVERY
 * brand sold has to clear a tier for it to count, so the tiers earned are the
 * intersection of what each brand clears and the money stacks up that
 * intersection. Anything that makes one brand unjudgeable — a bill with no
 * brand, a bill with no cost — blocks the whole incentive and says which,
 * rather than quietly paying on the rest. A brand with no incentive tier has
 * not started (Zanotti, 2027-01-01): it is passed over, and no row here. A
 * brand given away and never sold (2026-10-30) is judged, not held: below every
 * tier, so nothing is earned.
 *
 * Kept as a pure function beside the ranking because the board's one promise
 * is that it agrees with the run, and that is only checkable if the rule lives
 * somewhere a test can reach.
 */
export function arenaIncentive(person: ArenaPerson, tiers: readonly ArenaTier[]): ArenaIncentive {
  // A brand counts the moment it carries commissionable goods revenue, costed
  // or not, or a gift's cost with no sales — the same test the engine makes
  // before it tallies a bill.
  const active = Object.entries(person.brands)
    .filter(([brand, score]) => inMargin(score) && (brand === ARENA_UNBRANDED || tiers.some(tier => tier.brand === brand)))
    .sort(([a], [b]) => a.localeCompare(b));

  const brands: ArenaBrandStanding[] = active.map(([brand, score]) => {
    const marginPct = brandMargin(score);
    const noSales = score.blindOrders === 0 && !(score.marginRevenue > 0) && score.marginCost > 0;
    const ladder = tiers.filter(tier => tier.brand === brand).slice().sort((a, b) => a.marginPct - b.marginPct);
    const cleared = marginPct === null ? [] : ladder.filter(tier => marginPct + 1e-9 >= tier.marginPct).map(tier => tier.bandKey);
    const next = marginPct === null ? undefined : ladder.find(tier => marginPct + 1e-9 < tier.marginPct);
    return {
      brand, revenue: score.marginRevenue, marginPct, blindOrders: score.blindOrders, noSales, cleared,
      next: next ? { label: next.label, marginPct: next.marginPct, gap: next.marginPct - marginPct! } : null,
    };
  });

  if (brands.length === 0) return { brands, blocked: null, earned: [], amount: 0 };

  const unbranded = brands.some(brand => brand.brand === ARENA_UNBRANDED);
  if (!unbranded && brands.some(brand => brand.noSales)) return { brands, blocked: null, earned: [], amount: 0 };
  const blind = brands.find(brand => brand.marginPct === null);
  const blocked: ArenaIncentiveBlock | null = unbranded ? { reason: "no_brand" }
    : blind ? { reason: "no_cost", brand: blind.brand } : null;
  if (blocked) return { brands, blocked, earned: [], amount: 0 };

  let keys = new Set(brands[0].cleared);
  for (const brand of brands.slice(1)) keys = new Set([...keys].filter(key => brand.cleared.includes(key)));

  // Amounts should agree across brands; the engine takes the lowest if they
  // ever disagree, so this does too.
  const earned = [...keys].map(key => {
    const defs = tiers.filter(tier => tier.bandKey === key);
    return { bandKey: key, label: defs[0].label, amount: Math.min(...defs.map(def => def.amount)) };
  }).sort((a, b) => b.amount - a.amount || a.bandKey.localeCompare(b.bandKey));

  return { brands, blocked: null, earned, amount: Math.round(earned.reduce((sum, tier) => sum + tier.amount, 0) * 100) / 100 };
}
