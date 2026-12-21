/**
 * Whether a below-margin penalty band covers a margin — ONE rule for Comm Cal's engine, the Quote's calculator and
 * the Revenue app (2026-12-21, the user: "改，没到就算 Tier 1").
 *
 * A band is keyed to the hundredth of a percent — Akemi's Below margin Tier 1 at 32.99% means "30% 到 33%", every
 * margin short of the next hundredth (33%). Read as "at or under 32.99%" it left 32.99%–33% in no band: Sally's
 * HC-SO-2612-185 (32.994%) was paid × 1. So a band at t covers every margin BELOW t + 0.01%: 32.994% is Tier 1,
 * 33.00% is not. The SQL twins (`member_comm_ratio_context`, `member_order_facts_with_old_bills`) read
 * `margin < band + 0.0001` (mig 20261221110000).
 *
 * `scale` is the unit both figures are in: 1 for a fraction (the engine's 0.3299), 100 for a percentage (32.99).
 */
export function penaltyCovers(margin: number, threshold: number, scale: 1 | 100 = 1): boolean {
  return margin < threshold + 0.0001 * scale - 1e-9 * scale
}
