import { describe, expect, it } from "vitest";
import type { MemberBand } from "@/lib/member/types";
import { brandLadder, pctText, rowFor } from "./ladder";

// comm_margin_bands as the Fair scheme holds them on 2026-10-04.
const band = (brand: string, key: string, kind: MemberBand["kind"], threshold: number, multiplier = 1, amount = 0): MemberBand =>
  ({ brand, key, kind, threshold, multiplier, amount });
const AKEMI: MemberBand[] = [
  band("AKEMI", "Below margin Tier 3", "penalty", 24, 0),
  band("AKEMI", "Below margin Tier 2", "penalty", 25, 0.25),
  band("AKEMI", "Below margin Tier 1", "penalty", 27, 0.5),
  band("AKEMI", "Low margin", "reference", 30),
  band("AKEMI", "Standard margin", "reference", 33),
  band("AKEMI", "Incentive Tier 1", "incentive", 36, 1, 1000),
  band("AKEMI", "Incentive Tier 2", "incentive", 43, 1, 1500),
];
const DUNLOP: MemberBand[] = [
  band("DUNLOP", "Below margin Tier 3", "penalty", 24, 0),
  band("DUNLOP", "Below margin Tier 2", "penalty", 25, 0.25),
  band("DUNLOP", "Below margin Tier 1", "penalty", 27, 0.5),
  band("DUNLOP", "Standard Margin", "reference", 30),
  band("DUNLOP", "Incentive Tier 1", "incentive", 33, 1, 1000),
  band("DUNLOP", "Incentive Tier 2", "incentive", 36, 1, 1500),
];

describe("brandLadder", () => {
  it("draws Akemi's seven rows the prototype drew, from the bands", () => {
    const l = brandLadder(AKEMI);
    expect(l.rows.map(r => [r.label, r.range, r.effect])).toEqual([
      ["Incentive Tier 2", "43% +", "Highest margin incentive"],
      ["Incentive Tier 1", "36 – 43%", "Margin incentive"],
      ["Standard margin", "33 – 36%", "Normal commission"],
      ["Low margin", "27 – 33%", "Normal commission · watch closely"],
      ["Below margin Tier 1", "25 – 27%", "Commission × 0.5"],
      ["Below margin Tier 2", "24 – 25%", "Commission × 0.25"],
      ["Below margin Tier 3", "24% or lower", "No commission"],
    ]);
    expect(l.rows.map(r => r.tone)).toEqual(["good", "good", "neutral", "warn", "bad", "bad", "bad"]);
    // the prototype's bar: 20–24, 24–27, 27–33, 33–36, 36–43, 43–48
    expect(l.zones.map(z => z.flex)).toEqual([4, 3, 6, 3, 7, 5]);
    expect(l.markers.map(m => m.label)).toEqual(["T1 36%", "T2 43%"]);
  });

  it("gives Dunlopillo its own thresholds and its one reference row", () => {
    const l = brandLadder(DUNLOP);
    expect(l.rows.map(r => [r.label, r.range])).toEqual([
      ["Incentive Tier 2", "36% +"],
      ["Incentive Tier 1", "33 – 36%"],
      ["Standard Margin", "27 – 33%"],
      ["Below margin Tier 1", "25 – 27%"],
      ["Below margin Tier 2", "24 – 25%"],
      ["Below margin Tier 3", "24% or lower"],
    ]);
    expect(l.rows[2].effect).toBe("Normal commission · watch closely");
    expect(l.zones.map(z => z.flex)).toEqual([4, 3, 6, 3, 12]);
    expect(l.markers.map(m => m.label)).toEqual(["T1 33%", "T2 36%"]);
  });
});

describe("rowFor — the run's band rule", () => {
  const akemi = brandLadder(AKEMI);
  const dunlop = brandLadder(DUNLOP);
  it.each([
    [44.1, "Incentive Tier 2"], [43, "Incentive Tier 2"], [38.2, "Incentive Tier 1"], [34, "Standard margin"],
    [31, "Low margin"], [28, "Low margin"], [27, "Below margin Tier 1"], [24.5, "Below margin Tier 2"], [24, "Below margin Tier 3"], [-5, "Below margin Tier 3"],
  ])("Akemi %s%% reads as %s", (m, label) => expect(rowFor(m, akemi)?.label).toBe(label));
  it("reads the same margin differently on another brand's ladder", () => {
    expect(rowFor(34, dunlop)?.label).toBe("Incentive Tier 1");
    expect(rowFor(30.5, dunlop)?.label).toBe("Standard Margin");
    expect(rowFor(28, dunlop)?.label).toBe("Standard Margin");
  });
  it("has no row without a margin or without a ladder", () => {
    expect(rowFor(null, akemi)).toBeNull();
    expect(rowFor(40, brandLadder([]))).toBeNull();
  });
});

