import { describe, expect, it } from 'vitest'
import {
  approvalText, eventText, newFromHref, opensFrom, ordinal, picApprover, picMessage, picStagesWords, picWaiting, seriesView, taskFromRow, trailTime,
} from './task'

// A task's page as mkt_project answers it (mig 20261023234000), and the words its pages share. What each viewer is offered
// on it: task-doc.test.ts.

const RACHEL = 's-rachel'
const SITI = 's-siti'
const JASON = 's-jason'
const team = [
  { id: RACHEL, user: 'u1', full: 'RACHEL TAN', first: 'Rachel', title: 'MARKETING MANAGER', team: 'manager', role: null, color: null, capacity: 5 },
  { id: SITI, user: 'u2', full: 'SITI AMINAH', first: 'Siti', title: 'GRAPHIC DESIGNER', team: 'design', role: null, color: null, capacity: 5 },
  { id: JASON, user: 'u3', full: 'JASON LEE', first: 'Jason', title: 'SOCIAL MEDIA EXECUTIVE', team: 'social', role: null, color: null, capacity: 5 },
]
const stage = (idx: number, over: Record<string, unknown>) => ({
  project: 'p1', idx, name: ['First draft', 'Redesign', 'Publish'][idx], dept: 'social', mode: 'person', owner: [RACHEL, SITI, JASON][idx],
  cands: [], sla: 1, appr: [], split: false, spec: { form: [] }, work: {}, startsOn: '2026-10-23', dueOn: ['2026-10-26', '2026-10-27', '2026-10-28'][idx],
  status: 'planned', apprIdx: 0, ver: 0, changes: null, ...over,
})
const row = (stages: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({
  today: '2026-10-26',
  me: SITI,
  team,
  sub: { id: 'sub', code: 'CAR', name: 'Carres', dot: 'x', emoji: '🛋️', client: false, pic: 'Kelvin' },
  project: { id: 'p1', trackId: 'TSK-CAR-2610-001', kind: 'quick', sub: 'sub', title: 'Price update', status: 'active', qType: 'social',
    brief: 'Change the price on the banner', owner: RACHEL, cur: 1, startsOn: '2026-10-23', dueOn: '2026-10-28', createdBy: 'Rachel Tan',
    free: [{ id: 'abc123', type: 'check', text: 'Tell Kelvin', done: false, by: 'Rachel' }], ...over },
  stages,
  subtasks: [],
  events: [
    { id: 1, at: '2026-10-23T01:00:00Z', actor: 'Rachel', action: 'created', data: { kind: 'quick', stages: 3 } },
    { id: 2, at: '2026-10-23T01:00:00Z', actor: 'Rachel', action: 'opened', stage: 0, stageName: 'First draft', fromTo: 'Rachel' },
    { id: 3, at: '2026-10-23T02:30:00Z', actor: 'Rachel', action: 'completed', stage: 0, stageName: 'First draft' },
    { id: 4, at: '2026-10-23T02:30:00Z', actor: 'Rachel', action: 'opened', stage: 1, stageName: 'Redesign', fromTo: 'Siti' },
    { id: 5, at: '2026-10-23T03:00:00Z', actor: 'Rachel', action: 'free', data: { op: 'put', type: 'check' } },
  ],
  series: null,
  holidays: [],
})

describe('a task’s page', () => {
  it('reads what the database answers', () => {
    const page = taskFromRow(row([stage(0, { status: 'done' }), stage(1, { status: 'todo', appr: [{ kind: 'person', staff: RACHEL }],
      spec: { form: [{ label: 'Final artwork', type: 'File' }], back: 0 } }), stage(2, {})]))!
    expect([page.project.trackId, page.project.qType, page.project.free.length, page.stages[1].form, page.stages[1].back, page.sub?.pic])
      .toEqual(['TSK-CAR-2610-001', 'social', 1, [{ label: 'Final artwork', type: 'File' }], 0, 'Kelvin'])
    expect(taskFromRow(null)).toBeNull()
  })

  it('the trail in the store’s words', () => {
    const page = taskFromRow(row([stage(0, { status: 'done' }), stage(1, { status: 'todo' }), stage(2, {})]))!
    expect(page.events.filter(e => e.action !== 'free').map(e => [trailTime(e.at), eventText(e, page)])).toEqual([
      ['23 Oct 09:00', 'Rachel created quick task "Price update" · 3 stages'],
      ['23 Oct 09:00', 'Stage 1 · First draft opened for Rachel'],
      ['23 Oct 10:30', 'Rachel completed First draft'],
      ['23 Oct 10:30', 'Stage 2 · Redesign opened for Siti'],
    ])
    expect(eventText({ id: 9, at: '', actor: 'Rachel', action: 'changes', stage: 1, stageName: 'Redesign', fromTo: 'Rachel', reason: 'Bigger', version: 'v1',
      data: { back: 0, to: 'First draft' } }, page)).toBe('Rachel requested changes on Redesign v1: "Bigger" · back to First draft')
    // Replace Person (④-5): how the person replaced stood there.
    expect(eventText({ id: 9, at: '', actor: 'Mei', action: 'moved', stage: 1, stageName: 'Edit', fromTo: '17 Dec → 21 Dec', reason: null, version: null, data: null }, page))
      .toBe('Mei moved Edit: due 17 Dec → 21 Dec')
    const replaced = (role: string, extra = {}) => eventText({ id: 10, at: '', actor: 'Josiah', action: 'replaced', stage: 1, stageName: 'Redesign',
      fromTo: 'Siti → Hafiz', reason: 'Resigned', version: null, data: { role, rec: 3, ...extra } }, page)
    expect([replaced('owner'), replaced('appr'), replaced('subtask', { subtask: 'Thumbnail' })]).toEqual([
      'Josiah replaced Siti → Hafiz · Redesign · "Resigned"', 'Josiah replaced Siti → Hafiz as approver · Redesign · "Resigned"',
      'Josiah replaced Siti → Hafiz on a subtask "Thumbnail" · Redesign · "Resigned"'])
    // A recurring product's months (②b-2f): made each run day, a plan carried, the day moved.
    const months = (action: string, data: Record<string, unknown>) =>
      eventText({ id: 12, at: '', actor: 'Josiah', action, stage: null, stageName: null, fromTo: null, reason: null, version: null, data }, page)
    expect([months('run made', { run: 3, month: '2026-11', made: 1, toPlan: 0 }), months('run day', { from: 1, to: 22 }),
      months('carried', { from: 'MKT-CAR-2610-001-D03', start: '2026-11-05' })]).toEqual([
      "Nov 2026's work made · 1 deliverable", 'Josiah moved the monthly run to the 22nd', 'Plan carried from D03 · starts 5 Nov'])
    // Paused and resumed (②b-2g): from which month, and the months left out.
    expect([months('runs paused', {}), months('runs resumed', { from: '2026-12', left: 2 }), months('runs resumed', { from: '2026-12', left: 0 })]).toEqual([
      'Josiah paused the monthly runs', 'Josiah resumed the monthly runs · from Dec 2026 · 2 months left out', 'Josiah resumed the monthly runs · from Dec 2026'])
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '28th'])
    // Billing (②b-2b), as a subsidiary's feed reads a product project's trail: its month, never its figure.
    const billing = (action: string, data: Record<string, unknown> | null) =>
      eventText({ id: 11, at: '', actor: 'Josiah', action, stage: null, stageName: null, fromTo: null, reason: null, version: null, data }, page)
    expect([billing('amount set', null), billing('billing confirmed', { month: '2026-10' }), billing('billing withdrawn', { month: '2026-10' }),
      billing('stopped', { until: '2026-12' }), billing('billing confirmed', { month: 'soon' })]).toEqual([
      'Josiah set the amount', 'Josiah confirmed the billing for Oct 2026', 'Josiah withdrew the billing for Oct 2026',
      'Josiah stopped the project · billed to Dec 2026', 'Josiah confirmed the billing for a month'])
  })

  it('a series: its rule, its runs — what wants somebody first, then those to come, the done and the skipped last', () => {
    const run = (n: number, status: string, startsOn: string, now: Record<string, unknown> | null = null) =>
      ({ id: `r${n}`, run: n, trackId: `RCR-CAR-2610-002-R0${n}`, status, startsOn, dueOn: startsOn, cur: 0, now })
    const page = taskFromRow({
      ...row([stage(0, { status: 'planned' })], { kind: 'recurring', series: null, cur: 0, startsOn: '2026-10-26' }),
      series: { id: 'p1', trackId: 'RCR-CAR-2610-002', title: 'Weekly post', status: 'active',
        recur: { rule: { freq: 'weekly', days: [1], every: 1, start: '2026-10-26', endMode: 'count', count: 3 }, status: 'active' },
        runs: [run(1, 'done', '2026-10-05'), run(2, 'cancelled', '2026-10-12'), run(3, 'done', '2026-10-19'),
          run(4, 'active', '2026-10-22', { status: 'accepted', startedAt: '2026-10-22T03:00:00Z', dueOn: '2026-10-28' }),
          run(5, 'active', '2026-10-23', { status: 'todo', enteredAt: '2026-10-22T01:00:00Z', dueOn: '2026-10-28' }),
          run(6, 'active', '2026-10-23', { status: 'accepted', dueOn: '2026-10-21' }),
          run(7, 'active', '2026-11-02', { status: 'planned' }), run(8, 'paused', '2026-10-23', { status: 'todo' })] },
    })!
    const view = seriesView(page, new Date('2026-10-23T10:00:00+08:00'))!
    expect([view.rule, view.period, view.status]).toEqual(['Opens every week on Monday', 'from 26 Oct 2026 · 3 runs', 'Active'])
    expect(view.runs.map(r => [r.code, r.label, r.opens, r.stand.says])).toEqual([
      ['RCR-CAR-2610-002-R06', 'Run 6', 'Opened Fri 23 Oct', '2 days late'], ['RCR-CAR-2610-002-R05', 'Run 5', 'Opened Fri 23 Oct', 'Not accepted'],
      ['RCR-CAR-2610-002-R04', 'Run 4', 'Opened Thu 22 Oct', 'On the way'], ['RCR-CAR-2610-002-R07', 'Run 7', 'Opens Mon 2 Nov', 'Scheduled'],
      ['RCR-CAR-2610-002-R08', 'Run 8', '', 'Paused'], ['RCR-CAR-2610-002-R03', 'Run 3', 'Opened Mon 19 Oct', 'Done'],
      ['RCR-CAR-2610-002-R01', 'Run 1', 'Opened Mon 5 Oct', 'Done'], ['RCR-CAR-2610-002-R02', 'Run 2', '', 'Skipped'],
    ])
  })
  // The user's own test, 27 Dec 2026 (7): "every Monday" stood over a list of Fridays, the day a run opens. "Opens 和 due 都写".
  it('says of a series that it is due on a Monday, and of each run both the Friday it opens and the Monday it is due', () => {
    const rule = { freq: 'weekly', days: [1], every: 1, start: '2026-12-24', endMode: 'never', first: '2027-01-04', lead: 1 }
    const run = (n: number, startsOn: string, dueOn: string) => ({ id: `r${n}`, run: n, trackId: `RCR-CAR-2612-003-R0${n}`, status: 'active', startsOn, dueOn, cur: 0, now: { status: 'planned', dueOn } })
    const page = taskFromRow({ ...row([]), today: '2026-12-27',
      series: { id: 's1', trackId: 'RCR-CAR-2612-003', title: 'Weekly numbers', status: 'active', recur: { rule, status: 'active' }, runs: [run(1, '2027-01-01', '2027-01-04'), run(2, '2027-01-08', '2027-01-11')] } })!
    const view = seriesView(page, new Date('2026-12-27T10:00:00+08:00'))!
    expect([view.rule, view.period]).toEqual(['Due every week on Monday', 'from 4 Jan 2027 · no end date'])
    expect(view.runs.map(r => [r.label, r.opens, r.due, r.stand.says])).toEqual([['Run 1', 'Opens Fri 1 Jan', 'Due Mon 4 Jan', 'Scheduled'], ['Run 2', 'Opens Fri 8 Jan', 'Due Mon 11 Jan', 'Scheduled']])
    const said = eventText({ id: 1, at: '2026-12-27T01:00:00Z', actor: 'Rachel', action: 'created', data: { kind: 'recurring', stages: 1, rule } } as never, { ...page, project: { ...page.project, title: 'Weekly numbers' } })
    expect(said).toBe('Rachel created recurring task "Weekly numbers" · Due every week on Monday · from 4 Jan 2027 · no end date')
  })
})

