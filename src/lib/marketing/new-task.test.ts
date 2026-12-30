import { describe, expect, it } from 'vitest'
import { sampleStaff } from '@/test/mkt-sample'
import { sampleFlowId, sampleNewTask } from '@/test/mkt-sample-newtask'
import { addAsk, addStage, asksOf, setDays, setName, setWho, setYes, whoOf } from './flow-doc'
import {
  asksPic, blankForm, countedAgain, daysMoved, draftOf, dueWords, formOfDraft, heldCo, notFor, picOf, readAll, readTask, sameForm, sheetFromRow, taskInput, typedIn, waitsFor, waOk, withDoc, withLinks, type NewTaskSheet, type TaskForm,
} from './new-task'

// 2026-12-27 — New Task as one window (Marketing View v2, note 08): what it reads, the days it makes, what Create waits for, the
// task as it is made, and what is kept of it as a draft. Its now is Thursday 24 December 2026.

const [MEI, SITI, RACHEL, ALI] = ['Mei', 'Siti', 'Rachel', 'Ali'].map(n => sampleStaff(n) as string)
const sheet = (more: Record<string, unknown> = {}) => sheetFromRow(sampleNewTask(more)) as NewTaskSheet
const S = sheet()
const [CAR, HC] = ['CAR', 'HC'].map(code => S.subs.find(s => s.code === code)!.id)
const REELS = sampleFlowId('Reels video')
const form = (more: Partial<TaskForm> = {}): TaskForm => ({ ...blankForm(), ...more })
/** Two stages written here: Mei's of a day, Siti's of two that Rachel approves. */
const written = () => setYes(setDays(setWho(setName(addStage(setWho(setName(blankForm().own, 0, 'Copy'), 0, MEI), 1), 1, 'Design'), 1, SITI), 1, 2), 1, 0, RACHEL)

describe('what it reads', () => {
  it('the companies, the team, the workflows by name; somebody who left the team is nobody’s pick', () => {
    expect([S.today, S.subs.length, S.people.length]).toEqual(['2026-12-24', 7, 8])
    expect(S.flows.map(f => f.name)).toEqual(['Banner', 'Design photo', 'Fair booth', 'Landing page', 'Media buying', 'Product photos', 'Reels video', 'Social media poster', 'Weekly post'])
    const row = sampleNewTask()
    const left = sheet({ team: (row.team as { id: string }[]).filter(p => p.id !== ALI) })
    expect(left.flows.find(f => f.id === REELS)!.doc.stages.map(whoOf)).toEqual([MEI, null, null, sampleStaff('Jason'), sampleStaff('Jason')])
  })
  it('one it cannot read is none; a product project’s draft of the older page is not its to open', () => {
    expect([sheetFromRow(null), sheetFromRow({ today: 'soon' })]).toEqual([null, null])
    expect(sheet({ drafts: [{ id: 'd1', title: ' Raya ', sub: CAR, mode: 'task', updatedAt: 'x' }, { id: 'd2', mode: 'product' }] }).drafts).toEqual([{ id: 'd1', title: 'Raya', sub: CAR, at: 'x' }])
    expect(sheet({ workflows: [{ id: 'w', version: 1, category: 'Empty', name: 'Standard', stages: [], canvas: {} }] }).flows).toEqual([])
  })
})

