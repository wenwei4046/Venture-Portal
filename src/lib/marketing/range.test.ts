import { describe, expect, it } from 'vitest'
import { barsOf, daysBefore, daysFromWord, daysLong, daysToKeep, daysToOpen, daysTooOld, daysWord, isMonth, needOf, runsOf, sayDays, spanOf, type Days } from './range'

// 2026-12-27 — Marketing View v2, note 13: any days, the same on every page of Performance and on the Tracking Dashboard.
// "Today" here is Friday 25 December 2026.

const T = '2026-12-25'
const d = (from: string, to: string) => ({ from, to })
const DEC = d('2026-12-01', T)

describe('some days in words', () => {
  it('says a month once, and a year only where it is not this one', () => {
    expect(sayDays(DEC, T)).toBe('1 – 25 Dec')
    expect(sayDays(d('2026-06-11', T), T)).toBe('11 Jun – 25 Dec')
    expect(sayDays(d(T, T), T)).toBe('25 Dec')
    expect(sayDays(d('2026-12-28', '2027-01-03'), '2027-01-03')).toBe('28 Dec 2026 – 3 Jan')
    expect(sayDays(d('2026-12-01', '2026-12-31'), '2027-01-03')).toBe('1 – 31 Dec 2026')
    expect(sayDays(d('2025-11-20', '2025-12-02'), T)).toBe('20 Nov – 2 Dec 2025')
  })
  it('knows a month as such: whole, or up to today', () => {
    expect(isMonth(DEC, T)).toBe(true)
    expect(isMonth(d('2026-11-01', '2026-11-30'), T)).toBe(true)
    expect(isMonth(d('2026-11-01', '2026-11-29'), T)).toBe(false)
    expect(isMonth(d('2026-11-01', T), T)).toBe(false)
  })
})

