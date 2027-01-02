import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleProduct, sampleShop, SERIES_IDS, type Row } from '@/test/mkt-sample-products'
import {
  aiCard, arrange, askOf, asksOf, BRANDS, brandOf, comesAs, factsOf, faceOf, filled, homesOf, homeWords, isAsked, isOf, kindName, kindsOf, knownOf, laid, leadOf, lookOf, meantBy, notAsked, otherPrice, photoWords, priceFigure, priceWords, productFromRow, productHref,
  rowOf, rowsSeen, seriesPrice, shopFromRow, shortSeries, shownNow, specsOf, tabletWords, tileOf, titleSize, toldIn, toldOf, twoOf, waits, withAsked, wordFor, type ProductDoc, type Series, type Shown,
} from './stories'

// Marketing's products (note 15): the handoff's own, as the database answers them.

const [HOME, CARRES] = BRANDS
const shop = shopFromRow(sampleShop('2990'))
const carres = shopFromRow(sampleShop('carres'))
const doc = (name: string, change: Row = {}, brand: '2990' | 'carres' = '2990') => productFromRow(sampleProduct(brand, name, change)) as ProductDoc
const series = (no: number) => shop.series.find(s => s.no === no) as Series
const item = (id: string, more: Row = {}): Row => ({ id, name: id, h: '', t: `${id} says`, f: '', two: false, b1: '', b2: '', m: null, p1: null, ...more })
const photo = (id: string, more: Row = {}): Row => ({ id, path: `product/${id}/a.jpg`, preview: `product/${id}/small.jpg`, name: 'a.jpg', mime: 'image/jpeg', size: 1, ...more })
const home = (id: string, ok: boolean, more: Row = {}): Row => ({ ...photo(id), area: 'Kajang', lay: 'L-shape', say: 'We love it', ok, ...more })

describe('what a sofa comes as', () => {
  it('is said as a customer says it, from the pieces the POS has on', () => {
    expect(comesAs(['1A(LHF)', '1A(RHF)', '1NA', '1S', '2A(LHF)', '2A(RHF)', '2NA', '2S', 'CNR', 'L(LHF)', 'L(RHF)', '1A(P)(LHF)', '1A(R)(RHF)', '1NA(R)', '3S', '1S(P)'])).toBe('1-seater, 2-seater, 3-seater, L-shape, Corner')
    expect([comesAs(['2A(LHF)', '1A(RHF)']), comesAs(['2A(LHF)', 'L(RHF)']), comesAs(['Console', 'STOOL'])]).toEqual(['3-seater', 'L-shape', ''])
  })
  it('and is the count while nothing is known of its pieces', () => {
    const o = { sizes: [], modules: 20, divan: [], total: [], thick: null, legs: [], fabrics: null }
    expect(factsOf({ kind: 'SOFA', options: o })).toEqual([{ id: 'modules', name: 'Modules', v: '20' }])
    expect(factsOf({ kind: 'SOFA', options: { ...o, pieces: ['2S'] } })).toEqual([{ id: 'modules', name: 'Modular', v: '2-seater' }])
  })
})

describe('whose products', () => {
  it('knows a brand by its address and by its code', () => {
    expect([brandOf('2990')?.id, brandOf('CAR')?.id, brandOf('carres')?.id, brandOf('HC'), brandOf(null)]).toEqual(['2990', 'carres', 'carres', null, null])
  })
  it('reads the list as the design has it', () => {
    expect([shop.rows.length, shop.rows.filter(r => !r.on).length, shop.rows.filter(r => r.face).length > 40]).toEqual([93, 17, true])
    expect([shop.feed, carres.feed, carres.rows.every(r => r.typed), carres.series]).toEqual([true, false, true, []])
  })
  it('says kinds as people do, and asks what the kind is asked at the foot', () => {
    expect([kindName('SOFA'), kindName('FABRIC_ACCESSORY')]).toEqual(['Sofa', 'Sofa accessory'])
    expect(['SOFA', 'MATTRESS', 'BEDFRAME', 'DINING', 'ACCESSORY'].map(askOf)).toEqual(['Choose layout', 'Choose size', 'Choose size', 'Choose set', 'Add to order'])
    expect(kindsOf(HOME, shop.rows)).toEqual(['SOFA', 'MATTRESS', 'BEDFRAME', 'DINING', 'ACCESSORY', 'FABRIC_ACCESSORY'])
    // One the brand did not have until now stands after its own.
    expect(kindsOf(CARRES, [{ kind: 'LAMP' }, { kind: 'SOFA' }])).toEqual(['SOFA', 'LAMP'])
  })
})

