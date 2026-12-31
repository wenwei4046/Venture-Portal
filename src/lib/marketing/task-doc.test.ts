import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, sampleStaff, sampleTask } from '@/test/mkt-sample'
import { taskFromRow, type MktTaskPage } from './task'
import { askedOf, partDoc, taskDoc, type DocViewer } from './task-doc'

const read = (code: string, me = 'Rachel', edit: (row: Record<string, unknown>) => void = () => undefined): MktTaskPage => {
  const row = sampleTask(code, me)
  edit(row)
  const page = taskFromRow(row)
  if (!page) throw new Error(`no ${code}`)
  return page
}
const as = (name: string, manage = name === 'Rachel'): DocViewer => ({ me: sampleStaff(name), edit: true, approve: true, manage })
const doc = (code: string, who = 'Rachel', manage?: boolean) => taskDoc(read(code, who), as(who, manage), SAMPLE_NOW)
const part = (code: string, who: string) => {
  const page = read(code, who)
  const t = page.subtasks.find(x => x.code === code)
  if (!t) throw new Error(`no ${code}`)
  return partDoc(page, t, as(who), SAMPLE_NOW)
}
type Raw = Record<string, unknown>
const stage = (row: Raw, i: number) => (row.stages as Raw[])[i]

describe('a task on its page', () => {
  it('stands as the handoff draws it: who, when, what each stage asks for or was given', () => {
    const d = doc('TSK-CAR-2612-014')
    expect([d.code, d.name, d.due, d.stand.says, d.at, d.act, d.sent]).toEqual(['TSK-CAR-2612-014', 'CNY sofa subscription reels', '2026-12-29', 'Approval', 2, 'ok', true])
    expect(d.stages.map(s => [s.name, s.at, s.who, s.when, s.shows])).toEqual([
      ['Script', 'done', 'Mei', '16 Dec, 4:00 pm', 'gave'], ['Shoot', 'done', 'Ali', '17 Dec, 3:00 pm', 'gave'], ['Edit', 'now', 'Ali', '24 Dec', 'gave'],
      ['Caption', 'next', 'Jason', '28 Dec', 'asks'], ['Post', 'next', 'Jason', '29 Dec', 'asks'],
    ])
    expect(askedOf(d.stages[0].form).map(f => [f.label, f.type])).toEqual([['Hook', 'Text'], ['Shot list', 'Table'], ['Script doc', 'File']])
    // A yes given is a record, in green; the one it waits for now comes after what was sent.
    expect(d.stages[0].log).toEqual([expect.objectContaining({ icon: 'stamp', says: 'Rachel approved v1', when: '16 Dec, 4:00 pm', look: 'yes' })])
    expect(d.stages[2].log.map(l => [l.icon, l.says, l.look])).toEqual([['mup', 'Ali sent v1', undefined], ['stamp', 'Rachel to approve', 'now']])
    expect(d.go).toEqual({ says: 'Approve', stamp: true, pick: null })
  })

  it('gives each person the button that is theirs', () => {
    // Assigned: accept, or begin at once.
    expect(doc('TSK-2990-2612-008')).toMatchObject({ act: 'accept', go: { says: 'Start' }, splits: false, stand: { says: 'Assigned' } })
    expect(doc('TSK-2990-2612-008').stages.find(s => s.at === 'now')?.shows).toBe('asks')
    // On the way: its fields are open to its person alone; the next one's name stands on the button.
    const mine = doc('TSK-HC-2612-021')
    expect([mine.act, mine.go.says, mine.go.stamp, mine.splits]).toEqual(['do', 'Pass to Hafiz', false, true])
    expect(mine.stages.map(s => s.shows)).toEqual(['fill', 'asks', 'asks'])
    const his = doc('TSK-HC-2612-021', 'Hafiz')
    expect([his.act, his.stages[0].shows]).toEqual(['', 'asks'])
    // Sent: whoever is asked says yes; everybody else reads.
    expect([doc('TSK-CAR-2612-014', 'Ali').act, doc('TSK-CAR-2612-014', 'Mei').act]).toEqual(['wait', 'wait'])
    // Without Marketing · Edit nothing is theirs.
    expect(taskDoc(read('TSK-HC-2612-021'), { ...as('Rachel'), edit: false }, SAMPLE_NOW).act).toBe('')
  })

  it('says Pending until it is begun, and Send, Finish or Next on the button', () => {
    const at = (code: string, who: string, edit: (row: Raw) => void) => taskDoc(read(code, who, edit), as(who), SAMPLE_NOW)
    expect(at('TSK-HC-2612-021', 'Rachel', r => { stage(r, 0).startedAt = null })).toMatchObject({ act: 'start', go: { says: 'Start' }, stand: { says: 'Pending' } })
    const send = at('TSK-HC-2612-021', 'Rachel', r => { stage(r, 0).levels = [{ ids: [sampleStaff('Mei'), sampleStaff('Siti')], rule: 'any' }] })
    expect([send.go.says, send.go.stamp]).toEqual(['Send to Mei or Siti', true])
    expect(at('TSK-HC-2612-021', 'Rachel', r => { stage(r, 1).owner = sampleStaff('Rachel') }).go.says).toBe('Next')
    expect(at('TSK-HC-2612-021', 'Rachel', r => { r.stages = [stage(r, 0)] }).go.says).toBe('Finish')
    // The next stage's person is this one's to choose.
    const cands = [sampleStaff('Ali'), sampleStaff('Mei')]
    expect(at('TSK-HC-2612-021', 'Rachel', r => { Object.assign(stage(r, 1), { owner: null, mode: 'prev', cands }) }).go).toEqual({ says: 'Pass to…', stamp: false, pick: cands })
    // …from those still here; none of them is: a manager chooses, and handing in waits for nobody (2026-12-27).
    const left = (ids: string[]) => at('TSK-HC-2612-021', 'Rachel', r => { Object.assign(stage(r, 1), { owner: null, mode: 'prev', cands }); r.team = (r.team as Raw[]).filter(p => !ids.includes(String(p.id))) }).go
    expect([left([cands[0]]), left(cands)]).toEqual([{ says: 'Pass to…', stamp: false, pick: [cands[1]] }, { says: 'Pass to a manager', stamp: false, pick: null }])
  })

  it('names who still has to say yes, a level after another', () => {
    const page = read('TSK-HC-2612-021', 'Rachel', r => {
      const s = stage(r, 0)
      Object.assign(s, { status: 'review', ver: 2, apprIdx: 1, levels: [{ ids: [sampleStaff('Ali')], rule: 'any' }, { ids: [sampleStaff('Mei'), sampleStaff('Siti')], rule: 'any' }, { ids: ['pic'], rule: 'any' }] })
      ;(r.project as Raw).pic = 'Kelvin'
    })
    const log = taskDoc(page, as('Rachel'), SAMPLE_NOW).stages[0].log.filter(l => l.icon === 'stamp')
    expect(log.map(l => [l.who, l.look, l.pic ?? l.seat?.level])).toEqual([['Mei', 'now', 1], ['or Siti', 'now', 1], ['Kelvin (PIC)', undefined, true]])
    expect(log.map(l => l.says)).toEqual(['Mei to approve', 'or Siti', 'Kelvin (PIC) to approve'])
  })

  it('somebody who has left: what is still theirs says so, what they did is theirs by name (2026-12-27)', () => {
    const leaves = (code: string, who: string, edit: (r: Raw) => void = () => undefined) => read(code, 'Rachel', r => {
      const team = r.team as Raw[]
      Object.assign(r, { team: team.filter(p => p.id !== sampleStaff(who)), gone: team.filter(p => p.id === sampleStaff(who)).map(p => ({ ...p, left: '2026-12-18' })) })
      edit(r)
    })
    const page = leaves('TSK-CAR-2612-014', 'Ali')
    const d = taskDoc(page, as('Rachel'), SAMPLE_NOW)
    expect(d.stages.map(s => s.who)).toEqual(['Mei', 'Ali', 'Ali (left)', 'Jason', 'Jason'])
    // Passed on by a manager; and the button that hands a stage to them says whom it meets.
    const next = taskDoc(leaves('TSK-CAR-2612-014', 'Jason', r => { Object.assign(stage(r, 2), { status: 'accepted', levels: [], appr: [] }) }), as('Ali', false), SAMPLE_NOW)
    expect([next.go.says, next.stages[3].who]).toEqual(['Pass to Jason (left)', 'Jason (left)'])
    // Whoever still has to say yes; and a sub-task.
    const asks = taskDoc(leaves('TSK-CAR-2612-014', 'Rachel'), as('Mei', true), SAMPLE_NOW).stages[2].log.filter(l => l.icon === 'stamp')
    expect(asks.map(l => [l.who, l.says, !!l.seat])).toEqual([['Rachel (left)', 'Rachel (left) to approve', true]])
    const small = leaves('TSK-HC-2612-021-S2', 'Hafiz')
    const t = small.subtasks.find(x => x.code === 'TSK-HC-2612-021-S2')
    if (!t) throw new Error('no sub-task')
    expect(partDoc(small, t, as('Rachel'), SAMPLE_NOW).stages.map(s => [s.who, s.may.pass])).toEqual([[t.assignee === sampleStaff('Hafiz') ? 'Hafiz (left)' : expect.any(String), true], ['Rachel', false]])
  })

  it('keeps what was sent back with its reason, and where it goes back to', () => {
    const d = doc('TSK-DC-2612-004', 'Ali')
    expect([d.stand.says, d.act]).toEqual(['2 days late', 'do'])
    const now = d.stages.find(s => s.at === 'now')
    expect(now).toMatchObject({ when: '2 days late', late: true, shows: 'fill' })
    expect(now?.log.filter(l => l.look === 'back').at(-1)).toMatchObject({ icon: 'back', says: 'Rachel asked for changes', why: 'Open on the wide living-room shot, then the before clip.' })
    expect(d.back).toBeNull()
    const back = taskDoc(read('TSK-CAR-2612-014', 'Rachel', r => { (stage(r, 2).spec as Raw).back = 0 }), as('Rachel'), SAMPLE_NOW)
    expect(back.back).toBe('Script')
  })

  it('lets whoever has a stage, or a manager, pass it on, its task’s owner or a manager move its day — never while it waits for a yes', () => {
    const may = (d: ReturnType<typeof doc>) => d.stages.map(s => [s.may.pass, s.may.move])
    expect(may(doc('TSK-CAR-2612-014'))).toEqual([[false, false], [false, false], [false, false], [true, true], [true, true]])
    // Made by somebody else, and not a manager: only to read.
    expect(may(doc('TSK-CAR-2612-014', 'Mei'))).toEqual([[false, false], [false, false], [false, false], [false, false], [false, false]])
    const owner = taskDoc(read('TSK-HC-2612-021', 'Hafiz', r => { (r.project as Raw).owner = sampleStaff('Hafiz') }), as('Hafiz'), SAMPLE_NOW)
    expect(owner.stages.map(s => s.may.pass)).toEqual(owner.stages.map(s => s.staff === sampleStaff('Hafiz')))
    expect(owner.stages.map(s => s.may.move)).toEqual([true, true, true])
    expect(owner.stages.some(s => s.may.pass) && owner.stages.some(s => !s.may.pass)).toBe(true)
  })

  it('is on no stage before its stages run, nor when it is done', () => {
    const planning = taskDoc(read('TSK-HC-2612-021', 'Rachel', r => { (r.project as Raw).status = 'planning' }), as('Rachel'), SAMPLE_NOW)
    expect([planning.at, planning.act, planning.stages.map(s => s.at)]).toEqual([-1, '', ['next', 'next', 'next']])
    const done = taskDoc(read('TSK-HC-2612-021', 'Rachel', r => { (r.project as Raw).status = 'done'; for (const s of r.stages as Raw[]) s.status = 'done' }), as('Rachel'), SAMPLE_NOW)
    expect([done.at, done.act, done.stages.map(s => s.at)]).toEqual([3, '', ['done', 'done', 'done']])
    // A run before its day is nobody's yet; a pattern never is: its runs are the work.
    const early = taskDoc(read('RCR-CONTS-2612-002-R04', 'Hafiz', r => { (r.project as Raw).startsOn = '2026-12-28' }), as('Hafiz'), SAMPLE_NOW)
    expect([early.act, early.stages.some(s => s.shows === 'fill'), early.opens, early.stand.says]).toEqual(['', false, '2026-12-28', 'Scheduled'])
    expect(doc('RCR-CONTS-2612-002-R04').opens).toBe('')
    const pattern = taskDoc(read('RCR-CONTS-2612-002-R04', 'Hafiz', r => { Object.assign(r.project as Raw, { series: null, recur: { status: 'active' } }) }), as('Rachel'), SAMPLE_NOW)
    expect([pattern.at, pattern.act, pattern.stand.says, pattern.stages.some(s => s.may.pass || s.may.move)]).toEqual([-1, '', 'Repeats', false])
  })

  // Loo, 28 Dec 2026 (B5): "Task 历史只有 icon，看不出是 accept、交件还是 approve。要写字，例如 approved v2."
  it('its history is in words: who did what, on a stage and on a sub-task', () => {
    let n = 900
    const line = (action: string, more: Raw = {}): Raw => ({ id: ++n, at: '2026-12-24T01:00:00Z', actor: 'Ali', action, stage: 2, stageName: 'Edit', fromTo: null, reason: null, version: null, data: null, ...more })
    const says = (events: Raw[]) => taskDoc(read('TSK-CAR-2612-014', 'Rachel', r => { r.events = events }), as('Rachel'), SAMPLE_NOW).stages[2].log.filter(l => !l.seat).map(l => l.says)
    expect(says([
      line('accepted'), line('filled in'), line('submitted', { version: 'v1', fromTo: 'Rachel' }), line('changes', { actor: 'Rachel', version: 'v1', reason: 'Louder' }), line('nudged', { actor: 'Rachel', fromTo: 'Ali' }),
      line('reassigned', { actor: 'Rachel', fromTo: 'Ali → Mei' }), line('moved', { actor: 'Rachel', fromTo: '28 Dec → 30 Dec' }), line('approved', { actor: 'Rachel for Mei', version: 'v2' }), line('pic approved', { actor: 'Kelvin (PIC)', version: 'v2' }),
    ])).toEqual(['Ali accepted', 'Ali filled it in', 'Ali sent v1 to Rachel', 'Rachel asked for changes', 'Rachel nudged Ali', 'Rachel passed it on, Ali → Mei', 'Rachel moved it, 28 Dec → 30 Dec', 'Rachel for Mei approved v2', 'Kelvin (PIC) approved v2'])
    const page = read('TSK-HC-2612-021', 'Rachel')
    const t = { ...page.subtasks[0], status: 'approved' as const, v: 2 }
    const of = (action: string, more: Raw = {}) => ({ ...line(action, more), data: { subtask: t.id } })
    const sub = partDoc({ ...page, events: [of('subtask accepted'), of('delivered', { version: 'v2', fromTo: 'Rachel' }), of('delivery returned', { actor: 'Rachel' }), of('delivery approved', { actor: 'Rachel', version: 'v2' })] as never }, t, as('Rachel'), SAMPLE_NOW)
    expect(sub.stages.map(s => s.log.map(l => l.says))).toEqual([['Ali accepted', 'Rachel asked for changes'], ['Rachel approved v2']])
  })

  // Loo, 28 Dec 2026 (B6): "改日期再 Undo，历史留下三行." He moved it, moved it back, and pressed Undo.
  it('a day moved and moved back by the same hand is no change, and leaves no line', () => {
    let n = 900
    const move = (fromTo: string, actor = 'Rachel', action = 'moved'): Raw => ({ id: ++n, at: '2026-12-24T01:00:00Z', actor, action, stage: 2, stageName: 'Edit', fromTo, reason: null, version: null, data: null })
    const says = (...events: Raw[]) => taskDoc(read('TSK-CAR-2612-014', 'Rachel', r => { r.events = events }), as('Rachel'), SAMPLE_NOW).stages[2].log.filter(l => !l.seat).map(l => l.says)
    expect(says(move('28 Dec → 30 Dec'), move('30 Dec → 28 Dec', 'Rachel', 'moved back'))).toEqual([])
    expect(says(move('30 Dec → 31 Dec'), move('31 Dec → 30 Dec'), move('30 Dec → 31 Dec', 'Rachel', 'moved back'))).toEqual(['Rachel moved it, 30 Dec → 31 Dec'])
    // Undone one after the other; and what else was done in between stays.
    const taken = { ...move('', 'Ali', 'accepted'), fromTo: null }
    expect(says(move('28 Dec → 29 Dec'), move('29 Dec → 30 Dec'), taken, move('30 Dec → 29 Dec', 'Rachel', 'moved back'), move('29 Dec → 28 Dec', 'Rachel', 'moved back'))).toEqual(['Ali accepted'])
    // Somebody else's hand, or another day: a change.
    expect(says(move('28 Dec → 30 Dec'), move('30 Dec → 28 Dec', 'Ali'))).toEqual(['Rachel moved it, 28 Dec → 30 Dec', 'Ali moved it, 30 Dec → 28 Dec'])
    expect(says(move('28 Dec → 30 Dec'), move('30 Dec → 29 Dec'))).toHaveLength(2)
  })

  it('says what the PIC wants changed in the minutes, before any stage is on', () => {
    const reply = { decision: 'changes', name: 'Kelvin Tan', reason: 'Use the green banner', at: '2026-12-24T02:00:00Z', pic: 1 }
    const d = taskDoc(read('TSK-HC-2612-021', 'Rachel', r => { Object.assign(r.project as Raw, { status: 'changes', picMinutes: { status: 'changes', pic: 'Kelvin', reply } }) }), as('Rachel'), SAMPLE_NOW)
    expect([d.at, d.act, d.stand.says]).toEqual([-1, '', 'Changes'])
    expect(d.asked).toMatchObject({ says: 'Kelvin Tan (PIC) asked for changes', when: '24 Dec, 10:00 am', why: 'Use the green banner', look: 'back' })
    expect(doc('TSK-HC-2612-021').asked).toBeNull()
  })
})

