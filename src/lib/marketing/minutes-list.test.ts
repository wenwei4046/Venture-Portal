import { describe, expect, it } from 'vitest'
import { findMinutes, minutesListFromRow, sortMinutes } from './minutes-list'

// Meeting Minutes (2026-12-20): what the page makes of mkt_minutes_list — its SQL: validate-marketing-minutes-list.mjs.
const row = (id: string, more: object) => ({ id, title: 'Kickoff', status: 'completed', made: '2026-11-01', project: 'p' + id, trackId: 'TSK-CAR-2611-00' + id, projectTitle: 'Banner', projectStatus: 'active', sub: 'a', attendees: ['m'], who: ['m'], text: '', ...more })
const list = minutesListFromRow({
  people: { m: 'Mei', j: 'Josiah' }, subs: [{ id: 'a', name: 'Carres', emoji: '🛋️' }, { id: 'b', name: '2990' }],
  rows: [row('1', { day: '2026-11-20', text: 'Budget is RM 1500' }), row('2', { day: 'half typed', sub: 'b', status: 'sent', projectStatus: 'waiting_pic', title: 'Monthly', attendees: ['j', 'gone'], who: ['j'] }),
    row('3', { day: '2026-12-01', status: 'draft', projectStatus: 'changes', projectTitle: 'Raya', attendees: null })],
})
const ids = (rows: { id: string }[]) => rows.map(r => r.id).join('')

describe('Meeting Minutes', () => {
  it('each row: its day (the day made when none is a date), project, names, where it stands, its link', () => {
    expect(list.rows.map(r => [r.day, r.project, r.attendees.join(), r.status, r.href])).toEqual([
      ['2026-11-20', 'Carres', 'Mei', 'Completed', '/marketing/projects/p1'], ['2026-11-01', '2990', 'Josiah', 'Waiting for PIC', '/marketing/projects/p2'],
      ['2026-12-01', 'Carres', '', 'Changes requested', '/marketing/projects/p3']])
    expect(minutesListFromRow(null)).toEqual({ rows: [], subs: [] })
  })
  it('found by its words, its people, its task — every word; by subsidiary', () => {
    expect([findMinutes(list.rows, 'budget 1500', ''), findMinutes(list.rows, 'josiah', ''), findMinutes(list.rows, 'RAYA', ''), findMinutes(list.rows, 'budget raya', ''), findMinutes(list.rows, '', 'b')].map(ids)).toEqual(['1', '2', '3', '', '2'])
  })
  it('sorted: the newest meeting first; by status what needs somebody first; nobody last', () => {
    expect([sortMinutes(list.rows, 'day'), sortMinutes(list.rows, 'status'), sortMinutes(list.rows, 'attendees'), sortMinutes(list.rows, 'project')].map(ids)).toEqual(['312', '321', '213', '231'])
  })
})