describe('a product in an address', () => {
  it('is found by its name, its code or its id, however it is written', () => {
    const baddak = shop.rows.find(r => r.name === 'BADDAK')!
    expect([meantBy(shop.rows, 'baddak'), meantBy(shop.rows, '2385'), meantBy(shop.rows, baddak.key.toUpperCase())].map(r => r?.key)).toEqual([baddak.key, baddak.key, baddak.key])
    expect([meantBy(shop.rows, 'nothing like it'), meantBy(shop.rows, ''), meantBy(shop.rows, '  ·  ')]).toEqual([null, null, null])
    // A name of any language is a name: two of them are two.
    const two = [{ ...baddak, key: 'k1', name: '沙发 A' }, { ...baddak, key: 'k2', name: '床 A' }]
    expect([meantBy(two, '沙发-a')?.key, meantBy(two, '床A')?.key, meantBy(two, 'A'), wordFor(two, two[1])]).toEqual(['k1', 'k2', null, '床 A'])
  })
  it('is named by its name while no other goes by it, else by its id', () => {
    const one = shop.rows.find(r => r.name === '2392')!
    expect(wordFor(shop.rows, one)).toBe('2392')
    expect(wordFor([...shop.rows, { ...one, key: 'another' }], one)).toBe(one.key)
    expect(productHref('2990', { model: 'Makoto relax chair' })).toBe('/marketing/product?brand=2990&model=Makoto+relax+chair')
    expect([productHref(null), productHref('carres')]).toEqual(['/marketing/product', '/marketing/product?brand=carres'])
  })
})

describe('what SKU Master knows', () => {
  it('reads as the design words it', () => {
    expect(factsOf(doc('2392')).map(f => [f.name, f.v])).toEqual([['Seat size', '24″, 30″'], ['Modules', '20'], ['Fabric', '103 colours']])
    const bed = factsOf(doc('2392', { kind: 'BEDFRAME', options: { sizes: ['K', 'S', 'Q', '152 × 200'], divan: ['4"', '16"', '8"'], total: ['40"'], legs: ['DEFAULT', '6"', 'No Leg', '2'], fabrics: 1 } }))
    expect(bed.map(f => [f.name, f.v])).toEqual([['Size', 'Single, Queen, King, 152 × 200'], ['Divan height', '4″ to 16″'], ['Total height', '40″'], ['Leg height', 'No leg, 2″, 6″'], ['Fabric', '1 colour']])
  })
  it('says nothing where it knows nothing', () => {
    expect(factsOf(doc('B1201F', {}, 'carres'))).toEqual([])
    expect(factsOf(doc('2392', { options: { sizes: ['DEFAULT'], modules: 0, legs: null } }))).toEqual([])
  })
})

describe('how far it is', () => {
  it('no info, a draft, published', () => {
    expect(isOf(shop.rows.find(r => r.name === '2392')!)).toBe('live')
    expect(isOf(doc('Annsa'))).toBe('none')
    // A row of its spec is enough; a name without a word is not.
    const spec = doc('Annsa', { rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] })
    expect([toldOf(spec), isOf({ told: toldOf(spec), live: false })]).toEqual([true, 'draft'])
    expect(toldOf(doc('Annsa', { items: [item('about', { t: '  ' })] }))).toBe(false)
  })
  it('begins with the rows its kind is asked', () => {
    expect(doc('Annsa').rows.map(r => r.name)).toEqual(['Size', 'Seat feel', 'Seat height and depth', 'Material', 'Frame', 'Foam', 'Legs', 'Storage', 'Made in', 'Care', 'Warranty'])
    // Every kind is asked where it is from, and one begun before that is offered what it lacks, in its place.
    for (const k of ['SOFA', 'MATTRESS', 'BEDFRAME', 'DINING', 'ACCESSORY', 'FABRIC_ACCESSORY']) expect([k, asksOf(k).map(r => r.name).includes('Made in')]).toEqual([k, true])
    const old = [{ id: 'size', name: 'Size', v: '' }, { id: 'care', name: 'Care', v: 'Wipe it' }, { id: 'x1', name: 'made in ', v: 'Johor' }]
    expect(notAsked({ kind: 'SOFA', rows: old }).map(r => r.name)).toEqual(['Seat feel', 'Seat height and depth', 'Material', 'Frame', 'Foam', 'Legs', 'Storage', 'Warranty'])
    expect(withAsked('SOFA', old, { id: 'foam', name: 'Foam', v: '' }).map(r => r.id)).toEqual(['size', 'foam', 'care', 'x1'])
    expect(withAsked('SOFA', old, { id: 'made-in', name: 'Made in', v: '' })).toEqual(old)
    expect([isAsked('SOFA', { name: 'Foam' }), isAsked('SOFA', { name: 'Headrest' })]).toEqual([true, false])
    expect(doc('B1201F', {}, 'carres').rows.map(r => r.id)).toEqual(['feel', 'suitable-for', 'springs', 'foam', 'cover', 'edge-support', 'trial', 'made-in', 'care', 'warranty'])
    expect(doc('Annsa', { rows: [] }).rows).toEqual([])
  })
  it('an item says something once it has a name and its short text', () => {
    expect([filled({ name: 'About', t: 'x' }), filled({ name: ' ', t: 'x' }), filled({ name: 'About', t: '\n' })]).toEqual([true, false, false])
  })
  it('two positions come with their names where the item says which', () => {
    expect([twoOf('Headrest'), twoOf('Push back'), twoOf('Incliner'), twoOf('Recliner'), twoOf('Seat')]).toEqual([['Headrest back', 'Headrest forward'], ['Upright', 'Pushed back'], ['Upright', 'Lowered'], ['Upright', 'Reclined'], null])
  })
})

