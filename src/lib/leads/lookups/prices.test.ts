import { describe, expect, it } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { catalogueOf, meant, nameless, type Catalogue } from './catalogue'
import { addOnRM, bedSizes, fromPrice, groupsOf, layoutsOf, piecesAsked, piecesWords, seatSizes, sofaPrice, sofaQuote } from './prices'

const cat = catalogueOf(LIST_2990)!
const of = (name: string, c: Catalogue = cat) => c.products.find(p => p.name === name)!
const sofa = of('MERANTI')
const at = (words: string, size = '24', level: Parameters<typeof sofaPrice>[3] = 'PRICE_2') => { const q = sofaPrice(sofa, words.split(' + '), size, level); return 'rm' in q ? q.rm : q.no }

describe('which product somebody means', () => {
  const says = (w: string) => { const m = meant(cat, w); return [m.by, m.hits.map(p => p.name)] }
  it('by its name or its code, old or new, however it is written, and with other words round it', () => {
    for (const w of ['Meranti', 'MERANTI', '7101', ' meranti ', 'Meranti sofa', 'the 7101 L shape', 'meranti, 3 seater']) expect(says(w)).toEqual(['name', ['MERANTI']])
    expect(says('kpr-chair')).toEqual(['name', ['KAPUR LOUNGE CHAIR']])
  })
  it('a part several share is asked about; a slip of the hand only looks like one', () => {
    expect(says('tenun')).toEqual(['part', ['TENUN-FIRM', 'TENUN-SOFT']])
    expect(says('tenun firm')).toEqual(['name', ['TENUN-FIRM']])
    expect(says('Merantti')).toEqual(['like', ['MERANTI']])
    expect(says('7102')).toEqual(['like', []])
    expect(says('wardrobe')).toEqual(['like', []])
  })
  it('a name that stopped is still known', () => expect(says('Kapur')).toEqual(['name', ['Kapur']]))
  it('words without a name in them are no name', () => {
    expect([nameless('3 seater sofa'), nameless('queen bed'), nameless('沙发'), nameless('Meranti sofa')]).toEqual([true, true, true, false])
  })
  it('what cannot be read is not there, and a list of nothing is no list', () => {
    expect(catalogueOf(null)).toBeNull()
    expect(catalogueOf({ v: 'x', brand: { id: 'b', name: 'B' }, list: '2990', pos: { models: [{ id: 'a', name: 'A', on: true }, 7, { name: '' }], skus: 'no' } })!.products.map(p => [p.name, p.on, p.skus.length])).toEqual([['A', true, 0]])
  })
})

