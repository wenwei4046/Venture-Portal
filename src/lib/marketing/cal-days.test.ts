import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { calendarFromRow, calendarWork, NO_CALENDAR, withMoved, type CalendarRead } from './cal-days'
import { campaignsFromRow } from './campaigns'
import { minutesListFromRow } from './minutes-list'
import { sampleBoard, sampleMinutes, sampleStaff, SAMPLE_NOW } from '@/test/mkt-sample'
import { sampleCalBoard, sampleCalendar } from '@/test/mkt-sample-calendar'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'

// What falls on a day (Marketing View v2, note 11): each stage with whose it is and who says yes, the other dates, what a day is
// called — from the same tasks, minutes and campaigns as everywhere.

type Row = Record<string, unknown>
const TODAY = '2026-12-24'
const NOW = new Date('2026-12-24T10:00:00+08:00')
const boardOf = (more: Row) => boardFromRow({
  today: TODAY, me: 'ann', team: [{ id: 'ann', user: 'u-ann', first: 'Ann' }, { id: 'ben', user: 'u-ben', first: 'Ben' }, { id: 'cai', user: null, first: 'Cai' }],
  subs: [{ id: 's1', code: 'CAR', name: 'Carres', dot: 'red' }], projects: [], stages: [], subtasks: [], holidays: [], dates: [], ads: [], ...more,
})
const task = (id: string, more: Row = {}): Row => ({ id, trackId: id.toUpperCase(), kind: 'quick', sub: 's1', title: `Task ${id}`, status: 'active', owner: 'ann', cur: 0, createdAt: '2026-12-01T01:00:00Z', updatedAt: '2026-12-01T01:00:00Z', ...more })
const stage = (project: string, idx: number, more: Row = {}): Row => ({ project, idx, name: `Stage ${idx + 1}`, owner: 'ann', levels: [], sla: 1, status: idx ? 'planned' : 'accepted', startedAt: idx ? null : '2026-12-02T01:00:00Z', dueOn: `2026-12-${28 + idx}`, ...more })
/** Two minutes on the Work List. */
const MINUTES = minutesListFromRow({ rows: [{ id: 'm1', code: 'MIN-2612-001', title: 'Weekly', status: 'completed', made: '2026-12-01', project: null }, { id: 'm2', code: 'MIN-2612-002', title: 'No date in it', status: 'draft', made: '2026-12-02', project: null }] }).rows
const work = (more: Row, read: CalendarRead = NO_CALENDAR, may = { manage: true, edit: true }) =>
  calendarWork({ board: boardOf(more), read, minutes: MINUTES, camps: [], viewer: { me: 'ann', manage: may.manage, own: may.edit }, may, now: NOW, from: '2026-08-01', to: '2027-08-31' })

