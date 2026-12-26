import { describe, expect, it } from 'vitest'
import {
  filledRows, formFromRow, isPicLevel, missingWork, moveStage, PIC_BOTH, PIC_LEVEL, picStages, removeStage, stageDates, stageProblems, stagesPayload, slaFor, starterStages, workFromRow,
  type DraftStage, type FormField,
} from './tasks'
import { defaultRule, periodText, recurDays, recurPreview, ruleFromRow, rulePayload, ruleText, type RecurRule } from './recur'

// The same days and the same needs the database reckons (tests/member-sql/validate-marketing-tasks.mjs holds
// mkt_stage_dates, mkt_recur_days and mkt_stage_missing to these answers too).

const none = new Set<string>()
const rows = (d: ReturnType<typeof stageDates>) => d.map(x => [x.idx, x.startsOn, x.dueOn])

describe('stage dates: working days after the one before', () => {
  it('a Friday start: a one-day stage is due Monday, the next starts Tuesday', () => {
    expect(rows(stageDates('2027-01-08', [1, 2], none))).toEqual([[0, '2027-01-08', '2027-01-11'], [1, '2027-01-12', '2027-01-13']])
  })
  it('a holiday is a working day (Monday to Friday only — the user, 2026-11-13)', () => {
    expect(rows(stageDates('2027-01-08', [1, 2], new Set(['2027-01-11'])))).toEqual([[0, '2027-01-08', '2027-01-11'], [1, '2027-01-12', '2027-01-13']])
  })
  it('a Saturday start counts from Monday', () => {
    expect(rows(stageDates('2027-01-09', [3], new Set(['2027-01-11'])))).toEqual([[0, '2027-01-09', '2027-01-13']])
  })
})

describe('a recurring rule’s days', () => {
  const rule = (r: Partial<RecurRule>): RecurRule => ({ ...defaultRule('2026-11-02'), ...r })
  it('every 2 weeks on Monday and Wednesday, weeks counted from the start’s', () => {
    expect(recurDays(rule({ freq: 'weekly', days: [1, 3], every: 2, start: '2026-11-02', endMode: 'date', end: '2026-11-30' }), '2028-12-31'))
      .toEqual(['2026-11-02', '2026-11-04', '2026-11-16', '2026-11-18', '2026-11-30'])
  })
  it('every Friday, three runs', () => {
    expect(recurDays(rule({ freq: 'weekly', days: [5], every: 1, start: '2026-11-02', endMode: 'count', count: 3 }), '2028-12-31'))
      .toEqual(['2026-11-06', '2026-11-13', '2026-11-20'])
  })
  it('the last day of each month; the 15th after a start past it', () => {
    expect(recurDays(rule({ freq: 'monthly', mday: 'last', start: '2027-01-15', endMode: 'count', count: 3 }), '2028-12-31'))
      .toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
    expect(recurDays(rule({ freq: 'monthly', mday: '15', start: '2026-11-16', endMode: 'count', count: 2 }), '2028-12-31')).toEqual(['2026-12-15', '2027-01-15'])
  })
  it('every day, up to the day asked, at most so many', () => {
    expect(recurDays(rule({ freq: 'daily', start: '2026-11-01', endMode: 'never' }), '2026-11-10')).toHaveLength(10)
    expect(recurDays(rule({ freq: 'daily', start: '2026-11-01', endMode: 'date', end: '2026-11-03' }), '2026-11-10', 2)).toEqual(['2026-11-01', '2026-11-02'])
  })
  it('says itself in words', () => {
    expect(ruleText(rule({ freq: 'weekly', days: [3, 1], every: 1 }))).toBe('Every week on Monday, Wednesday')
    expect(ruleText(rule({ freq: 'weekly', days: [5], every: 2 }))).toBe('Every 2 weeks on Friday')
    expect(ruleText(rule({ freq: 'monthly', mday: 'last' }))).toBe('Every month on the last day')
    expect(ruleText(rule({ freq: 'daily' }))).toBe('Every day')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'date', end: '2027-01-31' }))).toBe('2 Nov 2026 → 31 Jan 2027')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'count', count: 12 }))).toBe('from 2 Nov 2026 · 12 runs')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'never' }))).toBe('from 2 Nov 2026 · no end date')
  })
  it('previews six runs and what comes after', () => {
    const p = recurPreview(rule({ freq: 'weekly', days: [1], every: 1, start: '2026-11-02', endMode: 'count', count: 8 }))
    expect([p.ok, p.count, p.first.length, p.first[0], p.more]).toEqual([true, '8 runs', 6, 'Mon 2 Nov', '+2 more · last Mon 21 Dec'])
    expect(recurPreview(rule({ freq: 'weekly', days: [], start: '2026-11-02' })).ok).toBe(false)
    expect(recurPreview(rule({ freq: 'daily', endMode: 'never' })).count).toBe('Runs until you end it')
  })
  it('goes to the database as it takes it, and back', () => {
    const r = rule({ freq: 'weekly', days: [5, 1], every: 2, start: '2026-11-02', endMode: 'count', count: 4 })
    expect(rulePayload(r)).toEqual({ freq: 'weekly', start: '2026-11-02', endMode: 'count', days: [1, 5], every: 2, count: 4 })
    expect(ruleFromRow({ ...rulePayload(r), start: '2026-11-02' })).toMatchObject({ freq: 'weekly', days: [1, 5], every: 2, endMode: 'count', count: 4 })
    expect(ruleFromRow({ freq: 'hourly' })).toBeNull()
  })
  it('starts from today, every Monday, to the end of the third month on', () => {
    expect(defaultRule('2026-10-23')).toMatchObject({ freq: 'weekly', days: [1], start: '2026-10-23', endMode: 'date', end: '2026-12-31' })
  })
})

