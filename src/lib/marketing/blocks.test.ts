import { describe, expect, it } from 'vitest'
import { bodyOf, cellsOf, linkOf, numberAt } from './blocks'

describe('a canvas’s blocks', () => {
  it('a table’s cells, kept as tabs and lines', () => {
    expect(cellsOf('a\tb\nc')).toEqual([['a', 'b'], ['c', '']])
    expect(bodyOf([['a\tx', 'b'], ['c', '']])).toBe('a x\tb\nc\t')
    expect(cellsOf(undefined)).toEqual([['']])
  })
  it('only a web address opens', () => {
    expect([linkOf(' https://x.com/a '), linkOf('javascript:alert(1)'), linkOf('x.com')]).toEqual(['https://x.com/a', null, null])
  })
  it('numbers count from 1 in each run', () => {
    const l = [{ block: 'number' as const }, { block: 'number' as const }, { block: 'text' as const }, { block: 'number' as const }]
    expect([0, 1, 3].map(i => numberAt(l, i))).toEqual([1, 2, 1])
  })
})
