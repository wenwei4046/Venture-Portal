import { describe, expect, it } from 'vitest'
import { SAMPLE_FLOWS, sampleFlowDoc } from '@/test/mkt-sample-newtask'
import { sampleStaff } from '@/test/mkt-sample'
import { stagesPayload } from './tasks'
import {
  addAsk, addCol, addRow, addStage, asksOf, askKind, backAsk, backStage, bareAsk, blankDoc, canSwap, copyStage, cutAsk, cutCol, cutRow, cutStage, docFromRow, docPatch, docPayload, flowIcon, flowSize, formOf, guessKind, holds,
  isBlank, moveStage, sameWork, setAskKind, setAskName, setCol, setDays, setHead, setName, setWho, setYes, swapTable, tableAnswer, tableOf, taskStages, tidyDoc, usedDoc, whoOf, yesText, type FlowDoc,
} from './flow-doc'

// 2026-12-27 — a workflow as one document (Marketing View v2, note 08), changed by the Builder and by New Task alike: what the
// database keeps, whatever of it these two do not show carried as it is. The database's side: validate-marketing-new-task.mjs.

const [MEI, ALI, RACHEL] = ['Mei', 'Ali', 'Rachel'].map(n => sampleStaff(n) as string)
const names: Record<string, string> = { [MEI]: 'Mei', [ALI]: 'Ali', [RACHEL]: 'Rachel' }
const nameOf = (id: string) => names[id] ?? ''
const doc = (id: string) => { const x = sampleFlowDoc(SAMPLE_FLOWS.find(w => w.id === id)!); return docFromRow(x.stages, x.canvas) }
const labels = (d: FlowDoc, i: number) => asksOf(d, i).map(a => a.field.label)
/** Every key of what is sent, in one order: as the database holds it. */
const same = (v: unknown): unknown => (Array.isArray(v) ? v.map(same) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, same(x)])) : v)

// Production's three workflows of December 2026, as they stand there: nobody named, fields nobody named twice over, a table without
// rows, one field that belongs to no stage, a workflow that is locked, one whose stage splits.
const stage = (sid: string, name: string, dept: string, sla: number, split = false) => ({ sid, name, dept, who: { mode: 'assign', cands: [] }, sla, appr: [], split, back: null, picText: '' })
const field = (id: string, type: string, at: string | null, more = {}) => ({ id, label: 'New field', type, stage: at, req: false, pic: false, ...more })
const section = (at: string | null, title: string, fields: object[] = [], id = `x${at}`) => ({ id, emoji: '🎯', title, stage: at, locked: false, req: true, pic: true, fields })
const PROD = {
  video: {
    stages: [stage('s0079202af08b', '123', 'video', 2), stage('smxg7s4dw0f1qp', 'New stage', 'video', 1), stage('smxzz6smy00fqb', 'New stage', 'video', 1)],
    canvas: { req: { pic: true }, sections: [
      section('s0079202af08b', '123', [
        field('f1xeg', 'Text', 's0079202af08b'), field('f2xeg', 'Number', 's0079202af08b'), field('f3xeg', 'Person', 's0079202af08b'), field('f4xeg', 'Checkbox', 's0079202af08b'),
        field('f5xeg', 'Table', 's0079202af08b', { cols: [1, 2, 3].map(n => ({ id: `k${n}xeg`, name: `Column ${n}`, type: 'Text', stage: 's0079202af08b', req: false, pic: false })), rows: [] }), field('f6xeg', 'File', 's0079202af08b'),
      ]),
      section('smxg7s4dw0f1qp', 'New stage'), section('smxzz6smy00fqb', 'New stage'), section(null, 'New stage', [field('f7xeg', 'Text', null)], 'xmxeg5ula'),
    ] },
  },
  testing: { stages: [stage('se5270926f81a', 'Stage 1', 'design', 2)], canvas: { req: { pic: true }, sections: [section('se5270926f81a', 'Stage 1')] } },
  test2: {
    stages: [stage('s9df01650d50d', 'Stage 1', 'social', 3, true), stage('smxlwm6tx0ouom', 'New stage', 'social', 1)],
    canvas: { req: { pic: true }, sections: [section('s9df01650d50d', 'Stage 1', [field('f1xlw', 'Text', 's9df01650d50d'), field('f2xlw', 'Text', 's9df01650d50d')]), section('smxlwm6tx0ouom', 'New stage')] },
  },
}