describe('what a sofa costs, as the POS works it out', () => {
  it('a set at its own price, whichever way round; a sofa of no set is the sum of its pieces', () => {
    expect([at('2A(LHF) + L(RHF)'), at('L(LHF) + 2A(RHF)'), at('1A(LHF) + 2A(RHF)'), at('1A(LHF) + 1NA + 1A(RHF)'), at('1S')]).toEqual([2900, 2900, 2500, 2800, 1100])
    expect([at('2A(LHF) + L(RHF)', '30'), at('1A(LHF) + 1NA + 1A(RHF)', '30')]).toEqual([3100, 3100])
  })
  it('a set that is not priced at that size gives way to the next, and the rest is at its own price', () => {
    expect([at('2A(LHF) + 1NA + L(RHF)'), at('2A(LHF) + 1NA + L(RHF)', '30')]).toEqual([3500, 3100 + 900])
  })
  it('the same sofa in other pieces is priced as it is written in the POS: 1A + 2NA + L is 2A + 1NA + L', () => expect(at('1A(LHF) + 2NA + L(RHF)')).toBe(3500))
  it('a level without a price is not sold: no other level stands in for it', () => {
    expect([at('2A(LHF) + L(RHF)', '24', 'PRICE_3'), at('1A(LHF) + 2A(RHF)', '24', 'PRICE_3'), at('2A(LHF) + L(RHF)', '30', 'PRICE_3'), at('1A(LHF) + CNR + 1A(RHF)', '24', 'PRICE_3'), at('1S', '24', 'PRICE_4')]).toEqual([3900, 3500, 'price', 'price', 'price'])
  })
  it('pieces that make no sofa have none', () => expect([at('1A(LHF)'), at('1A(LHF) + 1A(LHF)'), at('1A(LHF) + ODD')]).toEqual(['shape', 'shape', 'shape']))
  it('a set that starts next month is not sold yet', () => expect(at('2S')).toBe(1900))
  it('a sofa that needs cushions has the price of the set that has them, and no other', () => {
    const p = of('CENGAL'), [only, ...more] = layoutsOf(cat, p)
    expect([more, only.name, piecesWords(only.codes), sofaPrice(p, only.codes, '36_32', 'PRICE_2', only.set), sofaPrice(p, only.codes, '32', 'PRICE_2')]).toEqual([[], 'L-shape for 2 (1-seater and a chaise), with its cushions', '1B + L', { rm: 3000 }, { no: 'cushions' }])
  })
  it('two seat sizes in one sofa are sold only where Modular lets them be mixed', () => {
    const off = structuredClone(LIST_2990)
    Object.assign(off.pos.models.find(m => m.code === '7300')!.o, { mixed_seat_sizes: false })
    const c = catalogueOf(off)!
    expect([layoutsOf(c, of('CENGAL', c)), fromPrice(c, of('CENGAL', c))]).toEqual([[], null])
  })
  it('two figures for one sofa are none: its name as a set, and the same pieces put together', () => {
    const two = structuredClone(LIST_2990)
    two.pos.sets.push({ id: 's-odd', b: '7101', m: [['1A(LHF)'], ['2NA'], ['L(RHF)']], f: '2026-12-01', o: 0, i: [], l: { PRICE_2: { 24: 3300 } } } as never)
    expect(sofaPrice(of('MERANTI', catalogueOf(two)!), ['1A(LHF)', '2NA', 'L(RHF)'], '24', 'PRICE_2')).toEqual({ no: 'price' })
  })
})

describe('the fabric’s part of it', () => {
  it('the fabrics that cost the same stand together; one Modular ticks and the list has no more is left out', () => {
    expect(groupsOf(cat, sofa).map(g => [g.level, g.addOn, g.series.map(s => s.name)])).toEqual([['PRICE_2', 'none', ['PASAR']], ['PRICE_2', 'A', ['SONGKET']], ['PRICE_2', 'B', ['BATIK']], ['PRICE_3', 'none', ['KULIT']], ['PRICE_4', 'none', ['KULIT']]])
  })
  it('an add-on goes on top; on a corner sofa its own amount takes the place of the usual', () => {
    const [plain, a, b] = groupsOf(cat, sofa), l = { codes: ['2A(LHF)', 'L(RHF)'], set: null }, c = { codes: ['1A(LHF)', 'CNR', '1A(RHF)'], set: null }
    expect([plain, a, b].map(g => sofaQuote(cat, sofa, l, '24', g))).toEqual([{ rm: 2900 }, { rm: 3000 }, { rm: 3100 }])
    expect([plain, a, b].map(g => sofaQuote(cat, sofa, c, '24', g))).toEqual([{ rm: 3200 }, { rm: 3350 }, { rm: 3600 }])
  })
  it('free for one product: nothing is added to it, and the usual to the others', () => {
    const free = structuredClone(LIST_2990)
    free.pos.addOns.push({ on: 'model', ref: '7101', tier: 'PRICE_2', price: 0 } as never)
    const c = catalogueOf(free)!
    expect([addOnRM(c, of('MERANTI', c), 'A'), addOnRM(c, of('MERANTI', c), 'B'), addOnRM(c, of('JATI', c), 'A'), addOnRM(c, of('MERANTI', c), 'A', ['CNR'])]).toEqual([0, 200, 100, 150])
  })
})