describe('its face', () => {
  const photos = [photo('film', { mime: 'video/mp4' }), photo('a'), photo('b')]
  it('is the main photo, else the first its story shows, else its first — never a film', () => {
    expect(faceOf(doc('Annsa', { photos, hero: 'b' }))?.id).toBe('b')
    expect(faceOf(doc('Annsa', { photos, hero: 'film', items: [item('x', { m: 'film' }), item('y', { m: 'b' })] }))?.id).toBe('b')
    expect(faceOf(doc('Annsa', { photos, hero: null }))?.id).toBe('a')
    expect(faceOf(doc('Annsa', { photos: [], hero: null }))).toBeNull()
  })
  it('a list says of it what it says of itself: of 2990’s the photo its POS shows, or none; of one typed here its main photo', () => {
    const d = doc('2392')
    expect(rowOf(d)).toEqual({ ...shop.rows.find(r => r.name === '2392'), face: d.posPhoto })
    expect([d.face?.id, d.posPhoto?.id, rowOf(doc('2392', { posPhoto: null })).face]).toEqual(['p1', 'front', null])
    const cody = productFromRow(sampleProduct('carres', 'Cody', { photos, hero: 'b' }))!
    expect([cody.posPhoto, rowOf(cody).face?.id]).toEqual([null, 'b'])
  })
  it('where the photo its POS shows is: on its way, silent, there', () => {
    const at = (posPhotoIs: unknown) => photoWords(doc('2392', { posPhotoIs }), t => t.slice(11, 16))
    expect([at(null), at({ in: true, asked: '', quiet: true }), at({ in: false, asked: '2026-12-26T14:02:00+08:00', quiet: false }), at({ in: false, asked: '2026-12-26T14:02:00+08:00', quiet: true }), at({ in: false, asked: null, quiet: true })])
      .toEqual([null, null, { words: 'Photo on its way' }, { words: 'Photo not in the POS yet', tip: 'Last asked 14:02' }, { words: 'Photo not in the POS yet' }])
    const off = (posPhotoIs: unknown) => photoWords(doc('2392', { posPhoto: null, posPhotoIs }), t => t.slice(11, 16))
    expect([off({ in: true, asked: '', quiet: false }), off({ in: false, asked: '2026-12-26T14:02:00+08:00', quiet: false }), off({ in: false, asked: '2026-12-26T14:02:00+08:00', quiet: true })])
      .toEqual([null, { words: 'Photo still in the POS' }, { words: 'Photo still in the POS', tip: 'Last asked 14:02' }])
  })
})