describe('what a stage still needs', () => {
  const FORM = [
    { label: 'Post link', type: 'Text' as const }, { label: 'Checked', type: 'Checkbox' as const },
    { label: 'Read me', type: 'Note' as const }, { label: 'Items', type: 'Table' as const, cols: [{ name: 'Item', type: 'Text' as const }] },
  ]
  it('each field not filled in — No is an answer, a note is not asked for', () => {
    const rows = (...r: string[][]) => JSON.stringify(r)
    expect(missingWork(FORM, { notes: '', links: [], vals: {}, files: [] })).toEqual(['Post link', 'Checked', 'Items'])
    expect(missingWork(FORM, { notes: '', links: [], vals: { 'Post link': '  ', Checked: false, Items: rows(['']) }, files: [] })).toEqual(['Post link', 'Items'])
    expect(missingWork(FORM, { notes: '', links: [], vals: { 'Post link': 'https://x', Checked: true, Items: rows(['Banner'], ['']) }, files: [] })).toEqual([])
  })
  it('a quick task’s table: something in it, and every cell of the rows it came with', () => {
    const form: FormField[] = [{ label: 'Shot list', type: 'Table', cols: [{ name: 'Part', type: 'Text' }, { name: 'Visual', type: 'Text' }], rows: [['Opening', ''], ['Ending', '']] }]
    const left = (rows: string[][]) => missingWork(form, { notes: '', links: [], vals: { 'Shot list': JSON.stringify(rows) }, files: [] })
    expect(left([['Opening', 'Old sofa'], ['Ending', '']])).toEqual(['Shot list'])
    expect(left([['Opening', 'Old sofa'], ['Ending', 'Logo'], ['', '']])).toEqual([])
  })
  // 2026-12-27: a table of three blank rows kept the button grey once one was filled in — the page held rows the database had not.
  it('a table with a column asked for: on every row with something in it, a row left empty is nothing yet', () => {
    const form: FormField[] = [{ label: 'Shot list', type: 'Table', req: true, cols: [{ name: 'Visual', type: 'Text', req: true }, { name: 'Voice', type: 'Text' }] }]
    const left = (rows: string[][]) => missingWork(form, { notes: '', links: [], vals: { 'Shot list': JSON.stringify(rows) }, files: [] })
    expect([left([['', ''], ['', '']]), left([['Logo', ''], ['', ''], ['', '']]), left([['Logo', ''], ['', 'Voice only']])]).toEqual([['Shot list'], [], ['Shot list']])
    // Those it came with stay, empty or not.
    expect(filledRows([['Opening', ''], ['', ''], ['', ''], ['Extra', '']], 2)).toEqual([['Opening', ''], ['', ''], ['Extra', '']])
  })
  const FILE = (field: string | null) => ({ path: 'stage/x/a.png', name: 'a.png', size: 1, mime: 'image/png', field, by: 'Ali', at: null })
  it('a File field: a link or a file of its own (②b-2e)', () => {
    const form = [{ label: 'Final image', type: 'File' as const }]
    expect(missingWork(form, { notes: '', links: [], vals: {}, files: [] })).toEqual(['Final image'])
    expect(missingWork(form, { notes: '', links: [], vals: {}, files: [FILE(null)] })).toEqual(['Final image'])
    expect(missingWork(form, { notes: '', links: [], vals: {}, files: [FILE('Final image')] })).toEqual([])
    expect(missingWork(form, { notes: '', links: [], vals: { 'Final image': 'https://drive.google.com/x' }, files: [] })).toEqual([])
  })
  it('a stage with no field: a note, a file or a link', () => {
    // A choice naming a shared list (③d-2): read with its list — a text field never; a Multi-select's picks kept.
    expect(formFromRow([{ label: 'Location', type: 'Multi-select', list: 'Locations' }, { label: 'Topic', type: 'Text', list: 'Locations' }]))
      .toEqual([{ label: 'Location', type: 'Multi-select', list: 'Locations' }, { label: 'Topic', type: 'Text' }])
    expect(workFromRow({ vals: { Location: ['LRT', 3, 'Showroom'], Mood: 'Calm', Done: true, Junk: { x: 1 } } }).vals)
      .toEqual({ Location: ['LRT', 'Showroom'], Mood: 'Calm', Done: true })
    // A Multi-select with none picked (③d-2) is no answer.
    const multi: FormField[] = [{ label: 'Location', type: 'Multi-select', list: 'Locations' }]
    expect([missingWork(multi, { notes: '', links: [], vals: { Location: [] }, files: [] }), missingWork(multi, { notes: '', links: [], vals: { Location: ['LRT'] }, files: [] })])
      .toEqual([['Location'], []])
    expect(missingWork([], { notes: '', links: [], vals: {}, files: [] })).toEqual(['a note, a file or a link'])
    expect(missingWork([], { notes: '', links: [{ url: 'https://x', label: '' }], vals: {}, files: [] })).toEqual([])
    expect(missingWork([], { notes: '', links: [], vals: {}, files: [FILE(null)] })).toEqual([])
  })
})