describe('opened and saved', () => {
  it('nothing touched is nothing to send, and what is sent of one is what was read of it', () => {
    for (const w of [...Object.values(PROD), ...SAMPLE_FLOWS.map(sampleFlowDoc)]) {
      const d = docFromRow(w.stages, w.canvas)
      expect(docPatch(d, d)).toBeNull()
      expect(same(docPayload(d))).toEqual(same(w))
    }
  })
  it('Save leaves the nine that came with it as they are', () => {
    for (const w of SAMPLE_FLOWS) {
      const d = docFromRow(...(Object.values(sampleFlowDoc(w)) as [unknown, unknown]))
      expect(docPatch(d, tidyDoc(d))).toBeNull()
    }
  })
  it('of production’s, Save tidies only what publishing would: two of one name get numbers, one of no stage goes to the last — nothing is lost', () => {
    const was = docFromRow(PROD.video.stages, PROD.video.canvas)
    const now = tidyDoc(was)
    expect(labels(now, 0)).toEqual(['New field', 'New field (2)', 'New field (3)', 'New field (4)', 'New field (5)', 'New field (6)'])
    expect(labels(now, 2)).toEqual(['New field'])
    expect(asksOf(now, 0).map(a => [a.field.id, a.field.type, a.field.req, a.field.pic])).toEqual(asksOf(was, 0).map(a => [a.field.id, a.field.type, a.field.req, a.field.pic]))
    expect(asksOf(now, 0)[4].field).toMatchObject({ rows: [], cols: [{ name: 'Column 1' }, { name: 'Column 2' }, { name: 'Column 3' }] })
    expect(now.stages).toEqual(was.stages)
    expect(tidyDoc(docFromRow(PROD.testing.stages, PROD.testing.canvas))).toEqual(docFromRow(PROD.testing.stages, PROD.testing.canvas))
    // Its groups, its split and its keys stay on a stage that is changed.
    const two = setDays(setWho(docFromRow(PROD.test2.stages, PROD.test2.canvas), 0, MEI), 0, 2)
    expect(docPatch(docFromRow(PROD.test2.stages, PROD.test2.canvas), two)).toEqual({ stages: [{ ...PROD.test2.stages[0], who: { mode: 'assign', cands: [MEI] }, sla: 2 }, PROD.test2.stages[1]] })
  })
  it('levels of several, a handoff and where changes go back to are carried as they are', () => {
    const row = { stages: [stage('saaaaaaa', 'A', 'design', 1), { ...stage('sbbbbbbb', 'B', 'design', 2), who: { mode: 'prev', cands: [ALI, MEI] }, back: 0, picText: 'Ready', appr: [{ ids: [RACHEL, ALI], rule: 'all' }, { ids: ['pic'], rule: 'any' }] }], canvas: { req: { pic: true }, sections: [] } }
    const d = setName(docFromRow(row.stages, row.canvas), 0, 'Copy')
    expect(docPayload(d).stages[1]).toEqual(row.stages[1])
    expect(yesText(d.stages[1].appr[0], nameOf)).toBe('Rachel & Ali')
    expect(whoOf(d.stages[1])).toBeNull()
  })
})

