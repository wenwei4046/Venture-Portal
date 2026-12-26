import { describe, expect, it } from 'vitest'
import { canvasFromRow, canvasPayload, ensureStageSections, renameStageSection, withType, type CanvasField, type WfCanvas } from './canvas'

// A workflow's canvas (Workflow Builder 2a, 2026-11-13): the only place fields are defined — every field and table
// column names the stage that fills it in by the stage's key, so stages renamed or moved keep their fields. The
// database's side: tests/member-sql/validate-marketing-wf-builder-v2.mjs.

const STAGES = [{ sid: 'sscript', name: 'Script' }, { sid: 'sedit00', name: 'Edit' }, { sid: 'sfinal0', name: 'Final' }]
const field = (p: Partial<CanvasField> = {}): CanvasField => ({ id: 'f1', label: 'Body', type: 'Text', stage: 'sscript', req: true, pic: true, ...p })
const CANVAS: WfCanvas = {
  req: { pic: true },
  sections: [
    { id: 'xs', emoji: '🎯', title: 'Script', stage: 'sscript', locked: false, req: true, pic: true, fields: [
      field(),
      field({ id: 'ft', label: 'Shots', type: 'Table', req: false, cols: [
        { id: 'k1', name: 'Shot', type: 'Text', stage: 'sscript', req: true, pic: true },
        { id: 'k2', name: 'Edit notes (internal)', type: 'Text', stage: 'sedit00', req: false, pic: false },
      ], rows: [['Opening', '']] }),
    ] },
    { id: 'xn', emoji: '📝', title: 'Notes', stage: null, locked: false, req: false, pic: false, fields: [field({ id: 'fn', label: 'Notes', stage: 'sfinal0', pic: false })] },
  ],
}

describe('the canvas as the database keeps it', () => {
  it('reads and writes the same shape — ids, stages by key, a table’s columns with their own stage', () => {
    const back = canvasFromRow(canvasPayload(CANVAS))
    expect(back).toEqual(CANVAS)
    expect(canvasFromRow({ sections: [{ fields: [{ label: 'x', type: 'Video' }, { label: 'n', type: 'Note', req: true }] }] }).sections[0].fields)
      .toEqual([expect.objectContaining({ label: 'n', type: 'Note', req: false })])
  })
})

describe('the stages change, the canvas follows', () => {
  it('a stage with no section gets one after the stage before’s', () => {
    const c = ensureStageSections(CANVAS, [...STAGES.slice(0, 2), { sid: 'snew000', name: 'Thumbnail' }, STAGES[2]])
    expect(c.sections.map(s => [s.title, s.stage])).toEqual([['Script', 'sscript'], ['Edit', 'sedit00'], ['Thumbnail', 'snew000'], ['Final', 'sfinal0'], ['Notes', null]])
    expect(ensureStageSections(c, STAGES)).toBe(c)
  })
  it('renamed, its section follows — one called something else keeps its own name', () => {
    expect(renameStageSection(CANVAS, 'sscript', 'Script', 'Scripting').sections[0].title).toBe('Scripting')
    expect(renameStageSection(CANVAS, 'sscript', 'Other', 'X')).toBe(CANVAS)
  })
})

describe('blocks (2026-12-20)', () => {
  const block = (p: Partial<CanvasField>): CanvasField => field({ type: 'Note', req: false, pic: false, ...p })
  const sec = (fields: CanvasField[]): WfCanvas => ({ ...CANVAS, sections: [{ ...CANVAS.sections[0], fields }] })
  it('are notes whose words go whole beside a one-line name — read back as written', () => {
    const c = sec([block({ id: 'b1', label: 'Line one\nLine two', block: 'callout' }), block({ id: 'b2', label: '', block: 'divider' }),
      block({ id: 'b3', label: 'More', block: 'toggle', body: 'Inside' })])
    const sent = (canvasPayload(c).sections as { fields: Record<string, unknown>[] }[])[0].fields
    expect(sent.map(f => [f.label, f.type, f.req])).toEqual([['Line one Line two', 'Note', false], ['Divider', 'Note', false], ['More', 'Note', false]])
    expect(sent[0].block).toEqual({ kind: 'callout', text: 'Line one\nLine two', body: '' })
    expect(canvasFromRow(canvasPayload(c))).toEqual(c)
  })
  it('made a field, one is a block no more', () => {
    const f = withType(block({ label: 'x', block: 'toggle', body: 'y' }), 'Text')
    expect([f.block, f.body]).toEqual([undefined, undefined])
  })
})

describe('fields', () => {
  it('a new kind: a table gets a column, a choice its options, a note is never required', () => {
    expect(withType(field(), 'Table').cols).toHaveLength(1)
    expect(withType(field(), 'Select').opts).toEqual([])
    expect(withType(field(), 'Note').req).toBe(false)
    expect(withType(withType(field(), 'Table'), 'Text').cols).toBeUndefined()
  })
})
