import { describe, expect, it } from 'vitest'
import { SAMPLE_ADS as FEED } from '@/test/mkt-sample-performance'
import {
  adState, budgetADay, cardRows, colsFrom, deltaOf, NO_PICKS, NO_SIFT, piecesOf, sortRows, splitOf, tableRows, totalOf, USUAL_COLS, USUAL_SIFT, weeksTo, type Level, type Sift, type TableAsk,
} from './ads-table'

// Performance › Ads as a table and as cards (2026-12-27): sums, never averages; an excluded campaign in no total; a budget two
// rows share once. Every name and figure here is made up.

const DAYS = { from: '2026-12-01', to: '2026-12-10' }
const ask = (level: Level, over: Partial<TableAsk> = {}) => tableRows(FEED, { level, outlet: '', days: DAYS, before: null, picks: NO_PICKS, sift: NO_SIFT, q: '', ...over })
const ids = (level: Level, over: Partial<TableAsk> = {}) => ask(level, over).map(r => r.id)
const sift = (x: Partial<Sift>): Partial<TableAsk> => ({ sift: { ...NO_SIFT, ...x } })

describe('the three levels', () => {
  it('adds a campaign up from its ads, every rate from the sums', () => {
    const [sofa] = ask('camp', { before: { from: '2026-11-01', to: '2026-11-10' } })
    expect(sofa).toMatchObject({ name: 'Sofa', note: 'Carres KJ', on: true, state: 'Active', as: 'lead', brings: 'chat', days: 2, budget: { rm: 30, word: 'Ad set budgets' } })
    expect(sofa.now).toMatchObject({ rm: 100, got: 7, each: 100 / 7, shown: 5000, clicks: 110, ctr: 110 / 5000, cpc: 100 / 110, cpm: 20 })
    expect(sofa.was).toMatchObject({ rm: 10, got: 1, each: 10 })
  })
  it('says where a budget sits, never on both', () => {
    const at = (level: Level) => Object.fromEntries(ask(level).map(r => [r.id, [r.budget.rm, r.budget.word]]))
    expect(at('camp')).toMatchObject({ c1: [30, 'Ad set budgets'], c2: [80, 'Campaign budget'] })
    expect(at('set')).toMatchObject({ s1: [30, 'Daily'], s2: [20, 'Daily'], s3: [null, 'On campaign'] })
    expect(at('ad')['1']).toEqual([null, ''])
  })
  it('says why one is off: itself, its ad set or its campaign', () => {
    expect(Object.fromEntries(ask('ad').map(r => [r.id, r.state]))).toMatchObject({ 1: 'Active', 2: 'Ad set off', 7: 'Campaign off' })
    expect(ask('set').find(r => r.id === 's2')?.state).toBe('Off')
  })
  it('says one whose days are over is completed, and counts it as off', () => {
    const over = (feed: typeof FEED, level: Level, id: string) => { const r = tableRows(feed, { level, outlet: '', days: DAYS, before: null, picks: NO_PICKS, sift: NO_SIFT, q: '' }).find(x => x.id === id); return [r?.on, r?.state] }
    const ended = { ...FEED, sets: { ...FEED.sets, s1: { ...FEED.sets.s1, on: false, over: true } }, ads: FEED.ads.map(a => (a.set === 's1' ? { ...a, on: false } : a)) }
    expect([over(ended, 'ad', '1'), over(ended, 'set', 's1'), over(ended, 'camp', 'c1')]).toEqual([[false, 'Completed'], [false, 'Completed'], [true, 'Active']])
    const campaign = { ...FEED, camps: { ...FEED.camps, c1: { ...FEED.camps.c1, on: false, over: true } } }
    expect([over(campaign, 'camp', 'c1'), over(campaign, 'set', 's2'), adState(campaign, FEED.ads[0])]).toEqual([[false, 'Completed'], [false, 'Completed'], 'Completed'])
    expect(cardRows(ended, { outlet: '', days: DAYS, today: '2026-12-10' }).map(r => r.ad.id)).toEqual(['3', '4'])
  })
  it('counts no inquiry for a branding ad', () => {
    expect(ask('ad').find(r => r.id === '6')).toMatchObject({ brings: '', now: { rm: 40, got: null, each: null } })
  })
  it('names the outlet where all of them are on screen', () => {
    expect(ask('ad', { outlet: 'kj' }).find(r => r.id === '1')?.note).toBe('Video · 产品 USP')
    expect(ask('ad').find(r => r.id === '5')?.note).toBe('PJ · Photo · Excluded')
    expect(ask('set').find(r => r.id === 's1')?.note).toBe('KJ · Sofa')
  })
})