describe('its stages', () => {
  const reels = doc('reels')
  it('says its size, who does what, and what each stage asks for', () => {
    expect(flowSize(reels)).toBe('5 stages · 8d')
    expect(flowSize(blankDoc())).toBe('1 stage · 1d')
    expect(reels.stages.map(s => nameOf(whoOf(s) ?? ''))).toEqual(['Mei', 'Ali', 'Ali', '', ''])
    expect(labels(reels, 0)).toEqual(['Hook', 'Shot list', 'Script doc'])
  })
  it('one added, moved, renamed: what each asks for goes with it', () => {
    const d = moveStage(setName(addStage(reels, 1, 'Casting'), 0, 'Script it'), 0, 2)
    expect(d.stages.map(s => s.name)).toEqual(['Casting', 'Shoot', 'Script it', 'Edit', 'Caption', 'Post'])
    expect(labels(d, 2)).toEqual(['Hook', 'Shot list', 'Script doc'])
    expect(d.canvas.sections[0].title).toBe('Script it')
  })
  it('one taken out takes what it asks for; a copy asks for the same, under keys of its own', () => {
    const cut = cutStage(reels, 0)
    expect(cut.canvas.sections.flatMap(s => s.fields.map(f => f.label))).not.toContain('Hook')
    expect(labels(cut, 0)).toEqual(['Raw footage'])
    const d = copyStage(reels, 0)
    expect(d.stages.map(s => s.name).slice(0, 3)).toEqual(['Script', 'Script', 'Shoot'])
    expect(labels(d, 1)).toEqual(labels(d, 0))
    const ids = d.canvas.sections.flatMap(s => s.fields.flatMap(f => [f.id, ...(f.cols ?? []).map(c => c.id)]))
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(d.stages.map(s => s.sid)).size).toBe(6)
    // Its table's rows are named still.
    expect(tableOf(asksOf(d, 1)[1].field).heads).toEqual(['Opening', 'Middle', 'Ending'])
  })
  // 27 Dec 2026: Backspace held down emptied a whole task, with no way back.
  it('one taken out is put back whole, wherever it stood', () => {
    // Changes that go back to a stage, a field that lies in another stage's section, a column another stage fills in.
    const cross = docFromRow([stage('saaaaaaa', 'A', 'design', 1), { ...stage('sbbbbbbb', 'B', 'design', 2), back: 0 }, { ...stage('sccccccc', 'C', '', 1), back: 1 }], { req: { pic: true }, sections: [
      section('saaaaaaa', 'A', [field('f1aaa', 'Text', 'saaaaaaa'), field('f2aaa', 'File', 'sbbbbbbb'), field('f3aaa', 'Table', 'saaaaaaa', { cols: [{ id: 'k1', name: 'One', type: 'Text', stage: 'saaaaaaa', req: true, pic: true }, { id: 'k2', name: 'Two', type: 'Text', stage: 'sbbbbbbb', req: true, pic: true }], rows: [] })]),
      section(null, 'Both', [field('f4aaa', 'Text', 'sbbbbbbb'), field('f5aaa', 'Text', 'sccccccc')], 'xboth'), section('sbbbbbbb', 'B', [field('f6aaa', 'Text', 'sbbbbbbb')]), section('sccccccc', 'C'),
    ] })
    for (const d of [cross, ...SAMPLE_FLOWS.map(w => doc(w.id)), docFromRow(PROD.video.stages, PROD.video.canvas)]) {
      d.stages.forEach((s, i) => { expect(docPayload(backStage(cutStage(d, i), d, s.sid))).toEqual(docPayload(d)) })
    }
  })
  it('…and what was changed meanwhile stays; there already, it is not put there twice', () => {
    const [shoot] = [reels.stages[1].sid]
    const since = addStage(setName(cutStage(reels, 1), 0, 'Script it'), 1, 'Casting')
    const d = backStage(since, reels, shoot)
    expect(d.stages.map(s => s.name)).toEqual(['Script it', 'Shoot', 'Casting', 'Edit', 'Caption', 'Post'])
    expect(labels(d, 1)).toEqual(['Raw footage'])
    expect(backStage(d, reels, shoot)).toBe(d)
  })
  it('a row is missed once anything of it was somebody’s to say', () => {
    const d = blankDoc()
    expect([d, setName(d, 0, 'Copy'), setWho(d, 0, MEI), setDays(d, 0, 3), setYes(d, 0, 0, RACHEL), addAsk(d, 0).doc].map(x => holds(x, 0))).toEqual([false, true, true, true, true, true])
  })
  it('20 at the most', () => {
    const many = Array.from({ length: 30 }).reduce<FlowDoc>((d, _, i) => addStage(d, d.stages.length, `S${i}`), blankDoc())
    expect(many.stages).toHaveLength(20)
    expect(copyStage(many, 0)).toBe(many)
  })
  it('who says yes, in their turn: three at the most, one taken off by its place', () => {
    const three = [RACHEL, 'pic', ALI, MEI].reduce((d, id, k) => setYes(d, 1, k, id), reels)
    expect(three.stages[1].appr.map(l => l.ids[0])).toEqual([RACHEL, 'pic', ALI])
    expect(setYes(three, 1, 1, null).stages[1].appr.map(l => l.ids[0])).toEqual([RACHEL, ALI])
  })
  it('the same work whoever does it and however long: a name, a stage, a thing asked for makes it another', () => {
    expect(sameWork(reels, setYes(setDays(setWho(reels, 0, ALI), 0, 5), 1, 0, 'pic'))).toBe(true)
    expect([setName(reels, 0, 'X'), addStage(reels, 1), moveStage(reels, 0, 1), addAsk(reels, 0, 'More').doc].map(d => sameWork(reels, d))).toEqual([false, false, false, false])
  })
  it('a line nobody touched is no stage of the task, the first alone where none is', () => {
    const d = setName(addStage(addStage(blankDoc(), 1), 2), 1, 'Design')
    expect(usedDoc(d).stages.map(s => s.name)).toEqual(['Design'])
    expect(isBlank(blankDoc()) && !isBlank(d)).toBe(true)
    expect(usedDoc(addStage(blankDoc(), 1)).stages).toHaveLength(1)
  })
})

