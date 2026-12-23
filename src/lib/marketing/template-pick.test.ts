import { describe, expect, it } from 'vitest'
import { formFromDraft, type NewForm } from './drafts'
import { refOf, stagesOfTemplate, templatePicksFromRow } from './template-pick'
import { picStages, stageProblems, stagesPayload } from './tasks'

// 2026-12-24 — New Project from a workflow template: a stage each, none of its rules lost on the way.
const row = {
  id: 'w1', category: 'Video', name: 'Standard', emoji: '🎬', version: 2,
  stages: [
    { sid: 'sa', name: 'Scripting', dept: 'social', who: { mode: 'assign', cands: [] }, sla: 2, appr: [{ ids: ['r', 'd'], rule: 'all' }], back: null, picText: '' },
    { sid: 'sb', name: 'Edit', dept: 'design', who: { mode: 'prev', cands: ['ali', 'gone'] }, sla: 3, appr: [{ ids: ['assign'], rule: 'any' }, { ids: ['pic'], rule: 'any' }], back: 0, picText: 'Your video' },
    { sid: 'sc', name: 'Post', dept: 'social', who: { mode: 'assign', cands: ['ali', 'mei'] }, sla: 1, appr: [{ ids: ['next'], rule: 'any' }], back: null, picText: '' },
  ],
  canvas: { sections: [
    { id: 'x1', title: 'Script', stage: 'sa', req: true, pic: false, fields: [
      { id: 'f1', label: 'Hook', type: 'Text', stage: 'sa', req: false, pic: true },
      { id: 'f2', label: 'Shots', type: 'Table', stage: 'sa', req: true, pic: true, cols: [{ id: 'k1', name: 'Shot', type: 'Text', stage: 'sa' }, { id: 'k2', name: 'Cut', type: 'Checkbox', stage: 'sb' }], rows: [['Wide', '']] },
      { id: 'f3', label: 'Link', type: 'Text', stage: 'sb', req: false, pic: true }] }] },
}
const people = [{ id: 'ali', first: 'Ali', hint: '', group: 'VIDEOGRAPHER' }, { id: 'mei', first: 'Mei', hint: '', group: 'DESIGNER' }]
const [t] = templatePicksFromRow([row, { id: 'w2', version: 1, stages: [] }])
const stages = stagesOfTemplate(t, people)

describe('a task from a workflow template', () => {
  it('lays out every stage: days, approvals, the field with its section’s ⭐ and 👁', () => {
    expect(stages.map(s => [s.name, s.sla, s.who, s.dept, s.back])).toEqual([['Scripting', 2, null, '', null], ['Edit', 3, 'ali', 'VIDEOGRAPHER', 0], ['Post', 1, null, '', null]])
    expect(stages[0].form[0]).toMatchObject({ id: 'f1', section: 'x1', sectionTitle: 'Script', req: true, pic: false })
    expect(picStages(stages)).toBe(1)
    expect(refOf(t)).toEqual({ id: 'w1', version: 2, name: 'Video · Standard' })
  })
  it('says what is still to pick', () => {
    expect(stageProblems(stages)).toEqual(['A stage has no person', 'Stage 2 (Edit): pick who approves it'])
    const twice = stages.map((s, i) => (i ? s : { ...s, levels: [{ ids: ['r'], rule: 'any' as const }, { ids: ['r'], rule: 'any' as const }] }))
    expect(stageProblems(twice)).toContain('Stage 1 (Scripting): somebody approves on two levels')
  })
  it('sends “everyone approves” as it is, the preset rows and each column’s stage', () => {
    const p = stagesPayload(stages)
    expect(p[0]).toMatchObject({ sid: 'sa', appr: [{ ids: ['r', 'd'], rule: 'all' }] })
    expect(p[1]).toMatchObject({ picText: 'Your video', back: 0 })
    // Nobody comes after the last stage.
    expect(p[2].appr).toEqual([])
    expect((p[0].form as Record<string, unknown>[])[1]).toMatchObject({ rows: [['Wide', '']], cols: [{ id: 'k1', stage: 'sa' }, { id: 'k2', stage: 'sb' }] })
    // Its stage taken out: the column is the field's own stage's.
    const cols = (stagesPayload([stages[0], stages[2]])[0].form as { cols?: { stage?: string }[] }[])[1].cols
    expect(cols?.map(c => c.stage)).toEqual(['sa', undefined])
  })
  it('a draft puts it all back', () => {
    const blank = { sub: 's', stages: [], template: null, minutes: {}, rule: {}, notify: [], source: null, amounts: {} } as unknown as NewForm
    const back = formFromDraft(JSON.parse(JSON.stringify({ stages, template: refOf(t) })), blank)
    expect(back.template).toEqual(refOf(t))
    expect(stagesPayload(back.stages)).toEqual(stagesPayload(stages))
    expect(back.stages[2].cands).toEqual(['ali', 'mei'])
    expect(formFromDraft({ stages: [] }, blank).template).toBeNull()
  })
})
