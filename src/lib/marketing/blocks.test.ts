import { describe, expect, it } from 'vitest'
import { bodyOf, cellsOf, linesOf, linkOf, noteBlockOf, numberAt, shortcutOf } from './blocks'

describe('a canvas’s blocks', () => {
  it('a table’s cells, kept as tabs and lines', () => {
    expect(cellsOf('a\tb\nc')).toEqual([['a', 'b'], ['c', '']])
    expect(bodyOf([['a\tx', 'b'], ['c', '']])).toBe('a x\tb\nc\t')
    expect(cellsOf(undefined)).toEqual([['']])
  })
  it('only a web address opens', () => {
    expect([linkOf(' https://x.com/a '), linkOf('javascript:alert(1)'), linkOf('x.com')]).toEqual(['https://x.com/a', null, null])
  })
  it('numbers count from 1 in each run; Markdown turns a line', () => {
    const l = [{ block: 'number' as const }, { block: 'number' as const }, { block: 'text' as const }, { block: 'number' as const }]
    expect([0, 1, 3].map(i => numberAt(l, i))).toEqual([1, 2, 1])
    expect([shortcutOf('- '), shortcutOf('1. '), shortcutOf('## '), shortcutOf('hi')]).toEqual(['bullet', 'number', 'h2', null])
  })
  it('words pasted in: a block a line', () => {
    expect(linesOf('# Plan\r\n- one\n2) two\nrest\n')).toEqual([
      { block: 'h1', label: 'Plan' }, { block: 'bullet', label: 'one' }, { block: 'number', label: 'two' }, { block: 'text', label: 'rest' }])
  })
  it('read from a draft or from the database; a kind it does not know is none', () => {
    expect(noteBlockOf({ type: 'Note', block: 'h1', label: 'A' })).toEqual({ kind: 'h1', text: 'A', body: '' })
    expect(noteBlockOf({ type: 'Note', label: 'A', block: { kind: 'toggle', text: 'B', body: 'C' } })).toEqual({ kind: 'toggle', text: 'B', body: 'C' })
    expect([noteBlockOf({ type: 'Note', block: { kind: 'video' } }), noteBlockOf({ type: 'Text', block: 'h1' })]).toEqual([null, null])
  })
})
