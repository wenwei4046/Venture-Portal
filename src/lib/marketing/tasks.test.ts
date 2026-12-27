import { describe, expect, it } from 'vitest'
import missing from '../../../tests/member-sql/marketing-missing.json'
import { filledRows, formFromRow, isLink, isPicLevel, missingWork, PIC_BOTH, PIC_LEVEL, picStages, stageDates, stagesPayload, workFromRow, type DraftStage, type FormField, type StageWork } from './tasks'
import { everyNote, everyOf, everyRule, periodText, ruleFromRow, rulePayload, ruleText, type RecurRule } from './recur'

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

// The days a rule opens its runs on are the database's (mkt_recur_days, held in validate-marketing-tasks.mjs and -new-task.mjs).
describe('a recurring rule', () => {
  const rule = (r: Partial<RecurRule>): RecurRule =>
    ({ freq: 'weekly', days: [1], every: 1, mday: '1', start: '2026-11-02', endMode: 'date', end: '2027-01-31', count: 12, ...r })
  it('says itself in words', () => {
    expect(ruleText(rule({ freq: 'weekly', days: [3, 1], every: 1 }))).toBe('Every week on Monday, Wednesday')
    expect(ruleText(rule({ freq: 'weekly', days: [5], every: 2 }))).toBe('Every 2 weeks on Friday')
    expect(ruleText(rule({ freq: 'monthly', mday: 'last' }))).toBe('Every month on the last day')
    expect(ruleText(rule({ freq: 'daily' }))).toBe('Every day')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'date', end: '2027-01-31' }))).toBe('2 Nov 2026 → 31 Jan 2027')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'count', count: 12 }))).toBe('from 2 Nov 2026 · 12 runs')
    expect(periodText(rule({ start: '2026-11-02', endMode: 'never' }))).toBe('from 2 Nov 2026 · no end date')
  })
  it('goes to the database as it takes it, and back', () => {
    const r = rule({ freq: 'weekly', days: [5, 1], every: 2, start: '2026-11-02', endMode: 'count', count: 4 })
    expect(rulePayload(r)).toEqual({ freq: 'weekly', start: '2026-11-02', endMode: 'count', days: [1, 5], every: 2, count: 4 })
    expect(ruleFromRow({ ...rulePayload(r), start: '2026-11-02' })).toMatchObject({ freq: 'weekly', days: [1, 5], every: 2, endMode: 'count', count: 4 })
    expect(ruleFromRow({ freq: 'hourly' })).toBeNull()
  })
  // 2026-12-27 — New Task is one window: a task repeats on the day it is first due.
  it('New Task’s four, each from the day it is first due — and read back', () => {
    const friday = '2026-12-25'
    expect((['day', 'week', 'two', 'month'] as const).map(v => ruleText(everyRule(v, friday, '2026-12-24')))).toEqual([
      'Every working day', 'Every week on Friday', 'Every 2 weeks on Friday', 'Every month on the 25th',
    ])
    expect((['day', 'week', 'two', 'month'] as const).map(v => everyOf(everyRule(v, friday, '2026-12-24')))).toEqual(['day', 'week', 'two', 'month'])
    expect((['day', 'week', 'two', 'month'] as const).map(v => everyNote(v, friday))).toEqual([undefined, 'Fri', 'Fri', 'Day 25'])
    // From today, with no end; the first due day goes with it, and what the database made of it comes back.
    expect(rulePayload(everyRule('month', '2027-01-31', '2026-12-24'))).toEqual({ freq: 'monthly', start: '2026-12-24', endMode: 'never', mday: '31', first: '2027-01-31' })
    expect(ruleFromRow({ ...rulePayload(everyRule('week', friday, '2026-12-24')), lead: 3 })).toMatchObject({ days: [5], first: friday, lead: 3 })
  })
  it('one it does not make — every 4 weeks, two weekdays — is none of the four', () => {
    expect([everyOf(rule({ every: 4 })), everyOf(rule({ days: [1, 3] })), everyOf(rule({ freq: 'daily' })), everyOf(rule({ freq: 'monthly', mday: 'last' }))])
      .toEqual([null, null, 'day', 'month'])
  })
})

