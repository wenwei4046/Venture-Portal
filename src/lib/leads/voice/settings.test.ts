import { describe, expect, it } from 'vitest'
import { amountOf, standsStill } from './settings'

const well = { on: true, trouble: '' as const, spentDay: 1, dayRm: 10, spentMonth: 5, monthRm: 50, waiting: 2 }
describe('why no voice is being written down', () => {
  it('says it, the trouble first', () => {
    expect(standsStill(well)).toBe('')
    expect(standsStill({ ...well, trouble: 'credits', spentDay: 10 })).toMatch(/credits/)
    expect(standsStill({ ...well, trouble: 'key' })).toMatch(/key/)
    expect(standsStill({ ...well, trouble: 'down' })).toMatch(/not answering/)
    expect(standsStill({ ...well, spentDay: 9.97 })).toBe('Today’s limit is reached')
    expect(standsStill({ ...well, spentDay: 10, spentMonth: 50 })).toBe('This month’s limit is reached')
  })
  it('and nothing when nothing waits, or it was switched off', () => {
    expect(standsStill({ ...well, spentDay: 10, waiting: 0 })).toBe('')
    expect(standsStill({ ...well, on: false, trouble: 'key' })).toBe('')
  })
})
it('an amount is a number of ringgit, or nothing', () => {
  expect(['10', ' 5.5 ', '0', '4.475'].map(amountOf)).toEqual([10, 5.5, 0, 4.475])
  expect(['', '-1', 'RM10', '1,000', '1e3', '123456', '5.'].map(amountOf)).toEqual([null, null, null, null, null, null, null])
})