// 2026-11-27 — Fair's Akemi / Ergotex ladder is the user's own bounds: "30% 到 33%（即 32.99% 这个区间），只能拿 75% 的
// commission：27% 到 29.99%：50%、25% 到 26.99%：25%、24.99% 以下：0%".
describe("Fair's Akemi and Ergotex ladder, read to the hundredth (2026-11-27)", () => {
  const LADDER: MemberBand[] = [
    band("AKEMI", "Below margin Tier 4", "penalty", 24.99, 0),
    band("AKEMI", "Below margin Tier 3", "penalty", 26.99, 0.25),
    band("AKEMI", "Below margin Tier 2", "penalty", 29.99, 0.5),
    band("AKEMI", "Below margin Tier 1", "penalty", 32.99, 0.75),
    band("AKEMI", "Standard margin", "reference", 33),
    band("AKEMI", "Incentive Tier 1", "incentive", 36, 1, 1000),
    band("AKEMI", "Incentive Tier 2", "incentive", 43, 1, 1500),
  ];
  it("writes each range as the user did", () => {
    expect(brandLadder(LADDER).rows.map(r => [r.label, r.range, r.effect])).toEqual([
      ["Incentive Tier 2", "43% +", "Highest margin incentive"],
      ["Incentive Tier 1", "36 – 43%", "Margin incentive"],
      ["Standard margin", "33 – 36%", "Normal commission · watch closely"],
      ["Below margin Tier 1", "30 – 32.99%", "Commission × 0.75"],
      ["Below margin Tier 2", "27 – 29.99%", "Commission × 0.5"],
      ["Below margin Tier 3", "25 – 26.99%", "Commission × 0.25"],
      ["Below margin Tier 4", "24.99% or lower", "No commission"],
    ]);
  });
  const ladder = brandLadder(LADDER);
  it.each([
    [36, "Incentive Tier 1"], [33, "Standard margin"], [32.995, "Standard margin"], [32.99, "Below margin Tier 1"], [30, "Below margin Tier 1"],
    [29.99, "Below margin Tier 2"], [27, "Below margin Tier 2"], [26.99, "Below margin Tier 3"], [25, "Below margin Tier 3"], [24.99, "Below margin Tier 4"], [10, "Below margin Tier 4"],
  ])("%s%% reads as %s", (m, label) => expect(rowFor(m, ladder)?.label).toBe(label));
  it("writes a threshold to the hundredth it was keyed at", () => {
    expect([36, 33.5, 32.99, 27.5, 24.99, 30.004].map(pctText)).toEqual(["36", "33.5", "32.99", "27.5", "24.99", "30"]);
  });
  // 2026-12-21 — Sally's HC-SO-2612-185 is 32.99403%: paid × 1 by Comm Cal's engine, yet Insight read "Below margin
  // Tier 1" because the order book rounded it to 32.99 first. The books hand the margin unrounded since mig
  // 20261221100000; read as it comes, it is the tier it is paid at.
  it("reads a bill just above a band's edge as the tier it is paid at, not the band its rounding touches", () => {
    const sally185 = 32.99402795164898;
    expect(rowFor(sally185, ladder)?.label).toBe("Standard margin");
    expect(rowFor(Math.round(sally185 * 100) / 100, ladder)?.label).toBe("Below margin Tier 1");
  });
});

// 2026-12-01 — Fair's Dunlopillo / Zanotti ladder is the user's own bounds too: "30%-33% margin是100% commission。
// 29.99%-27%是75% commission。26.99%-25%是50% commission。25% margin below是0% commission。(same go with zanotti as well)".
describe("Fair's Dunlopillo and Zanotti ladder, read to the hundredth (2026-12-01)", () => {
  const LADDER: MemberBand[] = [
    band("DUNLOP", "Below margin Tier 3", "penalty", 24.99, 0),
    band("DUNLOP", "Below margin Tier 2", "penalty", 26.99, 0.5),
    band("DUNLOP", "Below margin Tier 1", "penalty", 29.99, 0.75),
    band("DUNLOP", "Standard Margin", "reference", 30),
    band("DUNLOP", "Incentive Tier 1", "incentive", 33, 1, 1000),
    band("DUNLOP", "Incentive Tier 2", "incentive", 36, 1, 1500),
  ];
  it("writes each range as the user did", () => {
    const l = brandLadder(LADDER);
    expect(l.rows.map(r => [r.label, r.range, r.effect])).toEqual([
      ["Incentive Tier 2", "36% +", "Highest margin incentive"],
      ["Incentive Tier 1", "33 – 36%", "Margin incentive"],
      ["Standard Margin", "30 – 33%", "Normal commission · watch closely"],
      ["Below margin Tier 1", "27 – 29.99%", "Commission × 0.75"],
      ["Below margin Tier 2", "25 – 26.99%", "Commission × 0.5"],
      ["Below margin Tier 3", "24.99% or lower", "No commission"],
    ]);
    // the bar: 20–24.99, 24.99–29.99, 29.99–33, 33–36, 36–48
    expect(l.zones.map(z => z.flex)).toEqual([4.99, 5, 3.01, 3, 12]);
    expect(l.markers.map(m => m.label)).toEqual(["T1 33%", "T2 36%"]);
  });
  const ladder = brandLadder(LADDER);
  it.each([
    [36, "Incentive Tier 2"], [33, "Incentive Tier 1"], [32.99, "Standard Margin"], [30, "Standard Margin"], [29.995, "Standard Margin"],
    [29.99, "Below margin Tier 1"], [27, "Below margin Tier 1"], [26.99, "Below margin Tier 2"], [25, "Below margin Tier 2"],
    [24.99, "Below margin Tier 3"], [10, "Below margin Tier 3"],
  ])("%s%% reads as %s", (m, label) => expect(rowFor(m, ladder)?.label).toBe(label));
});
