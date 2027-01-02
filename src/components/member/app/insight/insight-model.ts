import type { MemberBand, MemberDownlineRow, MemberScore, MemberTarget } from "@/lib/member/types";
import { kpiLadderUnits, type MemberKpiSummary } from "@/lib/member/kpi-summary";
import type { MemberBookOrder, MemberOrderBook } from "@/lib/member/order-book";
import { arenaWeekNo } from "@/lib/member/arena";
import { holdersLine, pctLabel } from "@/lib/member/share-requests";
import { dayRange, firstName, initials, klDate, monthName, monthShort, rm, shortDay } from "../format";
import { ratioLabel } from "@/lib/commission/bill-comm-ratio";
import { barPos, brandLadder, pctText, rowFor, TONES, type Ladder, type LadderRow, type Tone } from "./ladder";
import type { InsightPeriod } from "./period";

/**
 * Insight's screens as strings — every number is the backend's own: the bills
 * are `member_order_book`'s, the team `member_insight_snapshot` /
 * `member_insight_range`, the KPI threshold `member_kpi_summary`, each brand's
 * ladder its own `comm_margin_bands`. The prototype's wording, verbatim,
 * wherever the data allows it — except how the cost is made up, which no
 * screen says (user 2026-10-05: that leaks our numbers).
 */

export const BRAND_NAMES: Record<string, string> = { AKEMI: "Akemi", ERGOTEX: "Ergotex", DUNLOP: "Dunlopillo", ZANOTTI: "Zanotti", UNCLASSIFIED: "No brand" };
/** The prototype's `BILL_BRAND`: a brand's colour and its tint. */
const BRAND_COLORS: Record<string, { color: string; tint: string }> = {
  AKEMI: { color: "var(--rv-accent)", tint: "var(--rv-peach-bg)" },
  ERGOTEX: { color: "var(--rv-green)", tint: "var(--rv-green-bg)" },
  ZANOTTI: { color: "var(--rv-amber)", tint: "var(--rv-gold-tint)" },
  DUNLOP: { color: "var(--rv-brown)", tint: "var(--rv-sand)" },
};
const NEUTRAL_BRAND = { color: "var(--rv-sub)", tint: "var(--rv-sand)" };
const KPI_SHADES = ["--rv-tier-deep", "--rv-tier-top", "--rv-green", "--rv-kpi-4", "--rv-kpi-5", "--rv-kpi-6", "--rv-kpi-7", "--rv-kpi-8", "--rv-kpi-9"].map(v => `var(${v})`);

export const brandName = (code: string) => BRAND_NAMES[code] ?? code.charAt(0) + code.slice(1).toLowerCase();
export const brandColors = (code: string) => BRAND_COLORS[code] ?? NEUTRAL_BRAND;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface InsightInput {
  period: InsightPeriod;
  /** The member's bills over the period. Null while loading. */
  book: MemberOrderBook | null;
  /** The member's own score and team for the period. */
  me: MemberScore | null;
  downline: MemberDownlineRow[];
  /** Month only: this rung's gates. */
  target: MemberTarget | null;
  /** Month only: the KPI summary (enabled, threshold, items). */
  kpi: MemberKpiSummary | null;
  /** Whether KPI pays at all (the working month's summary) — read for a quarter or a year. */
  kpiEnabled?: boolean;
  bands: MemberBand[];
  name: string;
  title: string;
  /**
   * The Principal viewing nobody (2026-10-25 — "直接 show 全部人的单"): the WHOLE sub-department, by its name. The bills
   * are everybody's, each naming its salesperson; the team is everybody, with no "you"; nothing is measured against a
   * person's threshold or tier.
   */
  whole?: string;
  /**
   * …and whom a tap on the team opens: everybody the Principal may view there (View as, read-only) — or, for a member
   * (2026-11-03), everybody their My team lists, whose own Insight a tap opens (Insight › My team › a person).
   */
  canView?: ReadonlySet<string>;
  /**
   * Insight › My team › a person (2026-11-03): the book is THEIRS, named by their first name — what a page says of
   * "you" it says of them (`How JAMES reached 12`, `JAMES’s part 50%`).
   */
  of?: string;
  /**
   * Month only (2026-11-14): each person's units of a brand on its own scheme (2990s), by staff id — the same month's
   * Arena's per-brand scores. My team reads KPI hit against the sub-department's threshold with them taken out, as
   * the person's own card reads it (`kpiLadderUnits`). Absent, or nobody in it: every unit, as before.
   */
  ownSchemeKpi?: ReadonlyMap<string, number>;
}

// ── shared derivations ─────────────────────────────────────────────────────
export interface BrandStat {
  code: string;
  goods: number;
  orders: number;
  /** Blended layer-2 margin of its costed bills, %, or null when none is costed. */
  margin: number | null;
  /** Counted bills of this brand still without a cost. */
  blind: number;
  /** Given away and never sold, its cost known (2026-10-30): no margin to read, below every tier. */
  noSales: boolean;
  ladder: Ladder;
  row: LadderRow | null;
}

/**
 * An old bill topped up (2026-11-07): commission only — listed with the member's bills, counted in no sales, KPI,
 * margin, target or Arena (the user: "i want can view, then mention no count in sales target (arena)").
 */
const sold = (o: MemberBookOrder) => o.commissionOnly !== true;
export const counted = (book: MemberOrderBook | null) => (book?.orders ?? []).filter(o => o.cleared && sold(o));
export const waiting = (book: MemberOrderBook | null) => (book?.orders ?? []).filter(o => !o.cleared && sold(o));

/** What an old bill says of itself, on its row and its sheet. */
export const OLD_BILL_PILL = "Commission only";
export const OLD_BILL_ROW = "Not in sales · target · Arena";
/** "your" for the member's own book; a person's first name on My team's, the sub-department's name on the whole's. */
export function oldBillNote(whose?: string): string {
  const of = whose ? `${whose}’s` : "your";
  return `Pays ${whose ?? "you"} commission only. Not counted in ${of} sales, ${of} target or the Arena.`;
}

function blend(orders: readonly MemberBookOrder[]): number | null {
  let revenue = 0;
  let cost = 0;
  for (const o of orders) {
    if (o.margin === null || !(o.revenue > 0)) continue;
    revenue += o.revenue;
    cost += o.revenue * (1 - o.margin / 100);
  }
  return revenue > 0 ? ((revenue - cost) / revenue) * 100 : null;
}

/**
 * A gift on a bill of its own: no sales, its cost known (2026-10-30 — the user: "show, no sales. but consider margin
 * negative as well. make sure in the calculation of monthly"). It has no margin of its own and counts against the
 * month's: the book's `margins` carry its cost, which no bill here does.
 */