describe('a PIC level, with one or two PICs (②b-2d-2b, the user’s answer 29)', () => {
  const p1 = { pic: 'Kelvin', pic2: null }
  const p2 = { pic: 'Kelvin', pic2: 'Hana' }
  it('names whom it waits for by the project’s own PICs — either, both, or the one still to answer', () => {
    expect(picApprover(p1, null, false, null)).toBe('Kelvin (PIC)')
    expect(picApprover({ pic: null, pic2: null }, { pic: 'Mr Tan' }, false, null)).toBe('Mr Tan (PIC)')
    expect(picApprover(p2, null, false, null)).toBe('Kelvin or Hana (PIC)')
    expect(picApprover(p2, null, true, null)).toBe('Kelvin and Hana (PIC)')
    expect(picApprover(p2, null, true, { '1': { name: 'Kelvin Tan', at: null } })).toBe('Hana (PIC) · Kelvin Tan approved')
    expect(picApprover(p2, null, true, { '2': { name: 'Hana Lee', at: null } })).toBe('Kelvin (PIC) · Hana Lee approved')
  })
  it('reads both on a stage’s level and whose approval is in; the approvals line says “Both PICs”', () => {
    const page = taskFromRow({ today: '2026-10-24', me: null, team: [],
      project: { id: 'd1', trackId: 'MKT-CAR-2610-001-D01', kind: 'deliverable', sub: 'sub', title: 'Poster', status: 'active', cur: 0, pic: 'Kelvin', pic2: 'Hana' },
      stages: [{ project: 'd1', idx: 0, name: 'Design', status: 'review', ver: 2, apprIdx: 0, appr: [{ kind: 'pic', all: true }], picOk: { '1': { name: 'Kelvin Tan', at: null } } }],
      events: [], holidays: [] })
    expect([page?.project.pic2, page?.stages[0].plan, page?.stages[0].picOk]).toEqual(['Hana', [{ kind: 'pic', all: true }], { '1': { name: 'Kelvin Tan', at: null } }])
    expect(approvalText([], page!.stages[0])).toBe('🔗 Both PICs')
  })
})

