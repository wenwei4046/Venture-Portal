import { describe, expect, it } from 'vitest'
import { answerOf, askedOf } from './product-photos'

// The photos of 2990's products as the Houzs ERP asks for them (contract §17, 2027-01-02): what a question says, and what the answer is.
const V = 'a'.repeat(32)
const at = (q: string) => askedOf(`https://erp.example/api/erp/v1/product-photos${q}`)
const M = '11111111-1111-4111-8111-111111111111'

describe('askedOf', () => {
  it('the list that is in place there, and the products it could not put in', () => {
    expect(at('')).toEqual({ have: null, not: [] })
    expect(at(`?have=${V}&not=${M}, m-2,${M}`)).toEqual({ have: V, not: [M, 'm-2'] })
  })
  it('anything else says nothing', () => {
    expect(at(`?have=${V}0&not=a b,<x>,${'y'.repeat(65)},`)).toEqual({ have: null, not: [] })
    expect(at(`?not=${Array.from({ length: 900 }, (_, i) => `m${i}`).join(',')}`).not).toHaveLength(500)
  })
})

describe('answerOf', () => {
  const photo = { modelId: M, photoId: 'p-1', mime: 'image/jpeg', bytes: 9 }
  it('the list, by ids alone; one taken off has none; nothing newer; held off', () => {
    expect(answerOf({ version: V, photos: [{ ...photo, path: 'SECRET', name: 'SECRET' }, { modelId: 'm-2', photoId: null, mime: null, bytes: null }], note: 'SECRET' })).toEqual({
      status: 200, body: { version: V, photos: [photo, { modelId: 'm-2', photoId: null, mime: null, bytes: null }] },
    })
    expect(answerOf({ version: V, same: true })).toEqual({ status: 200, body: { version: V, same: true } })
    expect(answerOf({ off: true })).toEqual({ status: 503 })
  })
  it('what is not whole is no answer', () => {
    for (const v of [null, {}, { version: 'x', photos: [] }, { version: V }, { version: V, photos: [photo, {}] }, { version: V, photos: [null] }]) expect(answerOf(v)).toBeNull()
  })
})