describe('what narrows them', () => {
  it('what is ticked above, the ad set before the campaign', () => {
    expect(ids('set', { picks: { ...NO_PICKS, camp: ['c1'] } })).toEqual(['s1', 's2'])
    expect(ids('ad', { picks: { camp: ['c1'], set: ['s2'], ad: [] } })).toEqual(['2'])
    // The ticks of a level never narrow the level itself.
    expect(ids('camp', { picks: { ...NO_PICKS, camp: ['c1'] } })).toHaveLength(5)
  })
  it('what runs, what spent, what it counts as', () => {
    expect(ids('camp', { sift: USUAL_SIFT })).toEqual(['c1', 'c2'])
    expect(ids('ad', sift({ on: 'off' }))).toEqual(['2', '7'])
    expect(ids('ad', sift({ on: 'ran' }))).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(ids('camp', sift({ as: 'out' }))).toEqual(['c3'])
  })
  it('what an ad is: its campaign then adds up only those', () => {
    expect(ask('camp', sift({ kinds: ['video'] }))).toMatchObject([{ id: 'c1', now: { rm: 40 } }])
    expect(ids('ad', sift({ sorts: ['Promotion'] }))).toEqual(['2'])
    expect(ids('camp', sift({ accounts: ['a2'] }))).toEqual(['c3', 'c4'])
  })
  it('a name, a cost and days with spend', () => {
    expect(ids('camp', { q: 'SOFA' })).toEqual(['c1', 'c3'])
    expect(ids('ad', sift({ each: '12' }))).toEqual(['2', '5'])
    expect(ids('ad', sift({ days: '2' }))).toEqual(['1'])
  })
})