export const noSalesBill = (o: MemberBookOrder): boolean => o.margin === null && o.noSales === true;

/**
 * A bill of a brand on its own commission scheme (2990s, 2026-11-12 — the user: "依然算作 Fair 的 revenue … 唯一不同的是
 * 看不到 margin"; "他唯一不会出现的，只是所谓的 margin arena"): in the member's sales, their target and the Sales, Brand
 * and KPI boards — and in no margin: it has none to read, waits for no cost, and its brand is on no ladder.
 */
export const ownSchemeBill = (o: MemberBookOrder): boolean => o.ownScheme === true;
/** What such a bill says where a margin or its tier would be. */
export const OWN_SCHEME_PILL = "Own scheme";

/**
 * What stands where a month's margin would be when it reads none (2026-11-12): a cost still waited for; the brand's
 * own scheme when what was sold stands in no margin at all — a month of 2990s bills read "No sales yet" beside its
 * RM 21,200 of sales; else no sales yet.
 */
export const noMarginTag = (pending: boolean, ownOnly: boolean): string =>
  pending ? "Cost pending" : ownOnly ? OWN_SCHEME_PILL : "No sales yet";

/**
 * A month's score — a person's — that sold and stands in no margin: nothing of it is measured, costs anything or
 * waits for a cost. Only the bills of a brand on its own scheme are so (the facts answer them no margin and a
 * no-sales cost of 0); a gift costs something, an uncosted bill waits.
 */
export const ownOnlyScore = (score: { sales: number; marginRevenue: number; marginCost: number; blindOrders: number }): boolean =>
  score.sales > 0 && !(score.marginRevenue > 0) && !(score.marginCost > 0) && !(score.blindOrders > 0);

/** Every counted bill of the book is of a brand on its own scheme: the month sold, and stands in no margin. */
const ownOnlyBook = (book: MemberOrderBook | null): boolean => {
  const done = counted(book);
  return done.length > 0 && done.every(ownSchemeBill);
};

/** Waits for a cost: a bill that sells with none yet, or a gift whose goods are not all costed. An answer from before the server said which bills have no sales reads as it always did. */
const pendingCost = (o: MemberBookOrder): boolean =>
  o.margin === null && !ownSchemeBill(o) && (o.noSales === undefined ? o.revenue > 0 : !o.noSales);

/** The margin the book's counted bills make together: the server's own, a no-sales bill's cost in it, when it gave one. */
function bookMargin(book: MemberOrderBook | null, brand?: string): number | null {
  if (book?.margins) return brand === undefined ? book.margins.overall : book.margins.brands[brand] ?? null;
  const done = counted(book);
  return blend(brand === undefined ? done : done.filter(o => o.brand === brand));
}

export function brandStats(book: MemberOrderBook | null, bands: readonly MemberBand[]): BrandStat[] {
  const byBrand = new Map<string, MemberBookOrder[]>();
  // The brands a margin is read on: a bill of a brand on its own scheme (2990s) is on no ladder, so it is no row here,
  // holds no incentive and waits for no cost.
  for (const o of counted(book)) if (!ownSchemeBill(o)) byBrand.set(o.brand, [...(byBrand.get(o.brand) ?? []), o]);
  return [...byBrand.entries()]
    .map(([code, orders]) => {
      const ladder = brandLadder(bands.filter(b => b.brand === code));
      const margin = bookMargin(book, code);
      const blind = orders.filter(pendingCost).length;
      // The server names a brand among its margins once something of it counts: a gift that cost something does.
      const counts = book?.margins ? Object.prototype.hasOwnProperty.call(book.margins.brands, code) : orders.some(noSalesBill);
      return {
        code, orders: orders.length, ladder, margin, blind,
        noSales: margin === null && blind === 0 && counts,
        goods: orders.reduce((s, o) => s + o.revenue, 0),
        row: rowFor(margin, ladder),
      };
    })
    .sort((a, b) => b.goods - a.goods || a.code.localeCompare(b.code));
}

/** The tier label and its tone a brand reads as: a tier only once every bill is costed. */
function brandPill(b: BrandStat): { pill: string; tone: Tone } {
  if (b.code === "UNCLASSIFIED") return { pill: "No ladder", tone: "none" };
  if (b.blind > 0) return { pill: "Cost pending", tone: "warn" };
  // Every bill of it a gift with no sales: a cost and no margin to read (a gift that cost nothing, no cost either).
  if (b.margin === null) return { pill: "No sales", tone: b.noSales ? "bad" : "none" };
  return b.row ? { pill: b.row.label, tone: b.row.tone } : { pill: "No ladder", tone: "none" };
}

/** A bill's margin read on its own brand's ladder — a bill with no sales at the foot of it, below every tier. */
function billRow(o: MemberBookOrder, ladders: Map<string, Ladder>, bands: readonly MemberBand[]): LadderRow | null {
  let ladder = ladders.get(o.brand);
  if (!ladder) {
    ladder = brandLadder(bands.filter(b => b.brand === o.brand));
    ladders.set(o.brand, ladder);
  }
  return rowFor(noSalesBill(o) ? -Infinity : o.margin, ladder);
}

const stillDue = (o: MemberBookOrder) => Math.max(0, (o.depositNeeded ?? 0) - o.paid);
/** What a bill not cleared yet waits for besides money: The Conts' orders, by the terms their ERP keeps (2026-12-26). */
const waitsFor = (o: MemberBookOrder) => (o.depositNeeded === null ? "No payment terms" : "Deposit to confirm");

// ── Insight › main ─────────────────────────────────────────────────────────
export interface InsightCardVM { right: string; rightAccent: boolean; amount: string; bar: number | null; sub: string }
export interface BrandRowVM { code: string; name: string; sub: string; pct: string; pill: string; tone: Tone }
/** `open`: a tap views them (the Principal's whole sub-department, 2026-10-25). */
export interface TeamRowVM { id: string; ini: string; name: string; title: string; sales: string; meta: string; mine: boolean; open?: boolean }
export interface InsightMainVM {
  personal: {
    sales: InsightCardVM;
    /** `top`: the items sold most, a line each on the card; `sub` stands there when there is none to name. */
    kpi: { value: string; pill: string; pillTone: Tone; sub: string; top?: { name: string; n: number }[] };
    orders: { value: string; pill: string; sub: string; subAmber: boolean };
    overall: string;
    /** The month sold and stands in no margin (every counted bill a brand's on its own scheme): no brand row, and no "No counted sales yet". */
    ownOnly: boolean;
    brands: BrandRowVM[];
    notice: { title: string; body: string } | null;
  };
  team: {
    sales: InsightCardVM;
    members: { value: string; sub: string };
    kpiHit: { value: string; sub: string };
    rows: TeamRowVM[];
  };
}

