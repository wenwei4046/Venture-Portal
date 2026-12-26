import { describe, expect, it } from 'vitest'
import { defaultFinish } from './flow'
import {
  apprSummary, asRun, firstWfStage, insertWfStage, moveWfStage, newWfStage, removeWfStage, totalDays, wfStageFromRow, wfStagesPayload, wfWarnings, whoSummary,
  workflowBookFromRow, type WfStage,
} from './workflows'

// A workflow's stages as the database keeps them (2026-11-13): the shapes mkt_workflows() hands over, what the AI connector
// says of them (who, who approves, the warnings), and the shape a save sends. What Builder › Workflow changes is
// flow-doc.test.ts's. The database's side: tests/member-sql/validate-marketing-wf-builder-v2.mjs and -new-task.mjs.

const RACHEL = 'r0000000-0000-4000-8000-000000000001'
const DANIEL = 'r0000000-0000-4000-8000-000000000002'
const SITI = 'r0000000-0000-4000-8000-000000000003'
const names: Record<string, string> = { [RACHEL]: 'Rachel', [DANIEL]: 'Daniel', [SITI]: 'Siti' }
const nameOf = (id: string) => names[id] ?? '?'
const st = (sid: string, p: Partial<WfStage> = {}): WfStage =>
  ({ sid, name: sid, dept: 'content', who: { mode: 'assign', cands: [] }, sla: 1, appr: [], split: false, back: null, picText: '', ...p })

describe('reading the builder', () => {
  it('reads categories, groups and each template with its overdue rule, finish and last version', () => {
    const b = workflowBookFromRow({
      categories: [{ id: 'c1', name: 'Reels video', emoji: '🎞️', sort: 1 }],
      groups: [{ key: 'content', name: 'Content', hue: 295 }],
      workflows: [{
        id: 'w1', categoryId: 'c1', action: 'Reels video', tname: 'Full', promise: 10, rev: 3, version: 2, changed: true, live: 4,
        draft: [{ sid: 'sa00001', name: 'Script', dept: 'content', who: { mode: 'prev', cands: [SITI] }, sla: 2, appr: [{ ids: [RACHEL, DANIEL], rule: 'all' }] }],
        pubStages: [{ sid: 'sa00001', name: 'Script', sla: 1, appr: [{ kind: 'person', staff: RACHEL }] }], pubPromise: 9,
        overdue: { days: 3, notify: ['mm'], action: 'reassign', repeat: false }, finish: { celebration: 'cheers' },
      }],
    })
    expect(b.categories).toEqual([{ id: 'c1', name: 'Reels video', emoji: '🎞️', sort: 1 }])
    const t = b.templates[0]
    expect([t.category, t.categoryId, t.version, t.live]).toEqual(['Reels video', 'c1', 2, 4])
    // In use as the database says (20261207120000); a reader from before it says nothing — a published one counts as in use.
    expect(t.inUse).toBe(true)
    const inUse = workflowBookFromRow({ categories: [{ id: 'c1', name: 'R' }], workflows: [
      { id: 'a', categoryId: 'c1', version: 2, inUse: false }, { id: 'b', categoryId: 'c1', version: 0, inUse: true }, { id: 'c', categoryId: 'c1', version: 0 },
    ] }).templates.map(x => x.inUse)
    expect(inUse).toEqual([false, true, false])
    expect(t.draft[0].appr).toEqual([{ ids: [RACHEL, DANIEL], rule: 'all' }])
    expect(t.published).toEqual({ stages: [expect.objectContaining({ sid: 'sa00001', appr: [{ ids: [RACHEL], rule: 'any' }] })], promise: 9 })
    expect(t.overdue).toEqual({ days: 3, notify: ['mm'], action: 'reassign', repeat: false })
    expect(t.finish).toEqual({ ...defaultFinish('Reels video'), celebration: 'cheers' })
  })
  it('falls back to Marketing’s five groups, and gives a stage without a key one', () => {
    expect(workflowBookFromRow({}).groups.map(g => g.key)).toEqual(['content', 'social', 'design', 'ads', 'brand'])
    expect(wfStageFromRow({ name: 'x' }).sid).toMatch(/^s[a-z0-9]{6,}$/)
  })
})