describe('what a stage asks for', () => {
  const add = (d: FlowDoc, at: number, ...words: string[]) => words.reduce((x, w) => addAsk(x, at, w, null, guessKind(w)).doc, d)
  it('its kind is read from its words', () => {
    expect(['Shot list', 'Final video', 'Poster artwork', 'Post link', 'Cost report', 'Install date', 'Shop address', 'Logo approved', 'Budget'].map(guessKind))
      .toEqual(['table', 'video', 'photo', 'link', 'file', 'date', 'place', 'tick', 'text'])
  })
  it('nine kinds, each as the task page fills it in', () => {
    const d = add(blankDoc(), 0, 'Budget', 'Shot list', 'Cost report', 'Post link', 'Poster', 'Final video', 'Logo approved', 'Install date', 'Shop address')
    expect(asksOf(d, 0).map(a => askKind(a.field))).toEqual(['text', 'table', 'file', 'link', 'photo', 'video', 'tick', 'date', 'place'])
    expect(formOf(d, 0).map(f => [f.type, f.ask])).toEqual([
      ['Text', 'text'], ['Table', undefined], ['File', 'file'], ['Text', 'link'], ['File', 'photo'], ['File', 'video'], ['Checkbox', undefined], ['Date', undefined], ['Text', 'place'],
    ])
    // Asked for: to be filled in, and seen by the PIC where they say yes.
    expect(asksOf(d, 0).every(a => a.field.req && a.field.pic && a.section.req && a.section.pic)).toBe(true)
  })
  it('a kind it does not make — a choice, a number, a person, a line of the page — is kept and named none of the nine', () => {
    const d = docFromRow([stage('saaaaaaa', 'A', '', 1)], { sections: [section('saaaaaaa', 'A', [field('f1aaa', 'Select', 'saaaaaaa', { list: 'Locations' }), field('f2aaa', 'Note', 'saaaaaaa', { label: 'Read this' })])] })
    expect(asksOf(d, 0).map(a => askKind(a.field))).toEqual([null, null])
    expect(asksOf(tidyDoc(setName(d, 0, 'B')), 0).map(a => [a.field.type, a.field.list])).toEqual([['Select', 'Locations'], ['Note', undefined]])
  })
  it('one after another, renamed, changed, taken away', () => {
    const one = addAsk(blankDoc(), 0, 'Hook')
    const two = addAsk(one.doc, 0, 'Caption')
    const mid = addAsk(two.doc, 0, 'Between', one.id)
    expect(labels(mid.doc, 0)).toEqual(['Hook', 'Between', 'Caption'])
    const d = setAskKind(setAskName(mid.doc, mid.id, 'Take the photos'), mid.id, 'photo')
    expect(asksOf(d, 0)[1].field).toMatchObject({ label: 'Take the photos', type: 'File', ask: 'photo' })
    expect(labels(cutAsk(d, one.id), 0)).toEqual(['Take the photos', 'Caption'])
  })
  it('on Save an empty line goes, two of one name are numbered', () => {
    const d = add(blankDoc(), 0, 'Budget', '', 'Budget')
    expect(labels(tidyDoc(d), 0)).toEqual(['Budget', 'Budget (2)'])
    expect(tidyDoc(d).stages[0].name).toBe('Stage 1')
  })
  // 27 Dec 2026: a photo asked for without a word was dropped on Save, and nothing said so.
  it('one without words that says what kind it is stays, called by its kind', () => {
    const d = (['text', 'table', 'file', 'link', 'photo', 'video', 'tick', 'date', 'place', 'photo'] as const).reduce((x, kind) => addAsk(x, 0, ' ', null, kind).doc, blankDoc())
    expect(labels(tidyDoc(d), 0)).toEqual(['Table', 'File', 'Link', 'Photo', 'Video', 'Yes / No', 'Date', 'Location', 'Photo (2)'])
    expect(asksOf(d, 0).map(a => bareAsk(a.field))).toEqual([true, ...Array(9).fill(false)])
    const older = docFromRow([stage('saaaaaaa', 'A', '', 1)], { sections: [section('saaaaaaa', 'A', ['Number', 'Select', 'Person'].map((type, i) => field(`f${i}aaa`, type, 'saaaaaaa', { label: '' })))] })
    expect(labels(tidyDoc(older), 0)).toEqual(['Number', 'Choice', 'Person'])
  })
  it('one taken away is put back where it stood; its stage gone since, it stays away', () => {
    const d = doc('reels')
    for (const { field: x } of asksOf(d, 0)) expect(docPayload(backAsk(cutAsk(d, x.id), d, x.id))).toEqual(docPayload(d))
    const hook = asksOf(d, 0)[0].field.id
    const since = addAsk(cutAsk(d, hook), 0, 'Music').doc
    expect(labels(backAsk(since, d, hook), 0)).toEqual(['Hook', 'Shot list', 'Script doc', 'Music'])
    const none = cutStage(since, 0)
    expect(backAsk(none, d, hook)).toBe(none)
  })
})