function salesCard(sales: number, target: number | null, fallbackSub: string, whose: "your" | "the" = "your", team = ""): InsightCardVM {
  if (target && target > 0) {
    const pct = Math.round((sales / target) * 100);
    const gap = target - sales;
    return {
      right: `${pct}% of target`, rightAccent: true, amount: rm(sales), bar: Math.min(100, Math.max(0, pct)),
      sub: gap > 0 ? `${rm(gap)} to ${whose} ${rm(target)} ${team}target` : `${rm(target)} ${team}target reached`,
    };
  }
  return { right: "Counted sales", rightAccent: false, amount: rm(sales), bar: null, sub: fallbackSub };
}

/** On the incentive: a brand with a tier to reach, or a bill with no brand. One with none has not started (2027-01-01). */
const onIncentive = (s: BrandStat) => s.code === "UNCLASSIFIED" || s.ladder.incentives.length > 0;

/**
 * What every brand's costed bills reach together — the run's rule: every brand must clear a tier. A brand given away
 * and never sold clears none (2026-10-30).
 */
function tierReached(stats: readonly BrandStat[]): LadderRow | null {
  const costed = stats.filter(s => s.code !== "UNCLASSIFIED" && onIncentive(s) && (s.margin !== null || s.noSales));
  if (!costed.length) return null;
  let common: LadderRow[] | null = null;
  for (const s of costed) {
    const margin = s.margin;
    const cleared = margin === null ? [] : s.ladder.rows.filter(r => r.kind === "incentive" && margin + 1e-9 >= r.threshold);
    common = common === null ? cleared : common.filter(c => cleared.some(r => r.label === c.label));
  }
  return (common ?? []).sort((a, b) => b.amount - a.amount || b.threshold - a.threshold)[0] ?? null;
}

export interface MarginStanding {
  /** Blended layer-2 margin of every counted, costed bill, %. */
  margin: number | null;
  /** The incentive tier every costed brand reaches together. */
  tier: LadderRow | null;
  /** A bill without cost (or without a brand) holds the incentive back. */
  held: boolean;
  /** Counted bills still without a cost. */
  blind: number;
  /** The lowest incentive's label, for "Below Tier 1". */
  lowest: string | null;
  /** The month sold, and every counted bill is of a brand on its own scheme (2026-11-12): no margin to read, none waited for. */
  ownOnly: boolean;
}

/** Where the month's margin stands — one reading for Today and Insight alike. */
export function marginStanding(book: MemberOrderBook | null, bands: readonly MemberBand[]): MarginStanding {
  const stats = brandStats(book, bands);
  const lowest = stats.flatMap(s => s.ladder.incentives).sort((a, b) => a.threshold - b.threshold)[0]?.label ?? null;
  return {
    margin: bookMargin(book),
    tier: tierReached(stats),
    held: stats.some(s => onIncentive(s) && (s.blind > 0 || s.code === "UNCLASSIFIED")),
    blind: stats.reduce((n, s) => n + s.blind, 0),
    lowest,
    ownOnly: ownOnlyBook(book),
  };
}

function heldNotice(stats: readonly BrandStat[]): { title: string; body: string } | null {
  const tier = tierReached(stats);
  if (!tier) return null;
  const holders = stats.filter(s => s.code !== "UNCLASSIFIED" && onIncentive(s) && s.blind > 0);
  const unbranded = stats.find(s => s.code === "UNCLASSIFIED");
  if (!holders.length && !unbranded) return null;
  const blind = holders.reduce((n, s) => n + s.blind, 0);
  const names = holders.map(s => brandName(s.code));
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  if (holders.length) {
    return {
      title: "Margin incentive held",
      body: `${who} ${names.length > 1 ? "have" : "has"} ${plural(blind, "bill")} without cost. Every brand must clear a tier, so ${tier.label} pays once ${blind === 1 ? "that bill is" : "those bills are"} costed.`,
    };
  }
  const n = unbranded!.orders;
  return {
    title: "Margin incentive held",
    body: `${plural(n, "bill")} ${n === 1 ? "has" : "have"} no brand. Every bill must be on a brand's ladder, so ${tier.label} pays once ${n === 1 ? "it has" : "they have"} one.`,
  };
}

/** A KPI item's name with its size left out: "TRION (A) (HB STR) BEDFRAME (6FT) (183X190CM)" is the card's "TRION (A) (HB STR) BEDFRAME". */
const KPI_SIZE = /\s*\((?:\d+(?:\.\d+)?\s*FT|\d+\s*X\s*\d+\s*CM|CUSTOM)\)/gi;
const sizeless = (name: string) => name.replace(KPI_SIZE, "").trim() || name;

/** The two KPI items sold most, for the card — one item in several sizes counted together; the KPI page lists each. */
function kpiTopItems(book: MemberOrderBook | null, kpi: MemberKpiSummary | null): { sub: string; top: { name: string; n: number }[] } {
  const byName = new Map<string, number>();
  const add = (name: string, n: number) => { if (n > 0) byName.set(sizeless(name), (byName.get(sizeless(name)) ?? 0) + n); };
  if (kpi?.items.some(i => i.quantity > 0)) for (const i of kpi.items) add(i.label, i.quantity);
  else for (const o of counted(book)) for (const l of o.lines) add(l.name, l.kpiQty);
  return { sub: "No KPI items yet", top: [...byName.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name, n]) => ({ name, n })) };
}

export function kpiOn(input: Pick<InsightInput, "kpi" | "kpiEnabled">): boolean {
  return input.kpi ? input.kpi.enabled : input.kpiEnabled ?? true;
}

