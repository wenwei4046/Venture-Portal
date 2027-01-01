import type { MemberBand } from "@/lib/member/types";
import { judgedMargin, penaltyCovers } from "@/lib/commission/penalty-edge";

/**
 * A brand's margin ladder, read straight off `comm_margin_bands` — never a
 * constant. The prototype drew Akemi's ladder (43 / 36 / 33 / 27 / 25 / 24);
 * Dunlopillo and Zanotti climb at 36 / 33 and have one reference row, so each
 * brand's rows, ranges and bar come from its own bands.
 *
 * How a margin finds its row is the run's rule (`bandFor`): a penalty when the
 * margin, read to one decimal, is short of the next hundredth above its threshold
 * (`penaltyCovers` — 32.94% is under 33%, 32.95% is 33.0%), the most severe one winning; otherwise
 * the highest incentive or reference reached. A margin under every reference
 * but above every penalty reads as the LOWEST reference — the prototype's
 * "Low margin 27 – 33%" — because nothing between them changes the pay.
 */

export type Tone = "good" | "neutral" | "warn" | "bad" | "none";

export interface LadderRow {
  label: string;
  /** `Incentive Tier 1` → `Tier 1`: what a small card has room for. */
  short: string;
  kind: MemberBand["kind"];
  /** The band's own threshold, %. */
  threshold: number;
  range: string;
  effect: string;
  /** Palette variable of the row's dot. */
  dot: string;
  tone: Tone;
  multiplier: number;
  /** Monthly incentive the band pays, RM (0 for references and penalties). */
  amount: number;
}

export interface Ladder {
  /** Top (highest incentive) to bottom (most severe penalty). */
  rows: LadderRow[];
  /** Incentive thresholds, lowest first — the bar's T1, T2 … */
  incentives: { label: string; threshold: number }[];
  /** The margin bar: coloured zones on a 20–48% scale, and the incentive markers. */
  zones: { flex: number; color: string }[];
  markers: { left: string; label: string; color: string }[];
}

const SCALE_MIN = 20;
const SCALE_MAX = 48;
const EPS = 1e-9;

/**
 * `36` for 36, `33.5` for 33.5, `32.99` for 32.99 — a threshold as it was keyed, to the hundredth (2026-11-27: Fair's
 * Akemi / Ergotex ladder is the user's own bounds, "30% 到 33%（即 32.99% 这个区间）").
 */
export function pctText(n: number): string {
  const hundredths = Math.round(n * 100);
  return hundredths % 100 === 0 ? String(hundredths / 100) : hundredths % 10 === 0 ? (hundredths / 100).toFixed(1) : (hundredths / 100).toFixed(2);
}

/**
 * Where a penalty's range starts, above the next one down (2026-11-27): a bound keyed to the hundredth (29.99) is the
 * user's "27% 到 29.99%", so the range above it starts at 30; a whole or tenth bound (25) reads as it always did, 25 – 27%.
 */
function penaltyFloor(below: number): number {
  const hundredths = Math.round(below * 100);
  return hundredths % 10 === 0 ? below : (hundredths + 1) / 100;
}