describe('series and prices', () => {
  it('a price is what the POS asks: its series’, or this design’s own where the series only says from what', () => {
    expect([1, 2, 3].map(n => seriesPrice(series(n)))).toEqual(['RM 2,990', 'RM 3,990', 'From RM 4,990'])
    const at = (asks: number | null) => ({ asks })
    expect([priceWords(at(null), series(3)), priceWords(at(6990), series(3)), priceWords(at(6990), series(1)), priceWords(at(6990), null)]).toEqual(['From RM 4,990', 'RM 6,990', 'RM 2,990', ''])
    expect([priceFigure(at(null), series(2)), priceFigure(at(6990), series(3)), priceFigure(at(null), series(3)), priceFigure(at(1), null)]).toEqual([{ rm: 'RM', figure: '3,990' }, { rm: '', figure: 'RM 6,990' }, { rm: '', figure: 'From RM 4,990' }, null])
    expect(aiCard(doc('2392'), { ...series(2), price: 4290 }, HOME).price).toBe('RM 4,290')
    // One made here has none until the POS knows it.
    expect([seriesPrice({ ...series(1), no: null, price: null }), priceWords(at(6990), { ...series(1), no: null, price: null })]).toEqual(['', ''])
  })
  it('words that name another price than the POS’s are seen; its own, and any other number, are not', () => {
    const says = (words: string, price: number | null) => otherPrice(words, { price })
    expect([1, 2, 3].map(n => says(series(n).text, series(n).price))).toEqual([false, false, false])
    expect([says('One clear price: RM2,990.', 3990), says('From rm 4990 on', 5490), says('RM2,990, was RM 3,990', 2990)]).toEqual([true, true, true])
    expect([says('One clear price: RM2,990.00.', 2990), says('Made to the same 2990’s standard, an edition of 99', 3990), says('RM2,990', null)]).toEqual([false, false, false])
  })
  it('wears its series’ colours; one made here has a tile of its own, its stories the plain look', () => {
    const own = { ...series(1), no: null, shade: 5 }
    expect([lookOf('2990', series(1)), lookOf('2990', series(2)), lookOf('2990', series(3)), lookOf('2990', own), lookOf('2990', null), lookOf('carres', own)]).toEqual(['0', '2', '3', '0', '0', 'car'])
    expect([tileOf(series(1)), tileOf(series(3)), tileOf(own), tileOf(null)]).toEqual(['0', '3', 's1', 'none'])
    expect([shortSeries('2990’s Beyond'), shortSeries('2990s Atelier'), shortSeries('Sleep well'), shortSeries('  ')]).toEqual(['Beyond', 'Atelier', 'Sleep well', 'No name yet'])
  })
})

describe('the words of a home', () => {
  const of = (more: Row) => doc('2392', { homes: [home('h1', true, more)] }).homes[0]
  it('its sofa, and where it stands since when; on a link anybody may open, condo or landed alone', () => {
    const h = of({ facts: { layout: '2A + L', colour: 'Sand', homeType: 'Condo', town: 'Subang Jaya', deliveredMonth: '2026-09' } })
    expect([homeWords(h), homeWords(h, true)]).toEqual([['2A + L · Sand', 'Condo, Subang Jaya · Sep 2026'], ['2A + L · Sand', 'Condo']])
  })
  it('one of before says what its area and layout say; one of which nothing is known is a home', () => {
    expect([homeWords(of({})), homeWords(of({}), true), homeWords(of({ area: '', lay: '' }))]).toEqual([['L-shape', 'Kajang'], ['L-shape', ''], ['A customer’s home', '']])
  })
})