export function insightMain(input: InsightInput): InsightMainVM {
  const { book, period } = input;
  const done = counted(book);
  const held = waiting(book);
  const sales = done.reduce((s, o) => s + o.revenue, 0);
  const heldSum = held.reduce((s, o) => s + o.revenue, 0);
  const monthly = period.kind === "monthly";
  const stats = brandStats(book, input.bands);
  const overall = bookMargin(book);

  // KPI card
  const whole = input.whole;
  const kpiEnabled = kpiOn(input);
  const kpiTotal = monthly && input.kpi ? input.kpi.total : done.reduce((s, o) => s + o.kpiQty, 0);
  const threshold = monthly ? input.kpi?.threshold ?? null : null;
  // The threshold is the sub-department's own ladder, read against its own units: a brand's own item (2990s' upgrade,
  // 2026-11-12) is counted in the total and is no part of it.
  const ladder = monthly && input.kpi ? kpiLadderUnits(input.kpi) : kpiTotal;
  let kpiCard: InsightMainVM["personal"]["kpi"];
  if (!kpiEnabled) kpiCard = { value: "—", pill: "Not counted", pillTone: "none", sub: "KPI is off this month" };
  // Everybody's KPI items (2026-10-25 — "显示大家的 KPI 都卖了几个"): a threshold is a person's, never the whole's.
  else if (whole) kpiCard = { value: String(kpiTotal), pill: `All of ${whole}`, pillTone: "neutral", ...kpiTopItems(book, input.kpi) };
  else if (threshold !== null) {
    kpiCard = ladder >= threshold
      ? { value: String(kpiTotal), pill: `Hit · ${threshold} needed`, pillTone: "good", ...kpiTopItems(book, input.kpi) }
      : { value: String(kpiTotal), pill: `${threshold - ladder} to go · ${threshold} needed`, pillTone: "neutral", ...kpiTopItems(book, input.kpi) };
  } else kpiCard = { value: String(kpiTotal), pill: monthly ? "No threshold" : "Sum of months", pillTone: "neutral", ...kpiTopItems(book, input.kpi) };

  // Team — the whole sub-department's is everybody, and nobody is "you".
  const team = [input.me && !whole ? { ...input.me, name: input.name, title: input.title, mine: true } : null, ...input.downline.map(d => ({ ...d, mine: false }))]
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const teamSales = team.reduce((s, r) => s + r.sales, 0);
  const teamOrders = team.reduce((s, r) => s + r.orders, 0);
  const members = team.length;
  const kpiCounts = kpiEnabled && threshold !== null;
  // A person's units toward the sub-department's threshold: every unit but a brand's own (2990s', 2026-11-14) — the
  // reader's own, from their KPI summary, as their card above reads them.
  const ladderOf = (r: (typeof team)[number]) => r.mine && monthly && input.kpi
    ? kpiLadderUnits(input.kpi)
    : Math.max(0, r.kpiQty - (input.ownSchemeKpi?.get(r.staffId) ?? 0));
  const hits = kpiCounts ? team.filter(r => ladderOf(r) >= threshold!).length : 0;
  const rows: TeamRowVM[] = [...team].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name)).map(r => {
    const m = r.marginRevenue > 0 ? ((r.marginRevenue - r.marginCost) / r.marginRevenue) * 100 : null;
    const marginText = m === null ? noMarginTag(r.blindOrders > 0, ownOnlyScore(r)) : `${m.toFixed(1)}%`;
    return {
      id: r.staffId || (r.mine ? "me" : r.name), ini: initials(r.name), name: r.mine ? `${r.name} (you)` : r.name, title: r.title,
      sales: rm(r.sales), meta: kpiCounts ? `${marginText} · ${ladderOf(r) >= threshold! ? "KPI hit" : "KPI pending"}` : marginText, mine: r.mine,
      ...(input.canView?.has(r.staffId) ? { open: true } : {}),
    };
  });

  return {
    personal: {
      sales: salesCard(sales, monthly ? input.target?.personal ?? null : null,
        heldSum > 0 ? `${plural(done.length, "order")} · ${rm(heldSum)} waiting for deposit` : `${plural(done.length, "order")} counted`),
      kpi: kpiCard,
      orders: {
        value: String(done.length), pill: "Deposit cleared",
        sub: held.length ? `${held.length} waiting for deposit` : "Nothing waiting", subAmber: held.length > 0,
      },
      overall: overall === null ? noMarginTag(done.some(pendingCost), ownOnlyBook(book)) : `${overall.toFixed(1)}% overall`,
      ownOnly: ownOnlyBook(book),
      brands: stats.map(b => {
        const { pill, tone } = brandPill(b);
        return { code: b.code, name: brandName(b.code), sub: `${rm(b.goods)} goods · ${plural(b.orders, "order")}`, pct: b.margin === null ? "—" : `${b.margin.toFixed(1)}%`, pill, tone };
      }),
      // The margin incentive is a person's: nothing is held for a whole sub-department.
      notice: whole ? null : heldNotice(stats),
    },
    team: {
      sales: salesCard(teamSales, monthly ? input.target?.group ?? null : null, `${plural(members, "person", "people")} · ${plural(teamOrders, "order")}`, "the", "team "),
      members: whole ? { value: String(members), sub: `Everybody in ${whole}` }
        : { value: String(members), sub: members <= 1 ? "Just you" : `You + ${plural(members - 1, "downline")}` },
      kpiHit: !kpiEnabled ? { value: "—", sub: "KPI not counted" }
        : threshold === null ? { value: "—", sub: monthly ? "No threshold set" : "Month view only" }
        : { value: `${hits} of ${members}`, sub: members - hits ? `${members - hits} still pending` : "Everyone hit" },
      rows,
    },
  };
}

// ── Insight › My sales orders ──────────────────────────────────────────────
export interface BillRowVM {
  id: string;
  no: string;
  sub: string;
  /** The bill's whole sales — "完整 full figure" (2026-11-07). */
  amt: string;
  amtMuted: boolean;
  pill: string;
  pillInk: string;
  kpiText: string | null;
  /** What of it counts for the reader when that is less than the whole — a part, a margin cut: "Arena RM 5,000". */
  arena?: string | null;
}

/** The bill's whole sales, and what of it counts for the reader — said when the two differ (2026-11-07). */
function counts(o: MemberBookOrder): { whole: number; arena: string | null } {
  const whole = o.fullRevenue ?? o.revenue;
  return { whole, arena: Math.round(o.revenue * 100) < Math.round(whole * 100) ? `Arena ${rm(o.revenue)}` : null };
}
export interface WeekTabVM { key: string; title: string; brand: string; dates: string; color: string; tint: string }
export interface WeekCardVM { brandWeek: string; total: string; place: string; dates: string; stats: string; tint: string; bills: BillRowVM[] }
export interface BillsVM {
  counted: { amount: string; sub: string };
  waiting: { amount: string; sub: string };
  tabs: WeekTabVM[];
  weeks: Record<string, WeekCardVM>;
  waitBills: BillRowVM[];
  footnote: string;
}

const EARLIER = "earlier";

interface Group { key: string; title: string; orders: MemberBookOrder[] }

/**
 * A month's bills by week — the week their fair opens in; of a fair of more than seven days, the week each was sold in
 * (2027-01-02, `comm_bill_week`) — and a quarter's or a year's by month.
 */