describe('opened with', () => {
  it('a company by its code, the day it is due, what it is opened from — over what was typed before', () => {
    const from = { id: 'p1', track: 'TSK-CAR-2612-009', title: 'Raya visual', sub: CAR }
    expect(withLinks(form({ sub: HC, name: 'Kept' }), { sub: 'car', day: '2026-12-31' }, S)).toMatchObject({ sub: CAR, due: '2026-12-31', name: 'Kept' })
    // Its company is that of the task it is opened from.
    expect(withLinks(form(), { from: from.track }, sheet({ from }))).toMatchObject({ sub: CAR, from: { id: 'p1', track: from.track, title: 'Raya visual' } })
    expect(withLinks(form(), { sub: 'HC', from: from.track }, sheet({ from })).sub).toBe(HC)
    expect(withLinks(form({ sub: HC }), { sub: 'NOPE', day: '2026-12-01', flow: 'gone' }, S)).toMatchObject({ sub: HC, due: '', flow: '' })
  })
  it('a campaign, minutes, a line of the billing are handed on, by their names; a campaign’s day is only a first word', () => {
    const at = sheet({ about: [{ kind: 'campaign', name: 'Raya sale', sub: HC }, { kind: 'minutes', name: 'Weekly catch-up', sub: CAR }] })
    const f = { ...withLinks(form(), { campaign: 'c1', minutes: 'm1', day: '2027-01-15' }, at) }
    f.to = { ...f.to, sold: { id: 'l1', name: '' } }
    expect([f.to, f.due, f.sub]).toEqual([{ campaign: { id: 'c1', name: 'Raya sale', sub: HC, day: '2027-01-15' }, minutes: { id: 'm1', name: 'Weekly catch-up' }, sold: { id: 'l1', name: '' } }, '', HC])
    // Minutes linked to one company's tasks alone are that company's.
    expect(withLinks(form(), { minutes: 'm1' }, at).sub).toBe(CAR)
    // The working day before it begins, unless the work takes longer.
    expect(readTask(f, at).due).toBe('2027-01-15')
    expect(readTask(withLinks(form({ flow: REELS }), { campaign: 'c1', day: '2026-12-28' }, at), at).due).toBe('2027-01-05')
    expect(readTask({ ...f, due: '2027-02-01' }, at).due).toBe('2027-02-01')
    // Taken off, it is for none, and its day is no word any more.
    expect([notFor(f, 'campaign').to, readTask(notFor(f, 'campaign'), at).due]).toEqual([{ minutes: f.to.minutes, sold: f.to.sold }, '2026-12-25'])
    // One that is not there any more: nothing to be made for.
    expect(withLinks(form(), { campaign: 'gone', minutes: 'gone', sub: 'CAR' }, S)).toMatchObject({ to: {}, sub: CAR })
  })
  // 2026-12-27 — the user's own test, points 6 and 14: a task of a campaign, or of a product sold, is that company's.
  it('what a campaign or a product sold is made for says whose it is, whatever was asked or typed; minutes do not', () => {
    const at = sheet({ about: [{ kind: 'campaign', name: 'Raya sale', sub: HC }, { kind: 'minutes', name: 'Weekly catch-up', sub: CAR }] })
    const camp = withLinks(form({ sub: CAR, name: 'Kept' }), { campaign: 'c1', sub: 'CAR' }, at)
    expect([heldCo(camp), camp.sub, camp.name]).toEqual([HC, HC, 'Kept'])
    const sold = withLinks(form(), { sold: 'l1', sub: 'car' }, sheet({ pack: { name: 'Launch pack', every: '', jobs: [REELS] } }))
    expect([heldCo(sold), sold.sub, sold.to.sold]).toEqual([CAR, CAR, { id: 'l1', name: '', sub: CAR }])
    expect(heldCo(withLinks(form(), { minutes: 'm1' }, at))).toBe('')
    // Read again a moment later, with what it was opened with taken in already: it is held as before.
    expect([withLinks(camp, {}, at).sub, withLinks({ ...sold, sub: HC }, {}, S).sub]).toEqual([HC, CAR])
    // Taken off the campaign it is anybody's again; a company that is not there any more holds nobody.
    expect(heldCo(notFor(camp, 'campaign'))).toBe('')
    expect(heldCo(withLinks(form(), { campaign: 'c1' }, sheet({ about: [{ kind: 'campaign', name: 'Raya sale', sub: 'gone' }] })))).toBe('')
    // Opened for another company with this still in the window: it is made for that campaign no more, and still of those minutes.
    const both = withLinks(form({ name: 'Kept' }), { campaign: 'c1', minutes: 'm1' }, at)
    expect(withLinks(both, { sub: 'CAR' }, at)).toMatchObject({ name: 'Kept', sub: CAR, to: { minutes: { id: 'm1', name: 'Weekly catch-up' } } })
    expect(withLinks(both, { sub: 'CAR' }, at).to.campaign).toBeUndefined()
    expect(withLinks(both, { sub: 'HC' }, at).to.campaign?.id).toBe('c1')
  })
})

// 2026-12-27, the review of #1383: a line with nothing left to start took over whatever stood half typed in the window.
it('a product sold of which nothing is left to start: what was typed stays what it was', () => {
  const was = form({ name: 'Half typed', sub: HC, own: written() })
  expect(withLinks(was, { sold: 'l1', sub: 'CAR' }, S)).toBe(was)
})