describe('on the POS’s tablets', () => {
  const id = (no: number) => series(no).id
  const care = [{ id: 'care', name: 'Care', v: 'Wipe it' }]
  const shown = (no: number | null, story = true): Shown => ({ by: 'here', series: no ? id(no) : null, story })
  const when = (at: string) => at.slice(11, 16)
  const words = (change: Row, all: readonly Series[] = shop.series) => tabletWords(doc('2392', change), all, when)
  const summer: Series = { ...series(1), id: 'made-here', no: null, name: 'Summer', price: null }

  it('beside Publish stands the price they will show, before it is pressed; of a spec alone, that', () => {
    const said = (change: Row) => words({ live: false, shown: null, ...change })
    expect([said({}), said({ series: id(3) }), said({ series: id(3), asks: 6990 }), said({ series: null })]).toEqual([
      ['The tablets will show', 'RM 3,990'], ['The tablets will show', 'From RM 4,990'], ['The tablets will show', 'RM 6,990'], ['The tablets will show', 'no price']])
    expect(said({ items: [], rows: care })).toEqual(['The tablets will show', 'its spec'])
    // Nothing a customer could read: a name without its words, words without a name.
    expect([said({ items: [item('about', { t: ' ' })], rows: [{ id: 'x', name: '', v: 'nameless' }] }), said({ items: [], rows: [] })]).toEqual([null, null])
    // Nothing reads Carres's.
    expect(tabletWords(doc('B1201F', { items: [item('about')] }, 'carres'), [], when)).toBeNull()
  })
  it('not published, they have at most the homes it stands in: said, beside what Publish would bring', () => {
    const at = (is: string, change: Row = {}) => words({ live: false, shown: null, items: [], rows: [], tablet: { is, at: '2027-01-01T15:07:00', quiet: false }, ...change })
    expect([at('on'), at('way'), at('other'), at('off'), at('leaving')]).toEqual([['Its homes on the tablets', '15:07'], ['Its homes on their way', 'to the tablets'], ['Its homes not on the tablets', ''], ['Off in the POS', ''], ['Leaving', 'the tablets']])
    expect(at('way', { tablet: { is: 'way', at: '2027-01-01T14:02:00', quiet: true } })).toEqual(['Its homes not on the tablets yet', 'The POS last asked 14:02'])
    expect([at('on', { rows: care }), at('way', { rows: care })]).toEqual([['The tablets will show', 'its spec, now its homes'], ['The tablets will show', 'its spec']])
    // Published with nothing in it any more: nothing is said, as before.
    expect(at('on', { live: true })).toBeNull()
  })
  it('published and put in another series since: the old and the new stand there, and it waits', () => {
    expect(words({ series: id(2), shown: shown(1) })).toEqual(['The tablets will show', 'RM 3,990, now RM 2,990'])
    expect(words({ series: null, shown: shown(3), asks: 6990 })).toEqual(['The tablets will show', 'no price, now RM 6,990'])
    // At one price, or with a spec alone, it is the series that changes; one made here is none the tablets know.
    expect(words({ series: id(2), shown: shown(1) }, shop.series.map(s => ({ ...s, price: 3990 })))).toEqual(['The tablets will show', 'Beyond, now Signature'])
    expect(words({ series: id(2), items: [], rows: care, shown: shown(1, false) })).toEqual(['The tablets will show', 'Beyond, now Signature'])
    expect(words({ series: summer.id, items: [], rows: care, shown: shown(1, false) }, [...shop.series, summer])).toEqual(['The tablets will show', 'Non-series, now Signature'])
    // Its story was taken off meanwhile, which goes by itself: only the series is left to change.
    expect(words({ series: id(2), items: [], rows: care, shown: shown(1) })).toEqual(['The tablets will show', 'Beyond, now Signature'])
    // Its first story.
    expect(words({ rows: care, shown: shown(2, false) })).toEqual(['The tablets will show', 'RM 3,990, now its spec'])
  })
  it('a spec that was a draft when the POS’s story became ours waits, and is said to', () => {
    const held = (change: Row = {}) => ({ rows: care, shown: { by: 'pos', series: id(2), story: true, held: true }, tablet: { is: 'on', at: '', quiet: false }, ...change })
    const d = doc('2392', held())
    expect([d.shown?.held, waits(d, shop.series), waits(rowOf(d), shop.series), words(held()), waits(doc('2392', held({ live: false })), shop.series)]).toEqual([true, true, true, ['Its spec', 'waits for Publish'], false])
    expect(words(held({ series: id(1) }))).toEqual(['The tablets will show', 'RM 2,990, now RM 3,990'])
  })
  it('what waits is told by a row of the list as by the product itself', () => {
    const at = (change: Row) => { const d = doc('2392', change); return [waits(d, shop.series), waits(rowOf(d), shop.series)] }
    expect([at({}), at({ series: id(1) }), at({ series: id(1), live: false }), at({ series: id(1), shown: null }), at({ shown: shown(2, false) }), at({ items: [], rows: care, shown: shown(2, false) })])
      .toEqual([[false, false], [true, true], [false, false], [false, false], [true, true], [false, false]])
    // From none into one made here: nothing the tablets would show otherwise.
    expect(waits({ live: true, story: true, series: summer.id, shown: { by: 'pos', series: null, story: true } }, [...shop.series, summer])).toBe(false)
    expect(shownNow(doc('2392', { series: id(1) }))).toEqual({ by: 'here', series: id(1), story: true })
  })
  it('says where it stands once the POS reads from here, and never that it is on its way while the POS does not ask', () => {
    const at = '2026-12-27T15:07:00+08:00'
    const says = (is: string | null, quiet = false, change: Row = {}) => words({ tablet: { is, at, quiet }, ...change })
    expect([says('on'), says('way'), says('other'), says('off'), says('leaving', false, { live: false }), says(null, false, { items: [], rows: [], live: false })]).toEqual([
      ['On the tablets', '15:07'], ['On its way', 'to the tablets'], ['Not on the tablets', ''], ['Off in the POS', ''], ['Leaving', 'the tablets'], null])
    expect([says('way', true), says('leaving', true, { live: false })]).toEqual([['Not on the tablets yet', 'The POS last asked 15:07'], ['Still on the tablets', 'The POS last asked 15:07']])
    // A change that waits for Publish is said before anything else.
    expect(says('on', false, { series: id(1) })).toEqual(['The tablets will show', 'RM 2,990, now RM 3,990'])
    // It does not read from here yet: nothing is said of what it has.
    expect(words({})).toBeNull()
  })
  it('a customer is told the series the tablets have it in, until the other one is published', () => {
    const told = (change: Row) => toldIn(doc('2392', change), shop.series)?.no ?? null
    expect([told({ series: id(1) }), told({ series: id(1), live: false }), told({ series: id(1), shown: shown(1) }), told({ series: null }), told({ series: id(1), shown: shown(null) })]).toEqual([2, 1, 1, 2, null])
  })
})