// 2026-10-24 — ④-2c: a post marked posted, or the mark taken back — the trail's words; the page reads the marks.
describe('a post’s mark', () => {
  it('reads the marks and words the trail’s lines', () => {
    const pg = taskFromRow({ project: { id: 'p1', trackId: 'T', kind: 'deliverable', sub: 's', title: 'x', status: 'done', cur: 0,
      posted: { '0:Post day': { at: '2026-11-10T02:00:00Z', name: 'Ali', link: 'https://x.my/1' }, '1:Bad': { name: 'nobody' } } }, stages: [] })!
    expect(pg.project.posted).toEqual({ '0:Post day': { at: '2026-11-10T02:00:00Z', name: 'Ali', link: 'https://x.my/1' } })
    const ev = (action: string, data: Record<string, unknown>) => ({ id: 1, at: '', actor: 'Ali', action, stage: 0, stageName: 'Schedule', fromTo: null, reason: null, version: null, data })
    expect(eventText(ev('posted', { field: 'Post day', link: 'https://x.my/1' }), pg)).toBe('Ali marked Post day posted')
    expect(eventText(ev('unposted', { field: 'Post day' }), pg)).toBe('Ali took back Post day’s posted mark')
    // 2026-12-27 — the campaign it is made for (v2, note 10); its name as it was then, else its ID.
    expect(eventText(ev('campaign linked', { code: 'CMP-CAR-2612-001', title: 'CNY sofas' }), pg)).toBe('Ali linked the campaign "CNY sofas"')
    expect(eventText(ev('campaign unlinked', { code: 'CMP-CAR-2612-001' }), pg)).toBe('Ali took the campaign "CMP-CAR-2612-001" off')
    // …and the line of the billing it is for.
    expect(['bill linked', 'bill unlinked'].map(a => eventText(ev(a, { title: 'Monthly ads, Dealers' }), pg))).toEqual(['Ali linked it to the bill "Monthly ads, Dealers"', 'Ali took it off the bill "Monthly ads, Dealers"'])
    // …and the minutes linked to it (note 09).
    expect(['minutes linked', 'minutes unlinked', 'minutes done'].map(a => eventText(ev(a, { code: 'MIN-2612-005', title: 'Marketing weekly' }), pg))).toEqual([
      'Ali linked the minutes "Marketing weekly"', 'Ali took the minutes "Marketing weekly" off', 'Ali finished the minutes "Marketing weekly"'])
    expect(eventText({ ...ev('minutes approved', { code: 'MIN-2612-005' }), actor: 'Kelvin Tan (PIC)' }, pg)).toBe('Kelvin Tan (PIC) approved the minutes "MIN-2612-005"')
  })
})

