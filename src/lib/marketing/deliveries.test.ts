import { describe, expect, it } from 'vitest'
import {
  bookFromRow, factsOfSofa, homeWith, keysOf, moved, nextAfter, NO_DESK, pressed, rowsOn, shapeOf, tabOf, unlike, withBook, withFact, withPhoto,
  type Delivery, type DeliveryPhoto, type Desk,
} from './deliveries'
import { productFields, productPatch, productClashes, rebaseProduct, type ProductFields } from './story-edit'
import { homeFacts, homesOf, knownOfHome, placeWords, productFromRow, sofaWords, type Home } from './stories'

// 2027-01-01 — Marketing › Product › From deliveries: what a sofa is out of its parts, which photos stand where, what a press makes of one — as the database has it
// (tests/member-sql/validate-marketing-delivery-review.mjs) —, and what is known of a home, kept and put together. Every delivery here is made up.

const SOFA = { modelId: 'k', modelCode: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"' }
const photo = (id: string, n: number, more: object = {}) => ({ id, n, path: `delivery/${id}/photo.webp`, stands: null, key: null, by: null, at: null, off: false, passed: [], ...more })
const row = (id: string, on: string, photos: object[], sofas: object[] = [SOFA]) => ({ id, no: `2990-DO-${id}`, on, town: 'Subang Jaya', home: 'Condo', sofas, photos })
const book = (deliveries: object[], more: object = {}) => bookFromRow({ n: { new: 9, use: 1, no: 0 }, photos: [], more: false, deliveries, homes: {}, ...more })!
const idsOf = (deliveries: object[]) => deliveries.flatMap(d => (d as { photos: { id: string }[] }).photos.map(p => p.id))
const desk = (...deliveries: object[]): Desk => withBook(NO_DESK, 'new', book(deliveries, { photos: idsOf(deliveries) }))
const ids = (d: Desk, tab: 'new' | 'use' | 'no', only?: string) => rowsOn(d, tab, only).map(r => [r.id, r.photos.map(p => p.id).join(' ')])

describe('what a sofa is', () => {
  it('its shape, out of its parts as SKU Master names them', () => {
    const say = (words: string) => shapeOf(words.split(' '))
    expect([say('2A(LHF) L(RHF)'), say('L'), say('1A(LHF) CNR 2A(RHF)'), say('1A(LHF) L(RHF) CNR')]).toEqual(['L-shape', 'L-shape', 'Corner', 'Corner'])
    expect([say('2S'), say('1A(LHF) 1A(RHF)'), say('1A(P)(LHF) 1A(P)(RHF)'), say('3S'), say('1A(LHF) 1NA 1A(RHF)'), say('1A(R)(LHF) 1NA(R) 1A(R)(RHF) STOOL Console HEADREST')]).toEqual(['2-seater', '2-seater', '2-seater', '3-seater', '3-seater', '3-seater'])
    expect([say('1S'), say('2A(LHF) 2A(RHF)'), say('2.5S'), say('CURVE'), say('7FT'), say('1A(L)(RHF)'), shapeOf([])]).toEqual(Array(7).fill(undefined))
  })
  it('a layout written over makes another of it, and its parts are the ERP’s no more', () => {
    const f = factsOfSofa({ on: '2026-12-31', town: 'Subang Jaya', home: 'Condo' }, { key: 'k', code: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"' })
    expect(f).toEqual({ layout: '2A + L', seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', homeType: 'Condo', town: 'Subang Jaya', shape: 'L-shape', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] })
    const [straight, corner, words, none] = ['1A+1NA+1A', '2A + CNR + 1A', '3-seater', ''].map(v => withFact(f, 'layout', v))
    expect([straight.shape, corner.shape, words.shape, none.shape, straight.parts, 'layout' in none]).toEqual(['3-seater', 'Corner', '3-seater', undefined, undefined, false])
    expect(withFact(f, 'colour', 'Linen')).toEqual({ ...f, colour: 'Linen' })
    expect([sofaWords(f), sofaWords({ colour: 'Sand' }), sofaWords({}), placeWords(f), placeWords({ town: 'Klang' })]).toEqual(['2A + L · Sand', 'Sand', '', 'Condo, Subang Jaya', 'Klang'])
  })
  it('a delivery the ERP says little of: only what it does', () => {
    expect(factsOfSofa({ on: '', town: '', home: '' }, undefined)).toEqual({})
    expect(factsOfSofa({ on: '2026-12-31', town: ' ', home: 'Landed' }, { key: '', code: '', layout: '', parts: [], seatSize: '', fabricCode: '', colour: '', leg: '' })).toEqual({ homeType: 'Landed', deliveredMonth: '2026-12' })
  })
})

describe('which photos stand where', () => {
  it('new: the newest delivery first, a delivery of two models under both', () => {
    const d = desk(row('a', '2026-12-01', [photo('a1', 1), photo('a2', 2)]), row('b', '2026-12-05', [photo('b1', 1), photo('b2', 2)], [SOFA, { ...SOFA, modelId: 'x' }, SOFA]), row('c', '2026-12-03', [photo('c1', 1)], []))
    expect(ids(d, 'new')).toEqual([['b|k', 'b1 b2'], ['b|x', 'b1 b2'], ['c|', 'c1'], ['a|k', 'a1 a2']])
    expect(ids(d, 'new', 'x')).toEqual([['b|x', 'b1 b2']])
    expect(rowsOn(d, 'new').map(r => r.sofas.length)).toEqual([2, 1, 0, 1])
    // The same sofa bought twice comes as two (one delivery in a hundred): one to Marketing, which is not asked which of them a photo shows.
    expect(rowsOn(d, 'new').map(r => unlike(r).length)).toEqual([1, 1, 0, 1])
  })
  it('in use and not used: what was pressed last first, under the product it was pressed for', () => {
    const use = (id: string, key: string, at: string, more = {}) => photo(id, 1, { stands: 'use', key, by: 'Mei', at, ...more })
    const d = desk(row('a', '2026-12-01', [use('a1', 'k', '2026-12-10'), use('a2', 'x', '2026-12-12'), photo('a3', 3, { stands: 'no', key: null, at: '2026-12-11' })]), row('b', '2026-12-05', [use('b1', 'k', '2026-12-11', { off: true })]))
    expect([ids(d, 'use'), ids(d, 'no'), ids(d, 'new')]).toEqual([[['a|x', 'a2'], ['b|k', 'b1'], ['a|k', 'a1']], [['a|', 'a3']], []])
  })
  it('one that is not here, or that the ERP took back, stands nowhere — but in use', () => {
    const p = (more: object) => tabOf(book([row('a', '', [photo('a1', 1, more)])]).deliveries[0].photos[0])
    expect([p({}), p({ path: null }), p({ off: true }), p({ stands: 'no', off: true }), p({ stands: 'no' }), p({ stands: 'use', off: true })]).toEqual(['new', null, null, null, 'no', 'use'])
  })
  it('read again, or the next sixty: each photo once, as it was read last', () => {
    const more = withBook(desk(row('a', '2026-12-01', [photo('a1', 1), photo('a2', 2)])), 'use', book([row('a', '2026-12-01', [photo('a2', 2, { stands: 'use', key: 'k', at: '2026-12-09' }), photo('a3', 3, { stands: 'use', key: 'k', at: '2026-12-08' })])], { more: true }))
    expect([ids(more, 'new'), ids(more, 'use'), more.read]).toEqual([[['a|k', 'a1']], [['a|k', 'a2 a3']], { new: { more: false }, use: { more: true } }])
    // Read from the beginning again, a1 is not new any more: somebody pressed on it elsewhere. The next sixty say nothing of those before them.
    const [again, next] = [false, true].map(m => withBook(more, 'new', book([row('b', '2026-12-02', [photo('b1', 1)])], { photos: ['b1'] }), m))
    expect([ids(again, 'new'), ids(again, 'use'), ids(next, 'new')]).toEqual([[['b|k', 'b1']], [['a|k', 'a2 a3']], [['b|k', 'b1'], ['a|k', 'a1']]])
  })
  it('on to the next: in its row, else before it, else the next row', () => {
    const rows = rowsOn(desk(row('a', '2026-12-02', [photo('a1', 1), photo('a2', 2)]), row('b', '2026-12-01', [photo('b1', 1)])), 'new')
    const on = (r: string, p: string) => nextAfter(rows, { row: r, photo: p })
    expect([on('a|k', 'a1'), on('a|k', 'a2'), on('b|k', 'b1')]).toEqual([{ row: 'a|k', photo: 'a2' }, { row: 'a|k', photo: 'a1' }, { row: 'a|k', photo: 'a1' }])
    // Under two models, Use takes it out of both.
    const two = rowsOn(desk(row('a', '2026-12-02', [photo('a1', 1)], [SOFA, { ...SOFA, modelId: 'x' }])), 'new')
    expect([nextAfter(two, { row: 'a|k', photo: 'a1' }), nextAfter([], { row: 'a', photo: 'a' })]).toEqual([null, null])
  })
})

describe('a press', () => {
  const by = { name: 'Mei', at: '2026-12-31T08:00:00Z', key: 'k' }
  const one = (sofas: object[] = [SOFA], more = {}): [DeliveryPhoto, Delivery] => { const d = book([row('a', '2026-12-01', [photo('a1', 1, more)], sofas)]).deliveries[0]; return [d.photos[0], d] }
  it('Use, Don’t use, and both taken back', () => {
    const [p, d] = one()
    const use = pressed(p, d, 'use', 'k', by), no = pressed(p, d, 'no', 'k', by)
    expect([use, no].map(x => [tabOf(x), x.key, x.by, x.passed])).toEqual([['use', 'k', 'Mei', []], ['no', 'k', 'Mei', ['k']]])
    expect([pressed(use, d, 'new', 'k', by), pressed(no, d, 'new', 'k', by)]).toEqual([p, p])
    // Taken down, it is as nobody pressed on it (Loo, 2 January: "i want it back to the original place").
    expect(pressed(use, d, 'no', 'k', by)).toEqual(p)
  })
  it('deleted, it stands nowhere, whichever it was; taken back, it is what it was', () => {
    const [p, d] = one()
    const no = pressed(p, d, 'no', 'k', by)
    expect([p, no].map(x => tabOf(pressed(x, d, 'gone', 'k', by)))).toEqual([null, null])
    expect([p, no].map(x => pressed(pressed(x, d, 'gone', 'k', by), d, 'back', 'k', by))).toEqual([p, no])
  })
  it('a delivery of two models: not used once it is said of both', () => {
    const [p, d] = one([SOFA, { ...SOFA, modelId: 'x' }])
    expect(keysOf(d)).toEqual(['k', 'x'])
    const first = pressed(p, d, 'no', 'x', by), both = pressed(first, d, 'no', 'k', by)
    expect([tabOf(first), first.passed, tabOf(both), tabOf(pressed(both, d, 'new', 'k', by))]).toEqual(['new', ['x'], 'no', 'new'])
  })
  // Counted as new, and under no product: what a photo that was turned down before, then used, came to when it was taken down.
  it('taken down, it is new where it can be found: never turned down for the one it was in use for, nor for every one of its delivery', () => {
    const at = (sofas: object[], passed: string[], key: string) => { const [p, d] = one(sofas, { stands: 'use', key, passed }); return pressed(p, d, 'no', key, by).passed }
    const two = [SOFA, { ...SOFA, modelId: 'x' }]
    expect([at([SOFA], ['k'], 'k'), at(two, ['x'], 'k'), at(two, ['x', 'k'], 'k'), at([SOFA], ['k'], 'other'), at([], [''], 'k')]).toEqual([[], ['x'], ['x'], [], []])
  })
  it('the desk changes that one photo, and the numbers go along', () => {
    const d = desk(row('a', '2026-12-02', [photo('a1', 1), photo('a2', 2)]))
    const after = withPhoto(d, 'a1', (p, of) => pressed(p, of, 'use', 'k', by))
    expect([ids(after, 'new'), ids(after, 'use'), moved(d.n, 'new', 'use'), moved(d.n, 'new', 'new'), moved({ new: 0, use: 0, no: 0 }, 'new', null)]).toEqual([[['a|k', 'a2']], [['a|k', 'a1']], { new: 8, use: 2, no: 0 }, { new: 9, use: 1, no: 0 }, { new: 0, use: 0, no: 0 }])
  })
})

describe('what is known of a home, on its product', () => {
  const doc = (homes: object[]) => productFromRow({ key: 'k', name: 'KABBIN', kind: 'SOFA', homes })!
  const made = { id: 'h1', path: 'product/h1/home.jpg', mime: 'image/jpeg', from: 'photo-0001', area: 'Klang', lay: '3S', say: '', ok: true, facts: { town: 'Klang', layout: '3S', colour: 'Sand', shape: '3-seater', parts: ['3S'], extra: 1 } }
  it('is read in one order, without what says nothing', () => {
    expect(homeFacts({ town: 'Klang', leg: ' ', layout: '3S', shape: 'round', deliveredMonth: '2026-13', parts: [] })).toEqual({ layout: '3S', town: 'Klang' })
    expect([JSON.stringify(homeFacts({ town: 'a', layout: 'b' })), homeFacts({}), homeFacts(null)]).toEqual(['{"layout":"b","town":"a"}', undefined, undefined])
    const [h] = doc([made]).homes
    expect([h.from, h.facts, doc([{ id: 'h2', area: 'Ipoh', lay: 'Condo', ok: false }]).homes[0].facts]).toEqual(['photo-0001', { layout: '3S', colour: 'Sand', town: 'Klang', shape: '3-seater', parts: ['3S'] }, undefined])
    expect([knownOfHome(h), knownOfHome({ area: 'Ipoh', lay: '3S' }), knownOfHome({ area: '', lay: '' })]).toEqual([h.facts, { layout: '3S', town: 'Ipoh' }, {}])
  })
  it('customers see those in use, and no other', () => {
    expect([homesOf(doc([made, { ...made, id: 'h2', ok: false }])).map(h => h.id), homesOf({ ...doc([made]), homesOn: false })]).toEqual([['h1'], []])
  })
  const fields = (...homes: object[]): ProductFields => productFields(doc(homes))
  const wrote = (f: ProductFields, k: 'colour' | 'town' | 'layout', v: string): ProductFields => ({ ...f, homes: f.homes.map((h): Home => homeWith(h, withFact(h.facts ?? {}, k, v))) })
  it('goes with the home it is of — and whose photo it is, never', () => {
    const was = fields(made)
    expect(productPatch(was, was)).toEqual({})
    expect(productPatch(was, wrote(was, 'town', 'Kajang')).homes).toEqual([{ id: 'h1', path: 'product/h1/home.jpg', area: 'Kajang', lay: '3S', say: '', ok: true, pin: false, facts: { layout: '3S', colour: 'Sand', town: 'Kajang', shape: '3-seater', parts: ['3S'] } }])
  })
  it('written on by two: name by name; the same one by both is said', () => {
    const was = fields(made), mine = wrote(was, 'colour', 'Oat'), theirs = wrote(was, 'town', 'Kajang')
    const both = rebaseProduct(mine, was, theirs).homes[0]
    expect([both.facts?.colour, both.facts?.town, both.area, productClashes(mine, was, theirs)]).toEqual(['Oat', 'Kajang', 'Kajang', []])
    const [clash, ...more] = productClashes(mine, was, wrote(was, 'colour', 'Linen'))
    expect([clash.field, clash.words, more, clash.take(mine).homes?.[0].facts?.colour]).toEqual(['colour of a home', 'Linen', [], 'Linen'])
    // Only they wrote, or only I did.
    expect([rebaseProduct(was, was, theirs).homes[0].facts?.town, rebaseProduct(mine, was, was).homes[0].facts?.colour]).toEqual(['Kajang', 'Oat'])
  })
})