// 31 Dec 2026 — the user: "cause all warranty are same depends on catogory … so a place to save it is more easier, no need save one by one".
describe('what its kind is covered for', () => {
  const CASES = JSON.parse(readFileSync(join(process.cwd(), 'tests/member-sql/marketing-warranty.json'), 'utf8')) as { it: string; rows: Row[] | null; warranty: string; says: [string, string][] }[]
  // The same list the database is held to (mkt_product_rows_seen, validate-marketing-default-warranty.mjs).
  it.each(CASES.map(c => [c.it, c] as const))('%s', (_, c) => {
    const d = doc('Annsa', { rows: c.rows, warranty: c.warranty })
    expect(rowsSeen(d).filter(r => r.name.trim() && r.v.trim()).map(r => [r.name.trim(), r.v])).toEqual(c.says)
    expect(specsOf({ ...d, options: doc('B1201F', {}, 'carres').options }).map(f => [f.name.trim(), f.v])).toEqual(c.says)
  })
  const TEN = 'Frame 10 years\nFoam 5 years'
  it('is there to be read, by customers and by an AI, and is nothing written of the product', () => {
    const d = doc('Annsa', { warranty: TEN })
    expect(rowsSeen(d).filter(r => r.given).map(r => [r.id, r.v])).toEqual([['warranty', TEN]])
    expect([d.rows.find(r => r.id === 'warranty')!.v, toldOf(d), isOf(rowOf(d)), tabletWords(d, shop.series, String)]).toEqual(['', false, 'none', null])
    const [known, before] = [knownOf(d, null, HOME), knownOf(doc('Annsa'), null, HOME)]
    expect([known.on - before.on, before.missing.filter(x => !known.missing.includes(x))]).toEqual([1, ['Spec: Warranty']])
    expect(known.parts.find(p => p.name === 'Spec')!.list.at(-1)).toEqual({ name: 'Warranty', v: TEN, goal: { to: 'row', id: 'warranty' } })
    expect(aiCard(d, null, HOME).spec).toMatchObject({ Warranty: TEN, Care: null })
  })
  it('its own words are its own: nothing of its kind’s beside them', () => {
    const d = doc('Annsa', { warranty: TEN, rows: [{ id: 'warranty', name: 'Warranty', v: '2 years, ex-display' }] })
    expect([rowsSeen(d).some(r => r.given), aiCard(d, null, HOME).spec]).toEqual([false, { Warranty: '2 years, ex-display' }])
  })
  it('a brand’s, as the database answers: by kind, with who wrote it last; none is none', () => {
    expect(shop.warranty).toEqual({ rev: 0, of: {}, by: '', at: '' })
    expect(shopFromRow({ ...sampleShop('2990'), warranty: { rev: 3, of: { SOFA: TEN, DINING: 5 }, by: 'RACHEL', at: '2026-12-31T09:00:00+08:00' } }).warranty).toEqual({ rev: 3, of: { SOFA: TEN }, by: 'Rachel', at: '2026-12-31T09:00:00+08:00' })
    expect([shopFromRow({ rows: [] }).warranty.rev, doc('Annsa', { warranty: null }).warranty]).toEqual([0, ''])
  })
})