// 2026-10-25 — ④-4c (the user's answer 23): a project opened from inside another keeps it — its page says which, its
// created record names it, and the one it was opened from says so on its trail.
describe('opened from another project', () => {
  const SRC = { id: 'p0', trackId: 'MKT-CAR-2610-003', title: 'Carres · Social Media · Oct 2026', kind: 'product', status: 'active', owner: 'Rachel' }
  it('reads where it was opened from — none when from nowhere, or the source read wrong', () => {
    expect(taskFromRow(row([stage(0, {})], { source: SRC }))!.project.source).toEqual(SRC)
    expect(taskFromRow(row([stage(0, {})]))!.project.source).toBeNull()
    expect(taskFromRow(row([stage(0, {})], { source: { trackId: 'X' } }))!.project.source).toBeNull()
    expect(taskFromRow(row([stage(0, {})], { source: { id: 'p0', kind: 'nonsense', status: 'nonsense' } }))!.project.source)
      .toEqual({ id: 'p0', trackId: '', title: '', kind: 'quick', status: 'active', owner: '' })
  })

  it('words its created record, and the record on the one it was opened from', () => {
    const page = taskFromRow(row([stage(0, {})]))!
    const ev = (action: string, data: Record<string, unknown> | null, actor = 'Mei') =>
      eventText({ id: 1, at: '', actor, action, stage: null, stageName: null, fromTo: null, reason: null, version: null, data }, page)
    expect(ev('created', { kind: 'quick', stages: 2, from: SRC.trackId })).toBe('Mei created quick task "Price update" · 2 stages · from MKT-CAR-2610-003')
    expect(ev('created', { kind: 'recurring', stages: 2, rule: { freq: 'daily', start: '2026-10-26', endMode: 'count', count: 2 }, from: 'TSK-CAR-2610-004' }))
      .toMatch(/^Mei created recurring task "Price update" · .+ · from TSK-CAR-2610-004$/)
    expect(ev('created', { kind: 'quick', stages: 2, from: '' })).toBe('Mei created quick task "Price update" · 2 stages')
    expect(ev('opened project', { id: 'p9', track: 'TSK-CAR-2610-007', title: 'Resize for Instagram' })).toBe('Mei opened TSK-CAR-2610-007 "Resize for Instagram" from this project')
    expect(ev('opened project', null, '')).toBe('Somebody opened a project from this project')
  })

  it('a project may be opened from anything but a series’ pattern — its runs are the work', () => {
    expect([opensFrom({ kind: 'quick', series: null }), opensFrom({ kind: 'recurring', series: 's1' }), opensFrom({ kind: 'deliverable', series: null }),
      opensFrom({ kind: 'product', series: null }), opensFrom({ kind: 'recurring', series: null })]).toEqual([true, true, true, true, false])
    expect(newFromHref('TSK-CAR-2610-001')).toBe('/marketing/new?from=TSK-CAR-2610-001')
  })
})

