import { describe, expect, it } from 'vitest'
import { draftsFromRow, openDraftFromRow } from './drafts'

// 2026-10-25 — what is typed into New Task is kept as it is typed (mig 20261025211000; the user: "一有输入就会自动进 draft
// （草稿）那边，这样的话内容就不会丢了"): the drafts as the database hands them over. What stands in one is new-task.test.ts's.
// The database's side is tests/member-sql/validate-marketing-new-drafts.mjs.

describe('a draft read back', () => {
  it('the list: each draft’s kind, title, subsidiary, product, count and when — what it cannot read left out', () => {
    expect(draftsFromRow([
      { id: 'd1', rev: 3, mode: 'recurring', title: ' Weekly reel ', sub: 'sub-car', product: null, updatedAt: '2026-10-25T05:00:00Z' },
      { id: 'd2', rev: 'x', mode: 'nonsense', title: null, sub: '', product: 'pr-a' },
      { rev: 1 },
      'junk',
    ])).toEqual([
      { id: 'd1', rev: 3, mode: 'recurring', title: 'Weekly reel', sub: 'sub-car', product: null, updatedAt: '2026-10-25T05:00:00Z' },
      { id: 'd2', rev: 1, mode: null, title: '', sub: null, product: 'pr-a', updatedAt: '' },
    ])
    expect(draftsFromRow(null)).toEqual([])
  })

  it('one opened: its id, count, form and when — none when it is not there', () => {
    expect(openDraftFromRow({ id: 'd1', rev: 2, data: { title: 'x' }, updatedAt: '2026-10-25T05:00:00Z' }))
      .toEqual({ id: 'd1', rev: 2, data: { title: 'x' }, at: '2026-10-25T05:00:00Z' })
    expect(openDraftFromRow(null)).toBeNull()
    expect(openDraftFromRow({ rev: 2 })).toBeNull()
  })
})
