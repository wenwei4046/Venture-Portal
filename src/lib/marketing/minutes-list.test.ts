import { describe, expect, it } from 'vitest'
import { findMinutes, isMinutesCode, minutesHref, minutesListFromRow, minutesPicks, sortMinutes } from './minutes-list'

// Meeting Minutes (2026-12-20; standing on their own since 2026-12-27): what is made of mkt_minutes_list — its SQL:
// validate-marketing-minutes-list.mjs, validate-marketing-minutes-v3.mjs, validate-marketing-minutes-signed.mjs.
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
      ['2026-11-20', 'Carres', 'Mei', 'Completed', '/marketing/projects/p1?minutes=1'], ['2026-11-01', '2990', 'Josiah', 'Waiting for PIC', '/marketing/projects/p2?minutes=1'],
      ['2026-12-01', 'Carres', '', 'Changes requested', '/marketing/projects/p3?minutes=1']])
    expect(minutesListFromRow(null)).toEqual({ rows: [], subs: [] })
  })
  it('those that stand on their own: by their ID, on every task they are linked to, on none; what was decided and who does what', () => {
    const own = (more: object) => ({ id: 'm9', code: 'MIN-2612-009', intake: false, title: ' ', status: 'completed', made: '2026-12-10', project: null, by: 'Mei', mine: true, attendees: ['m'], who: ['m'], text: '', links: [], decided: ['Go blue'], acts: [['Book the van', 'j', '2026-12-28'], ['Call', 'gone', '']], ...more })
    const of = (more: object) => minutesListFromRow({ people: { m: 'Mei', j: 'Josiah' }, subs: [{ id: 'a', name: 'Carres' }, { id: 'b', name: '2990' }], rows: [own(more)] }).rows[0]
    const [none, two] = [of({}), of({ status: 'draft', links: [{ id: 't1', trackId: 'TSK-1', title: 'Banner', sub: 'a' }, { id: 't2', trackId: 'TSK-2', title: 'Reel', sub: 'b' }] })]
    expect([none.title, none.href, none.day, none.project, none.task, none.written, none.mine, none.status]).toEqual(['Minutes', '/marketing/meeting-minutes/MIN-2612-009', '2026-12-10', '—', '', true, true, 'Completed'])
    expect([two.tasks.map(t => t.track), two.subs, two.trackId, two.written, two.status, two.tone]).toEqual([['TSK-1', 'TSK-2'], ['a', 'b'], 'TSK-1', false, 'Draft', 'draft'])
    expect([none.decided, none.acts]).toEqual([['Go blue'], [{ what: 'Book the van', who: 'Josiah', due: '2026-12-28' }, { what: 'Call', who: '', due: '' }]])
    // Found by any task it is linked to, and among any of their companies' minutes.
    expect([findMinutes([two], 'reel', ''), findMinutes([two], '', 'b'), findMinutes([two], 'min-2612-009', 'a')].map(l => l.length)).toEqual([1, 1, 1])
  })
  it('as a task links them: its own stay with it, an ID opens the page', () => {
    expect(minutesPicks(list.rows).map(p => [p.id, p.tasks, p.of])).toEqual([['1', ['p1'], 'p1'], ['2', ['p2'], 'p2'], ['3', ['p3'], 'p3']])
    expect([isMinutesCode('MIN-2612-005'), isMinutesCode(' min-2612-0123 '), isMinutesCode('TSK-CAR-2612-001'), minutesHref('MIN-2612-005')]).toEqual([true, true, false, '/marketing/meeting-minutes/MIN-2612-005'])
  })
  it('found by its words, its people, its task — every word; by subsidiary', () => {
    expect([findMinutes(list.rows, 'budget 1500', ''), findMinutes(list.rows, 'josiah', ''), findMinutes(list.rows, 'RAYA', ''), findMinutes(list.rows, 'budget raya', ''), findMinutes(list.rows, '', 'b')].map(ids)).toEqual(['1', '2', '3', '', '2'])
  })
  it('sorted: the newest meeting first; by status what needs somebody first; nobody last', () => {
    expect([sortMinutes(list.rows, 'day'), sortMinutes(list.rows, 'status'), sortMinutes(list.rows, 'attendees'), sortMinutes(list.rows, 'project')].map(ids)).toEqual(['312', '321', '213', '231'])
  })
})