describe('order and totals', () => {
  it('sorts by any figure, what is not known last whichever way', () => {
    const rows = ask('ad')
    expect(sortRows(rows, 'each', false).map(r => r.id)).toEqual(['3', '1', '2', '5', '6', '4', '7'])
    expect(sortRows(rows, 'each', true).map(r => r.id)).toEqual(['5', '2', '1', '3', '6', '4', '7'])
    expect(sortRows(ask('camp'), 'name', false).map(r => r.name)).toEqual(['[BA] Likes', 'Beds', 'Old', 'Sofa', 'Sofa PNG'])
  })
  it('leaves an excluded campaign out, unless it is all there is', () => {
    const all = totalOf(FEED, ask('camp'), DAYS, null)
    expect(all).toMatchObject({ n: 4, left: 1, brings: 'both', budget: 125, now: { rm: 175, got: 13 } })
    // The branding money is in what was spent, never in what an inquiry cost.
    expect(all.now.each).toBeCloseTo(135 / 13)
    expect(totalOf(FEED, ask('camp', sift({ as: 'out' })), DAYS, null)).toMatchObject({ n: 1, left: 0, now: { rm: 500, got: 5 } })
  })
  it('adds a budget two ad sets share once, and none of what is off', () => {
    expect(totalOf(FEED, ask('set', { outlet: 'kj' }), DAYS, null).budget).toBe(110)
  })
  it('says what an outlet’s ads may spend a day with the tax in, as its spend is — or that it is not known, and why', () => {
    const [kj, pj, all] = ['kj', 'pj', ''].map(o => budgetADay(FEED, o).rm)
    expect([kj, pj, all].map(v => Math.round((v ?? 0) * 100) / 100)).toEqual([118.8, 16.2, 135])
    expect(budgetADay({ ...FEED, ads: [] }, '')).toEqual({ rm: 0, why: '' })
    expect(budgetADay({ ...FEED, ads: [], refused: ['Meta did not answer.'] }, '')).toEqual({ rm: null, why: 'Meta did not answer.' })
    // A running ad set whose budget is for the whole of its run: the sum of the others would read too small.
    const whole = { ...FEED, sets: { ...FEED.sets, s6: { ...FEED.sets.s6, budget: null } } }
    expect([budgetADay(whole, 'pj'), budgetADay(whole, '').rm]).toEqual([{ rm: null, why: '[BA] Likes: its budget is for the whole run, not by the day' }, null])
    expect(budgetADay(whole, 'kj').rm).toBeCloseTo(118.8)
    // Once that ad set stands still nothing of it is to be known.
    expect(budgetADay({ ...whole, sets: { ...whole.sets, s6: { ...whole.sets.s6, on: false, over: true } } }, 'pj').rm).toBe(0)
    // One of an outlet's ad accounts was not listed: what runs in the other is not all of it.
    expect(budgetADay({ ...FEED, unlisted: [{ outlet: 'kj', account: 'Carres KJ' }] }, 'kj')).toEqual({ rm: null, why: 'Meta did not say what runs in Carres KJ' })
  })
  it('holds a figure against the days before', () => {
    expect([deltaOf('got', 12, 10), deltaOf('each', 12, 10), deltaOf('rm', 12, 10), deltaOf('got', 5, 0), deltaOf('got', 5, null)]).toEqual([
      { text: '↑ 20%', good: true }, { text: '↑ 20%', good: false }, { text: '↑ 20%', good: null }, { text: 'new', good: null }, { text: '–', good: null },
    ])
  })
  it('cuts the days, the newest first', () => {
    const cut = (c: 'day' | 'week' | 'month', from = '2026-11-28') => piecesOf({ from, to: '2026-12-09' }, c, '2026-12-10').map(x => x.name)
    expect(cut('week')).toEqual(['7 – 9 Dec', '30 Nov – 6 Dec', '28 – 29 Nov'])
    expect(cut('month')).toEqual(['1 – 9 Dec', '28 – 30 Nov'])
    expect(cut('day', '2026-12-08')).toEqual(['9 Dec', '8 Dec'])
    expect(piecesOf(DAYS, 'none', '2026-12-10')).toEqual([])
  })
  it('keeps somebody’s columns in the table’s own order', () => {
    expect(colsFrom('rm.nonsense.as')).toEqual(['as', 'rm'])
    expect([colsFrom(''), colsFrom('x')]).toEqual([USUAL_COLS, USUAL_COLS])
  })
})

describe('the cards', () => {
  const on = (over: object) => cardRows(FEED, { outlet: '', days: DAYS, today: '2026-12-10', ...over }).map(r => r.ad.id)
  it('are the ads for inquiries that run and spent, the most spent first', () => {
    expect(on({})).toEqual(['1', '3', '4'])
    expect(on({ sort: 'cheap' })).toEqual(['3', '1', '4'])
    expect(on({ sort: 'dear' })).toEqual(['1', '3', '4'])
    expect([on({ sort: 'new' })[0], on({ sort: 'long' })[0]]).toEqual(['3', '1'])
  })
  it('are every one that spent, once the days are over', () => {
    expect(on({ today: '2026-12-27' })).toEqual(['2', '1', '3', '4'])
  })
  it('are found by any word that says what they are', () => {
    expect([on({ q: 'video' }), on({ q: 'carousel carres' }), on({ q: 'beds' }), on({ q: 'nothing' })]).toEqual([['1'], ['3'], ['3', '4'], []])
  })
})

it('says where an outlet’s money for inquiries went', () => {
  expect(splitOf(FEED, 'kj', DAYS, 'sort')).toEqual([{ name: 'Promotion', rm: 60, got: 3 }, { name: '产品 USP', rm: 40, got: 4 }, { name: 'Other', rm: 35, got: 6 }])
  expect(splitOf(FEED, 'kj', DAYS, 'kind').map(x => x.name)).toEqual(['Photo', 'Video', 'Carousel'])
  expect(splitOf(FEED, 'pj', DAYS, 'sort')).toEqual([])
})

it('looks eight weeks back, as far as was read', () => {
  expect(weeksTo('2026-12-10', '2026-12-10', '2026-11-01').map(w => w.from)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'])
  expect(weeksTo('2026-12-10', '2026-12-10', '2026-10-01')).toHaveLength(8)
  expect(weeksTo('2026-12-10', '2026-12-10', '2026-10-01').at(-1)).toEqual({ from: '2026-12-07', to: '2026-12-10' })
})