describe('a table asked for', () => {
  const made = addAsk(blankDoc(), 0, 'Shot list', null, 'table')
  const { id } = made
  const table = (d: FlowDoc) => tableOf(asksOf(d, 0)[0].field)
  const named = ['Visual', 'Voice', 'Seconds'].reduce((d, name, c) => setCol(d, id, c, { name }), ['Opening', 'Middle', 'Ending'].reduce((d, h, r) => setHead(d, id, r, h), made.doc))
  it('starts with three by three; names on top and on the left', () => {
    expect([table(made.doc).heads, table(made.doc).cols.length]).toEqual([['', '', ''], 3])
    expect([table(named).heads, table(named).cols.map(c => c.name)]).toEqual([['Opening', 'Middle', 'Ending'], ['Visual', 'Voice', 'Seconds']])
    // As a task draws it: the rows' names lead.
    expect(formOf(named, 0)[0]).toMatchObject({ cols: [{ name: 'Part' }, { name: 'Visual' }, { name: 'Voice' }, { name: 'Seconds' }], rows: [['Opening', '', '', ''], ['Middle', '', '', ''], ['Ending', '', '', '']] })
  })
  it('a row, a column more or less; what a column takes', () => {
    const d = setCol(cutCol(addCol(cutRow(addRow(named, id), id, 1), id), id, 0), id, 1, { type: 'Number' })
    expect(table(d).heads).toEqual(['Opening', 'Ending', ''])
    expect(table(d).cols.map(c => [c.name, c.type])).toEqual([['Voice', 'Text'], ['Seconds', 'Number'], ['', 'Text']])
  })
  it('its rows and its columns change places, only where every column takes words', () => {
    const d = swapTable(named, id)
    expect([table(d).heads, table(d).cols.map(c => c.name)]).toEqual([['Visual', 'Voice', 'Seconds'], ['Opening', 'Middle', 'Ending']])
    expect(table(swapTable(d, id)).heads).toEqual(['Opening', 'Middle', 'Ending'])
    const typed = setCol(named, id, 0, { type: 'Date' })
    expect(canSwap(table(typed))).toBe(false)
    expect(table(swapTable(typed, id)).heads).toEqual(['Opening', 'Middle', 'Ending'])
  })
  it('on Save every column has a name, and every row where one has', () => {
    const d = tidyDoc(setHead(setCol(made.doc, id, 1, { name: 'Voice' }), id, 0, 'Opening'))
    expect(table(d).cols.map(c => c.name)).toEqual(['Column 1', 'Voice', 'Column 3'])
    expect(table(d).heads).toEqual(['Opening', '2', '3'])
    expect(table(tidyDoc(made.doc)).heads).toEqual(['', '', ''])
  })
  // 27 Dec 2026: a list of fixed rows, saved here, asked its person for a "Column 1" nobody had made.
  it('one column whose rows the workflow fills in gains nothing on Save; one without a column gets its first', () => {
    const list = (cols: object[], rows: string[][]) => docFromRow([stage('saaaaaaa', 'A', '', 1)], { sections: [section('saaaaaaa', 'A', [field('f1aaa', 'Table', 'saaaaaaa', { label: 'Sizes', cols, rows })])] })
    const col = { id: 'k1', name: 'Size', type: 'Text', stage: 'saaaaaaa', req: false, pic: true }
    const d = list([col], [['A1'], ['A3']])
    expect(tidyDoc(d)).toEqual(d)
    expect(asksOf(tidyDoc(list([{ ...col, name: '' }], [['A1'], ['A3']])), 0)[0].field).toMatchObject({ cols: [{ id: 'k1', name: 'Part', req: false }], rows: [['A1'], ['A3']] })
    expect(asksOf(tidyDoc(list([], [])), 0)[0].field.cols).toMatchObject([{ name: 'Column 1', req: true }])
  })
  it('what its person typed is led by each row’s name', () => {
    expect(tableAnswer(asksOf(named, 0)[0].field, [['Sofa', 'Hi', '8']])).toEqual([['Opening', 'Sofa', 'Hi', '8'], ['Middle', '', '', ''], ['Ending', '', '', '']])
  })
})