describe('who, in the connector’s words', () => {
  it('approved by: & for everyone, / for any one, → between levels', () => {
    const s = st('sb00001', { appr: [{ ids: [RACHEL, DANIEL], rule: 'all' }, { ids: ['pic'], rule: 'any' }] })
    expect(apprSummary(s.appr, nameOf)).toBe('Rachel & Daniel → 🔗 PIC')
    expect(apprSummary([{ ids: [RACHEL, 'assign'], rule: 'any' }], nameOf)).toBe('Rachel / 👤 Picked at assignment')
    expect(apprSummary([], nameOf)).toBe('No approval')
  })
  it('who does it: the one named (2026-12-27), else whoever the task’s maker picks; a handoff by its shortlist', () => {
    expect(whoSummary(st('sc00001', { who: { mode: 'assign', cands: [SITI] } }), 0, false, nameOf)).toBe('Siti')
    expect(whoSummary(st('sc00002'), 0, false, nameOf)).toBe('👤 Chosen with the task')
    const h = st('sc00003', { who: { mode: 'prev', cands: [SITI] } })
    expect(whoSummary(h, 2, false, nameOf)).toBe("🔓 Stage 2's person picks · Siti")
    expect(whoSummary({ ...h, who: { mode: 'prev', cands: [] } }, 2, false, nameOf)).toBe('🔓 Handoff · shortlist empty')
  })
})

describe('warnings', () => {
  const handoff = st('se00001', { who: { mode: 'prev', cands: [] } })
  it('the four of them, each with the stage it is about', () => {
    const w = wfWarnings([st('sf00001', { sla: 4 }), handoff], false, 3)
    expect(w.map(x => [x.text, x.fix])).toEqual([
      ['Stage 2 · 🔓 handoff has no shortlist', { section: 'who', at: 1 }],
      ['Longer than product promise (5 > 3 days)', null],
      ['No approval in this workflow', { section: 'appr', at: 1 }],
    ])
    const pic = (sid: string) => st(sid, { appr: [{ ids: ['pic'], rule: 'any' }] })
    expect(wfWarnings([pic('sg00001'), pic('sg00002'), pic('sg00003')], false, null).map(x => [x.text, x.fix])).toEqual([['PIC approves 3+ times', { section: 'appr', at: 2 }]])
  })
  it('locked: the handoffs run as anyone to be picked, so no shortlist warning', () => {
    expect(wfWarnings([st('sh00001', { appr: [{ ids: [RACHEL], rule: 'any' }] }), handoff], true, null)).toEqual([])
    expect(asRun([handoff, st('si00001', { split: true })], true).map(x => [x.who.mode, x.split])).toEqual([['assign', false], ['assign', false]])
    expect(totalDays([st('sm00001', { sla: 2 }), st('sm00002', { sla: 3 })])).toBe(5)
  })
})

describe('stages added, moved, taken out', () => {
  const s = [st('sa', { name: 'A' }), st('sb', { name: 'B' }), st('sc', { name: 'C', back: 1 })]
  it('where changes go back to follows the stage it named', () => {
    expect(moveWfStage(s, 1, 0).map(x => [x.sid, x.back])).toEqual([['sb', null], ['sa', null], ['sc', 0]])
    expect(insertWfStage(s, 0, st('sn')).map(x => x.back)).toEqual([null, null, null, 2])
    expect(removeWfStage(s, 1).map(x => x.back)).toEqual([null, null])
    expect(moveWfStage(s, 2, 0)[0].back).toBeNull()
  })
  it('a new stage beside another takes its group; the first of a workflow made for a product: its category, the PIC approves', () => {
    expect(newWfStage(st('sx', { dept: 'ads' }))).toMatchObject({ name: 'New stage', dept: 'ads', sla: 1, appr: [] })
    expect(firstWfStage('Reels video')).toMatchObject({ name: 'Reels video', sla: 2, appr: [{ ids: ['pic'], rule: 'any' }] })
  })
})

describe('what a save sends', () => {
  it('the stage shape the database takes', () => {
    expect(wfStagesPayload([st('sp00001', { sla: 40, appr: [{ ids: ['pic'], rule: 'any' }] })])).toEqual([
      { sid: 'sp00001', name: 'sp00001', dept: 'content', who: { mode: 'assign', cands: [] }, sla: 30, appr: [{ ids: ['pic'], rule: 'any' }], split: false, back: null, picText: '' },
    ])
  })
})