describe('the runs asked for most', () => {
  it('goes from today to the last 90 days, then this year', () => {
    expect(runsOf(T, '2026-01-01').map(r => `${r.name}: ${sayDays(r, T)}`)).toEqual([
      'Today: 25 Dec', 'Yesterday: 24 Dec', 'Last 7 days: 19 – 25 Dec', 'Last 30 days: 26 Nov – 25 Dec', 'This month: 1 – 25 Dec', 'Last month: 1 – 30 Nov', 'Last 90 days: 27 Sep – 25 Dec', 'This year: 1 Jan – 25 Dec',
    ])
  })
  it('offers none that begins before there is anything, and says since when there is', () => {
    expect(runsOf(T, '2026-11-01').map(r => r.name)).toEqual(['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'This month', 'Last month', 'Since 1 Nov'])
  })
})

describe('what they are held against', () => {
  it('a month against the same days of the month before', () => {
    expect(daysBefore(DEC, '2026-01-01')).toEqual(d('2026-11-01', '2026-11-25'))
    expect(daysBefore(d('2026-11-01', '2026-11-30'), '2026-01-01')).toEqual(d('2026-10-01', '2026-10-31'))
    // March so far has more days than February: all of February.
    expect(daysBefore(d('2027-03-01', '2027-03-30'), '2026-01-01')).toEqual(d('2027-02-01', '2027-02-28'))
    expect(daysBefore(d('2027-01-01', '2027-01-10'), '2026-01-01')).toEqual(d('2026-12-01', '2026-12-10'))
  })
  it('some months against as many before, any other days against as many just before them', () => {
    expect(daysBefore(d('2026-10-01', T), '2026-01-01')).toEqual(d('2026-07-01', '2026-09-25'))
    expect(daysBefore(d('2026-12-19', T), '2026-01-01')).toEqual(d('2026-12-12', '2026-12-18'))
    expect(daysBefore(d(T, T), '2026-01-01')).toEqual(d('2026-12-24', '2026-12-24'))
  })
  it('nothing, where nothing was kept that far back', () => {
    expect(daysBefore(DEC, '2026-11-02')).toBeNull()
    expect(daysBefore(DEC, '2026-11-01')).not.toBeNull()
  })
})

describe('their bars', () => {
  const words = (b: ReturnType<typeof barsOf>) => b.list.map(x => x.word)
  it('a month as such goes by week, the weeks before it standing back', () => {
    const b = barsOf(DEC, T, '2026-01-01')
    expect(b.unit).toBe('week')
    expect(words(b)).toEqual(['2 Nov', '9', '16', '23', '30', '7 Dec', '14', '21'])
    expect(b.list.map(x => x.lit)).toEqual([false, false, false, false, true, true, true, true])
    expect(b.list[7]).toMatchObject({ from: '2026-12-21', to: T, end: '2026-12-27', name: '21 – 25 Dec', open: true })
    expect(b.list[4]).toMatchObject({ name: '30 Nov – 6 Dec', open: false })
  })
  it('the week that has just begun is there, and still running', () => {
    const b = barsOf(d('2026-12-01', '2026-12-15'), '2026-12-15', '2026-01-01')
    expect(b.list[7]).toMatchObject({ from: '2026-12-14', to: '2026-12-15', lit: true, open: true })
    // Once it is past, a week with two of its days in is not theirs.
    const past = barsOf(d('2026-11-13', '2026-12-22'), T, '2026-01-01')
    expect(past.unit).toBe('week')
    expect(past.list.at(-1)).toMatchObject({ from: '2026-12-14' })
  })
  it('one a day up to 31 days; more than two weeks of them name the Mondays', () => {
    const week = barsOf(d('2026-12-19', T), T, '2026-01-01')
    expect(week).toMatchObject({ unit: 'day', thin: false })
    expect(words(week)).toEqual(['19 Dec', '20', '21', '22', '23', '24', '25'])
    expect(week.list[6].open).toBe(true)
    const long = barsOf(d('2026-11-26', T), T, '2026-01-01')
    expect(long).toMatchObject({ unit: 'day', thin: true })
    expect(long.list).toHaveLength(30)
    expect(words(long).filter(Boolean)).toEqual(['26 Nov', '30', '7 Dec', '14', '21'])
    // A single day stands among the six before it.
    const day = barsOf(d(T, T), T, '2026-01-01')
    expect(day.list.map(x => x.lit)).toEqual([false, false, false, false, false, false, true])
  })
  it('by week to two months, then by month — six at least', () => {
    expect(barsOf(d('2026-10-25', T), T, '2026-01-01').unit).toBe('week')
    const b = barsOf(d('2026-10-01', T), T, '2026-01-01')
    expect(b.unit).toBe('month')
    expect(words(b)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    expect(b.list.map(x => x.lit)).toEqual([false, false, false, true, true, true])
    expect(words(barsOf(d('2026-01-01', T), T, '2026-01-01'))).toHaveLength(12)
  })
  it('never one from before there was anything', () => {
    expect(barsOf(DEC, T, '2026-11-20').list[0].from).toBe('2026-11-16')
    expect(barsOf(d('2026-10-01', T), T, '2026-10-05').list.map(x => x.word)).toEqual(['Oct', 'Nov', 'Dec'])
  })
  it('covers the days it is given, once each', () => {
    for (const days of [d('2026-12-11', T), d('2026-10-28', T), d('2026-08-03', T), d('2026-12-01', '2026-12-13')]) {
      const lit = barsOf(days, T, '2026-01-01').list.filter(b => b.to >= days.from && b.from <= days.to)
      expect(lit.length).toBeGreaterThan(0)
      lit.slice(1).forEach((b, i) => expect(daysLong({ from: lit[i].from, to: b.from })).toBe(daysLong({ from: lit[i].from, to: lit[i].end }) + 1))
    }
  })
})

describe('what a page has to have read', () => {
  const need = (days: Days, first = '2026-01-01') => needOf(days, T, first)
  it('is from the month of the first day it draws or holds them against, never before there is anything, to the last it draws', () => {
    // December: held against November, drawn in the weeks from 2 Nov.
    expect(need(DEC)).toEqual(d('2026-11-01', T))
    // A week in October: the week before it, and seven days of bars.
    expect(need(d('2026-10-12', '2026-10-18'))).toEqual(d('2026-10-01', '2026-10-18'))
    // Three months: the three before them.
    expect(need(d('2026-10-01', T)).from).toBe('2026-07-01')
    expect(need(d('2026-10-01', T), '2026-09-10').from).toBe('2026-09-10')
  })
  it('is read in whole months up to the end of the days and no further, with the eight weeks before it', () => {
    const span = (days: Days, first = '2026-01-01') => spanOf(days, T, first)
    expect(span(DEC)).toEqual(d('2026-11-01', T))
    // Today alone is drawn over seven days; what one ad cost is, over the weeks from 2 Nov.
    expect(span(d(T, T))).toEqual(d('2026-11-01', T))
    // A month that is over asks for none of those after it — but for the one its last week runs into.
    expect(span(d('2026-07-01', '2026-07-31'))).toEqual(d('2026-06-01', '2026-08-31'))
    expect(span(d('2026-11-01', '2026-11-30'))).toEqual(d('2026-10-01', '2026-11-30'))
    for (const days of [DEC, d('2026-10-12', '2026-10-18'), d('2026-07-20', '2026-08-02'), d('2026-01-05', '2026-01-06')]) {
      const [a, b] = [span(days), need(days)]
      expect(a.from <= b.from && a.to >= b.to).toBe(true)
    }
  })
})

describe('the days in an address, and from page to page', () => {
  const ask = (asked: string | null, kept: string | null, first = '2026-01-01') => sayDays(daysToOpen({ asked, kept, today: T, first }), T)
  it('reads them back, in order, between the first day there is and today', () => {
    expect(daysWord(DEC)).toBe('2026-12-01~2026-12-25')
    expect(daysFromWord(daysWord(DEC), T, '2026-01-01')).toEqual(DEC)
    expect(daysFromWord('2026-12-25', T, '2026-01-01')).toEqual(d(T, T))
    expect(daysFromWord('2026-12-25~2026-12-01', T, '2026-01-01')).toEqual(DEC)
    expect(daysFromWord('2025-12-01~2027-02-01', T, '2026-11-01')).toEqual(d('2026-11-01', T))
    for (const no of ['', null, 'x', '2026-02-30', '2026-13-01~2026-12-25', '2027-01-01~2027-01-03', '2025-01-01~2025-02-01']) expect(daysFromWord(no, T, '2026-01-01')).toBeNull()
  })
  it('opens on what the address asks for, else on those chosen today, else on this month', () => {
    const kept = daysToKeep(d('2026-11-01', '2026-11-30'), T)
    expect(ask('2026-12-24', kept)).toBe('24 Dec')
    expect(ask(null, kept)).toBe('1 – 30 Nov')
    // Yesterday's choice, or one from before the page reaches: this month.
    expect(ask(null, daysToKeep(d('2026-11-01', '2026-11-30'), '2026-12-24'))).toBe('1 – 25 Dec')
    expect(ask(null, kept, '2026-12-05')).toBe('5 – 25 Dec')
    expect(ask(null, null)).toBe('1 – 25 Dec')
  })
  it('knows days that are over before there is anything from days that are none', () => {
    expect(daysTooOld('2026-05-01~2026-05-31', T, '2026-07-01')).toEqual(d('2026-05-01', '2026-05-31'))
    for (const no of ['2026-06-20~2026-07-02', '2026-12-01', 'x', '', null, undefined]) expect(daysTooOld(no, T, '2026-07-01')).toBeNull()
  })
})