// 2026-10-25 — ②a-4: the PIC approving a task's minutes (the user's answers 52, 53) — read, and said on its trail.
describe('the PIC approving a task’s minutes', () => {
  const pm = { status: 'waiting_pic', pic: 'Kelvin Tan', whatsapp: '012-345 6789', pic2: '', whatsapp2: '', link: 'a'.repeat(32), link2: null,
    sentAt: '2026-10-26T01:00:00Z', reply: { decision: 'changes', name: 'Kelvin Tan', reason: 'Green', at: '2026-10-26T02:00:00Z', pic: 2 },
    override: { by: 'SIA', at: null, reason: 'Phone' }, ok: { 1: { name: 'Kelvin Tan', at: null } }, edited: 'Agenda' }
  it('reads where it stands — none for a task the PIC does not approve', () => {
    const p = taskFromRow(row([stage(0, {})], { picMinutes: pm }))!.project.picMinutes
    expect(p).toEqual({ ...pm, override: { ...pm.override, by: 'Sia' }, reply: { ...pm.reply, decision: 'changes', pic: 2 }, ok: { 1: { name: 'Kelvin Tan', at: null } } })
    expect(taskFromRow(row([stage(0, {})]))!.project.picMinutes).toBeNull()
    expect(taskFromRow(row([stage(0, {})], { picMinutes: { status: 'nonsense' } }))!.project.picMinutes)
      .toMatchObject({ status: 'active', pic: '', link: null, reply: null, override: null, edited: null })
  })

  it('words the minutes’ way to the PIC and back — a stage’s own approval on the link as before', () => {
    const page = taskFromRow(row([stage(0, {})]))!
    const ev = (action: string, more: Partial<Parameters<typeof eventText>[0]> = {}) =>
      eventText({ id: 1, at: '', actor: 'Mei', action, stage: null, stageName: null, fromTo: null, reason: null, version: null, data: null, ...more }, page)
    expect(ev('created', { data: { kind: 'quick', stages: 2, minutes: 'Kickoff', pic: 'Kelvin Tan' } }))
      .toBe('Mei created quick task "Price update" · 2 stages · Kickoff minutes for Kelvin Tan (PIC) to approve')
    expect(ev('link sent', { reason: 'Kelvin Tan' })).toBe('Mei sent the minutes to Kelvin Tan · tracking link')
    expect(ev('resent', { reason: 'Kelvin Tan and Hana Lee' })).toBe('Mei resent the minutes to Kelvin Tan and Hana Lee')
    expect(ev('pic approved', { actor: 'Kelvin Tan (PIC)', reason: 'Kickoff' })).toBe('Kelvin Tan (PIC) approved the Kickoff minutes on the link')
    expect(ev('pic approved', { actor: 'Kelvin Tan (PIC)', reason: 'Kickoff', data: { waiting: 'Hana Lee' } }))
      .toBe('Kelvin Tan (PIC) approved the Kickoff minutes on the link · waiting for Hana Lee')
    expect(ev('pic changes', { actor: 'Kelvin Tan (PIC)', reason: 'Green banner' })).toBe('Kelvin Tan (PIC) asked for changes to the minutes on the link: "Green banner"')
    expect(ev('pic approved', { actor: 'Kelvin Tan (PIC)', stage: 0, stageName: 'Design', version: 'v2' })).toBe('Kelvin Tan (PIC) approved Design v2 on the link')
    expect(ev('edited after approval', { reason: 'Agenda' })).toBe('Mei changed Agenda after approval · back to the PIC')
    expect(ev('started before approval', { actor: 'SIA', reason: 'Phone' })).toBe('SIA started before PIC approval: "Phone"')
    expect(ev('work started', { actor: 'Kelvin Tan (PIC)', data: { stages: 2 } })).toBe('The work started · its stages dated from today')
    expect(ev('work started', { actor: 'Kelvin Tan (PIC)', data: { runs: 3 } })).toBe('The work started · 3 runs made from today')
  })
})

