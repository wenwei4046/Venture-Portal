import { describe, expect, it } from 'vitest'
import { alike, gapsIn, listed, missing, without, type Gap } from './gaps'

// What Meta did not give (27 Dec 2026 — the user: "缺 platform 就写明，不显示升跌 %").

const TODAY = '2026-12-27'
const DEC = { from: '2026-12-01', to: TODAY }
const NOV = { from: '2026-11-01', to: '2026-11-27' }
const gap = (of: string, from: string, to: string, ...what: string[]): Gap => ({ of, from, to, what })

describe('the gaps in some days', () => {
  const gaps = [gap('fb', '2026-11-20', '2026-12-05'), gap('ig', '2026-12-01', '2026-12-31', 'views', 'reach')]
  it('are cut to them; those of a figure only where it is asked', () => {
    expect(gapsIn(gaps, DEC)).toEqual([gap('fb', '2026-12-01', '2026-12-05')])
    expect(gapsIn(gaps, DEC, ['views']).map(g => [g.of, g.to])).toEqual([['fb', '2026-12-05'], ['ig', TODAY]])
    expect(gapsIn(gaps, { from: '2026-10-01', to: '2026-10-31' }, ['views'])).toEqual([])
  })
})

describe('held against the days before', () => {
  const held = (...gaps: Gap[]) => alike(gaps, DEC, NOV, ['views'])
  it('only what is made of the same', () => {
    expect(held()).toBe(true)
    // Busy just now: Instagram is not in December's, and is in November's.
    expect(held(gap('ig', ...Object.values(DEC) as [string, string]))).toBe(false)
    expect(held(gap('ig', ...Object.values(NOV) as [string, string]))).toBe(false)
    // One day of it is enough.
    expect(held(gap('ig', TODAY, TODAY))).toBe(false)
    // A figure Meta never gives of that account is in neither: the rest is held against the rest.
    expect(held(gap('ig', '2026-11-01', '2026-11-30', 'views'), gap('ig', '2026-12-01', TODAY, 'views'))).toBe(true)
    // Of another figure: no matter here.
    expect(held(gap('ig', '2026-12-01', TODAY, 'comments'))).toBe(true)
  })
  it('a sum of several figures each by itself: without the comments now and without the likes before is not the same', () => {
    const eng = (...gaps: Gap[]) => alike(gaps, DEC, NOV, ['likes', 'comments'])
    expect(eng(gap('fb', DEC.from, DEC.to, 'comments'), gap('fb', NOV.from, NOV.to, 'likes'))).toBe(false)
    expect(eng(gap('fb', NOV.from, DEC.to, 'comments'))).toBe(true)
  })
  it('a day that is missing twice over is one day', () => {
    const [half, rest] = [gap('fb', '2026-12-01', '2026-12-14', 'views'), gap('fb', '2026-12-15', TODAY, 'views')]
    expect(held(half, gap('fb', '2026-12-01', '2026-12-14'), gap('fb', NOV.from, NOV.to))).toBe(false)
    expect(held(rest, half, gap('fb', '2026-12-10', '2026-12-20'), gap('fb', NOV.from, NOV.to))).toBe(true)
  })
})

describe('in words', () => {
  it('whose, and which days when it is not all of them', () => {
    const [all, one] = [[{ from: DEC.from, to: DEC.to }], [{ from: TODAY, to: TODAY }]]
    expect([without('Instagram', all, DEC, TODAY), without('Instagram', one, DEC, TODAY), without('', one, DEC, TODAY)]).toEqual(['without Instagram', 'without Instagram, 27 Dec', 'without 27 Dec'])
    expect([missing('Instagram', all, DEC, TODAY), missing('Facebook and Instagram', one, DEC, TODAY), missing('Ads', one, DEC, TODAY, true)]).toEqual(['Instagram is missing', 'Facebook and Instagram are missing, 27 Dec', 'Ads are missing, 27 Dec'])
    expect([listed(['DC']), listed(['DC', 'DC', 'IR']), listed(['a', 'b', 'c']), listed(['a', 'b', 'c', 'd'])]).toEqual(['DC', 'DC and IR', 'a, b and c', 'a, b and 2 more'])
  })
})
