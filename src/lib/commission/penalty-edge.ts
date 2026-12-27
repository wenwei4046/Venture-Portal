/**
 * Whether a below-margin penalty band covers a margin — ONE rule for Comm Cal's engine, the Quote's calculator and
 * the Revenue app.
 *
 * A bill's margin is read to ONE DECIMAL of a percent, half up, before its band (2026-12-27, the user: "以后所有单都
 * 四舍五入到一位小数"): 32.95% is 33.0% and is not cut, 32.94% is 32.9% and is Akemi's Below margin Tier 1. That is the
 * figure every screen writes, so a bill reading "33.0%" is never cut as below 33%.
 *
 * A band is keyed to the hundredth — 32.99% means "below 33%" — so it covers every rounded margin BELOW t + 0.01%
 * (2026-12-21). The SQL twins (`member_comm_ratio_context`, `member_order_facts_with_old_bills`) read
 * `round(margin, 3) < band + 0.0001` (mig 20261227210000). The month's margin and its incentive are not rounded.
 *
 * `scale` is the unit the figures are in: 1 for a fraction (the engine's 0.3299), 100 for a percentage (32.99).
 */
export function penaltyCovers(margin: number, threshold: number, scale: 1 | 100 = 1): boolean {
  return judgedMargin(margin, scale) < threshold + 0.0001 * scale - 1e-9 * scale
}

/** A bill's margin as its band is judged: to one decimal of a percent, half up, in the unit it came in. */
export function judgedMargin(margin: number, scale: 1 | 100 = 1): number {
  const tenths = 1000 / scale
  return Math.round(margin * tenths + 1e-7) / tenths
}