// 2026-10-25 — ②a-5: a stage the PIC approves on the task's own link (the user's answer 52).
describe('a stage the PIC approves on the task’s link', () => {
  const pl = { pic: 'Kelvin Tan', whatsapp: '012-345 6789', pic2: '', whatsapp2: '', link: 'a'.repeat(32), link2: null }
  it('reads its links — none for a task nobody outside approves, or without a link', () => {
    expect(taskFromRow(row([stage(0, {})], { picLink: pl }))!.project.picLink).toEqual(pl)
    expect(taskFromRow(row([stage(0, {})]))!.project.picLink).toBeNull()
    expect(taskFromRow(row([stage(0, {})], { picLink: { ...pl, link: null } }))!.project.picLink).toBeNull()
  })

  it('the stage waiting for them now: the one on, in review at the PIC’s level — never a person’s, never one not handed in', () => {
    const at = (over: Record<string, unknown>, project: Record<string, unknown> = {}) =>
      picWaiting(taskFromRow(row([stage(0, { status: 'done' }), stage(1, { ver: 2, ...over }), stage(2, {})], project))!)
    expect(at({ status: 'review', appr: [{ kind: 'pic' }] })).toEqual({ name: 'Redesign', ver: 2 })
    expect(at({ status: 'review', appr: [{ kind: 'person', staff: RACHEL }, { kind: 'pic' }], apprIdx: 1 })).toEqual({ name: 'Redesign', ver: 2 })
    expect(at({ status: 'review', appr: [{ kind: 'person', staff: RACHEL }, { kind: 'pic' }] })).toBeNull()
    expect(at({ status: 'accepted', appr: [{ kind: 'pic' }] })).toBeNull()
    expect(at({ status: 'review', appr: [{ kind: 'pic' }] }, { status: 'paused' })).toBeNull()
  })

  it('what the WhatsApp to them says: the stage ready — else the task to follow', () => {
    expect(picMessage('Kelvin', 'Price update', 'https://x/t/a', { name: 'Redesign', ver: 2 }))
      .toBe('Hi Kelvin, Redesign (version 2) of Price update is ready for your approval: https://x/t/a')
    expect(picMessage(' ', 'Price update', 'https://x/t/a', null)).toBe('Hi there, you can follow Price update and approve its stages on this link: https://x/t/a')
  })

  it('the trail: how many stages the PIC approves', () => {
    const page = taskFromRow(row([stage(0, {})]))!
    const ev = (data: Record<string, unknown>) => eventText({ id: 1, at: '', actor: 'Mei', action: 'created', stage: null, stageName: null, fromTo: null,
      reason: null, version: null, data }, page)
    expect(ev({ kind: 'quick', stages: 3, picStages: { n: 2, pic: 'Kelvin Tan' } })).toBe('Mei created quick task "Price update" · 3 stages · 2 stages for Kelvin Tan (PIC) to approve')
    expect(ev({ kind: 'quick', stages: 1, picStages: { n: 1, pic: 'Kelvin Tan' }, from: 'TSK-CAR-2610-004' }))
      .toBe('Mei created quick task "Price update" · 1 stage · 1 stage for Kelvin Tan (PIC) to approve · from TSK-CAR-2610-004')
    expect(picStagesWords({ picStages: { n: 0 } })).toBe('')
    expect(picStagesWords({ picStages: 'Kelvin' })).toBe('')
    expect(picStagesWords(null)).toBe('')
  })
})