// 2026-12-27 — "Task 没有按钮时写原因", and whose hands it is in: a manager may work for them.
describe('no button: what it waits for', () => {
  const [REELS, BACKDROP, TAGS] = ['TSK-CAR-2612-014', 'TSK-HC-2612-021', 'TSK-2990-2612-008']
  const at = (code: string, who: string, edit: (row: Raw) => void = () => undefined, more: Partial<DocViewer> = {}) => taskDoc(read(code, who, edit), { ...as(who), ...more }, SAMPLE_NOW)
  const on = (d: ReturnType<typeof taskDoc>) => d.stages.find(s => s.at === 'now')?.why
  const noLogin = (name: string) => (row: Raw) => { row.team = (row.team as Raw[]).map(p => (p.id === sampleStaff(name) ? { ...p, user: null } : p)) }

  it('says nothing to whoever has a step, and to everybody else what it waits for', () => {
    expect([on(at(TAGS, 'Rachel')), on(at(BACKDROP, 'Rachel')), on(at(REELS, 'Rachel'))]).toEqual(['', '', ''])
    expect([on(at(TAGS, 'Ali')), on(at(BACKDROP, 'Hafiz')), on(at(REELS, 'Mei'))]).toEqual(['Waiting for Rachel to accept', 'With Rachel', 'With Rachel to approve'])
    expect(on(at(BACKDROP, 'Hafiz', r => { stage(r, 0).startedAt = null }))).toBe('Waiting for Rachel to start')
    expect(on(at(TAGS, 'Ali', noLogin('Rachel')))).toBe('Rachel has no login')
  })
  it('a yes of one of them, of all of them, of the PIC', () => {
    const asks = (levels: Raw[], more: Raw = {}) => on(at(REELS, 'Ali', r => { Object.assign(stage(r, 2), { levels, apprIdx: 0, ...more }); (r.project as Raw).pic = 'Kelvin Tan' }))
    const [M, S] = [sampleStaff('Mei'), sampleStaff('Siti')]
    expect([asks([{ ids: [M, S], rule: 'any' }]), asks([{ ids: [M, S], rule: 'all' }]), asks([{ ids: ['pic'], rule: 'any' }])]).toEqual(['With Mei or Siti to approve', 'With Mei and Siti to approve', 'With Kelvin (PIC) to approve'])
  })
  it('stands still: paused, before its day, not planned, its minutes with the PIC', () => {
    expect([on(at(TAGS, 'Rachel', r => { (r.project as Raw).status = 'paused' })), on(at(TAGS, 'Rachel', r => { (r.project as Raw).startsOn = '2027-01-05' }))]).toEqual(['Paused', ''])
    const first = (edit: (p: Raw) => void) => at(BACKDROP, 'Rachel', r => edit(r.project as Raw)).stages[0].why
    expect(first(p => { Object.assign(p, { kind: 'deliverable', status: 'planning' }) })).toBe('Not planned yet')
    expect([first(p => { p.picMinutes = { status: 'waiting_pic', pic: 'Kelvin Tan' } }), first(p => { p.picMinutes = { status: 'minutes', pic: 'Kelvin Tan' } })]).toEqual(['With Kelvin (PIC) to approve', 'Starts after the minutes'])
  })
  it('one’s own stage to come says after which; nobody else’s says anything', () => {
    expect(at(REELS, 'Jason').stages.map(s => s.why)).toEqual(['', '', 'With Rachel to approve', 'Starts after Edit', 'Starts after Caption'])
    expect(at(REELS, 'Mei').stages.map(s => s.why)).toEqual(['', '', 'With Rachel to approve', '', ''])
  })
  it('without Marketing · Edit it is one’s own to read; seen as its person, it says as whom', () => {
    expect(on(at(BACKDROP, 'Rachel', undefined, { edit: false, approve: false, manage: false }))).toBe('View only')
    const seen = { me: null, edit: false, approve: false, manage: false, as: { name: 'Rachel', staff: sampleStaff('Rachel') } }
    expect([on(at(BACKDROP, 'Rachel', undefined, seen)), on(at(BACKDROP, 'Rachel', undefined, { ...seen, as: { name: 'Mei', staff: sampleStaff('Mei') } }))]).toEqual(['Viewing as Rachel', 'With Rachel'])
  })
  it('knows whose hands it is in: who does it, or whose yes it waits for — never the PIC, nobody once it stands still', () => {
    const [R, M] = [sampleStaff('Rachel'), sampleStaff('Mei')]
    expect([at(BACKDROP, 'Hafiz').has, at(REELS, 'Mei').has]).toEqual([[R], [R]])
    expect(at(REELS, 'Ali', r => { Object.assign(stage(r, 2), { levels: [{ ids: [M, 'pic'], rule: 'any' }], apprIdx: 0 }) }).has).toEqual([M])
    expect(at(BACKDROP, 'Hafiz', r => { (r.project as Raw).status = 'paused' }).has).toEqual([])
  })
  it('a manager who works for her has her steps, and nobody who only looks has', () => {
    const forHer = (code: string) => taskDoc(read(code, 'Rachel'), { me: sampleStaff('Hafiz'), edit: true, approve: true, manage: true }, SAMPLE_NOW)
    expect([forHer(BACKDROP).act, on(forHer(BACKDROP)), forHer(BACKDROP).has]).toEqual(['', 'With Rachel', [sampleStaff('Rachel')]])
    const his = taskDoc(read(BACKDROP, 'Hafiz'), { me: sampleStaff('Rachel'), edit: true, approve: true, manage: true }, SAMPLE_NOW)
    expect([his.act, his.stages[0].shows]).toEqual(['do', 'fill'])
  })
  it('a sub-task: with whoever has it, then with whoever gave it', () => {
    const [mine, his] = [part('TSK-HC-2612-021-S1', 'Rachel'), part('TSK-HC-2612-021-S2', 'Rachel')]
    expect([mine.act, mine.stages.map(s => s.why)]).toEqual(['ok', ['', '']])
    expect([part('TSK-HC-2612-021-S1', 'Mei').stages[1].why, part('TSK-HC-2612-021-S1', 'Mei').has]).toEqual(['With Rachel to approve', [sampleStaff('Rachel')]])
    expect([his.stages[0].why, his.stages[1].why, his.has.length]).toEqual([expect.stringMatching(/^(With|Waiting for) /), 'Starts after Delivery', 1])
  })
})

