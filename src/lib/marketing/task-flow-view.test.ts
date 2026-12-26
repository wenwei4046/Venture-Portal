import { describe, expect, it } from 'vitest'
import { fixtureTask, NOW, P } from './task-flow-fixture'
import { bannerView, deadlineOf, dur, fieldDisplay, focusSections, headerView, modalPeople, projected, stripView, tableNote } from './task-flow-view'

// 2026-11-13 — a task as each viewer sees it (Workflow Builder 2a handoff › Task Flow.dc.html; the Marketing app draws it
// still), on the prototype's own task: the Red Truck reel at Edit, Ali a day late.

describe('the header', () => {
  it('says how late, who has it, how long, when it is due, the deadline', () => {
    const h = headerView(fixtureTask(), NOW)
    expect(h.status).toEqual({ label: '1 day overdue', tone: 'red' })
    expect(h.nowWith.name).toBe('Ali')
    expect(h.inStage).toBe('5d 5h')
    expect([h.stageDue, h.stageDueRed]).toEqual(['11 Nov · 1d overdue', true])
    expect([h.deadline, h.deadlineRed]).toEqual(['16 Nov', false])
  })
  it('waiting for approval; on track; done; at risk', () => {
    const t = fixtureTask()
    const ontime = { ...t, stages: t.stages.map((s, i) => (i === 2 ? { ...s, dueOn: '2026-11-13' } : s)) }
    expect(headerView(ontime, NOW).status.label).toBe('On track')
    expect(headerView({ ...ontime, at: { ...ontime.at, level: 0 } }, NOW).status.label).toBe('Waiting for approval')
    expect(headerView({ ...t, at: { ...t.at, done: true } }, NOW).status).toEqual({ label: 'Done', tone: 'done' })
    expect(headerView({ ...t, promise: 6 }, NOW).deadline).toBe('10 Nov · at risk')
  })
  it('the deadline is the start plus the promise in working days, or the task’s own day', () => {
    expect(deadlineOf({ startOn: '2026-11-02', promise: 10 })).toBe('2026-11-16')
    expect(deadlineOf({ startOn: '2026-11-02', promise: 10, deadline: '2026-11-20' })).toBe('2026-11-20')
  })
  it('projects the stages to come from today, never from a day gone', () => {
    expect(projected(fixtureTask(), NOW).slice(2)).toEqual(['2026-11-11', '2026-11-13', '2026-11-16'])
  })
  it('a duration in days and hours', () => {
    expect([dur(3 * 36e5), dur(26 * 36e5), dur(0)]).toEqual(['3h', '1d 2h', '1h'])
  })
})

describe('the strip', () => {
  it('a card a stage: done ✓, the one now red when late, later its days; YOU on the viewer’s', () => {
    const cards = stripView(fixtureTask(), P.ali, 2, NOW)
    expect(cards.map(c => [c.mark, c.state, c.mini])).toEqual([['✓', 'done', '✓'], ['✓', 'done', '2d late'], ['3', 'cur', '5d 5h'], ['4', 'later', '1d'], ['5', 'later', '1d']])
    expect(cards[2].late).toBe(true)
    expect(cards.filter(c => c.you).map(c => c.name)).toEqual(['Edit', 'Final'])
    expect(cards[3]).toMatchObject({ who: '🔓 Ali picks', open: true })
    expect(cards.map(c => c.focused)).toEqual([false, false, true, false, false])
  })
})

