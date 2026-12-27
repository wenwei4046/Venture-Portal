import { describe, expect, it } from 'vitest'
import { sampleForms, TOP_FIELDS } from '@/test/mkt-sample-minutes'
import { sampleStaff } from '@/test/mkt-sample'
import { full, lines, type MinPart } from './minutes-doc'
import { MAX_MINUTES_FIELDS } from './minutes'
import {
  addCol, addLine, asPart, backCol, backLine, backPart, blankForm, calledForm, copyForm, copyPart, cutCol, cutLine, cutPart, FORM_ICONS, formFields, formIcon, formPatch, formsFromRow, formWords, isBarePart, isBlankForm, MAX_FORM_COLS, movePart, nameCol, namedParts,
  newPart, NO_REST, onPart, savedForm, setCell, setKind, typeCol, unnamedForm, type Form, type FormDoc,
} from './minutes-form'

const forms = formsFromRow(sampleForms())
const find = (name: string) => forms.find(f => f.name === name) as Form
// Production's one template, as it stands there.
const OLD = {
  id: 'old', name: 'New minutes', icon: null, people: [], rev: 9, version: 1, changed: false, inUse: false, rules: { sign: false, pic: false, picAll: false, project: true, file: true, lock: true },
  fields: [
    { id: 'a1', name: 'Monthly Report X Dream Crafter', type: 'Title', req: false, pic: true, lock: false }, { id: 'a2', name: 'Project (from Projects)', type: 'Project link', req: true, pic: true, lock: true },
    { id: 'a3', name: 'Meeting date', type: 'Date', req: true, pic: true, lock: false }, { id: 'a4', name: 'Attendees', type: 'People', req: true, pic: true, lock: true },
    { id: 'a5', name: 'Ideation', type: 'Long text', req: false, pic: true, lock: false, help: 'What we could do' }, { id: 'a6', name: 'Signatures', type: 'Signature', req: true, pic: true, lock: false }],
}

describe('the templates', () => {
  it('are read by name, each with its sections and who is always there', () => {
    expect(forms.map(f => [f.name, f.icon, f.parts.length, f.people.length])).toEqual([['Fair briefing', 'store', 5, 0], ['Kickoff', 'flag', 7, 0], ['Monthly review', 'pie', 6, 0], ['Photo shoot', 'camera', 6, 0], ['Weekly meeting', 'repeat', 5, 6]])
    const booth = find('Fair briefing').parts[1]
    expect([booth.t, booth.cols.map(c => c.type), lines(booth.pre).map(l => l.c[0])]).toEqual(['table', ['Text', 'Text', 'Person'], ['Back wall', 'Front left', 'Counter']])
    expect(lines(find('Fair briefing').parts[3].pre)[0].c).toEqual(['Print the backdrop', sampleStaff('Hafiz'), ''])
    expect(formsFromRow(null)).toEqual([])
  })
  it('opened and looked at, nothing is to be kept', () => {
    for (const f of [...forms, ...formsFromRow({ templates: [OLD] })]) expect(formPatch(f, structuredClone(f), f.rest)).toBeNull()
  })
  it('production’s one survives being changed and saved: what the page does not draw is as it was', () => {
    const [f] = formsFromRow({ templates: [OLD] })
    expect([f.title, f.parts.map(p => p.name)]).toEqual(['Monthly Report X Dream Crafter', ['Ideation']])
    expect(formFields(f, f.rest)).toEqual(OLD.fields)
    const next = savedForm(onPart(f, 'a5', p => ({ ...p, req: true, pre: 'Dear all' })), f.rest)
    expect(formPatch(f, next, f.rest)).toEqual({ fields: OLD.fields.map(x => (x.id === 'a5' ? { ...x, req: true, pre: 'Dear all' } : x)) })
  })
  it('one that has a place for the signatures has it at the foot, whatever is done over it; nobody is asked where', () => {
    const [f] = formsFromRow({ templates: [{ ...OLD, fields: [...OLD.fields, { id: 'a7', name: 'Budget', type: 'Long text', req: false, pic: false, lock: false }] }] })
    const order = (d: FormDoc) => formFields(savedForm(d, f.rest), f.rest).slice(4).map(x => x.name)
    expect([f.parts.map(p => p.name), order(f)]).toEqual([['Ideation', 'Budget'], ['Ideation', 'Budget', 'Signatures']])
    expect(order({ ...f, parts: [...f.parts, newPart('date')] })).toEqual(['Ideation', 'Budget', 'Date', 'Signatures'])
    expect([order(cutPart(f, 'a5')), order(movePart(f, 'a7', -1))]).toEqual([['Budget', 'Signatures'], ['Budget', 'Ideation', 'Signatures']])
    // A section may not be called as that is; one that was hidden from a PIC stays so for a project's own.
    expect(order({ ...f, parts: [newPart('text', { name: 'signatures' })] })).toEqual(['signatures 2', 'Signatures'])
    expect(formFields(f, f.rest).map(x => [x.name, x.pic]).slice(4)).toEqual([['Ideation', true], ['Budget', false], ['Signatures', true]])
  })
  it('send only what changed; a new one is sent whole, with what stands on top of every minutes', () => {
    const f = find('Kickoff')
    expect(formPatch(f, { ...f, icon: 'spark', people: ['x'] }, f.rest)).toEqual({ icon: 'spark', people: ['x'] })
    // Its name heads it, so the title goes along.
    expect(Object.keys(formPatch(f, { ...f, name: 'Start' }, f.rest) ?? {})).toEqual(['name', 'fields'])
    const d = { ...blankForm(), name: 'Standup' }
    const patch = formPatch(null, d, NO_REST) as { name: string; fields: Record<string, unknown>[]; people: string[] }
    expect([patch.name, patch.people, Object.keys(patch)]).toEqual(['Standup', [], ['name', 'people', 'fields']])
    expect(patch.fields.slice(0, 3)).toEqual(TOP_FIELDS('Standup'))
    expect(patch.fields.slice(3).map(x => [x.name, x.type, x.ask, x.req])).toEqual([['Discussion', 'Table', 'points', true], ['Decisions', 'Table', 'decide', true], ['Action items', 'Table', 'action', true], ['Next meeting', 'Date', undefined, false]])
  })
  it('may have a section called as itself', () => {
    const d = { ...blankForm(), name: 'Decisions' }
    expect(formFields(d, NO_REST)[0].name).toBe('Decisions minutes')
  })
  it('are saved with every section and every column called something, no two alike, and no empty line', () => {
    const t = nameCol(newPart('table'), 0, '')
    const d = { ...blankForm(), name: '  Two  words ', parts: [newPart('text'), newPart('text', { name: 'Text' }), newPart('text', { name: 'attendees' }), { ...t, pre: [{ id: 'a', c: ['x', ''] }, { id: 'b', c: ['', ' '] }] }] }
    const s = savedForm(d, NO_REST)
    expect([s.name, s.parts.map(p => p.name), s.parts[3].cols.map(c => c.name), lines(s.parts[3].pre).map(l => l.id)]).toEqual(['Two words', ['Text', 'Text 2', 'attendees 2', 'Table'], ['Text', 'Note'], ['a']])
    expect(namedParts([newPart('decide'), newPart('decide')], NO_REST).map(p => p.name)).toEqual(['Decisions', 'Decisions 2'])
  })
})