export function billGroups(input: Pick<InsightInput, "book" | "period">): Group[] {
  const orders = input.book?.orders ?? [];
  if (input.period.kind !== "monthly") {
    const byMonth = new Map<string, MemberBookOrder[]>();
    for (const o of orders) byMonth.set(o.recognitionMonth, [...(byMonth.get(o.recognitionMonth) ?? []), o]);
    return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, list]) => ({ key: m, title: monthName(m).slice(0, 3), orders: list }));
  }
  const byWeek = new Map<string, MemberBookOrder[]>();
  const earlier: MemberBookOrder[] = [];
  for (const o of orders) {
    // An old bill topped up (2026-11-07) sits in this month, dated by a fair months before: with the carried-in bills,
    // never a week of its own.
    if (o.carried || !sold(o)) earlier.push(o);
    else byWeek.set(o.week, [...(byWeek.get(o.week) ?? []), o]);
  }
  const groups: Group[] = [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, list]) => {
    const n = arenaWeekNo(input.period.from, week);
    return { key: week, title: n ? `Week ${n}` : shortDay(week), orders: list };
  });
  if (earlier.length) groups.unshift({ key: EARLIER, title: "Earlier", orders: earlier });
  return groups;
}

/**
 * The brand a week is worked for: the stored brand-week pick, else the booth (or brand) with the most bills. The days after
 * the month's last weekend have a Friday of the next month, whose brand week is that month's, not theirs.
 */
function weekBrand(group: Group, picks: Record<string, string>, month: string): string | null {
  if (picks[group.key] && group.key.slice(0, 7) <= month) return picks[group.key];
  const count = new Map<string, { n: number; revenue: number }>();
  for (const o of group.orders) {
    const b = o.booth ?? (o.brand === "UNCLASSIFIED" ? null : o.brand);
    if (!b) continue;
    const c = count.get(b) ?? { n: 0, revenue: 0 };
    count.set(b, { n: c.n + 1, revenue: c.revenue + o.revenue });
  }
  return [...count.entries()].sort((a, b) => b[1].n - a[1].n || b[1].revenue - a[1].revenue)[0]?.[0] ?? null;
}

/** The fair a week's bills were mostly written at (for the brand worked). */
function weekFair(group: Group, brand: string | null) {
  const pool = group.orders.filter(o => !brand || (o.booth ?? o.brand) === brand);
  const tally = new Map<string, { n: number; o: MemberBookOrder }>();
  for (const o of pool.length ? pool : group.orders) {
    const key = `${o.venue}|${o.fairStart ?? ""}|${o.organiser ?? ""}`;
    tally.set(key, { n: (tally.get(key)?.n ?? 0) + 1, o });
  }
  return [...tally.values()].sort((a, b) => b.n - a.n)[0]?.o ?? null;
}

const plusDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function weekDates(group: Group, fair: MemberBookOrder | null): string {
  const isWeek = /^\d{4}-\d{2}-\d{2}$/.test(group.key);
  if (fair?.fairStart && fair.fairEnd) {
    // Of a fair of more than seven days, the days it was open in this Monday–Sunday week.
    const long = isWeek && plusDays(fair.fairStart, 7) <= fair.fairEnd;
    const [monday, sunday] = long ? [plusDays(group.key, -4), plusDays(group.key, 2)] : [fair.fairStart, fair.fairEnd];
    return dayRange(monday > fair.fairStart ? monday : fair.fairStart, sunday < fair.fairEnd ? sunday : fair.fairEnd);
  }
  if (group.key === EARLIER) return "Carried in";
  if (isWeek) return dayRange(group.key, plusDays(group.key, 2));
  return plural(group.orders.length, "bill");
}

/** Whose bill it is, on a whole sub-department's book (2026-10-25). */
const sellerOf = (o: MemberBookOrder) => (o.seller?.name ? firstName(o.seller.name) : "No salesperson");

/** A week's booths — each brand at each fair — and its venues, for a whole sub-department's week (2026-10-25). */
function boothsOf(orders: readonly MemberBookOrder[]): { booths: number; venues: string } {
  const booths = new Set(orders.map(o => `${o.venue}|${o.booth ?? o.brand}`));
  const venues = [...new Set(orders.map(o => o.venue).filter(Boolean))];
  return { booths: booths.size, venues: venues.length > 2 ? `${venues.slice(0, 2).join(" · ")} +${venues.length - 2}` : venues.join(" · ") };
}