describe('the banner', () => {
  it('the doer: fill in, then submit — red when late', () => {
    const b = bannerView(fixtureTask(), P.ali, false, NOW, 2)
    expect(b).toMatchObject({ tone: 'late', icon: '⏰', title: 'Your turn · Edit · 1d overdue', text: '2 required fields left' })
    expect(b.actions.map(a => a.label)).toEqual(['Submit Edit'])
    expect(bannerView(fixtureTask(), P.ali, false, NOW, 0).text).toBe('')
  })
  it('the approver: any or all, Request changes / Approve', () => {
    const t = fixtureTask({ at: { cur: 4, level: 0, ok: {}, done: false } })
    const b = bannerView(t, P.daniel, false, NOW, 0)
    expect([b.title, b.text]).toEqual(['Your approval · Final', 'Ali · Submitted · all must approve'])
    t.stages[4] = { ...t.stages[4], submittedAt: '2026-12-13T13:22:00Z', levels: [{ ...t.stages[4].levels[0], ids: [P.daniel] }] }
    expect(bannerView(t, P.daniel, false, NOW, 0).text).toBe('Ali · Submitted 13 Dec, 21:22') // the office's clock, nothing more
    expect(b.actions.map(a => a.key)).toEqual(['changes', 'approve'])
  })
  it('the manager: now with whom for how long — or asked to reassign when the overdue rule says so', () => {
    const t = fixtureTask()
    const b = bannerView(t, P.rachel, true, NOW, 0)
    expect(b.title).toBe('Now with Ali')
    expect(b.actions.map(a => a.label)).toEqual(['⇄ Reassign current', '🔔 Nudge'])
    const r = bannerView({ ...t, overdue: { ...t.overdue, action: 'reassign' } }, P.rachel, true, NOW, 0)
    expect(r.title).toBe('Edit is 1d overdue · reassign it?')
    expect(r.actions.map(a => a.label)).toEqual(['🔔 Nudge', '⇄ Reassign now'])
  })
  it('up next, finished, not on it, done', () => {
    const t = fixtureTask()
    expect(bannerView(t, P.daniel, false, NOW, 0).title).toBe('You’re up in 2 stages · Final')
    expect(bannerView(t, P.siti, false, NOW, 0).title).toBe('You’re up next · Thumbnail')
    expect(bannerView(t, P.kit, false, NOW, 0).title).toBe('You finished Shoot')
    expect(bannerView(t, 'x', false, NOW, 0).title).toBe('You’re not on this task')
    const done = bannerView({ ...t, at: { cur: 4, level: -1, ok: {}, done: true }, doneAt: '2026-11-13T10:00:00+08:00' }, P.ali, false, NOW, 0)
    expect([done.tone, done.text, done.actions[0].label]).toEqual(['done', 'Finished 13 Nov, before the 16 Nov deadline.', 'Replay celebration'])
  })
})

describe('what the focused stage fills in', () => {
  it('only its sections: its own, and a table with a column of its', () => {
    expect(focusSections(fixtureTask(), 2).map(s => s.title)).toEqual(['Shot list', 'Edit'])
    expect(focusSections(fixtureTask(), 3)).toEqual([])
  })
  it('a field read only, a table by its rows', () => {
    const t = fixtureTask()
    const [, tbl, , fin] = t.sections
    expect(fieldDisplay(t, t.sections[0].fields[0])).toEqual({ text: 'Truck arrives', filled: true })
    expect(fieldDisplay(t, fin.fields[0])).toEqual({ text: '—', filled: false })
    expect(tableNote(t, tbl.fields[0], true)).toBe('2 rows · you fill the highlighted columns')
    expect(tableNote(t, tbl.fields[0], false)).toBe('2 rows · columns are filled at Script, Shoot, Edit')
  })
})

describe('whom it may go to', () => {
  it('the modal: the shortlist for a handoff, everybody else to reassign — load red at 5', () => {
    const t = fixtureTask()
    expect(modalPeople(t, 3, 'pick').map(p => p.name)).toEqual(['Siti', 'Hafiz'])
    const all = modalPeople(t, 2, 'reassign', P.rachel)
    expect(all.find(p => p.name === 'Ali')?.current).toBe(true)
    expect(all.find(p => p.name === 'Hafiz')?.busy).toBe(true)
    expect(all.some(p => p.name === 'Rachel')).toBe(false)
  })
})