describe('made into a task', () => {
  it('a saved workflow’s stages keep their keys, each thing its own and its section; one’s own have none', () => {
    const [kept, own] = [true, false].map(k => taskStages(doc('reels'), k) as Record<string, unknown>[])
    expect(kept[0]).toMatchObject({ sid: 'sreels0stage', name: 'Script', who: MEI, sla: 2, appr: [{ ids: [RACHEL], rule: 'any' }], back: null })
    expect((kept[0].form as Record<string, unknown>[])[0]).toMatchObject({ id: 'freels00', label: 'Hook', type: 'Text', ask: 'text', section: 'xreels0', sectionTitle: 'Script', req: true, pic: true })
    expect((kept[0].form as { cols?: { id?: string }[] }[])[1].cols?.[0].id).toBe('rowheadreels01')
    expect(own[0]).not.toHaveProperty('sid')
    expect((own[0].form as Record<string, unknown>[])[0]).not.toHaveProperty('id')
    expect((own[0].form as { cols?: { id?: string }[] }[])[1].cols?.[0]).not.toHaveProperty('id')
    expect(own.map(s => s.name)).toEqual(['Script', 'Shoot', 'Edit', 'Caption', 'Post'])
    // The same shape as the older form's stages: one reader in the database.
    expect(Object.keys(stagesPayload([{ key: 'a', name: 'A', dept: '', who: null, sla: 1, appr: [], form: [], back: null, picText: '' }])[0]).every(k => k in own[0])).toBe(true)
  })
})

it('its sign: the one picked, else what its name says', () => {
  expect(flowIcon('store', 'Reels')).toBe('store')
  expect(['Reels video', 'Product photos', 'Media buying', 'Banner', 'Fair booth', 'Landing page', 'Weekly post', 'Social media poster', 'Design photo', 'Standard'].map(n => flowIcon(null, n)))
    .toEqual(['video', 'camera', 'ads', 'flag', 'store', 'globe', 'repeat', 'share', 'photo', 'flow'])
})