describe('as customers see it', () => {
  it('a fact hidden from them is not there, nor a home nobody put in use, nor any while homes are off', () => {
    const d = doc('2392', { off: ['modules'], rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }, { id: 'legs', name: 'Legs', v: ' ' }], homes: [home('h1', true), home('h2', false)] })
    expect(specsOf(d).map(f => f.name)).toEqual(['Seat size', 'Fabric', 'Care'])
    expect(homesOf(d).map(h => h.id)).toEqual(['h1'])
    expect(homesOf({ ...d, homesOn: false })).toEqual([])
    // Pinned, a home is seen first, as the database keeps them.
    const three = doc('2392', { homes: [home('h1', true), home('h2', true, { pin: true }), home('h3', false, { pin: true }), home('h4', true, { pin: true })] })
    expect([homesOf(three).map(h => h.id), homesOf(three).map(h => h.pin)]).toEqual([['h2', 'h4', 'h1'], [true, true, undefined]])
    // Its owner took the yes back in the POS.
    expect(doc('2392', { homes: [home('h1', false, { lost: true })] }).homes[0]).toMatchObject({ ok: false, lost: true })
  })
  it('the long page lays itself out: a picture of its own takes a side, left and right in turn, words alone are tinted every other time', () => {
    const d = doc('Annsa', { photos: [photo('p1'), photo('p2'), photo('p3')], hero: 'p1', items: [item('a'), item('b', { m: 'p2' }), item('c', { m: 'p3' }), item('d'), item('e', { m: 'p1' })] })
    expect(arrange(d).map(e => [e.id, e.lay, e.tint])).toEqual([['a', 'text', true], ['b', 'left', false], ['c', 'right', false], ['d', 'text', false], ['e', 'text', true]])
  })
  it('laid out by hand, an item written later stands after the rest, one taken off is gone', () => {
    const secs = [{ id: 'b', lay: 'wide', tint: true, hide: false }, { id: 'own1', own: 'text', h: 'Hello', t: 'There', m: null, lay: 'text', tint: false, hide: false }, { id: 'gone', lay: 'left', tint: false, hide: false }]
    const d = doc('Annsa', { secs, photos: [photo('p2')], items: [item('a', { m: 'p2' }), item('b'), item('c', { t: '' })] })
    expect(arrange(d).map(e => e.id)).toEqual(['b', 'own1', 'a', 'c'])
    // Only what says something is drawn.
    expect(laid(d, '2990').map(e => [e.id, e.item?.name ?? null])).toEqual([['b', 'b'], ['own1', null], ['a', 'a']])
  })
  it('Carres’s first words stand on its cover', () => {
    const items = [item('about', { h: 'Sleep, simply' }), item('feel')]
    expect(laid(doc('B1201F', { items }, 'carres'), 'carres').map(e => e.id)).toEqual(['feel'])
    expect(laid(doc('B1201F', { items: [{ ...items[0], f: 'More of it' }, items[1]] }, 'carres'), 'carres').map(e => e.id)).toEqual(['about', 'feel'])
    expect(laid(doc('Annsa', { items }), '2990').map(e => e.id)).toEqual(['about', 'feel'])
    expect([leadOf(doc('Annsa', { items }), true), leadOf(doc('Annsa', { items }), false)]).toEqual(['Sleep, simply', 'Annsa'])
  })
  it('a title is as large as its longest word lets it be', () => {
    expect([titleSize('2392', 56, 480), titleSize('Extraordinarily', 56, 316), titleSize('A'.repeat(60), 56, 316)]).toEqual([56, 33, 30])
  })
})