export function billsView(input: InsightInput): BillsVM {
  const { book, whole } = input;
  const kpiEnabled = kpiOn(input);
  const ladders = new Map<string, Ladder>();
  const picks = book?.brandWeeks ?? {};
  const groups = billGroups(input);
  const weekOf = new Map<string, string>();
  for (const g of groups) for (const o of g.orders) weekOf.set(o.id, g.title);
  // Everybody's bills: each names its salesperson first.
  const who = (o: MemberBookOrder) => (whole ? `${sellerOf(o)} · ` : "");

  const row = (o: MemberBookOrder, sub: string): BillRowVM => {
    // An old bill topped up (2026-11-07): listed, muted, and said to count in nothing but commission.
    const { whole, arena } = counts(o);
    if (!sold(o)) {
      return { id: o.id, no: o.number, sub: `${who(o)}${o.customer || "Walk-in"} · ${OLD_BILL_ROW}`, amt: rm(whole), amtMuted: true,
        pill: o.cleared ? OLD_BILL_PILL : "Deposit due", pillInk: o.cleared ? TONES.neutral.ink : TONES.warn.ink, kpiText: null, arena: null };
    }
    const band = billRow(o, ladders, input.bands);
    const due = stillDue(o);
    const gift = noSalesBill(o);
    // A bill of a brand on its own scheme (2990s): no margin to read — it says so, in no tier's colour.
    const own = ownSchemeBill(o);
    const pill = !o.cleared ? (due > 0 ? `Due ${rm(due)}` : waitsFor(o)) : own ? OWN_SCHEME_PILL : gift ? "No sales" : o.margin === null ? "Cost pending" : `${o.margin.toFixed(1)}%`;
    const ink = !o.cleared ? TONES.warn.ink : own ? TONES.neutral.ink
      : o.margin === null && !gift ? TONES.warn.ink : TONES[band?.tone ?? (gift ? "bad" : "neutral")].ink;
    // The whole bill, and what of it is the reader's sales — a part, a margin cut (the user: "Sales Order 那边会显示完整
    // full figure，但会多一个 remark … 注明算他的 amount 是 5,000 块").
    return { id: o.id, no: o.number, sub, amt: rm(whole), amtMuted: !o.cleared, pill, pillInk: ink, kpiText: kpiEnabled ? `KPI ${o.kpiQty}` : null, arena };
  };

  const tabs: WeekTabVM[] = [];
  const weeks: Record<string, WeekCardVM> = {};
  for (const g of groups) {
    // A whole sub-department works every booth of a week: no one brand week is its.
    const brand = g.key === EARLIER || whole ? null : weekBrand(g, picks, input.period.from);
    const colors = brand ? brandColors(brand) : NEUTRAL_BRAND;
    const fair = g.key === EARLIER ? null : weekFair(g, brand);
    const dates = weekDates(g, fair);
    const done = g.orders.filter(o => o.cleared && sold(o));
    const wait = g.orders.filter(o => !o.cleared && sold(o)).length;
    const old = g.orders.length - done.length - wait;
    const kpi = done.reduce((s, o) => s + o.kpiQty, 0);
    const monthly = input.period.kind === "monthly";
    const all = whole && g.key !== EARLIER ? boothsOf(g.orders) : null;
    tabs.push({ key: g.key, title: g.title,
      brand: g.key === EARLIER ? "Carried in" : all ? plural(all.booths, "booth") : brand ? brandName(brand) : "No booth",
      dates: g.key === EARLIER ? plural(g.orders.length, "bill") : monthly ? dates : plural(g.orders.length, "bill"), ...colors });
    weeks[g.key] = {
      brandWeek: g.key === EARLIER ? "From earlier months" : !monthly ? monthName(g.key) : all ? `All of ${whole}` : brand ? `${brandName(brand)} week` : "No brand week",
      total: rm(done.reduce((s, o) => s + o.revenue, 0)),
      place: g.key === EARLIER ? "Bills written before this month, paying in it"
        : all ? [plural(all.booths, "booth"), all.venues || null].filter(Boolean).join(" · ")
        : [fair?.venue || null, fair?.organiser ?? null].filter(Boolean).join(" · ") || "No fair",
      dates: g.key === EARLIER || !monthly ? `${plural(g.orders.length, "bill")}` : dates,
      stats: `${plural(done.length, "order")}${kpiEnabled ? ` · KPI ${kpi}` : ""}${wait ? ` · ${wait} waiting` : ""}${old ? ` · ${plural(old, "old bill")}` : ""}`,
      tint: colors.tint,
      bills: [...g.orders].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number))
        .map(o => row(o, `${who(o)}${o.customer || "Walk-in"} · ${plural(o.lines.length, "line")}`)),
    };
  }

  const done = counted(book);
  const held = waiting(book);
  const kpiSum = done.reduce((s, o) => s + o.kpiQty, 0);
  const heldSum = held.reduce((s, o) => s + o.revenue, 0);
  return {
    counted: { amount: rm(done.reduce((s, o) => s + o.revenue, 0)), sub: `${plural(done.length, "order")}${kpiEnabled ? ` · ${kpiSum} KPI items` : ""}` },
    waiting: { amount: rm(heldSum), sub: held.length ? `${plural(held.length, "order")} · not counted yet` : "Nothing waiting" },
    tabs, weeks,
    waitBills: [...held].sort((a, b) => a.date.localeCompare(b.date)).map(o => row(o, `${who(o)}${o.customer || "Walk-in"} · ${weekOf.get(o.id) ?? "—"}${o.venue ? ` · ${o.venue}` : ""}`)),
    footnote: "Sales count once the deposit clears, in the bill's commission month. A bill without cost stays pending.",
  };
}

// ── the order sheet ────────────────────────────────────────────────────────
export interface OrderSheetVM {
  no: string;
  ref: string | null;
  cust: string;
  where: string;
  status: string;
  statusTone: Tone;
  amt: string;
  margin: string;
  marginInk: string;
  tier: string;
  kpi: string;
  lines: { name: string; qty: string; amt: string; kpi: number; isKpi: boolean }[];
  /** The reader's own bill — the ERP's salesperson on it — so theirs to share (2026-10-21). The preview's has none. */
  own?: boolean;
  /**
   * A shared bill: every holder's part ("LUCAS 50% · ANTHONY 50%"), and the reader's — whose bill it is when it is
   * somebody else's, and what of it counts in their sales.
   */
  share?: { line: string; sub: string } | null;
  /**
   * An old bill topped up (2026-11-07): whose bill it was and when ("JUNIE’s bill · Mar 2026"), and that it pays
   * commission only — not counted in sales, target or the Arena.
   */
  oldBill?: { line: string; sub: string } | null;
  /**
   * A bill whose margin cuts its commission (2026-11-07): what of it counts in the reader's sales, the Arena's, cut the
   * same — "RM 5,000 counted", over why.
   */
  arena?: { line: string; sub: string } | null;
  /**
   * A Revenue Director's commission ratio on the bill (2026-11-27): "75% · KRIS", over the day and why — it pays and
   * counts at that in its margin's place.
   */
  ratio?: { line: string; sub: string } | null;
}