/** Where a margin sits on the bar, as a CSS left: 20% → 2%, 48% → 98%. */
export function barPos(margin: number): string {
  return Math.max(2, Math.min(98, ((margin - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100)).toFixed(1) + "%";
}

export const shortTier = (label: string) => label.replace(/^incentive\s+/i, "");

export const TONES: Record<Tone, { bg: string; ink: string }> = {
  good: { bg: "var(--rv-green-bg)", ink: "var(--rv-green)" },
  neutral: { bg: "var(--rv-neutral-bg)", ink: "var(--rv-ink)" },
  warn: { bg: "var(--rv-amber-bg)", ink: "var(--rv-amber)" },
  bad: { bg: "var(--rv-red-bg)", ink: "var(--rv-red)" },
  none: { bg: "var(--rv-none-bg)", ink: "var(--rv-sub)" },
};

function multiplierText(m: number): string {
  return m === 0 ? "No commission" : `Commission × ${String(Math.round(m * 100) / 100)}`;
}

export function brandLadder(bands: readonly MemberBand[]): Ladder {
  const incentives = bands.filter(b => b.kind === "incentive").sort((a, b) => b.threshold - a.threshold);
  const references = bands.filter(b => b.kind === "reference").sort((a, b) => b.threshold - a.threshold);
  const penalties = bands.filter(b => b.kind === "penalty").sort((a, b) => b.threshold - a.threshold);
  const topPenalty = penalties[0]?.threshold ?? null;

  const rows: LadderRow[] = [];
  const upper = [...incentives, ...references];
  upper.forEach((band, i) => {
    const above = i === 0 ? null : upper[i - 1].threshold;
    const lowestRef = band.kind === "reference" && i === upper.length - 1;
    // No penalty under it (Zanotti, 2027-01-01): the lowest reference takes every margin below too, and nothing is cut.
    const open = lowestRef && topPenalty === null;
    const lo = lowestRef && topPenalty !== null ? penaltyFloor(topPenalty) : band.threshold;
    const isTop = band.kind === "incentive" && i === 0;
    rows.push({
      label: band.key,
      short: shortTier(band.key),
      kind: band.kind,
      threshold: band.threshold,
      range: open ? (above === null ? "Any margin" : `Below ${pctText(above)}%`) : above === null ? `${pctText(lo)}% +` : `${pctText(lo)} – ${pctText(above)}%`,
      effect: band.kind === "incentive"
        ? (isTop ? "Highest margin incentive" : "Margin incentive")
        : lowestRef && !open ? "Normal commission · watch closely" : "Normal commission",
      dot: band.kind === "incentive" ? (isTop ? "var(--rv-tier-top)" : "var(--rv-tier-inc)") : lowestRef ? "var(--rv-gold)" : "var(--rv-tier-ref)",
      tone: band.kind === "incentive" ? "good" : lowestRef && !open ? "warn" : "neutral",
      multiplier: band.multiplier ?? 1,
      amount: band.amount,
    });
  });
  penalties.forEach((band, i) => {
    const below = penalties[i + 1]?.threshold;
    const last = i === penalties.length - 1;
    rows.push({
      label: band.key,
      short: shortTier(band.key),
      kind: "penalty",
      threshold: band.threshold,
      range: below === undefined ? `${pctText(band.threshold)}% or lower` : `${pctText(penaltyFloor(below))} – ${pctText(band.threshold)}%`,
      effect: multiplierText(band.multiplier ?? 1),
      dot: last ? "var(--rv-red)" : i === 0 ? "var(--rv-tier-pen1)" : "var(--rv-tier-pen2)",
      tone: "bad",
      multiplier: band.multiplier ?? 1,
      amount: band.amount,
    });
  });

  const ascending = [...incentives].reverse();
  const zones: { flex: number; color: string }[] = [];
  const push = (from: number, to: number, color: string) => {
    const a = Math.max(SCALE_MIN, Math.min(SCALE_MAX, from));
    const b = Math.max(SCALE_MIN, Math.min(SCALE_MAX, to));
    if (b - a > EPS) zones.push({ flex: Math.round((b - a) * 100) / 100, color });
  };
  const lowestPenalty = penalties[penalties.length - 1]?.threshold;
  if (lowestPenalty !== undefined) push(SCALE_MIN, lowestPenalty, "var(--rv-zone-pen2)");
  if (lowestPenalty !== undefined && topPenalty !== null) push(lowestPenalty, topPenalty, "var(--rv-zone-pen1)");
  const refsAsc = [...references].reverse();
  refsAsc.forEach((band, i) => {
    const from = i === 0 ? topPenalty ?? SCALE_MIN : band.threshold;
    const to = refsAsc[i + 1]?.threshold ?? ascending[0]?.threshold ?? SCALE_MAX;
    push(from, to, i === 0 ? "var(--rv-zone-low)" : "var(--rv-zone-ref)");
  });
  ascending.forEach((band, i) => {
    const top = i === ascending.length - 1;
    push(band.threshold, ascending[i + 1]?.threshold ?? SCALE_MAX, top ? "var(--rv-tier-inc)" : "var(--rv-zone-inc)");
  });

  return {
    rows,
    incentives: ascending.map(b => ({ label: b.key, threshold: b.threshold })),
    zones,
    markers: ascending.map((b, i) => ({
      left: barPos(b.threshold),
      label: `T${i + 1} ${pctText(b.threshold)}%`,
      color: i === 0 ? "var(--rv-tier-top)" : "var(--rv-tier-deep)",
    })),
  };
}

/** The row a margin falls in on this ladder; null without a margin or a ladder. */
export function rowFor(margin: number | null, ladder: Ladder): LadderRow | null {
  if (margin === null || !ladder.rows.length) return null;
  const penalty = ladder.rows
    .filter(r => r.kind === "penalty" && penaltyCovers(margin, r.threshold, 100))
    .sort((a, b) => a.multiplier - b.multiplier || a.threshold - b.threshold)[0];
  if (penalty) return penalty;
  const reached = ladder.rows.filter(r => r.kind !== "penalty" && (r.kind === "reference" ? judgedMargin(margin, 100) : margin) + EPS >= r.threshold).sort((a, b) => b.threshold - a.threshold)[0];
  if (reached) return reached;
  const references = ladder.rows.filter(r => r.kind === "reference");
  return references[references.length - 1] ?? ladder.rows.filter(r => r.kind !== "penalty").pop() ?? null;
}