describe('the stage form', () => {
  const ME = { id: 'me', group: 'SOCIAL MEDIA SPECIALIST' }
  const more = (name: string, who: string, patch: Partial<DraftStage> = {}): DraftStage =>
    ({ key: name, name, dept: '', who, sla: 1, appr: [], back: null, picText: '', form: [], ...patch })
  const three = (): DraftStage[] => [...starterStages(ME), more('Amend', 'p1', { appr: ['boss'], back: 0 }), more('Publish', 'p2')]

  it('starts with one stage, my first draft (2026-12-20)', () => {
    const s = starterStages(ME)
    expect(s.map(x => [x.name, x.who, x.appr, x.back])).toEqual([['First draft', 'me', [], null]])
    // Each stage's group is its person's People title (2026-10-24): mine, none until somebody is picked.
    expect(s.map(x => x.dept)).toEqual(['SOCIAL MEDIA SPECIALIST'])
    expect(starterStages(null)[0]).toMatchObject({ who: null, dept: '' })
    expect(stageProblems(s)).toEqual([])
    expect(stageProblems(starterStages(null))).toEqual(['A stage has no person'])
  })
  it('where changes go back to follows a move, and forgets a stage taken out', () => {
    const s = three()
    const moved = moveStage(s, 0, 2) // First draft to the end: Amend's "back to First draft" is no longer earlier
    expect(moved.map(x => [x.name, x.back])).toEqual([['Amend', null], ['Publish', null], ['First draft', null]])
    const kept = moveStage(s, 2, 0) // Publish to the front: Redesign still goes back to First draft, now the second
    expect(kept.map(x => [x.name, x.back])).toEqual([['Publish', null], ['First draft', null], ['Amend', 1]])
    expect(removeStage(s, 0).map(x => [x.name, x.back])).toEqual([['Amend', null], ['Publish', null]])
  })
  it('asks a name for each field, once', () => {
    const s = three()
    s[0].form = [{ label: 'A', type: 'Text' }, { label: 'A', type: 'Date' }]
    expect(stageProblems(s)).toEqual(['Each field needs its own name'])
  })
  it('goes to the database clean', () => {
    const s = three()
    s[0].name = '  First draft  '
    s[0].sla = 99
    expect(stagesPayload(s)[0]).toEqual({ name: 'First draft', dept: 'SOCIAL MEDIA SPECIALIST', who: 'me', sla: 30, appr: [],
      form: [{ label: 'Canva template link', type: 'Text' }, { label: 'Draft notes', type: 'Text' }], back: null })
  })

  // 2026-10-25 — ②a-5: 🔗 the PIC via link as a quick stage's level (the user's answer 52).
  it('🔗 the PIC as a level — either PIC or both — counted at the foot; what they read sent only on a stage of theirs', () => {
    const s = three()
    expect([isPicLevel(PIC_LEVEL), isPicLevel(PIC_BOTH), isPicLevel('boss'), picStages(s)]).toEqual([true, true, false, 0])
    s[0].appr = [PIC_LEVEL]
    s[0].picText = `  ${'x'.repeat(130)}  `
    s[1].appr = ['boss', PIC_BOTH]
    s[2].picText = 'not theirs'
    expect(picStages(s)).toBe(2)
    const out = stagesPayload(s)
    expect([out[0].appr, out[0].picText, out[1].appr, 'picText' in out[1], 'picText' in out[2]]).toEqual([['pic'], 'x'.repeat(120), ['boss', 'pic:all'], false, false])
  })
})

describe('slaFor: the due day picked, its working days worked out (2026-12-20)', () => {
  it('counts working days after the stage before; a weekend is the Monday after; 1 to 30', () => {
    expect(slaFor('2026-12-11', [1, 1], 0, '2026-12-14')).toBe(1) // Friday → Monday
    expect(slaFor('2026-12-11', [1, 1], 1, '2026-12-17')).toBe(3)
    expect(slaFor('2026-12-11', [1], 0, '2026-12-19')).toBe(6)
    expect(slaFor('2026-12-11', [1], 0, '2026-12-01')).toBe(1)
    expect(slaFor('2026-12-11', [1], 0, '2027-12-01')).toBe(30)
  })
})
