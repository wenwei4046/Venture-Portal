import { describe, expect, it } from 'vitest'
import { daysOf, leftOut, mergeSpend, spendRanges } from './spend-merge'

describe('the report reads ad spend from Meta (2026-12-10: DC spend as the CRM reads it)', () => {
  it('asks two stretches: the last three days (kept 10 min) and every day before them', () => {
    expect(spendRanges('2025-11-05', '2026-12-10')).toEqual([
      { kind: 'old', since: '2025-11-05', until: '2026-12-07' },
      { kind: 'recent', since: '2026-12-08', until: '2026-12-10' },
    ])
    expect(spendRanges('2026-12-09', '2026-12-10')).toEqual([{ kind: 'recent', since: '2026-12-09', until: '2026-12-10' }])
  })

  it('puts Meta’s days in place of the database’s for each stretch it answered, and keeps the rest', () => {
    const db = [
      { a: 'DC', day: '2026-12-09', amt: 107.02 },
      { a: 'DC', day: '2026-12-10', amt: 0.19 }, // Lead View's copy, read early this morning
      { a: 'DC', day: '2026-12-01', amt: 114.07 },
      { a: 'IR', day: '2026-12-10', amt: 5 },
    ]
    const out = mergeSpend(db, [
      { a: 'DC', since: '2026-12-08', until: '2026-12-10', rows: [{ a: 'DC', day: '2026-12-09', amt: 107.02 }, { a: 'DC', day: '2026-12-10', amt: 81.2 }] },
      { a: 'DC', since: '2025-11-05', until: '2026-12-07', rows: null }, // not back in time: the database's days stand
      { a: 'IR', since: '2026-12-08', until: '2026-12-10', rows: null }, // refused
    ])
    const sum = (a: string) => Math.round(out.filter((r) => r.a === a).reduce((s, r) => s + r.amt, 0) * 100) / 100
    expect(sum('DC')).toBe(302.29)
    expect(out).toContainEqual({ a: 'DC', day: '2026-12-10', amt: 81.2 })
    expect(out).not.toContainEqual({ a: 'DC', day: '2026-12-10', amt: 0.19 })
    expect(sum('IR')).toBe(5)
  })

  it('a day Meta has no spend for is gone, not left at the database’s old figure', () => {
    const out = mergeSpend([{ a: 'DC', day: '2026-12-10', amt: 9 }], [{ a: 'DC', since: '2026-12-08', until: '2026-12-10', rows: [] }])
    expect(out).toEqual([])
  })
})

describe('PNG campaigns are not counted (2026-12-10, the owner: "png 不算在内")', () => {
  it('leaves out a campaign named PNG, nothing else', () => {
    expect(leftOut('[CT] BA_Sofa (Broad) PNG CHI')).toBe(true)
    expect(leftOut('PNG - Video')).toBe(true)
    expect(leftOut('[BA] Traffic_IG Post')).toBe(false)
    expect(leftOut('[CT] EGM_Sofa - VID (Broad)')).toBe(false)
    expect(leftOut('Springboard')).toBe(false)
  })

  it('adds up the rest a day', () => {
    const rows = [
      { campaign_name: '[CT] EGM_Sofa (Broad)', spend: '100', date_start: '2026-12-01' },
      { campaign_name: '[BA] Traffic_IG Post', spend: '20.50', date_start: '2026-12-01' },
      { campaign_name: '[CT] BA_Sofa (Broad) PNG CHI', spend: '40', date_start: '2026-12-01' },
      { campaign_name: '[CT] BA_Sofa (Broad) PNG ENG', spend: '30', date_start: '2026-12-02' },
    ]
    expect(daysOf('A', rows)).toEqual([{ a: 'A', day: '2026-12-01', amt: 120.5 }])
  })
})
