import { describe, expect, it } from 'vitest'
import { insert, placeOf, putBack } from './put-back'

// 2026-12-27 — something taken out of a list and given back: it stands where it stood, among whatever is there by then.

const key = (x: string) => x[0]

describe('given back', () => {
  it('after the last of those that stood before it', () => {
    expect([placeOf(['a', 'c'], ['a', 'b', 'c'], 'b'), placeOf(['c', 'a'], ['a', 'b', 'c'], 'b'), placeOf(['c'], ['a', 'b', 'c'], 'a'), placeOf([], ['a'], 'a')]).toEqual([1, 2, 0, 0])
    expect(insert(['a', 'c'], 1, 'b')).toEqual(['a', 'b', 'c'])
    expect(putBack(['a!', 'c', 'n'], ['a', 'b', 'c'], 'b', key)).toEqual(['a!', 'b', 'c', 'n'])
  })
  it('there already, or never there: as it is', () => {
    expect([putBack(['a', 'b!'], ['a', 'b'], 'b', key), putBack(['a'], ['a', 'b'], 'x', key)]).toEqual([['a', 'b!'], ['a']])
  })
})
