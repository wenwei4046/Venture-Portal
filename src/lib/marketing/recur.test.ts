import { describe, expect, it } from 'vitest'
import { everyOf, everyRule, nextDue, nextOf, periodText, ruleFromRow, ruleName, rulePayload, ruleSays, runDays, runsOf, type RecurRule } from './recur'

// How a recurring task repeats: the days its rule falls on, as mkt_recur_days reckons them (validate-marketing-new-task.mjs), and
// how one kept from before is said. 24 December 2026 is a Thursday.

const rule = (more: Partial<RecurRule>): RecurRule => ({ freq: 'weekly', days: [1], every: 1, mday: '1', start: '2026-12-24', endMode: 'never', end: '', count: 0, ...more })

describe('the next day a rule falls on', () => {
  it('every day, every working day, a weekday, several', () => {
    expect([nextOf(rule({ freq: 'daily' }), '2026-12-26'), nextOf(everyRule('day', '2026-12-26', '2026-12-24'), '2026-12-26'), nextOf(rule({}), '2026-12-24'), nextOf(rule({ days: [2, 6] }), '2026-12-24')])
      .toEqual(['2026-12-26', '2026-12-28', '2026-12-28', '2026-12-26'])
  })
  it('every other week: in the weeks counted from the one it starts in', () => {
    const two = rule({ days: [3], every: 2, start: '2026-12-09' })
    expect([nextOf(two, '2026-12-09'), nextOf(two, '2026-12-10'), nextOf(two, '2026-12-24')]).toEqual(['2026-12-09', '2026-12-23', '2027-01-06'])
  })
  it('a day of the month, its last where it is shorter', () => {
    expect([nextOf(rule({ freq: 'monthly', mday: '31' }), '2027-02-01'), nextOf(rule({ freq: 'monthly', mday: 'last' }), '2027-02-01'), nextOf(rule({ freq: 'monthly', mday: '15' }), '2027-02-16')])
      .toEqual(['2027-02-28', '2027-02-28', '2027-03-15'])
  })
  it('never before it starts, never after it ends', () => {
    expect([nextOf(rule({ start: '2027-02-01' }), '2026-12-24'), nextOf(rule({ endMode: 'date', end: '2026-12-28' }), '2026-12-24'), nextOf(rule({ endMode: 'date', end: '2026-12-27' }), '2026-12-24')])
      .toEqual(['2027-02-01', '2026-12-28', ''])
  })
})

it('the days its runs are due begin on the one it was first due; under a rule from before, a run’s day is the one it opens on', () => {
  const opens = ['2026-12-24', '2026-12-31', '2027-01-07']
  const days = (r: RecurRule) => runDays({ runs: opens, status: 'active', rule: { ...rulePayload(r), lead: 2 } })
  expect([days(everyRule('two', '2027-01-08', '2026-12-24')), days(everyRule('month', '2027-01-31', '2026-12-24')), days(everyRule('day', '2026-12-24', '2026-12-24'))])
    .toEqual([['2027-01-08', '2027-01-22', '2027-02-05'], ['2027-01-31', '2027-02-28', '2027-03-31'], ['2026-12-24', '2026-12-25', '2026-12-28']])
  expect([days(rule({})), runDays({ runs: opens, status: 'active', rule: null })]).toEqual([opens, opens])
})

// The user's own test, 27 Dec 2026 (7).
it('the day a run opens and the day it is due are two things, and the rule says which of them it names', () => {
  const r = everyRule('week', '2027-01-04', '2026-12-24')
  const series = { runs: ['2027-01-01', '2027-01-08', '2027-01-15'], status: 'active' as const, rule: { ...rulePayload(r), lead: 1 } }
  expect(runsOf(series)).toEqual([{ opens: '2027-01-01', due: '2027-01-04' }, { opens: '2027-01-08', due: '2027-01-11' }, { opens: '2027-01-15', due: '2027-01-18' }])
  // The next one to open, by the day it is due; none left, none.
  // Run 1 opened and was finished on that day: the next is run 2.
  expect([nextDue(series, series.runs[0]), nextDue(series, series.runs[0], new Set([1]))]).toEqual([runsOf(series)[0].due, runsOf(series)[1].due])
  expect(['2026-12-27', '2027-01-02', '2027-01-16'].map(d => nextDue(series, d))).toEqual(['2027-01-04', '2027-01-11', null])
  expect([ruleSays(r), periodText(r)]).toEqual(['Due every week on Monday', 'from 4 Jan 2027 · no end date'])
  // One kept from before names the days its runs open on.
  const old = rule({ start: '2027-01-04' })
  const before = { runs: ['2027-01-04'], status: 'active' as const, rule: rulePayload(old) }
  expect([runsOf(before), nextDue(before, '2026-12-27'), ruleSays(old), periodText(old)]).toEqual([[{ opens: '2027-01-04', due: '' }], '2027-01-04', 'Opens every week on Monday', 'from 4 Jan 2027 · no end date'])
})

it('one kept from before says its days and how it ends', () => {
  expect([rule({ endMode: 'date', end: '2027-01-31' }), rule({ days: [1, 4], endMode: 'count', count: 12 }), rule({ freq: 'monthly', mday: '15' }), rule({ days: [1, 2, 3, 4, 5] })].map(ruleName))
    .toEqual(['Every week on Monday until 31 Jan 2027', 'Every week on Monday, Thursday · 12 times', 'Every month on the 15th', 'Every working day'])
})

it('sent and read back it is the same; which of the four it is, if any', () => {
  const r = everyRule('two', '2027-01-08', '2026-12-24')
  expect(ruleFromRow(rulePayload(r))).toEqual({ ...r, lead: 0 })
  expect([r, rule({ days: [1, 4] }), rule({ every: 4 }), rule({ freq: 'daily' })].map(everyOf)).toEqual(['two', null, null, 'day'])
})
