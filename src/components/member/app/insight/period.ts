import { MONTHS_SHORT } from "../format";

/**
 * Insight's Month / Quarter / Year, and which month the app opens on.
 *
 * A month is LIVE until it is closed for the member on Comm Cal (mig
 * 20261004020000): its bills still count in it while the month is being
 * closed, so on 4 October September is still moving. The app opens on the
 * month just gone while it is still open and the member has bills in it — the
 * prototype's "today is 3 Oct, September is Live" — and on the current month
 * once it is closed (or for a member with nothing in it). Today is the
 * exception: it is always the current month (user 2026-10-06), and a tap on
 * it opens Insight or the Arena on that month.
 */
export type PeriodKind = "monthly" | "quarterly" | "annual";

export interface InsightPeriod {
  kind: PeriodKind;
  /** 'YYYY-MM' — the first month in it. */
  from: string;
  /** 'YYYY-MM' — the last month in it (never past the current month). */
  through: string;
  /** `Sep 2026`, `Q3 2026`, `2026` — the date chip. */
  label: string;
  /** `Sep`, `Q3`, `2026` — the option's own label. */
  short: string;
}

export interface MonthState {
  /** First month the portal pays; earlier months were settled by hand. */
  paysFrom: string | null;
  /** Months closed for this member. */
  closed: readonly string[];
}

export function addMonths(period: string, n: number): string {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** Still moving: the current month, or one the portal pays that is not closed for them yet. */
export function isLiveMonth(month: string, current: string, state: MonthState): boolean {
  if (month === current) return true;
  if (month > current) return false;
  return !!state.paysFrom && month >= state.paysFrom && !state.closed.includes(month);
}

/**
 * The month the app opens on: the month just gone while it is still live and
 * holds the member's bills, else the current month.
 */
export function workingMonth(current: string, state: MonthState, monthsWithBills: readonly string[]): string {
  const previous = addMonths(current, -1);
  return isLiveMonth(previous, current, state) && monthsWithBills.includes(previous) ? previous : current;
}

export function monthPeriod(month: string, current: string): InsightPeriod {
  const short = MONTHS_SHORT[Number(month.slice(5, 7)) - 1];
  return { kind: "monthly", from: month, through: month <= current ? month : current, label: `${short} ${month.slice(0, 4)}`, short };
}

export function quarterPeriod(year: number, q: number, current: string): InsightPeriod {
  const from = `${year}-${String((q - 1) * 3 + 1).padStart(2, "0")}`;
  const last = addMonths(from, 2);
  return { kind: "quarterly", from, through: last <= current ? last : current, label: `Q${q} ${year}`, short: `Q${q}` };
}

export function yearPeriod(year: number, current: string): InsightPeriod {
  const last = `${year}-12`;
  return { kind: "annual", from: `${year}-01`, through: last <= current ? last : current, label: String(year), short: String(year) };
}

/** Which period of a kind holds a month. */
export function periodOf(kind: PeriodKind, month: string, current: string): InsightPeriod {
  const year = Number(month.slice(0, 4));
  if (kind === "monthly") return monthPeriod(month, current);
  if (kind === "quarterly") return quarterPeriod(year, Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1, current);
  return yearPeriod(year, current);
}

export interface PeriodOption {
  period: InsightPeriod;
  /** `Live`, or nothing: the year is in the label above it. */
  sub: string;
  live: boolean;
}

/** How far back the date sheet goes: a year of months, a year of quarters. */
const MONTHS_BACK = 12;
const QUARTERS_BACK = 4;

/**
 * The date sheet's choices, oldest first: the last twelve months, the last four
 * quarters, and last year and this one. They cross the new year (2027-01-01):
 * listing only THIS year's months left January alone in the sheet, and
 * December, still being closed, could not be opened at all.
 */
export function periodOptions(kind: PeriodKind, current: string, state: MonthState): PeriodOption[] {
  if (kind === "monthly") {
    return Array.from({ length: MONTHS_BACK }, (_, i) => {
      const month = addMonths(current, i + 1 - MONTHS_BACK);
      const live = isLiveMonth(month, current, state);
      return { period: monthPeriod(month, current), sub: live ? "Live" : "", live };
    });
  }
  if (kind === "quarterly") {
    return Array.from({ length: QUARTERS_BACK }, (_, i) => {
      const live = i === QUARTERS_BACK - 1;
      return { period: periodOf("quarterly", addMonths(current, (i + 1 - QUARTERS_BACK) * 3), current), sub: live ? "Live" : "", live };
    });
  }
  const year = Number(current.slice(0, 4));
  return [year - 1, year].map(y => ({ period: yearPeriod(y, current), sub: y === year ? "Live" : "", live: y === year }));
}
