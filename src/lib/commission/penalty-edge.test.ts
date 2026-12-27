import { describe, expect, it } from 'vitest'
import { penaltyCovers } from './penalty-edge'
import { penaltyBandFor } from './engine'
import { bandFor } from '@/lib/member/quote-price'
import type { MarginBand } from './types'
import type { MemberBand } from '@/lib/member/types'

// 2026-12-27 — the user: "以后所有单都四舍五入到一位小数". Akemi's Below margin Tier 1 is keyed 32.99%: everything that
// reads under 33.0%.
describe('penaltyCovers — a margin is read to one decimal, half up, then a band keyed 32.99% is "below 33%"', () => {
  it.each([
    [0.32994027951648983, false], // Sally's HC-SO-2612-185: 33.0%
    [0.3295, false],
    [0.32949, true],
    [0.329, true],
    [-Infinity, true],
    [0.33, false],
    [0.3300001, false],
  ])('fraction %s under 0.3299 → %s', (m, yes) => expect(penaltyCovers(m, 0.3299)).toBe(yes))

  it('reads a percentage the same way', () => {
    expect(penaltyCovers(32.994, 32.99, 100)).toBe(false)
    expect(penaltyCovers(32.95, 32.99, 100)).toBe(false)
    expect(penaltyCovers(32.949, 32.99, 100)).toBe(true)
    expect(penaltyCovers(33, 32.99, 100)).toBe(false)
    expect(penaltyCovers(29.9879, 29.99, 100)).toBe(false) // Lucas's HC-SO-2612-019
    expect(penaltyCovers(29.94, 29.99, 100)).toBe(true)
    expect(penaltyCovers(30, 29.99, 100)).toBe(false)
  })
})

const AKEMI: MarginBand[] = [
  { brandCode: 'AKEMI', bandKey: 'below_tier_1', label: 'Below margin Tier 1', kind: 'penalty', marginPct: 0.3299, commissionMultiplier: 0.75, monthlyIncentive: 0 },
  { brandCode: 'AKEMI', bandKey: 'below_tier_2', label: 'Below margin Tier 2', kind: 'penalty', marginPct: 0.2999, commissionMultiplier: 0.5, monthlyIncentive: 0 },
  { brandCode: 'AKEMI', bandKey: 'below_tier_3', label: 'Below margin Tier 3', kind: 'penalty', marginPct: 0.2699, commissionMultiplier: 0.25, monthlyIncentive: 0 },
  { brandCode: 'AKEMI', bandKey: 'below_tier_4', label: 'Below margin Tier 4', kind: 'penalty', marginPct: 0.2499, commissionMultiplier: 0, monthlyIncentive: 0 },
] as MarginBand[]

describe("Comm Cal's engine and the calculator agree on the edge", () => {
  it.each([
    [0.32994027951648983, null],
    [0.3294, 0.75],
    [0.33, null],
    [0.299879, 0.75],
    [0.2994, 0.5],
    [0.3, 0.75],
    [0.24995, 0.25],
    [0.2494, 0],
  ])('engine: margin %s → × %s', (m, mult) => {
    expect(penaltyBandFor(m, 'AKEMI', AKEMI)?.commissionMultiplier ?? null).toBe(mult)
  })

  const quoteBands: MemberBand[] = AKEMI.map(b => ({
    brand: 'AKEMI', key: b.label, kind: 'penalty', threshold: b.marginPct * 100, multiplier: b.commissionMultiplier, amount: 0,
  }))
  it('calculator: 32.94% is × 0.75, 32.994% and 33% are not cut', () => {
    expect(bandFor(32.94, quoteBands).multiplier).toBe(0.75)
    expect(bandFor(32.99402795164898, quoteBands).multiplier).toBe(1)
    expect(bandFor(33, quoteBands).multiplier).toBe(1)
  })
})
