import { describe, expect, it } from 'vitest'
import { billHref, lineCalled, lineMonth, linesFor, lineWhen, taskBillFromRow, tasksFor, tieTasksFromRow, type TaskBill, type TieLine, type TieTask } from './bill-ties'

// 2026-12-27 — a task and the line of the billing it is for (the user: "Task page 要有 bill 的 link，已有的 task 也能连去 bill line"; mig 20261227234000).

const line = (id: string, first: string, end: string | null = null, more: Partial<TieLine> = {}): TieLine => ({ id, name: 'Monthly ads', note: '', kind: 'recurring', first, end, ...more })
const NOW = '2026-12'

describe('what a task’s page knows of its bill', () => {
  it('reads mkt_task_bill; none for whoever does not manage, and nothing it does not know', () => {
    const lines = [{ id: 'l1', name: 'Monthly ads', note: 'Dealers', kind: 'recurring', first: '2026-10-01', last: null }, { id: 'l2', name: '2 posts', note: '', kind: 'one', first: '2026-12-01', last: '2026-12-01' }, { id: 'l3', first: 'soon' }, 'x']
    expect(taskBillFromRow({ now: '2026-12-01', on: 'l1', lines })).toEqual({
      now: NOW, on: 'l1', lines: [line('l1', '2026-10', null, { note: 'Dealers' }), line('l2', NOW, NOW, { name: '2 posts', kind: 'one' })],
    })
    expect([taskBillFromRow(null), taskBillFromRow({ lines }), taskBillFromRow({ now: '2026-12-01' })]).toEqual([null, null, { now: NOW, on: null, lines: [] }])
  })
  it('a line in words: what for, and which months', () => {
    expect([lineCalled(line('a', NOW, null, { note: ' Dealers ' })), lineCalled(line('a', NOW, null, { note: ' ' }))]).toEqual(['Monthly ads, Dealers', 'Monthly ads'])
    expect([lineWhen(line('a', '2026-10')), lineWhen(line('a', NOW, NOW))]).toEqual(['since Oct 2026', 'Dec 2026'])
  })
  it('leads to its company’s bill, the line open — in this month, or the nearest it is billed in', () => {
    const to = (first: string, end: string | null) => billHref('CAR', 'l1', lineMonth(line('l1', first, end), NOW), NOW)
    expect([to('2026-10', null), to('2027-02', null), to('2026-08', '2026-10')]).toEqual(['/marketing/billing?co=CAR&line=l1', '/marketing/billing?co=CAR&m=2027-02&line=l1', '/marketing/billing?co=CAR&m=2026-10&line=l1'])
  })
  it('to pick from: the one it is for, those billed now, those to come by their month, then what is over, the latest first', () => {
    const bill: TaskBill = { now: NOW, on: 'mine', lines: [line('over', '2026-01', '2026-08'), line('later', '2027-03'), line('next', '2027-01'), line('late', '2026-01', '2026-11'), line('mine', '2026-02', '2026-09'), line('runs', '2026-10')] }
    expect(linesFor(bill).map(l => l.id)).toEqual(['mine', 'runs', 'next', 'later', 'late', 'over'])
  })
})

describe('what a line may have', () => {
  it('reads mkt_sold_tasks', () => {
    expect(tieTasksFromRow([{ id: 't', code: 'TSK-1', name: 'Reel', due: '2026-12-29', done: false, flow: 'w', on: true, of: null }, { code: 'no id' }]))
      .toEqual([{ id: 't', code: 'TSK-1', name: 'Reel', due: '2026-12-29', done: false, flow: 'w', on: true, of: null }])
    expect(tieTasksFromRow(null)).toEqual([])
  })
  it('its own, then those of no line, then another’s; the open ones first, by their day', () => {
    const task = (id: string, more: Partial<TieTask> = {}): TieTask => ({ id, code: id, name: id, due: null, done: false, flow: null, on: false, of: null, ...more })
    expect(tasksFor([task('others', { of: 'Fair', due: '2026-12-01' }), task('done', { done: true, due: '2026-12-01' }), task('undated'), task('soon', { due: '2026-12-28' }), task('own', { on: true, done: true })]).map(t => t.id))
      .toEqual(['own', 'soon', 'undated', 'done', 'others'])
  })
})
