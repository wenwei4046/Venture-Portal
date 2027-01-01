import { describe, expect, it } from 'vitest'
import type { CampOffer } from './campaigns'
import { clashes, nothing, offersKept, partsOf, patchOf, rebase, withoutRefused, type CampFields } from './campaign-edit'

// 2026-12-27 — Marketing View v2, note 10: a campaign's page keeps every change at once, only what changed; two people at
// once lose nothing.

const offer = (id: string, text: string, more: Partial<CampOffer> = {}): CampOffer => ({ id, kind: 'discount', text, value: null, stock: null, min: null, ...more })
const WAS: CampFields = {
  name: 'CNY sofas', theme: 'A new sofa', kind: 'festive', products: [{ id: 'model:a', name: 'Lotti' }, { name: 'Shelf' }], offers: [offer('o1', 'RM 500 off'), offer('o2', 'Free delivery')],
  from: '2026-12-29', until: '2027-02-05', told: false,
}
const on = (v: Partial<CampFields>): CampFields => ({ ...WAS, ...v })

describe('what is sent', () => {
  it('the switch for the AI by itself; two people at once: whoever moved it wins, and nobody else’s change is lost', () => {
    expect(patchOf(WAS, on({ told: true }))).toEqual({ told: true })
    expect(patchOf(on({ told: true }), on({ told: false }))).toEqual({ told: false })
    expect(rebase(on({ name: 'CNY' }), WAS, on({ told: true }))).toMatchObject({ name: 'CNY', told: true })
    expect(rebase(on({ told: true }), WAS, on({ theme: 'Warm' }))).toMatchObject({ theme: 'Warm', told: true })
  })
  it('nothing while nothing changed — a space typed is no change', () => {
    expect(nothing(patchOf(WAS, WAS))).toBe(true)
    expect(nothing(patchOf(WAS, on({ name: ' CNY  sofas ', theme: 'A new sofa ' })))).toBe(true)
  })

  it('only what changed', () => {
    expect(patchOf(WAS, on({ theme: 'A new  sofa for the reunion' }))).toEqual({ theme: 'A new sofa for the reunion' })
    expect(patchOf(WAS, on({ kind: 'launch' }))).toEqual({ kind: 'launch' })
    expect(patchOf(WAS, on({ until: '2027-02-06' }))).toEqual({ from: '2026-12-29', until: '2027-02-06' })
    expect(patchOf(WAS, on({ products: [WAS.products[1]] }))).toEqual({ products: [{ name: 'Shelf' }] })
    expect(patchOf(WAS, on({ theme: '' }))).toEqual({ theme: '' })
  })

  it('no empty name, and no line that is begun and not written on yet', () => {
    expect(patchOf(WAS, on({ name: '  ' }))).toEqual({})
    expect(patchOf(WAS, on({ offers: [...WAS.offers, offer('o3', '')] }))).toEqual({})
    expect(patchOf(WAS, on({ offers: [...WAS.offers, offer('o3', '', { kind: 'voucher', value: 50 })] })).offers?.map(o => o.id)).toEqual(['o1', 'o2', 'o3'])
    // Its words taken away: the line goes, and comes back under its own id once there are words again.
    expect(patchOf(WAS, on({ offers: [offer('o1', ' '), WAS.offers[1]] })).offers?.map(o => o.id)).toEqual(['o2'])
  })

  // 2026-12-27, the review: one value the database refused went along with every later save, and stopped them all.
  it('its changes one by one, its two days as one; what was refused waits until it is written over', () => {
    const patch = patchOf(WAS, on({ theme: 'x', kind: 'fair', until: '2030-01-01' }))
    expect(partsOf(patch)).toEqual([{ theme: 'x' }, { kind: 'fair' }, { from: '2026-12-29', until: '2030-01-01' }])
    expect(withoutRefused(patch, { from: '2026-12-29', until: '2030-01-01' })).toEqual({ theme: 'x', kind: 'fair' })
    expect(withoutRefused(patch, { from: '2026-12-29', until: '2031-01-01' })).toEqual(patch)
    expect(withoutRefused(patchOf(WAS, on({ products: [{ name: 'a' }] })), { products: [{ name: 'a' }] })).toEqual({})
    expect(withoutRefused({}, {})).toEqual({})
  })
})

describe('somebody else changed it meanwhile', () => {
  it('a field left alone is theirs, one changed here is ours', () => {
    const now = rebase(on({ theme: 'Mine' }), WAS, on({ name: 'CNY sofa weeks', from: '2027-01-02' }))
    expect([now.name, now.theme, now.from, now.until]).toEqual(['CNY sofa weeks', 'Mine', '2027-01-02', '2027-02-05'])
    expect(clashes(on({ theme: 'Mine' }), WAS, on({ name: 'CNY sofa weeks' }))).toEqual([])
  })

  it('what is being typed is not tidied under the cursor', () => {
    expect(rebase(on({ name: 'CNY sofas ' }), on({ name: 'CNY sofas ' }), WAS).name).toBe('CNY sofas ')
    expect(rebase(on({ name: 'CNY sofas w' }), on({ name: 'CNY sofas ' }), WAS).name).toBe('CNY sofas w')
  })

  it('a list goes line by line: theirs added, ours added, each taken off', () => {
    const mine = on({ offers: [offer('o1', 'RM 600 off'), offer('n1', 'Pillows', { kind: 'gift' }), WAS.offers[1]], products: [WAS.products[0], { id: 'model:c', name: 'Booqit' }] })
    const theirs = on({ offers: [WAS.offers[0], offer('t1', 'RM 50 voucher', { kind: 'voucher', value: 50 })], products: [...WAS.products, { id: 'model:b', name: 'Annsa' }] })
    const now = rebase(mine, WAS, theirs)
    // Free delivery: untouched here, taken off by them. The shelf: taken off here.
    expect(now.offers.map(o => [o.id, o.text])).toEqual([['o1', 'RM 600 off'], ['n1', 'Pillows'], ['t1', 'RM 50 voucher']])
    expect(now.products.map(p => p.name)).toEqual(['Lotti', 'Booqit', 'Annsa'])
  })

  it('a line just begun stays where it is when what was sent comes back', () => {
    const mine = on({ offers: [WAS.offers[0], offer('n1', ''), WAS.offers[1]] })
    expect(rebase(mine, mine, on({ offers: offersKept(mine.offers) })).offers.map(o => o.id)).toEqual(['o1', 'n1', 'o2'])
  })

  it('the same thing changed by both is said, with the way back to theirs', () => {
    const mine = on({ theme: 'Mine', offers: [offer('o1', 'RM 600 off'), WAS.offers[1]], from: '2027-01-01' })
    const theirs = on({ theme: 'Theirs', offers: [offer('o1', 'RM 400 off'), WAS.offers[1]], from: '2027-01-03' })
    const both = clashes(mine, WAS, theirs)
    expect(both.map(c => [c.field, c.words])).toEqual([['theme', 'Theirs'], ['period', '3 Jan – 5 Feb'], ['offer', 'RM 400 off']])
    const later = on({ ...mine, name: 'Typed since' })
    expect(both.reduce((now, c) => ({ ...now, ...c.take(now) }), later)).toEqual({ ...theirs, name: 'Typed since' })
    // The same words from both are no clash.
    expect(clashes(on({ theme: 'Same' }), WAS, on({ theme: 'Same' }))).toEqual([])
  })
})