describe('the day it is due', () => {
  it('until somebody picks one, the earliest it can be done by; the stages are counted back from it', () => {
    const t = readTask(form({ own: written() }), S)
    expect([t.due, t.days]).toEqual(['2026-12-29', ['2026-12-25', '2026-12-29']])
    expect(readTask(form(), S).due).toBe('2026-12-25')
    expect(readTask(form({ own: written(), due: '2027-01-08' }), S).days).toEqual(['2027-01-06', '2027-01-08'])
  })
  it('a day too early is let through: a stage’s day may be past already', () => {
    expect(readTask(form({ own: written(), due: '2026-12-25' }), S).days).toEqual(['2026-12-23', '2026-12-25'])
  })
  it('lines nobody touched count for nothing', () => {
    expect(readTask(form({ own: addStage(addStage(written(), 2), 3) }), S).work.stages).toHaveLength(2)
  })
  // 27 Dec 2026: "First due Sat, 2 Jan", and the first run was due on the Monday.
  it('every working day: picked at a weekend, the first is due the Monday after; anything else stands on the day picked', () => {
    const at = (every: TaskForm['every'], due: string) => { const t = readTask(form({ own: written(), every, due }), S); return [t.due, t.rule?.first] }
    expect([at('day', '2027-01-02'), at('day', '2027-01-04'), at('week', '2027-01-02'), at('month', '2027-01-31'), at('', '2027-01-02')])
      .toEqual([['2027-01-04', '2027-01-04'], ['2027-01-04', '2027-01-04'], ['2027-01-02', '2027-01-02'], ['2027-01-31', '2027-01-31'], ['2027-01-02', undefined]])
  })
  // The user's own test, 27 Dec 2026 (7): it repeated on a Monday, and every run opened on the Friday before without a word.
  it('says the day its first run opens: its stages’ working days before the day it is due, never before today; once, none', () => {
    const at = (every: TaskForm['every'], due: string) => readTask(form({ own: written(), every, due }), S).opens
    expect([at('week', '2027-01-04'), at('week', '2027-01-08'), at('week', '2026-12-25'), at('', '2027-01-04')]).toEqual(['2026-12-30', '2027-01-05', '2026-12-24', ''])
  })
  it('says it with its weekday', () => { expect(dueWords('2026-12-25')).toBe('Fri, 25 Dec') })
})

