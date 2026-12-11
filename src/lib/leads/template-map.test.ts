import { describe, expect, it } from 'vitest'
import type { TemplateStep } from './template'
import { NODE, edgePath, extOf, layoutColumns, mapPlaced, mapRows, nodeHeight, placeMissing, placesHold, rowPort, sizeLabel, typeOf } from './template-map'

const q = (id: string, nexts: string[]): TemplateStep => ({ id, kind: 'question', text: 'Pick', buttons: nexts.map((n, i) => ({ label: `O${i}`, next: n })) })
const m = (id: string, next = '', kind: TemplateStep['kind'] = 'message'): TemplateStep => ({ id, kind, text: 'Hi', next })

describe('the reference’s step types', () => {
  it('names the runner’s kinds as the reference does', () => {
    expect(['question', 'text', 'phone', 'message', 'handoff', 'ai'].map(k => typeOf(k as TemplateStep['kind']).label))
      .toEqual(['Buttons', 'Types an answer', 'Gives a phone', 'Send a file', 'Hand to a person', 'AI Agent'])
  })
  it('gives options rows to Buttons, none to a person or the AI, Then to the rest', () => {
    expect(mapRows(q('a', ['b', '']))).toEqual([{ slot: 0, label: 'O0', to: 'b', edit: true }, { slot: 1, label: 'O1', to: '', edit: true }])
    expect(mapRows(m('a', '', 'handoff'))).toEqual([])
    expect(mapRows(m('a', 'b', 'phone'))).toEqual([{ slot: 'next', label: 'Then', to: 'b', edit: false }])
  })
  it('sizes a node as nodeH does', () => {
    expect(nodeHeight(q('a', ['', '', '']))).toBe(2 + 40 + 62 + 3 * 30 + 30 + 6)
    expect(nodeHeight(m('a', '', 'ai'))).toBe(2 + 40 + 62 + 6)
    expect(nodeHeight(m('a'))).toBe(2 + 40 + 62 + 30 + 6)
  })
})

describe('the map’s columns', () => {
  const steps = [q('w', ['s', 't', 'p']), q('s', ['ph']), q('t', ['ph']), m('ph', 'cat', 'phone'), m('cat', 'p'), m('p', '', 'handoff')]
  it('puts each step in the column of its longest way from the first, stacked from the top', () => {
    const at = layoutColumns(steps)
    expect(at.w).toEqual({ x: 40, y: 40 })
    expect([at.s.x, at.t.x]).toEqual([360, 360])
    expect(at.t.y).toBe(40 + nodeHeight(steps[1]) + 40)
    expect(at.ph.x).toBe(680)
    expect(at.cat.x).toBe(1000)
    expect(at.p.x).toBe(1320)
  })
  it('keeps kept places only when every step has one and none overlap', () => {
    expect(placesHold(steps)).toBe(false)
    const laid = mapPlaced(steps)
    expect(placesHold(laid)).toBe(true)
    expect(mapPlaced(laid)).toBe(laid)
    const clash = laid.map((s, i) => (i === 1 ? { ...s, pos: { ...laid[0].pos! } } : s))
    expect(placesHold(clash)).toBe(false)
  })
  it('leaves a row from the node’s right, at the row’s middle', () => {
    const [w] = mapPlaced(steps)
    expect(rowPort(w, 1)).toEqual({ x: 40 + NODE.w, y: 40 + 1 + 40 + 62 + 30 + 15 })
  })
})

describe('a step with no place (2026-11-03 — New template, then Flow map: “This page didn’t load”)', () => {
  const welcome: TemplateStep = { id: 's1', kind: 'question', name: 'Welcome', text: 'Hi', buttons: [{ label: 'Option 1', next: '' }] }
  it('a new template’s only step gets a place', () => {
    const [w] = placeMissing([welcome])
    expect(w.pos).toEqual({ x: NODE.start, y: NODE.start })
  })
  it('kept places stay; one without goes under everything drawn, in the first column', () => {
    const a: TemplateStep = { ...welcome, pos: { x: 400, y: 100 } }
    const b: TemplateStep = { id: 's2', kind: 'message', text: 'x', next: '' }
    const out = placeMissing([a, b])
    expect(out[0]).toBe(a)
    expect(out[1].pos).toEqual({ x: NODE.start, y: 100 + nodeHeight(a) + NODE.gap })
    expect(placesHold(out)).toBe(true)
  })
  it('every step placed: the same array back', () => {
    const steps = mapPlaced([welcome])
    expect(placeMissing(steps)).toBe(steps)
  })
})

describe('the line', () => {
  it('goes out, turns with rounded corners and comes in', () => {
    expect(edgePath(0, 0, 100, 40)).toBe('M0,0 L20,0 Q28,0 28,8 L28,32 Q28,40 36,40 L100,40')
    // A straight line keeps the reference's flat corner at the turn point.
    expect(edgePath(0, 0, 100, 0)).toBe('M0,0 L20,0 Q28,0 36,0 L100,0')
  })
  it('goes round the back when the target is behind', () => {
    expect(edgePath(100, 0, 0, 100).startsWith('M100,0 L120,0 Q128,0 128,8')).toBe(true)
  })
})

describe('files', () => {
  it('writes the type and size as the tile does', () => {
    expect(extOf('2990s catalogue Oct 2026.pdf')).toBe('PDF')
    expect(extOf('price.xlsx')).toBe('XLSX')
    expect(sizeLabel(2_400_000)).toBe('2.3 MB')
    expect(sizeLabel(300)).toBe('1 KB')
  })
})

describe('layoutColumns with loops (2026-12-11)', () => {
  it('a step that leads back does not push the next ones further right', () => {
    const q = (id: string, to: string[]) => ({ id, kind: 'question', name: id, text: '', buttons: to.map(n => ({ label: n || 'end', next: n })) }) as unknown as Parameters<typeof layoutColumns>[0][number]
    const steps = [q('a', ['b']), q('b', ['c', 'a']), q('c', ['b', ''])]
    const at = layoutColumns(steps)
    expect([at.a.x, at.b.x, at.c.x]).toEqual([NODE.start, NODE.start + NODE.colStep, NODE.start + 2 * NODE.colStep])
  })
  it('places with a wide empty band are laid out again', () => {
    const q = (id: string, x: number) => ({ id, kind: 'message', name: id, text: '', next: '', pos: { x, y: 40 } }) as unknown as Parameters<typeof placesHold>[0][number]
    expect(placesHold([q('a', 40), q('b', 360)])).toBe(true)
    expect(placesHold([q('a', 40), q('b', 11560)])).toBe(false)
  })
})