describe('the sofas it is sold as', () => {
  const all = layoutsOf(cat, sofa)
  // The 3-seater with a chaise is a set one way round only, so its two sides have two prices.
  it('each once, small to large, straight ones first and those with a power seat last', () => {
    expect(all.map(l => [l.name, piecesWords(l.codes), l.round])).toEqual([
      ['1-seater', '1S', 'alike'], ['2-seater', '2S', 'alike'], ['2-seater', '1A + 1A', 'alike'], ['3-seater', '1A + 2A', 'either'], ['3-seater', '1A + 1NA + 1A', 'alike'], ['4-seater', '2A + 2A', 'alike'],
      ['L-shape for 3 (2-seater and a chaise)', '2A + L', 'either'], ['L-shape for 3 (2-seater and a chaise)', '1A + 1NA + L', 'either'], ['L-shape for 4 (3-seater and a chaise)', '2A + 1NA + L', 'one'], ['L-shape for 4 (3-seater and a chaise)', 'L + 1NA + 2A', 'one'], ['L-shape for 5 (4-seater and a chaise)', '2A + 2NA + L', 'either'],
      ['Corner sofa for 3', '1A + CNR + 1A', 'alike'], ['Corner sofa for 4', '1A + CNR + 2A', 'either'], ['Corner sofa for 5', '2A + CNR + 2A', 'alike'], ['2-seater, 2 power seats', '1A(P) + 1A(P)', 'alike'], ['3-seater, 2 power seats', '1A(P) + 1NA + 1A(P)', 'alike'],
    ])
  })
  it('none of one without a price', () => expect(layoutsOf(cat, of('JATI'))).toEqual([]))
  it('left and right at two prices are two sofas: “the same price” is said only where it is so', () => {
    const odd = structuredClone(LIST_2990)
    Object.assign(odd.pos.sets.find(s => s.id === 's-l2')!.l, { PRICE_2: { 24: 2950, 30: 3100 } })
    const c = catalogueOf(odd)!, p = of('MERANTI', c), l = layoutsOf(c, p).filter(x => x.shape === 'L-shape' && x.codes.length === 2)
    expect(l.map(x => [piecesWords(x.codes), x.round, sofaPrice(p, x.codes, '24', 'PRICE_2')])).toEqual([['2A + L', 'one', { rm: 2900 }], ['L + 2A', 'one', { rm: 2950 }]])
  })
  it('pieces as anybody writes them, in the order that makes a sofa', () => {
    expect(['2A + L', '2a+l', 'L, 2A', '2A(LHF) + L(RHF)', '1A + 1NA + 1A'].map(w => piecesAsked(sofa, w)?.map(c => c.replace(/\((LHF|RHF)\)/, '')).join('+'))).toEqual(['2A+L', '2A+L', 'L+2A', '2A+L', '1A+1NA+1A'])
    expect(['3-seater', '9Z + L', '1A', 'L-shape'].map(w => piecesAsked(sofa, w))).toEqual([null, null, null, null])
  })
  it('its seat sizes, smallest first', () => expect(seatSizes(sofa)).toEqual(['24', '30']))
})

describe('from how much', () => {
  it('the least of what was asked for, and what that is', () => {
    expect(fromPrice(cat, sofa)).toEqual({ rm: 1100, of: '1-seater, seat 24″, ordinary fabric' })
    expect(fromPrice(cat, sofa, { layout: l => l.shape === 'L-shape' })).toEqual({ rm: 2900, of: 'L-shape for 3 (2-seater and a chaise), seat 24″, ordinary fabric' })
    expect(fromPrice(cat, sofa, { layout: l => l.seats === 3, group: g => g.level === 'PRICE_3' })).toEqual({ rm: 3500, of: '3-seater, seat 24″, half leather' })
    expect([fromPrice(cat, of('TENUN-FIRM')), fromPrice(cat, of('RUSA'), { size: s => s === 'K' }), fromPrice(cat, of('BANTAL PILLOW')), fromPrice(cat, of('JATI'))]).toEqual([{ rm: 2000, of: 'Queen, 5 ft' }, { rm: 1400, of: 'King, 6 ft' }, { rm: 90, of: '' }, null])
  })
  it('a bed in the sizes Modular ticks', () => expect(bedSizes(of('RUSA')).map(s => s.name)).toEqual(['Queen, 5 ft', 'King, 6 ft']))
})