describe('a task’s stages', () => {
  it('says whose each is, what stands now and who says yes to it — now, and later', () => {
    const { work: w } = work({
      projects: [task('a', { cur: 1 })],
      stages: [
        stage('a', 0, { status: 'done', doneAt: '2026-12-21T17:30:00Z' }),
        stage('a', 1, { owner: 'ben', status: 'review', apprIdx: 0, levels: [{ ids: ['ann'], rule: 'any' }, { ids: ['cai'], rule: 'any' }] }),
        stage('a', 2, { owner: 'cai', levels: [{ ids: ['ann'], rule: 'any' }] }),
      ],
    })
    const [job] = w.jobs
    // Half past one at night in the office: the 22nd there.
    expect(job.steps.map(s => [s.at, s.who, s.done, s.yes, s.asks])).toEqual([['done', 'ann', '2026-12-22', [], []], ['now', 'ben', null, ['ann'], ['cai']], ['next', 'cai', null, [], ['ann']]])
    expect(job).toMatchObject({ key: 'a', runs: true, late: 0, hands: ['ann', 'ben', 'cai'] })
  })
  it('counts the days late as its row does, and leaves a paused task on its days', () => {
    const { work: w } = work({
      projects: [task('a'), task('b', { status: 'paused' })],
      stages: [stage('a', 0, { dueOn: '2026-12-21' }), stage('b', 0, { dueOn: '2026-12-21' })],
    })
    expect(w.jobs.map(j => [j.key, j.runs, j.late, j.steps[0].at])).toEqual([['a', true, 3, 'now'], ['b', false, 0, 'next']])
  })
  it('lets a manager take a card to another day, and somebody else only their own task’s', () => {
    const rows = { projects: [task('a'), task('b', { owner: 'ben' })], stages: [stage('a', 0), stage('a', 1), stage('b', 0)] }
    expect(work(rows).work.jobs.map(j => j.steps.map(s => s.move))).toEqual([[{ from: TODAY, before: null }, { from: '2026-12-28', before: 'Stage 1' }], [{ from: TODAY, before: null }]])
    expect(work(rows, NO_CALENDAR, { manage: false, edit: true }).work.jobs.map(j => !!j.steps[0].move)).toEqual([true, false])
    expect(work(rows, NO_CALENDAR, { manage: false, edit: false }).work.jobs.map(j => !!j.steps[0].move)).toEqual([false, false])
  })
  // The review, 2026-12-27: Pass to on any of its lines changed whoever had it in hand.
  it('the stage in hand and the later ones may each be passed on, by a manager or by whoever has it; none that is done or waits for a yes', () => {
    const rows = {
      projects: [task('a', { cur: 1 }), task('b'), task('c', { status: 'paused' })],
      stages: [stage('a', 0, { status: 'done', doneAt: '2026-12-21T01:00:00Z' }), stage('a', 1, { status: 'accepted' }), stage('a', 2), stage('b', 0, { status: 'review', levels: [{ ids: ['ann'], rule: 'any' }] }), stage('b', 1, { owner: 'ben' }), stage('c', 0)],
      subtasks: [{ id: 's1', code: 'A-S1', project: 'a', stage: 1, title: 's1', assignee: 'ben', dueOn: '2026-12-29', status: 'working', startedAt: '2026-12-22T01:00:00Z' }],
    }
    expect(work(rows).work.jobs.map(j => [j.key, j.steps.map(s => s.pass)])).toEqual([['a', [false, true, true]], ['b', [false, true]], ['c', [false]], ['s1', [true, false]]])
    expect(work(rows, NO_CALENDAR, { manage: false, edit: true }).work.jobs.filter(j => j.key !== 's1').flatMap(j => j.steps.map(s => s.pass))).toEqual([false, true, true, false, false, false])
  })
  it('a sub-task is delivered by whoever has it and reviewed by whoever gave it', () => {
    const sub = (id: string, status: string, more: Row = {}) => ({ id, code: `A-${id}`, project: 'a', stage: 0, title: id, assignee: 'ben', dueOn: '2026-12-29', status, startedAt: '2026-12-22T01:00:00Z', ...more })
    const { work: w } = work({ projects: [task('a')], stages: [stage('a', 0)], subtasks: [sub('s1', 'working'), sub('s2', 'ready', { sentAt: '2026-12-23T03:00:00Z' }), sub('s3', 'approved', { sentAt: '2026-12-22T03:00:00Z' })] })
    const parts = w.jobs.filter(j => j.key !== 'a')
    expect(parts.map(j => j.steps.map(s => [s.name, s.at, s.who, s.done, s.yes]))).toEqual([
      [['Delivery', 'now', 'ben', null, []], ['Review', 'next', 'ann', null, []]],
      [['Delivery', 'done', 'ben', '2026-12-23', []], ['Review', 'now', 'ann', null, ['ann']]],
      [['Delivery', 'done', 'ben', '2026-12-22', []], ['Review', 'done', 'ann', null, []]],
    ])
    expect(parts[0].hands).toEqual(['ben', 'ann'])
  })
})