describe('what a stage still needs', () => {
  const FORM = [
    { label: 'Post link', type: 'Text' as const }, { label: 'Checked', type: 'Checkbox' as const },
    { label: 'Read me', type: 'Note' as const }, { label: 'Items', type: 'Table' as const, cols: [{ name: 'Item', type: 'Text' as const }] },
  ]
  // Loo, 28 Dec 2026 (A3, A4): the page and the database say the same, held to one list (validate-marketing-what-is-missing.mjs holds mkt_stage_missing to it).
  it.each(missing.map(c => [c.it, c] as const))('%s', (_, c) => {
    const { vals = {}, links = [], files = [], notes = '' } = c.work as Partial<StageWork>
    expect(missingWork(c.form as unknown as FormField[], { vals, links, files, notes }, c.sid ?? null)).toEqual(c.says)
  })
  it('a link: https, a place, no blank', () => {
    expect(['https://instagram.com/p/abc', ' https://x.my/1?a=b#c ', 'https://vt.tiktok.com', 'HTTPS://WWW.X.MY'].map(isLink)).toEqual([true, true, true, true])
    expect(['http://x.my/1', 'instagram.com/p/abc', 'ftp://x.my', 'https://a b.my', 'https://asdf', 'https://', 'TEST not a link', ''].map(isLink)).toEqual(Array(8).fill(false))
  })
  it('each field not filled in — No is an answer, a note is not asked for', () => {
    const rows = (...r: string[][]) => JSON.stringify(r)
    expect(missingWork(FORM, { notes: '', links: [], vals: {}, files: [] })).toEqual(['Post link', 'Checked', 'Items'])
    expect(missingWork(FORM, { notes: '', links: [], vals: { 'Post link': '  ', Checked: false, Items: rows(['']) }, files: [] })).toEqual(['Post link', 'Items'])
    expect(missingWork(FORM, { notes: '', links: [], vals: { 'Post link': 'https://x', Checked: true, Items: rows(['Banner'], ['']) }, files: [] })).toEqual([])
  })
  it('a quick task’s table: something in it, and every cell of the rows it came with', () => {
    const form: FormField[] = [{ label: 'Shot list', type: 'Table', cols: [{ name: 'Part', type: 'Text' }, { name: 'Visual', type: 'Text' }], rows: [['Opening', ''], ['Ending', '']] }]
    const left = (rows: string[][]) => missingWork(form, { notes: '', links: [], vals: { 'Shot list': JSON.stringify(rows) }, files: [] })
    expect(left([['Opening', 'Old sofa'], ['Ending', '']])).toEqual(['Shot list (Ending, Visual)'])
    expect(left([['Opening', 'Old sofa'], ['Ending', 'Logo'], ['', '']])).toEqual([])
  })
  // 2026-12-27: a table of three blank rows kept the button grey once one was filled in — the page held rows the database had not.
  it('a table with a column asked for: on every row with something in it, a row left empty is nothing yet', () => {
    const form: FormField[] = [{ label: 'Shot list', type: 'Table', req: true, cols: [{ name: 'Visual', type: 'Text', req: true }, { name: 'Voice', type: 'Text' }] }]
    const left = (rows: string[][]) => missingWork(form, { notes: '', links: [], vals: { 'Shot list': JSON.stringify(rows) }, files: [] })
    expect([left([['', ''], ['', '']]), left([['Logo', ''], ['', ''], ['', '']]), left([['Logo', ''], ['', 'Voice only']])]).toEqual([['Shot list'], [], ['Shot list (row 2, Visual)']])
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

describe('the stages as they are sent', () => {
  const more = (name: string, who: string, patch: Partial<DraftStage> = {}): DraftStage =>
    ({ key: name, name, dept: '', who, sla: 1, appr: [], back: null, picText: '', form: [], ...patch })
  const three = (): DraftStage[] => [
    more('First draft', 'me', { dept: 'SOCIAL MEDIA SPECIALIST', form: [{ label: 'Canva template link', type: 'Text' }] }), more('Amend', 'p1', { appr: ['boss'], back: 0 }), more('Publish', 'p2'),
  ]

  it('goes to the database clean', () => {
    const s = three()
    s[0].name = '  First draft  '
    s[0].sla = 99
    expect(stagesPayload(s)[0]).toEqual({ name: 'First draft', dept: 'SOCIAL MEDIA SPECIALIST', who: 'me', sla: 30, appr: [],
      form: [{ label: 'Canva template link', type: 'Text' }], back: null })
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