describe('working on one', () => {
  const d = blankForm()
  const names = (x: { parts: readonly MinPart[] }) => x.parts.map(p => p.name)
  it('begins with what every meeting needs, and is nobody’s until something stands in it', () => {
    expect([names(d), isBlankForm(d)]).toEqual([['Discussion', 'Decisions', 'Action items', 'Next meeting'], true])
    expect([isBlankForm({ ...d, name: 'x' }), isBlankForm({ ...d, people: ['a'] }), isBlankForm(onPart(d, d.parts[0].k, p => ({ ...p, req: false })))]).toEqual([false, false, false])
  })
  it('moves, copies and takes off its sections; the last one stays', () => {
    const [a, b] = d.parts.map(p => p.k)
    expect(names(movePart(d, b, -1))).toEqual(['Decisions', 'Discussion', 'Action items', 'Next meeting'])
    expect([movePart(d, a, -1), movePart(d, 'nope', 1)]).toEqual([d, d])
    const c = copyPart(d, a, 'new')
    expect([names(c), c.parts[0].k === a, c.parts[1].k, copyPart(d, 'nope', 'new')]).toEqual([['Discussion', 'Discussion', 'Decisions', 'Action items', 'Next meeting'], true, 'new', d])
    expect(names(cutPart(d, a))).toEqual(['Decisions', 'Action items', 'Next meeting'])
    const one = { ...d, parts: d.parts.slice(0, 1) }
    expect(cutPart(one, a)).toBe(one)
  })
  it('makes a section another kind: what was written in it goes, a name of its own stays', () => {
    const p = { ...d.parts[0], pre: [{ id: 'a', c: ['x', 'y'] }] }
    expect((({ t, name, cols, pre, k, req }) => [t, name, cols.length, full(pre), k === p.k, req])(setKind(p, 'action'))).toEqual(['action', 'Action items', 3, false, true, true])
    expect([setKind(p, 'text').name, setKind({ ...p, name: 'Money' }, 'date').name, setKind(p, 'points')]).toEqual(['', 'Money', p])
  })
  it('has a table of its own columns, and the lines under them', () => {
    let t = { ...newPart('table'), pre: [{ id: 'a', c: ['Back wall', 'x'] }] } as MinPart
    t = addCol(t)
    expect([t.cols.length, lines(t.pre)[0].c]).toEqual([3, ['Back wall', 'x', '']])
    expect(lines(typeCol(t, 1, 'Person').pre)[0].c).toEqual(['Back wall', '', ''])
    expect(typeCol(t, 1, 'Text')).toBe(t)
    expect([cutCol(t, 0).cols.length, lines(cutCol(t, 0).pre)[0].c]).toEqual([2, ['x', '']])
    for (let i = 0; i < 9; i++) t = addCol(t)
    expect(t.cols.length).toBe(MAX_FORM_COLS)
    expect(cutCol({ ...t, cols: t.cols.slice(0, 1) }, 0).cols.length).toBe(1)
  })
  it('writes a line, adds one after it, takes it off', () => {
    const p = newPart('decide')
    const v = [{ id: 'a', c: ['One'] }, { id: 'b', c: ['Two'] }]
    expect(setCell(v, 'b', 0, 'Second')).toEqual([v[0], { id: 'b', c: ['Second'] }])
    const added = addLine(v, p.cols, 'a')
    expect(added.lines.map(l => l.id)).toEqual(['a', added.id, 'b'])
    expect(addLine(v, p.cols, null).lines[2].c).toEqual([''])
    expect(cutLine(v, p, 'b')).toEqual({ lines: [v[0]], to: 'a' })
    const last = cutLine([v[0]], p, 'a')
    expect([last.lines.length, last.lines[0].c, last.to === last.lines[0].id]).toEqual([1, [''], true])
  })
  it('gives back what was taken off it, beside what was changed since', () => {
    const [a, b, c] = d.parts.map(p => p.k)
    const cut = onPart(cutPart(d, b), a, p => ({ ...p, name: 'Talk' }))
    expect(names(backPart(cut, d, b))).toEqual(['Talk', 'Decisions', 'Action items', 'Next meeting'])
    // Moved meanwhile, it stands after what stood before it; there already, or with no room, nothing changes.
    expect(names(backPart(movePart(cut, a, 1), d, b))).toEqual(['Action items', 'Talk', 'Decisions', 'Next meeting'])
    expect(backPart(d, d, b).parts).toHaveLength(4)
    const full_ = { ...cut, parts: Array.from({ length: MAX_MINUTES_FIELDS }, () => newPart('text')) }
    expect(backPart(full_, d, b)).toBe(full_)
    // Its kind given back takes what was written in it along.
    const was = { ...d.parts[0], pre: [{ id: 'a', c: ['x', 'y'] }] }
    expect(onPart(d, a, p => setKind(p, 'text')).parts[0].t).toBe('text')
    expect(asPart(onPart(d, a, p => setKind(p, 'text')), was).parts[0]).toBe(was)
    // Nobody misses one nobody touched.
    expect([isBarePart(newPart('points')), isBarePart(was), isBarePart({ ...newPart('date'), req: true }), isBarePart(d.parts.find(p => p.k === c) as MinPart)]).toEqual([true, false, false, false])
  })
  it('gives a column back with what stood under it, a line where it stood', () => {
    const t = { ...newPart('table'), pre: [{ id: 'a', c: ['Back wall', 'x'] }, { id: 'b', c: ['Counter', ''] }] } as MinPart
    const less = { ...cutCol(t, 0), pre: [...lines(cutCol(t, 0).pre), { id: 'n', c: ['new'] }] }
    const back = backCol(less, t, 0)
    expect([back.cols, lines(back.pre).map(l => l.c)]).toEqual([t.cols, [['Back wall', 'x'], ['Counter', ''], ['', 'new']]])
    const v = [{ id: 'a', c: ['One'] }, { id: 'b', c: ['Two'] }]
    expect(backLine([{ id: 'b', c: ['Two!'] }], v, 'a')).toEqual([v[0], { id: 'b', c: ['Two!'] }])
    // The blank one left in the place of the last goes again.
    expect(backLine(cutLine([v[0]], newPart('decide'), 'a').lines, [v[0]], 'a')).toEqual([v[0]])
  })
  it('is copied section by section, each under the key it has: so the database copies it too', () => {
    const f = find('Weekly meeting')
    const c = copyForm(f)
    expect([c.name, c.parts, 'id' in c]).toEqual(['Weekly meeting copy', f.parts, false])
    // Its name still fits, as the database cuts it.
    expect([copyForm({ ...f, name: 'x'.repeat(60) }).name, copyForm({ ...f, name: ' ' }).name]).toEqual([`${'x'.repeat(55)} copy`, 'New template copy'])
  })
  it('has no name of its own until somebody writes one', () => {
    expect(['', '  ', 'New template', 'new template 12', 'New template for fairs', 'Weekly'].map(unnamedForm)).toEqual([true, true, true, true, false, false])
    const f = find('Weekly meeting')
    expect([formWords(f).includes('leave'), formWords(f).includes('discussion'), calledForm({ name: ' ' })]).toEqual([false, true, 'New template'])
    expect([formIcon(null, 'Weekly sync'), formIcon('flag', 'Weekly'), formIcon('nope', 'x'), new Set(FORM_ICONS.map(x => x.icon)).size]).toEqual(['repeat', 'flag', 'note', FORM_ICONS.length])
  })
})
