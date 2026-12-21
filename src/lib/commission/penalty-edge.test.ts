import { describe, expect, it } from 'vitest'
import { penaltyCovers } from './penalty-edge'
import { penaltyBandFor } from './engine'
import { bandFor } from '@/lib/member/quote-price'
import type { MarginBand } from './types'
import type { MemberBand } from '@/lib/member/types'

// 2026-12-21 — the user: "改，没到就算 Tier 1". Akemi's Below margin Tier 1 is keyed 32.99%: everything below 33%.
describe('penaltyCovers — a band keyed to the hundredth covers that whole hundredth', () => {
  it.each([
    [0.32994027951648983, true], // Sally's HC-SO-2612-185
    [0.3299, true],
    [0.329999, true],
    [0.33, false],
    [0.3300001, false],
  ])('fraction %s under 0.3299 → %s', (m, yes) => expect(penaltyCovers(m, 0.3299)).toBe(yes))

  it('reads a percentage the same way', () => {
    expect(penaltyCovers(32.994, 32.99, 100)).toBe(true)
    expect(penaltyCovers(33, 32.99, 100)).toBe(false)
    expect(penaltyCovers(29.995, 29.99, 100)).toBe(true)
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
    [0.32994027951648983, 0.75],
    [0.33, null],
    [0.29995, 0.5],
    [0.3, 0.75],
    [0.24995, 0],
  ])('engine: margin %s → × %s', (m, mult) => {
    expect(penaltyBandFor(m, 'AKEMI', AKEMI)?.commissionMultiplier ?? null).toBe(mult)
  })

  const quoteBands: MemberBand[] = AKEMI.map(b => ({
    brand: 'AKEMI', key: b.label, kind: 'penalty', threshold: b.marginPct * 100, multiplier: b.commissionMultiplier, amount: 0,
  }))
  it('calculator: 32.994% is × 0.75, 33% is not cut', () => {
    expect(bandFor(32.99402795164898, quoteBands).multiplier).toBe(0.75)
    expect(bandFor(33, quoteBands).multiplier).toBe(1)
  })
})