export function orderSheet(input: InsightInput, orderId: string): OrderSheetVM | null {
  const o = input.book?.orders.find(x => x.id === orderId);
  if (!o) return null;
  const band = billRow(o, new Map(), input.bands);
  const group = billGroups(input).find(g => g.orders.some(x => x.id === o.id));
  const due = stillDue(o);
  const qty = (q: number) => (Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100));
  // An old bill topped up (2026-11-07): commission only — no KPI is read on it; its margin is, as it cuts its
  // commission as any bill's does ("need follow the margin as well").
  const old = !sold(o);
  return {
    no: o.number,
    ref: o.ref,
    // Everybody's bills (2026-10-25): whose it is, first.
    cust: input.whole ? `${sellerOf(o)} · ${o.customer || "Walk-in"}` : o.customer || "Walk-in",
    where: [group?.title, o.venue || null].filter(Boolean).join(" · "),
    status: old && o.cleared ? OLD_BILL_PILL : o.cleared ? "Deposit cleared" : due > 0 ? `Deposit due ${rm(due)}` : waitsFor(o),
    statusTone: old && o.cleared ? "neutral" : o.cleared ? "good" : "warn",
    amt: rm(o.total),
    margin: o.margin === null ? "—" : `${o.margin.toFixed(1)}%`,
    marginInk: ownSchemeBill(o) ? TONES.neutral.ink
      : noSalesBill(o) ? TONES[band?.tone ?? "bad"].ink : o.margin === null ? TONES.warn.ink : TONES[band?.tone ?? "neutral"].ink,
    // A bill of a brand on its own scheme (2990s) has no margin and no tier: it says which it is.
    tier: ownSchemeBill(o) ? OWN_SCHEME_PILL : noSalesBill(o) ? "No sales" : o.margin === null ? "Cost pending" : band?.label ?? "No ladder",
    kpi: old ? "—" : kpiOn(input) ? String(o.kpiQty) : "—",
    oldBill: old ? {
      // The month it was SOLD in: its date's — the bill sits in the month its top-up came in (`sourceMonth`).
      line: [o.soldBy ? `${firstName(o.soldBy)}’s bill` : "An old bill", monthShort(o.date.slice(0, 7))].filter(Boolean).join(" · "),
      sub: oldBillNote(input.whole ?? input.of),
    } : null,
    // The margin cut (2026-11-07 — the user: "只要是 drop com 的情况也是一样的 … 原本 1 万块的 total sales order 也只是算
    // 5,000 块的 sales"): its sales count what its commission is.
    arena: !old && o.weight !== undefined ? {
      line: `${rm(o.revenue)} counted`,
      // A director's ratio (2026-11-27) stands in its margin's place: it says whose word cut it.
      sub: o.ratio
        ? `Commission ${ratioLabel(o.ratio.pct)}${o.ratio.by ? ` · set by ${o.ratio.by}` : ""}`
        : `Margin cut · ${Math.round(o.weight * 100)}% of its commission and its sales`,
    } : null,
    ratio: o.ratio ? {
      line: [ratioLabel(o.ratio.pct), o.ratio.by].filter(Boolean).join(" · "),
      sub: [o.ratio.at ? `Set ${shortDay(klDate(o.ratio.at))}` : "Set by a Revenue Director", o.ratio.note].filter(Boolean).join(" · "),
    } : null,
    lines: o.lines.map(l => ({ name: l.name, qty: qty(l.qty), amt: l.amount ? rm(l.amount) : "Free", kpi: l.kpiQty, isKpi: l.kpiQty > 0 })),
    own: o.own,
    share: o.share ? {
      line: holdersLine(o.share.holders),
      // A whole sub-department's bill is whole: nobody's part is the reader's. A person's (2026-11-03) part is theirs.
      sub: input.whole ? `${rm(o.revenue)} in ${input.whole}’s sales`
        : input.of ? `${o.own ? `${input.of}’s` : `${o.share.holders.find(h => h.owner)?.name ?? "Another salesperson"}’s bill · ${input.of}’s`} part ${pctLabel(o.share.part)} · ${rm(o.revenue)} in ${input.of}’s sales`
        : `${o.own ? "Your" : `${o.share.holders.find(h => h.owner)?.name ?? "Another salesperson"}’s bill · your`} part ${pctLabel(o.share.part)} · ${rm(o.revenue)} in your sales`,
    } : null,
  };
}

// ── KPI items ──────────────────────────────────────────────────────────────
export interface KpiVM {
  enabled: boolean;
  total: string;
  pill: string;
  hit: boolean;
  fill: number;
  marker: number | null;
  need: string;
  above: string;
  how: { title: string; threshold: string; thLeft: string | null; items: { name: string; n: number; color: string }[]; total: string } | null;
  weeks: { key: string; week: string; n: number; brand: string; color: string; tint: string }[];
  orders: { id: string; no: string; items: string; kpi: number }[];
  orderCount: string;
}

export function kpiView(input: InsightInput, subName: string): KpiVM {
  const enabled = kpiOn(input);
  const done = counted(input.book);
  const monthly = input.period.kind === "monthly";
  const total = monthly && input.kpi ? input.kpi.total : done.reduce((s, o) => s + o.kpiQty, 0);
  // A threshold is a person's: a whole sub-department's items are only counted (2026-10-25).
  const threshold = monthly && !input.whole ? input.kpi?.threshold ?? null : null;
  // What the threshold is read against: the sub-department's own units (2026-11-12 — a brand's own item, 2990s'
  // upgrade, is counted in the total and is no part of that ladder).
  const reach = threshold !== null && input.kpi ? kpiLadderUnits(input.kpi) : total;
  const byName = new Map<string, number>();
  // A brand's own item is counted on the sofa that carries it: a person's month names it by the item (*Upgrade
  // fabric*), as the summary lists it — a line's name would be the sofa's. So does the whole sub-department's (2027-01-02).
  const named = monthly && input.kpi?.items.some(i => input.whole ? i.quantity > 0 : i.brand) ? input.kpi.items : null;
  if (named) for (const i of named) { if (i.quantity > 0) byName.set(i.label, (byName.get(i.label) ?? 0) + i.quantity); }
  else for (const o of done) for (const l of o.lines) if (l.kpiQty > 0) byName.set(l.name, (byName.get(l.name) ?? 0) + l.kpiQty);
  const items = [...byName.entries()].sort((a, b) => b[1] - a[1]).map(([name, n], k) => ({ name, n, color: KPI_SHADES[k % KPI_SHADES.length] }));
  const max = Math.max(reach, threshold ?? 0, 1);
  const groups = billGroups(input).filter(g => g.key !== EARLIER);
  const picks = input.book?.brandWeeks ?? {};
  return {
    enabled,
    total: enabled ? String(total) : "—",
    pill: !enabled ? "Not counted" : input.whole ? `All of ${input.whole}` : threshold === null ? (monthly ? "No threshold" : "Sum of months") : reach >= threshold ? "Threshold hit" : `${threshold - reach} to go`,
    hit: enabled && threshold !== null && reach >= threshold,
    fill: enabled ? Math.round((reach / max) * 100) : 0,
    marker: enabled && threshold !== null ? Math.round((threshold / max) * 1000) / 10 : null,
    need: !enabled ? `KPI pay is off for ${subName} this month` : input.whole ? `Every KPI item sold in ${input.whole}`
      : threshold === null ? "No threshold this month" : `${threshold} needed for the threshold`,
    above: !enabled || threshold === null ? "" : reach >= threshold ? `${reach - threshold} above` : `${threshold - reach} to go`,
    how: enabled && items.length ? {
      title: `How ${input.whole ?? input.of ?? "you"} reached ${total}`,
      threshold: threshold === null ? "" : `Threshold ${threshold}`,
      thLeft: threshold === null || total <= 0 ? null : `${Math.min(100, (threshold / Math.max(total, threshold)) * 100).toFixed(1)}%`,
      items,
      total: `${total} items`,
    } : null,
    weeks: enabled ? groups.map((g, i) => {
      // A whole sub-department's week is every booth's.
      const brand = monthly && !input.whole ? weekBrand(g, picks, input.period.from) : null;
      const colors = brand ? brandColors(brand) : NEUTRAL_BRAND;
      const label = brand ? brandName(brand) : !monthly ? `Month ${i + 1}` : input.whole ? plural(boothsOf(g.orders).booths, "booth") : "No booth";
      return { key: g.key, week: monthly ? (g.title.startsWith("Week ") ? `W${g.title.slice(5)}` : g.title) : g.title, n: g.orders.filter(o => o.cleared && sold(o)).reduce((s, o) => s + o.kpiQty, 0), brand: label, ...colors };
    }) : [],
    orders: enabled ? done.filter(o => o.kpiQty > 0).map(o => ({ id: o.id, no: o.number, kpi: o.kpiQty, items: o.lines.filter(l => l.kpiQty > 0).map(l => `${l.name} × ${l.kpiQty}`).join(" · ") })) : [],
    orderCount: plural(enabled ? done.filter(o => o.kpiQty > 0).length : 0, "order"),
  };
}