// 2026-12-31 — Loo: "如果选择 working day … 也就是星期一到星期五。如果选择 normal day，就是正常的 day"; "比如 1 号是我 create task 的日子，那边是两天、一天、一天、一天，它就自动计算 due date".
describe('working days, or every day there is', () => {
  const four = [2, 1, 1, 1].reduce((d, n, k) => setDays(setName(k ? addStage(d, k) : d, k, `Stage ${k + 1}`), k, n), blankForm().own)
  const first = sheet({ today: '2026-12-01' })

  it('made on the 1st with two days, one, one and one: the 8th by working days, the 6th by every day — each stage by its own', () => {
    const at = (allDays: boolean) => { const t = readTask(form({ own: four, allDays }), first); return [t.due, ...t.days] }
    expect(at(false)).toEqual(['2026-12-08', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'])
    expect(at(true)).toEqual(['2026-12-06', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
  })
  it('a day somebody picked: the stages are counted back from it by the same days', () => {
    const at = (allDays: boolean) => readTask(form({ own: four, allDays, due: '2026-12-15' }), first).days
    expect([at(false), at(true)]).toEqual([['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'], ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']])
  })
  it('one that repeats: the day it opens is so many days before; one of the older kind is due so many after it opens', () => {
    const at = (allDays: boolean) => readTask(form({ own: four, allDays, every: 'week', due: '2027-01-08' }), first)
    expect([at(false).opens, at(true).opens, at(true).due]).toEqual(['2027-01-01', '2027-01-03', '2027-01-08'])
    const old = { freq: 'weekly' as const, days: [4], every: 1, start: '2026-12-03', endMode: 'never' as const }
    const was = (allDays: boolean) => { const t = readTask(form({ own: four, allDays, every: 'week', rule: old }), first); return [t.opens, t.due] }
    expect([was(false), was(true)]).toEqual([['2026-12-03', '2026-12-10'], ['2026-12-03', '2026-12-08']])
  })
  it('a stage takes other days: the day it is due is counted again, a picked one too; one that repeats, or another of a pack, keeps its own', () => {
    expect([daysMoved(four, setDays(four, 0, 3)), daysMoved(four, setName(four, 0, 'Copy')), daysMoved(four, addStage(four, 4)), daysMoved(four, setWho(four, 0, MEI))]).toEqual([true, false, false, false])
    expect(countedAgain(form({ due: '2026-12-15', dues: { a: '2026-12-15', b: '2026-12-16' } }))).toMatchObject({ due: '', dues: {} })
    expect(countedAgain(form({ due: '2026-12-15', dues: { a: '2026-12-15', b: '2026-12-16' } }), 'a')).toMatchObject({ due: '', dues: { b: '2026-12-16' } })
    expect(countedAgain(form({ due: '2026-12-15', every: 'week' })).due).toBe('2026-12-15')
  })
  it('the task says so, with whoever is in charge; without either, as ever', () => {
    const f = form({ name: 'Banner', sub: CAR, own: written(), allDays: true, charge: [RACHEL, ALI] })
    expect(taskInput(f, S, readTask(f, S), null)).toMatchObject({ everyDay: true, inCharge: [RACHEL, ALI], due: '2026-12-27' })
    const g = { ...f, allDays: false, charge: [] }
    expect(Object.keys(taskInput(g, S, readTask(g, S), null)).filter(k => k === 'everyDay' || k === 'inCharge')).toEqual([])
  })
})

describe('a saved workflow', () => {
  it('its people, its days and its approvals are this task’s to change; any other change makes the stages its own', () => {
    const f = form({ flow: REELS })
    const t = readTask(f, S)
    expect([t.pick?.name, t.due, t.doc.stages.length]).toEqual(['Reels video', '2027-01-05', 5])
    const tuned = withDoc(f, t, setDays(setWho(t.doc, 0, SITI), 0, 1))
    expect([tuned.flow, whoOf(readTask(tuned, S).doc.stages[0]), readTask(tuned, S).due]).toEqual([REELS, SITI, '2027-01-04'])
    // The saved one stays as it is, and so does what stands under another tile.
    expect(whoOf(S.flows.find(x => x.id === REELS)!.doc.stages[0])).toBe(MEI)
    const own = withDoc(tuned, readTask(tuned, S), addStage(readTask(tuned, S).doc, 5, 'Report'))
    expect([own.flow, own.own.stages.map(s => s.name), whoOf(own.own.stages[0])]).toEqual(['', ['Script', 'Shoot', 'Edit', 'Caption', 'Post', 'Report'], SITI])
  })
  it('one saved again meanwhile with other stages is taken as it is now', () => {
    const tuned = { [REELS]: setWho(readTask(form({ flow: REELS }), S).doc, 0, SITI) }
    const row = sampleNewTask()
    const flows = (row.workflows as { id: string; stages: object[] }[]).map(w => (w.id === REELS ? { ...w, stages: w.stages.slice(1) } : w))
    expect(readTask(form({ flow: REELS, tuned }), sheet({ workflows: flows })).doc.stages.map(s => s.name)).toEqual(['Shoot', 'Edit', 'Caption', 'Post'])
  })
})

describe('what Create waits for', () => {
  const waits = (f: TaskForm, s = S) => waitsFor(f, readAll(f, s))
  it('a name, a company, somebody for every stage and every approval', () => {
    expect(waits(form())).toBe('Task name')
    expect(waits(form({ name: 'X' }))).toBe('Company')
    expect(waits(form({ name: 'X', sub: CAR }))).toBe('Assignee, stage 1')
    expect(waits(form({ name: 'X', sub: CAR, own: setWho(written(), 1, null) }))).toBe('Assignee, stage 2')
    expect(waits(form({ name: 'X', sub: CAR, own: setYes(written(), 0, 0, 'assign') }))).toBe('Approval, stage 1')
    expect(waits(form({ name: 'X', sub: CAR, own: written() }))).toBe('')
    expect(waits(form({ name: 'X', sub: CAR, flow: REELS }))).toBe('')
  })
  it('the PIC of its company, or the one named here', () => {
    const f = form({ name: 'X', sub: HC, own: setYes(written(), 0, 0, 'pic') })
    expect(asksPic(readAll(f, S))).toBe(true)
    expect([picOf(f, S), picOf({ ...f, sub: CAR }, S)]).toEqual([null, { name: 'Kelvin', whatsapp: '012-345 6789' }])
    expect(picOf({ ...f, pic: { name: ' Mr Lim ', whatsapp: '019-222 3333' } }, S)).toEqual({ name: 'Mr Lim', whatsapp: '019-222 3333' })
    expect(['012-345 6789', '+60 12 345 6789', '1234', 'call me'].map(waOk)).toEqual([true, true, false, false])
  })
})

describe('the task it makes', () => {
  it('one-time: the stages somebody wrote, due on that day, its draft gone with it', () => {
    const f = form({ name: ' New year banner ', sub: CAR, own: addStage(written(), 2), brief: 'Two sizes', from: { id: 'p1', track: 'T', title: 'x' }, to: { campaign: { id: 'c1', name: 'Raya sale' } } })
    const i = taskInput(f, S, readTask(f, S), 'd1')
    expect(i).toMatchObject({ sub: CAR, kind: 'quick', title: 'New year banner', type: 'other', brief: 'Two sizes', due: '2026-12-29', recur: null, from: 'p1', template: null, pic: null, links: { campaign: 'c1' }, draft: 'd1' })
    expect(i.stages).toMatchObject([{ name: 'Copy', who: MEI, sla: 1, appr: [] }, { name: 'Design', who: SITI, sla: 2, appr: [{ ids: [RACHEL], rule: 'any' }] }])
  })
  it('open since yesterday or longer: a day nobody picked is the database’s to say again, a day somebody picked is sent as it is', () => {
    const f = form({ name: 'X', sub: CAR, own: written() })
    expect([taskInput(f, S, readTask(f, S), null, '2026-12-29').due, taskInput(f, S, readTask(f, S), null, '2026-12-30').due]).toEqual(['2026-12-29', null])
    const own = { ...f, due: '2026-12-28' }
    expect(taskInput(own, S, readTask(own, S), null, '2026-12-30').due).toBe('2026-12-28')
  })
  it('recurring: from today, on the day it is first due', () => {
    const f = form({ name: 'Weekly post', sub: CAR, every: 'week', flow: sampleFlowId('Weekly post') })
    const i = taskInput(f, S, readTask(f, S), null)
    expect(i).toMatchObject({ kind: 'recurring', type: 'social', due: null, template: { id: f.flow, version: 1 }, recur: { freq: 'weekly', days: [2], every: 1, start: '2026-12-24', first: '2026-12-29', endMode: 'never' } })
    expect(i.stages[0]).toMatchObject({ sid: 'sweekly0stage', name: 'Numbers' })
  })
  it('a single stage without a name is what there is to do', () => {
    const f = form({ name: 'Call the printer', sub: CAR, own: setWho(blankForm().own, 0, MEI) })
    expect(taskInput(f, S, readTask(f, S), null).stages).toMatchObject([{ name: 'To do', who: MEI, form: [] }])
  })
  it('the PIC goes with it only where a stage asks them', () => {
    const f = form({ name: 'X', sub: CAR, own: setYes(written(), 0, 0, 'pic') })
    expect(taskInput(f, S, readTask(f, S), null).pic).toEqual({ name: 'Kelvin', whatsapp: '012-345 6789' })
    expect(taskInput({ ...f, own: written() }, S, readTask({ ...f, own: written() }, S), null).pic).toBeNull()
  })
})

describe('a product sold: a task for each of its workflows', () => {
  const P = sheet({ pack: { name: 'Launch pack', every: 'month', jobs: [REELS, sampleFlowId('Design photo'), sampleFlowId('Design photo')] } })
  const f = withLinks(form({ sub: CAR }), { sold: 'l1' }, P)
  it('its tiles are its tasks, two of one workflow numbered, each called in few words', () => {
    expect([f.name, f.every, f.flow]).toEqual(['Launch pack', 'month', 'job0'])
    expect(P.pack?.jobs.map(j => j.name)).toEqual(['Reels video', 'Design photo 1', 'Design photo 2'])
    expect(readAll(f, P).map(t => [t.key, t.pick?.name, t.due])).toEqual([['job0', 'Reels video', '2027-01-05'], ['job1', 'Design photo', '2026-12-29'], ['job2', 'Design photo', '2026-12-29']])
  })
  // The user, 27 Dec: "开出来的 task 名太长".
  it('…and by what the line is for; what was started already is counted, so the second is still the second', () => {
    const PHOTO = sampleFlowId('Design photo')
    const pack = (more: Record<string, unknown>) => sheet({ pack: { name: 'Launch pack, Dealers', note: 'Dealers', every: '', ...more } }).pack!.jobs.map(j => [j.tile, j.name])
    expect(pack({ jobs: [PHOTO], parts: [{ flow: PHOTO, n: 2, of: 2 }] })).toEqual([['Design photo 2', 'Design photo 2, Dealers']])
    expect(pack({ note: ' ', jobs: [REELS], parts: [{ flow: REELS, n: 1, of: 1 }] })).toEqual([['Reels video', 'Reels video']])
    // A database that does not say which of how many: they are counted here.
    expect(pack({ jobs: [PHOTO, PHOTO] })).toEqual([['Design photo 1', 'Design photo 1, Dealers'], ['Design photo 2', 'Design photo 2, Dealers']])
  })
  it('one of them named otherwise is called so, and only that one; emptied, Create waits for its name', () => {
    const named = (job1: string) => readAll({ ...f, names: { job1 } }, P)
    expect(named('Hero shot').map(t => t.name)).toEqual(['Reels video', 'Hero shot', 'Design photo 2'])
    expect(waitsFor(f, named(' '))).toBe('Task name')
  })
  it('each with its own day and its own people', () => {
    const own = withDoc({ ...f, dues: { job2: '2027-02-01' } }, readTask(f, P, 'job1'), setWho(readTask(f, P, 'job1').doc, 0, ALI))
    const [, a, b] = readAll(own, P)
    expect([whoOf(a.doc.stages[0]), whoOf(b.doc.stages[0]), b.due]).toEqual([ALI, SITI, '2027-02-01'])
    expect(taskInput(own, P, a, null)).toMatchObject({ title: 'Design photo 1', kind: 'recurring', links: { sold: 'l1' } })
  })
})

describe('kept as a draft', () => {
  const back = (f: TaskForm, s = S) => formOfDraft(JSON.parse(JSON.stringify(draftOf(f))), s)
  it('nothing typed is nothing to keep: a company, a tile or a day alone', () => {
    expect(typedIn(form({ sub: CAR, flow: REELS, due: '2027-01-08', every: 'week' }))).toBe(false)
    expect([form({ name: 'R' }), form({ brief: 'x' }), form({ own: written() }), form({ tuned: { [REELS]: written() } })].map(typedIn)).toEqual([true, true, true, true])
  })
  it('opened and looked at it is the same; a word, a day, a person make it another', () => {
    const f = form({ name: 'X', sub: CAR, own: written() })
    expect([sameForm(f, back(f)), sameForm(f, { ...f }), sameForm(f, null), sameForm(f, { ...f, name: 'Y' }), sameForm(f, { ...f, due: '2027-01-08' }), sameForm(f, { ...f, own: setWho(f.own, 0, ALI) })]).toEqual([true, true, false, false, false, false])
  })
  it('…with the kind of days it counts and who is in charge; whoever has left since is none of them', () => {
    const f = form({ name: 'Banner', sub: CAR, own: written(), allDays: true, charge: [RACHEL, ALI] })
    expect([back(f), sameForm(f, back(f)), sameForm(f, { ...f, charge: [RACHEL] }), sameForm(f, { ...f, allDays: false })]).toEqual([f, true, false, false])
    expect(back(f, sheet({ team: (sampleNewTask().team as { id: string }[]).filter(p => p.id !== ALI) })).charge).toEqual([RACHEL])
  })
  it('put back as it was', () => {
    const f = form({ name: 'New year banner', brief: 'Two sizes', sub: CAR, every: 'two', due: '2027-01-08', own: addAsk(written(), 0, 'Hook').doc, pic: { name: 'Lim', whatsapp: '019' }, from: { id: 'p1', track: 'T', title: 'x' }, to: { campaign: { id: 'c1', name: 'Raya sale', day: '2027-01-15' }, minutes: { id: 'm1', name: '' } } })
    // Kept before a campaign said whose it is: the draft's own company is.
    const whose = { ...f, to: { ...f.to, campaign: { ...f.to.campaign!, sub: CAR } } }
    expect([back(f), back(whose)]).toEqual([whose, whose])
    expect(back({ ...whose, sub: HC }).sub).toBe(CAR)
    expect(draftOf(f)).toMatchObject({ v: 2, title: 'New year banner', sub: CAR, mode: 'recurring' })
    // 2026-12-27, the review of #1383: its company is offered for nothing new since. It is still whose campaign it is.
    const without = sheet({ subs: (sampleNewTask().subs as { id: string }[]).filter(s => s.id !== CAR) })
    expect([back(whose, without).sub, heldCo(back(whose, without)), heldCo(back(f, without))]).toEqual([CAR, CAR, CAR])
    expect(back(form({ name: 'X', sub: CAR }), without).sub).toBe('')
    const tuned = form({ name: 'X', flow: REELS, tuned: { [REELS]: setWho(readTask(form({ flow: REELS }), S).doc, 0, SITI) } })
    expect(whoOf(readTask(back(tuned), S).doc.stages[0])).toBe(SITI)
  })
  it('what this window cannot take stays blank: a company gone, a workflow deleted, a day gone by', () => {
    const f = form({ name: 'X', sub: 'gone', flow: 'gone', due: '2026-12-01' })
    expect(back(f)).toMatchObject({ name: 'X', sub: '', flow: '', due: '' })
    expect(formOfDraft('junk', S)).toMatchObject({ name: '', sub: '' })
  })
  it('one of the older page: its title, how often, its stages with whoever does them, what they ask for', () => {
    const f = formOfDraft({
      v: 1, title: 'Weekly reel', sub: CAR, mode: 'recurring', brief: 'Every Monday', rule: { freq: 'weekly', days: [1], every: 1, start: '2026-12-21', endMode: 'never' }, source: { id: 'p0', trackId: 'TSK-1', title: 'Banner' },
      stages: [{ name: 'Draft', who: MEI, sla: 2, appr: [RACHEL, 'pic:all'], form: [{ label: 'Canva link', type: 'Text' }] }, { name: 'Post', who: null, sla: 1, appr: [], back: 0, form: [] }],
    }, S)
    expect(f).toMatchObject({ name: 'Weekly reel', brief: 'Every Monday', sub: CAR, every: 'week', from: { id: 'p0', track: 'TSK-1', title: 'Banner' } })
    expect(f.own.stages.map(s => [s.name, whoOf(s), s.sla, s.appr.map(l => l.ids[0])])).toEqual([['Draft', MEI, 2, [RACHEL, 'pic']], ['Post', null, 1, []]])
    expect(asksOf(f.own, 0).map(a => a.field.label)).toEqual(['Canva link'])
  })
  // 27 Dec 2026: production holds one, every Monday until 31 Jan 2027; it lost its end without a word.
  it('…and how it repeats, whole: its weekdays and the day it ends stand until somebody changes how often', () => {
    const rule = { count: 12, days: [1], end: '2027-01-31', endMode: 'date', every: 1, freq: 'weekly', mday: '1', start: '2026-11-02' }
    const old = (more = {}) => ({ ...formOfDraft({ v: 1, title: 'Weekly reel', sub: CAR, mode: 'recurring', rule: { ...rule, ...more }, stages: [] }, S), own: written() })
    const f = old()
    const t = readTask(f, S)
    // A run opens on the Monday, and is due once its three days are over.
    expect([f.every, t.opens, t.due, t.picked]).toEqual(['week', '2026-12-28', '2026-12-31', false])
    expect(taskInput(f, S, t, null).recur).toEqual({ freq: 'weekly', days: [1], every: 1, start: '2026-11-02', endMode: 'date', end: '2027-01-31' })
    // Kept again as a draft of this window, it is the same.
    expect([back(f).rule, sameForm(f, back(f))]).toEqual([f.rule, true])
    // A first day picked: from that day, and it ends when it did.
    const day = { ...f, due: '2027-01-08' }
    expect(taskInput(day, S, readTask(day, S), null).recur).toEqual({ freq: 'weekly', days: [5], every: 1, start: '2026-12-24', endMode: 'date', end: '2027-01-31', first: '2027-01-08' })
    const two = { ...old({ days: [1, 5], every: 4 }), due: '2027-01-08' }
    expect(taskInput(two, S, readTask(two, S), null).recur).toMatchObject({ days: [1, 5], every: 4, first: '2027-01-08' })
    // How often changed: this window's own.
    const now = { ...f, every: 'week' as const, rule: null }
    expect(taskInput(now, S, readTask(now, S), null).recur).toMatchObject({ days: [2], endMode: 'never', first: '2026-12-29' })
    // It ended before today: nothing to be due; the database says so.
    expect(readTask(old({ end: '2026-12-01' }), S).due).toBe('2026-12-29')
  })
})