describe('the dates that are no stage', () => {
  it('a post not out by its day is late, any other date just passes; an ad report not published is late', () => {
    const date = (kind: string, day: string, more: Row = {}) => ({ project: 'a', stage: 0, field: `${kind} ${day.slice(8)}`, kind, day, ...more })
    const { work: w } = work({
      projects: [task('a'), task('b', { kind: 'quick' })],
      stages: [stage('a', 0, { owner: 'ben' }), stage('b', 0)],
      dates: [date('post', '2026-12-22'), date('post', '2026-12-30'), date('post', '2026-12-20', { posted: { at: '', name: 'Ben', link: 'https://x' } }), date('shoot', '2026-12-22'), date('shoot', '2026-12-29')],
      ads: [{ project: 'b', every: '1w', startsOn: '2026-12-07', lastNo: 4, published: [1] }],
    })
    expect(w.marks.filter(m => m.key === 'a').map(m => [m.name, m.at, m.who])).toEqual([
      ['post 22', 'late', 'ben'], ['post 30', 'soon', 'ben'], ['post 20', 'was', 'ben'], ['shoot 22', 'was', 'ben'], ['shoot 29', 'turn', 'ben'],
    ])
    expect(w.marks.filter(m => m.key === 'b').map(m => [m.name, m.day, m.at])).toEqual([['Report 1', '2026-12-14', 'was'], ['Report 2', '2026-12-21', 'late'], ['Report 3', '2026-12-28', 'soon'], ['Report 4', '2027-01-04', 'soon']])
  })
  it('a recurring task’s next runs lead to it, though the list shows the run that is open', () => {
    const { work: w, rows } = work({
      projects: [
        task('s', { kind: 'recurring', recur: { status: 'active', runs: ['2026-12-21', '2026-12-28', '2027-01-04'] } }), task('r1', { kind: 'recurring', series: 's', run: 1 }),
        task('p', { kind: 'recurring', recur: { status: 'paused', runs: ['2026-12-30'] } }),
      ],
      stages: [stage('s', 0, { owner: 'ben' }), stage('r1', 0), stage('p', 0)],
    })
    expect(w.marks.map(m => [m.key, m.name, m.day, m.sign, m.people])).toEqual([['s', 'Run 2 opens', '2026-12-28', 'repeat', ['ben']], ['s', 'Run 3 opens', '2027-01-04', 'repeat', ['ben']]])
    expect(rows.find(r => r.key === 's')?.href).toBe('/marketing/projects/S')
    // A line of a run to come is no place to delete the whole of it (the review, 2026-12-27).
    expect(rows.map(r => [r.key, r.may.remove])).toEqual(expect.arrayContaining([['s', false], ['p', false], ['r1', true]]))
    expect(w.jobs.map(j => j.key)).toEqual(['r1'])
  })
  // Found with New Task on main: its rule keeps the day a run is due, and its stages' days before that a run opens.
  it('a run to come stands on the day it is due, where its rule says so, and says when it opens', () => {
    const rule = { freq: 'weekly', days: [5], every: 1, start: '2026-12-24', endMode: 'never', first: '2027-01-08', lead: 2 }
    const { work: w } = work({
      projects: [task('s', { kind: 'recurring', recur: { status: 'active', runs: ['2027-01-06', '2027-01-13'], rule } }), task('o', { kind: 'recurring', recur: { status: 'active', runs: ['2027-01-04'], rule: { freq: 'weekly', days: [1], every: 1, start: '2027-01-04', endMode: 'never' } } })],
      stages: [stage('s', 0), stage('o', 0)],
    })
    expect(w.marks.map(m => [m.key, m.name, m.day])).toEqual([['s', 'Run 1, opens 6 Jan', '2027-01-08'], ['s', 'Run 2, opens 13 Jan', '2027-01-15'], ['o', 'Run 1 opens', '2027-01-04']])
  })
  it('reads what the minutes set, the holidays and the companies’ key dates', () => {
    const read = calendarFromRow({
      // One of them deleted since: it is on no list, and sets no date.
      minutes: [{ id: 'm1', dates: [{ name: 'Next meeting', day: '2026-12-31' }, { name: 'Broken', day: 'soon' }], people: ['ann', 7] }, { id: 'gone', dates: [{ name: 'Next meeting', day: '2026-12-30' }], people: ['ann'] }],
      keyDates: [{ id: 'k', sub: 's1', day: '2020-01-05', name: 'Birthday', short: 'Bday', yearly: true }, { id: 'k2', sub: 'gone', day: '2026-12-30', name: 'Nobody’s' }],
      holidays: [{ day: '2027-02-06', name: 'Chinese New Year' }, { day: '2026-12-25', name: 'Christmas' }],
    })
    const { work: w, rows } = work({}, read)
    expect(w.marks).toEqual([{ key: 'm1', day: '2026-12-31', name: 'Next meeting', sign: 'note', at: 'turn', who: null, people: ['ann'] }])
    expect(rows.map(r => [r.key, r.kind, r.name, r.co])).toEqual([['m1', 'min', 'Weekly', null]])
    expect(w.named).toEqual([
      { day: '2026-12-25', name: 'Christmas', short: 'Christmas', co: null }, { day: '2027-01-05', name: 'Birthday', short: 'Bday', co: { code: 'CAR', name: 'Carres' } }, { day: '2027-02-06', name: 'Chinese New Year', short: 'CNY', co: null },
    ])
    expect(calendarFromRow(null)).toEqual(NO_CALENDAR)
  })
})

it('a card just taken to another day stands there, no longer late, until the page is read again', () => {
  const { work: w } = work({ projects: [task('a'), task('b')], stages: [stage('a', 0, { dueOn: '2026-12-21' }), stage('a', 1), stage('b', 0)] })
  const moved = withMoved(w, new Map([['a:0', '2026-12-30']]))
  expect(moved.jobs[0]).toMatchObject({ late: 0, steps: [{ due: '2026-12-30' }, { due: '2026-12-29' }] })
  expect(moved.jobs[1]).toBe(w.jobs[1])
  expect(withMoved(w, new Map([['a:1', '2027-01-04']])).jobs[0].late).toBe(3)
  expect(withMoved(w, new Map())).toBe(w)
})

it('the handoff’s own month: every task, minutes and campaign of it, nothing twice', () => {
  const board = boardFromRow(sampleCalBoard())
  const { rows, work: w } = calendarWork({
    board, read: calendarFromRow(sampleCalendar()), minutes: minutesListFromRow(sampleMinutes()).rows, camps: campaignsFromRow(sampleCampaigns()).rows, viewer: { me: board.me, manage: true, own: true }, may: { manage: true, edit: true }, now: SAMPLE_NOW, from: '2026-08-01', to: '2027-08-31',
  })
  expect(new Set(rows.map(r => r.key)).size).toBe(rows.length)
  expect(w.jobs).toHaveLength((sampleBoard().projects as unknown[]).length + (sampleBoard().subtasks as unknown[]).length)
  expect(w.marks.find(m => m.name === 'Shoot date')).toMatchObject({ day: '2026-12-29', people: ['Ali', 'Rachel', 'Siti'].map(sampleStaff) })
  expect(w.camps.find(c => c.name === 'Year-end clearance')).toMatchObject({ co: { code: '2990' }, from: '2026-12-19', until: '2027-01-10' })
})
