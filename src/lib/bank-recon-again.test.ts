import { describe, expect, it } from 'vitest'
import { addedFromQuery, addedQuery, addedWords, newStatementLines } from './bank-recon-again'

// 2026-12-22 — a statement uploaded again for a month that has its reconciliation: only the new lines.

const line = (date: string, amount: number, description = '') => ({ date, amount, description })

describe('newStatementLines', () => {
  it('skips the lines the month already has — same day and amount, whatever the wording', () => {
    const have = [{ txn_date: '2026-12-05', amount: -10000 }, { txn_date: '2026-12-08', amount: '5000.00' }]
    const lines = [line('2026-12-05', -10000, 'IBG HOOKKA'), line('2026-12-08', 5000, 'DEPOSIT'), line('2026-12-20', -2500, 'RENT')]
    expect(newStatementLines(have, lines)).toEqual([line('2026-12-20', -2500, 'RENT')])
  })
  it('counts identical lines: the month had one, the full statement has two — one is new', () => {
    const have = [{ txn_date: '2026-12-01', amount: 2500 }]
    const lines = [line('2026-12-01', 2500, 'a'), line('2026-12-01', 2500, 'b')]
    expect(newStatementLines(have, lines)).toEqual([line('2026-12-01', 2500, 'b')])
  })
  it('the same amount on another day is a new line', () => {
    expect(newStatementLines([{ txn_date: '2026-12-01', amount: 2500 }], [line('2026-12-02', 2500)])).toHaveLength(1)
  })
  it('the same statement again adds nothing', () => {
    const lines = [line('2026-12-01', 1), line('2026-12-02', -2)]
    expect(newStatementLines(lines.map((l) => ({ txn_date: l.date, amount: l.amount })), lines)).toEqual([])
  })
})

describe('what it says', () => {
  it('nothing new', () => {
    expect(addedWords({ added: 0, skipped: 46 })).toBe('Nothing new — all 46 lines were already here.')
  })
  it('lines added, some skipped, the month opened again', () => {
    expect(addedWords({ added: 12, skipped: 30, matched: 9, reopened: true })).toBe(
      '12 new lines added (9 matched automatically) · 30 already here, skipped · the month is open again — Mark done once the new lines are matched.',
    )
  })
  it('goes through the month page’s query and back', () => {
    const r = { added: 3, skipped: 40, matched: 3, reopened: false }
    expect(addedFromQuery(Object.fromEntries(new URLSearchParams(addedQuery(r))))).toBe(addedWords(r))
    expect(addedFromQuery({})).toBeNull()
  })
})