describe('a sub-task on its page', () => {
  it('is a small task of its own: Delivery, then Review by whoever gave it', () => {
    const sent = part('TSK-HC-2612-021-S1', 'Rachel')
    expect([sent.code, sent.name, sent.over, sent.at, sent.act, sent.go.says, sent.stand.says]).toEqual([
      'TSK-HC-2612-021-S1', 'Measure the 6 m booth wall', { name: 'Mid Valley fair booth backdrop', href: '/marketing/projects/TSK-HC-2612-021' }, 1, 'ok', 'Approve', 'Approval',
    ])
    expect(sent.stages.map(s => [s.name, s.at, s.who, s.shows])).toEqual([['Delivery', 'done', 'Aina', 'gave'], ['Review', 'now', 'Rachel', 'asks']])
    expect(part('TSK-HC-2612-021-S1', 'Aina').act).toBe('wait')
  })

  it('is its person’s to fill in and send back to whoever gave it', () => {
    const his = part('TSK-HC-2612-021-S2', 'Ali')
    expect([his.act, his.go.says, his.go.stamp, his.stages[0].shows]).toEqual(['do', 'Pass to Rachel', false, 'fill'])
    // Whoever gave it may pass it on or move its day; its person may not.
    expect(his.stages[0].may).toEqual({ pass: false, move: false })
    expect(part('TSK-HC-2612-021-S2', 'Rachel').stages[0].may).toEqual({ pass: true, move: true })
    expect(part('TSK-HC-2612-021-S2', 'Mei').act).toBe('')
  })

  it('shows on its task’s stage as a line', () => {
    expect(doc('TSK-HC-2612-021').stages[0].subs.map(u => [u.name, u.who, u.when, u.stand.lane, u.href])).toEqual([
      ['Measure the 6 m booth wall', 'Aina', '24 Dec', 'ok', '/marketing/projects/TSK-HC-2612-021-S1'],
      ['Pick 5 photos from the last fair', 'Ali', '28 Dec', 'way', '/marketing/projects/TSK-HC-2612-021-S2'],
    ])
  })
})
