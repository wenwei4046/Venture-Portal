import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { calendarEvents } from './calendar'
import { projectOf, taskPaths } from './calendar-cards'
import { dashOf } from './dash'

// The dashboard above the Calendar (2026-12-24, InHub's): how much of the month is posted, and what needs a hand.

const T = '2026-12-16' // a Wednesday
const stage = (project: string, idx: number, name: string, status: string, dueOn: string) => ({ project, idx, name, owner: 'mei', status, dueOn })
const P = (id: string, title: string, cur: number, over = {}) => ({ id, trackId: `TSK-${id}`, kind: 'quick', sub: 'car', title, status: 'active', cur, owner: 'mei', ...over })
const board = boardFromRow({
  today: T, me: 'mei', team: [{ id: 'mei', full: 'Mei', first: 'Mei' }], subs: [{ id: 'car', code: 'CAR', name: 'Carres' }, { id: 'hk', code: 'HK', name: 'Hookka' }],
  projects: [
    P('late', 'Late', 0), P('risk', 'Risk', 1), P('ready', 'Ready', 1, { sub: 'hk' }), P('out', 'Out', 1, { status: 'done' }), P('next', 'Next month', 0), P('off', 'Off', 0, { status: 'cancelled' }),
  ],
  stages: [
    stage('late', 0, 'Script', 'accepted', '2026-12-14'), stage('late', 1, 'Posting', 'planned', '2026-12-28'),
    stage('risk', 0, 'Script', 'done', '2026-12-10'), stage('risk', 1, 'Edit', 'accepted', '2026-12-17'), stage('risk', 2, 'Posting', 'planned', '2026-12-18'),
    stage('ready', 0, 'Edit', 'done', '2026-12-10'), stage('ready', 1, 'Posting', 'accepted', '2026-12-18'),
    stage('out', 0, 'Edit', 'done', '2026-12-09'), stage('out', 1, 'Posting', 'done', '2026-12-10'),
    stage('next', 0, 'Script', 'accepted', '2026-12-30'), stage('next', 1, 'Posting', 'planned', '2027-01-08'),
    stage('off', 0, 'Posting', 'accepted', '2026-12-01'),
  ],
})
const events = calendarEvents(board)
const dash = dashOf(events, taskPaths(board, events.map(projectOf)), T)

describe('the month so far', () => {
  it('counts a task once, in the month it is posted', () => {
    expect(dash.posts.map(p => [p.title, p.state])).toEqual([['Late', 'none'], ['Risk', 'going'], ['Ready', 'ready'], ['Out', 'posted']])
    expect(dash.rows.map(r => [r.sub?.name, r.posts.length])).toEqual([['Carres', 3], ['Hookka', 1]])
    expect(dash.until).toBe('2026-12-31')
  })
  it('names the most urgent thing about each: late first, then what goes out before it is done', () => {
    expect(dash.alerts.map(a => [a.title, a.late, a.words])).toEqual([['Late', true, 'Script was due 14 Dec'], ['Risk', false, 'Posts 18 Dec, Edit is not done']])
  })
})