describe('what an AI reads', () => {
  it('the same parts in the same order, the missing ones among them', () => {
    const known = knownOf(doc('2392'), series(2), HOME)
    expect(known.parts.map(p => p.name)).toEqual(['Product', 'Series', 'Price', 'Options', 'Spec', 'Story', 'Photos', 'Homes'])
    // As the handoff counts it (15f).
    expect([known.on, known.all]).toEqual([13, 27])
    expect(known.missing).toEqual(['Series: Tone', 'Series: Features', 'Spec: Size', 'Spec: Seat feel', 'Spec: Seat height and depth', 'Spec: Material', 'Spec: Frame', 'Spec: Foam', 'Spec: Legs', 'Spec: Storage', 'Spec: Made in', 'Spec: Care', 'Spec: Warranty', 'Homes: Customer’s home'])
    const none = knownOf(doc('B1201F', {}, 'carres'), null, CARRES)
    expect(none.missing.slice(0, 1)).toEqual(['Series'])
    expect(none.parts.find(p => p.name === 'Price')?.list).toEqual([{ name: 'Not shown', off: true }])
    expect(none.parts.find(p => p.name === 'Options')).toBeUndefined()
  })
  it('leads each part to where it is written', () => {
    const { parts } = knownOf(doc('Annsa'), null, HOME)
    const of = (name: string) => parts.find(p => p.name === name)!.list.map(k => k.goal)
    expect(of('Series')).toEqual([{ to: 'series' }])
    expect(of('Story')).toEqual([{ to: 'start', name: 'About' }, { to: 'start', name: 'Featured' }])
    expect(of('Spec')[0]).toEqual({ to: 'row', id: 'size' })
    expect(knownOf(doc('2392'), { ...series(2), tone: '' }, HOME).parts[1].list.find(k => k.gap)).toEqual({ name: 'Tone', gap: true, goal: { to: 'about', field: 'tone' } })
  })
  it('the card holds only what customers may see: no hidden fact, no home nobody put in use, no cost', () => {
    const d = doc('2392', {
      off: ['fabrics'], rows: [{ id: 'cover', name: 'Cover', v: 'Washable at 30°' }, { id: 'care', name: 'Care', v: '' }, { id: 'x', name: '', v: 'nameless' }],
      photos: [photo('p1'), photo('p2', { mime: 'video/mp4' })], hero: 'p1', homes: [home('h1', true), home('h2', false, { say: 'Not for anybody' })],
      items: [item('About', { m: 'p1', h: 'One line' }), item('Recliner', { two: true, b1: 'Upright', b2: '', m: 'p2', p1: 'p1' }), item('Empty', { t: '' })],
    })
    const card = aiCard(d, series(2), HOME)
    expect(card).toMatchObject({
      brand: '2990 Home', product: '2392', kind: 'Sofa', on_sale: true, for_customers: true, price: 'RM 3,990', options: { 'Seat size': '24″, 30″', Modules: '20' }, spec: { Cover: 'Washable at 30°', Care: null },
      story: [{ item: 'About', heading: 'One line', text: 'About says', read_more: null, photo: 1 }, { item: 'Recliner', positions: ['Upright', 'Position 2'], photo: 2 }],
      photos: [{ photo: 1, main: true, video: false, shows: ['About', 'Recliner'] }, { photo: 2, main: false, video: true, shows: ['Recliner'] }], homes: [{ photo: 'h1', layout: 'L-shape', town: 'Kajang', said: 'We love it' }],
    })
    expect(card.series?.name).toBe('Beyond')
    expect(card.missing).toEqual(['Series: Tone', 'Series: Features', 'Spec: Care'])
    const words = JSON.stringify(card)
    expect(/Not for anybody|Fabric|cost|margin|product\/p1|nameless|Empty/i.test(words)).toBe(false)
  })
  // 2027-01-01 — Loo: "AI 卡的 homes 加上 facts 和照片的编号 … 只可以用 Use 了的；layout 和颜色照卡上写；不一样就说不一样；不讲顾客名字、地址和 DO 号码".
  it('a home from a delivery is on it with what is known of it and which photo it is, published or not; the photo it was made of never is', () => {
    const facts = { layout: '2A + L', shape: 'L-shape', colour: ' Sand ', fabricCode: 'EZ-002', homeType: 'Condo', town: 'Subang Jaya', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] }
    const d = doc('Annsa', { live: false, homes: [home('h1', true, { say: '', from: 'photo-0001', facts }), home('h2', false, { facts })] })
    const card = aiCard(d, null, HOME)
    expect([card.for_customers, card.homes]).toEqual([false, [{ photo: 'h1', layout: '2A + L', shape: 'L-shape', colour: 'Sand', fabric_code: 'EZ-002', home: 'Condo', town: 'Subang Jaya', delivered: '2026-12' }]])
    expect(JSON.stringify(card)).not.toMatch(/photo-0001|product\/h1|2990-DO/)
    expect(card.rules.join(' ')).toMatch(/also when for_customers is false.*this one is different.*never the town, the month, a name, an address or an order number/)
    expect(knownOf(d, null, HOME).parts.find(p => p.name === 'Homes')?.list.map(k => k.name)).toEqual(['Home 1, 2A + L · Sand'])
  })
  // 2027-01-02 — Loo: "so that ai if want to send to customer … will send this prefer photo first. wont randomly pick to send".
  it('the homes Marketing pinned stand first on it and say so, and it is told to send those first', () => {
    const card = aiCard(doc('Annsa', { homes: [home('h1', true), home('h2', true, { pin: true })] }), null, HOME)
    expect(card.homes.map(h => [h.photo, 'preferred' in h && h.preferred])).toEqual([['h2', true], ['h1', false]])
    expect(card.rules.join(' ')).toMatch(/marked preferred .*Send those before any other, unless the customer asked for something they do not show/)
  })
  // The review, 2026-12-27: "Launch in March" stood on the card as a name, under its photo and among what was missing.
  it('an item nobody wrote yet is not named to an AI, under its photo neither; whoever writes sees it is missing', () => {
    const d = doc('2392', { photos: [photo('p1')], hero: 'p1', items: [item('Launch in March', { t: ' ', m: 'p1' })] })
    const card = aiCard(d, series(2), HOME)
    expect([card.story, card.photos[0].shows, card.missing.includes('Story'), JSON.stringify(card).includes('Launch')]).toEqual([[], [], true, false])
    expect(knownOf(d, series(2), HOME).parts.find(p => p.name === 'Story')?.list).toEqual([{ name: 'Launch in March', gap: true, goal: { to: 'item', id: 'Launch in March' } }])
  })
  it('Carres’s card sends whoever asks the price to the showroom', () => {
    expect(aiCard(doc('B1201F', { series: SERIES_IDS.beyond }, 'carres'), series(2), CARRES).price).toBe('not shown, ask the showroom')
  })
})
