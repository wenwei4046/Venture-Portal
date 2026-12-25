import { describe, expect, it } from 'vitest'
import { cut, daysOf, howLong, within } from './chats'

/** The office's days and a chat's words, as the two inboxes' tools share them (2026-12-26). */
const asked = (period: Parameters<typeof daysOf>[0]['period'], from?: string, to?: string) => ({ period, from, to })

describe('days asked for in words', () => {
  it('are the office’s, a week from its Monday', () => {
    expect(daysOf(asked('this_week'), '2026-12-27')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(daysOf(asked('last_month'), '2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(daysOf(asked('this_month'), '2026-12-26', true)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('take from and to over the words, either way round, and ask for from', () => {
    expect(daysOf(asked('today', '2026-12-05', '2026-12-01'), '2026-12-26')).toEqual({ from: '2026-12-01', to: '2026-12-05' })
    expect(daysOf(asked('today', '2026-12-20'), '2026-12-26')).toEqual({ from: '2026-12-20', to: '2026-12-26' })
    expect(() => daysOf(asked('today', undefined, '2026-12-20'), '2026-12-26')).toThrow('Give from as well')
  })

  it('begin and end at the office’s midnight, whatever clock the server keeps', () => {
    const day = { from: '2026-12-26', to: '2026-12-26' }
    expect(['2026-12-25T15:59:59Z', '2026-12-25T16:00:00Z', '2026-12-26T15:59:59Z', '2026-12-26T16:00:00Z'].map(at => within(at, day))).toEqual([false, true, true, false])
  })
})

describe('a chat’s words', () => {
  it('keep a door’s or a mailbox’s code to themselves', () => {
    expect(cut('Mailbox password: 4471, unit B-11-08', 200)).toBe('Mailbox password: [hidden], unit B-11-08')
    expect(cut('密码是 8899#', 200)).toBe('密码是 [hidden]')
    expect(cut('RM2,990 for the queen, call 012-338 4721', 200)).toBe('RM2,990 for the queen, call 012-338 4721')
  })

  it('are cut where they run long', () => {
    expect(cut('a'.repeat(12), 10)).toBe(`${'a'.repeat(10)}…`)
    expect([59, 60, 1500].map(m => howLong(m * 60_000))).toEqual(['59 min', '1 h 0 min', '1 d 1 h'])
  })
})
