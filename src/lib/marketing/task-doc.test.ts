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
    expect(d.stages[0].log).toEqual([expect.objectContaining({ icon: 'stamp', who: 'Rachel', when: '16 Dec, 4:00 pm', look: 'yes', full: 'Rachel approved v1' })])
    expect(d.stages[2].log.map(l => [l.icon, l.who, l.look])).toEqual([['mup', 'v1', undefined], ['stamp', 'Rachel', 'now']])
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
    expect(asks.map(l => [l.who, l.full, !!l.seat])).toEqual([['Rachel (left)', 'Rachel (left) approves', true]])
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
    expect(now?.log.filter(l => l.look === 'back').at(-1)).toMatchObject({ icon: 'back', who: 'Rachel', why: 'Open on the wide living-room shot, then the before clip.' })
    expect(d.back).toBeNull()
    const back = taskDoc(read('TSK-CAR-2612-014', 'Rachel', r => { (stage(r, 2).spec as Raw).back = 0 }), as('Rachel'), SAMPLE_NOW)
    expect(back.back).toBe('Script')
  })

  it('lets a manager pass a stage on, its owner or a manager move its day — never while it waits for a yes', () => {
    const may = (d: ReturnType<typeof doc>) => d.stages.map(s => [s.may.pass, s.may.move])
    expect(may(doc('TSK-CAR-2612-014'))).toEqual([[false, false], [false, false], [false, false], [true, true], [true, true]])
    // Made by somebody else, and not a manager: only to read.
    expect(may(doc('TSK-CAR-2612-014', 'Mei'))).toEqual([[false, false], [false, false], [false, false], [false, false], [false, false]])
    const owner = taskDoc(read('TSK-HC-2612-021', 'Hafiz', r => { (r.project as Raw).owner = sampleStaff('Hafiz') }), as('Hafiz'), SAMPLE_NOW)
    expect(may(owner)).toEqual([[false, true], [false, true], [false, true]])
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

  it('says what the PIC wants changed in the minutes, before any stage is on', () => {
    const reply = { decision: 'changes', name: 'Kelvin Tan', reason: 'Use the green banner', at: '2026-12-24T02:00:00Z', pic: 1 }
    const d = taskDoc(read('TSK-HC-2612-021', 'Rachel', r => { Object.assign(r.project as Raw, { status: 'changes', picMinutes: { status: 'changes', pic: 'Kelvin', reply } }) }), as('Rachel'), SAMPLE_NOW)
    expect([d.at, d.act, d.stand.says]).toEqual([-1, '', 'Changes'])
    expect(d.asked).toMatchObject({ who: 'Kelvin Tan (PIC)', when: '24 Dec, 10:00 am', why: 'Use the green banner', look: 'back' })
    expect(doc('TSK-HC-2612-021').asked).toBeNull()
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