// ── one brand's margin ─────────────────────────────────────────────────────
export interface TrioVM { name: string; range: string; isCur: boolean; op: number; bg: string; border: string; capInk: string; wide: boolean }
export interface BrandPageVM {
  code: string;
  tabs: { code: string; label: string; dot: string }[];
  title: string;
  goods: string;
  pct: string;
  tier: string;
  tone: Tone;
  tint: string;
  ink: string;
  bar: { zones: Ladder["zones"]; markers: Ladder["markers"]; pos: string } | null;
  nextTitle: string;
  nextSub: string;
  trio: TrioVM[] | null;
  ladder: { name: string; range: string; effect: string; dot: string; on: boolean }[];
  ladderCount: string;
  orders: { id: string; no: string; meta: string; pct: string; tier: string; ink: string }[];
  footnote: string;
}

export function brandPage(input: InsightInput, code: string): BrandPageVM | null {
  const stats = brandStats(input.book, input.bands);
  const b = stats.find(s => s.code === code) ?? stats[0];
  if (!b) return null;
  const colors = brandColors(b.code);
  const { pill, tone } = brandPill(b);
  const rows = b.ladder.rows;
  const cur = b.row ? rows.indexOf(b.row) : -1;
  const top = b.ladder.incentives[b.ladder.incentives.length - 1];

  let nextTitle: string;
  let nextSub: string;
  if (b.blind > 0) {
    nextTitle = "Waiting for supplier cost";
    nextSub = b.margin === null
      ? `${plural(b.orders, "order")} ${b.orders === 1 ? "has" : "have"} no cost yet. Margin and tier show once every order is costed.`
      : `${b.blind} of ${plural(b.orders, "order")} ${b.blind === 1 ? "has" : "have"} no cost yet. Margin and tier show once every order is costed.`;
  } else if (b.margin === null) {
    // Every bill of the brand a gift with no sales: a cost, and nothing to read a margin against.
    nextTitle = "No sales yet";
    nextSub = `${plural(b.orders, "order")} with no sales count against the margin. Margin and tier show once ${brandName(b.code)} sells.`;
  } else if (!top) {
    nextTitle = "No margin incentive for this brand";
    nextSub = `${brandName(b.code)} has no incentive tier in this sub-department's rules.`;
  } else if (b.margin + 1e-9 >= top.threshold) {
    nextTitle = "Top tier reached";
    nextSub = `${input.whole ? `${input.whole} is` : input.of ? `${input.of} is` : "You are"} ${(b.margin - top.threshold).toFixed(1)}% above ${top.label}. Keep new orders at ${pctText(top.threshold)}% or more to hold it.`;
  } else {
    const next = b.ladder.incentives.find(i => i.threshold > b.margin! + 1e-9)!;
    const gap = next.threshold - b.margin;
    nextTitle = `${gap.toFixed(1)}% more to reach ${next.label}`;
    nextSub = `About ${rm(Math.ceil((gap / 100) * b.goods / 10) * 10)} more margin on the same ${rm(b.goods)} goods, or sell new ${brandName(b.code)} orders above ${pctText(next.threshold)}%.`;
  }

  const trio: TrioVM[] | null = cur < 0 ? null : [cur + 1, cur, cur - 1].map((k, j) => {
    if (k < 0 || k >= rows.length) {
      return { name: j === 2 ? "Top tier" : "—", range: j === 2 ? "Reached" : "", isCur: false, op: 0.6, bg: "var(--rv-white)", border: "var(--rv-line)", capInk: "var(--rv-sub)", wide: false };
    }
    const isCur = j === 1;
    return {
      name: rows[k].short, range: rows[k].range, isCur, op: isCur ? 1 : 0.75,
      bg: isCur ? colors.tint : "var(--rv-white)", border: isCur ? colors.color : "var(--rv-line)", capInk: isCur ? colors.color : "var(--rv-sub)", wide: isCur,
    };
  });

  const ladders = new Map<string, Ladder>([[b.code, b.ladder]]);
  // Lowest first: a bill with no sales below every margin, a bill waiting for a cost just under 0%.
  const sortKey = (o: MemberBookOrder) => (noSalesBill(o) ? -Infinity : o.margin ?? -1);
  const orders = counted(input.book).filter(o => o.brand === b.code).sort((x, y) => (sortKey(x) === sortKey(y) ? 0 : sortKey(x) - sortKey(y)));
  const groups = billGroups(input);
  const titleOf = (o: MemberBookOrder) => groups.find(g => g.orders.some(x => x.id === o.id))?.title;
  return {
    code: b.code,
    tabs: stats.map(s => ({ code: s.code, label: brandName(s.code), dot: brandColors(s.code).color })),
    title: brandName(b.code),
    goods: `${rm(b.goods)} goods`,
    pct: b.margin === null ? "—" : `${b.margin.toFixed(1)}%`,
    tier: pill,
    tone,
    tint: colors.tint,
    ink: colors.color,
    bar: b.margin === null || !rows.length ? null : { zones: b.ladder.zones, markers: b.ladder.markers, pos: barPos(b.margin) },
    nextTitle, nextSub, trio,
    ladder: rows.map((r, i) => ({ name: r.label, range: r.range, effect: r.effect, dot: r.dot, on: i === cur })),
    ladderCount: `All ${rows.length} margin tiers`,
    orders: orders.map(o => {
      const r = billRow(o, ladders, input.bands);
      return {
        id: o.id, no: o.number,
        meta: [input.whole ? sellerOf(o) : null, o.customer || "Walk-in", titleOf(o), rm(o.revenue)].filter(Boolean).join(" · "),
        // A gift on a bill of its own (2026-10-30): "No sales", at the foot of its brand's ladder.
        pct: noSalesBill(o) ? "No sales" : o.margin === null ? "No cost" : `${o.margin.toFixed(1)}%`,
        tier: noSalesBill(o) ? r?.label ?? "No ladder" : o.margin === null ? "Cost pending" : r?.label ?? "No ladder",
        ink: noSalesBill(o) ? TONES[r?.tone ?? "bad"].ink : o.margin === null ? TONES.warn.ink : TONES[r?.tone ?? "neutral"].ink,
      };
    }),
    footnote: "Brand margin uses commissionable goods. Bed frames and accessories follow their mattress brand. Delivery and disposal are excluded.",
  };
}

