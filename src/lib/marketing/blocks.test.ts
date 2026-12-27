import { describe, expect, it } from 'vitest'
import { cellsOf, linkOf } from './blocks'

describe('a canvas’s blocks', () => {
  it('a table’s cells, kept as tabs and lines', () => {
    expect(cellsOf('a\tb\nc')).toEqual([['a', 'b'], ['c', '']])
    expect(cellsOf(undefined)).toEqual([['']])
  })
  it('only a web address opens', () => {
    expect([linkOf(' https://x.com/a '), linkOf('javascript:alert(1)'), linkOf('x.com')]).toEqual(['https://x.com/a', null, null])
  })
})
