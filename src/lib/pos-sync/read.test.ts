import { describe, expect, it } from 'vitest'
import { answerOf, askedOf, MEDIA_BASE } from './read'

// What the 2990 POS asks for and what it is given (2026-12-27). The products themselves are the database's:
// tests/member-sql/validate-marketing-products-to-the-pos.mjs.

const V = 'a'.repeat(32)
const asked = (tag: string | null, query = '') => askedOf(`https://erp.example/api/pos/v1/products${query}`, new Headers(tag === null ? {} : { 'if-none-match': tag }))

describe('what the POS asks', () => {
  it('which answer it has put in, and which products it could not', () => {
    expect([asked(`"${V}"`), asked(`W/"${V}"`), asked(null)]).toEqual([{ have: V, not: [], homes: false }, { have: V, not: [], homes: false }, { have: null, not: [], homes: false }])
    expect(asked(`"${V}"`, '?not=m-1,m_2,,m-1,%27;drop').not).toEqual(['m-1', 'm_2'])
    expect(asked(null, `?not=${Array.from({ length: 700 }, (_, i) => `m${i}`).join(',')}`).not).toHaveLength(500)
  })
  it('whether it can show a product by its homes alone', () => {
    expect(['?homes=1', '?not=m-1&homes=1', '?homes=0', '?homes', ''].map(q => asked(null, q).homes)).toEqual([true, true, false, false, false])
  })
  it('anything else than a version of ours is none: a look by hand turns nothing', () => {
    expect(['*', 'latest', `"${V}x"`, ''].map(x => asked(x).have)).toEqual([null, null, null, null])
  })
})

describe('what it is given', () => {
  it('the products, where their photos are, and what was taken back', () => {
    expect(answerOf({ version: V, series: [{ series: 1 }], products: [{ modelId: 'm-1' }], gone: ['m-2', 7] })).toEqual({
      status: 200, version: V, body: { version: V, mediaBase: MEDIA_BASE, series: [{ series: 1 }], products: [{ modelId: 'm-1' }], gone: ['m-2'] },
    })
  })
  it('that nothing changed; that it is held off; and nothing where the database said something else', () => {
    expect([answerOf({ version: V, same: true }), answerOf({ off: true })]).toEqual([{ status: 304, version: V }, { status: 503 }])
    expect([null, {}, { version: 'x', same: true }, { version: V }, { version: V, products: [], gone: [] }].map(answerOf)).toEqual([null, null, null, null, null])
  })
})
