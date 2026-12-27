import { describe, expect, it } from 'vitest'
import { sampleProduct, sampleShop, SERIES_IDS, type Row } from '@/test/mkt-sample-products'
import {
  aiCard, arrange, askOf, BRANDS, brandOf, factsOf, faceOf, filled, homesOf, isOf, kindName, kindsOf, knownOf, laid, leadOf, lookOf, meantBy, priceFigure, priceOf, priceWords, productFromRow, productHref,
  rowOf, seriesPrice, shopFromRow, shortSeries, specsOf, tileOf, titleSize, toldOf, tooLow, twoOf, wordFor, type ProductDoc, type Series,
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
    expect(doc('Annsa').rows.map(r => r.name)).toEqual(['Size', 'Material', 'Frame', 'Foam', 'Legs', 'Storage', 'Care', 'Warranty'])
    expect(doc('B1201F', {}, 'carres').rows.map(r => r.id)).toEqual(['feel', 'springs', 'foam', 'cover', 'edge-support', 'care', 'warranty'])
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
  it('a list says of it what it says of itself', () => {
    const d = doc('2392')
    expect(rowOf(d)).toEqual({ ...shop.rows.find(r => r.name === '2392'), face: d.face })
  })
})

describe('series and prices', () => {
  it('a price is its series’, or its own where the series only says from what', () => {
    expect([1, 2, 3].map(n => seriesPrice(series(n)))).toEqual(['RM 2,990', 'RM 3,990', 'From RM 4,990'])
    const at = (price: number | null) => ({ price, asks: null })
    expect([priceWords(at(null), series(3)), priceWords(at(6990), series(3)), priceWords(at(6990), series(1)), priceWords(at(null), null)]).toEqual(['From RM 4,990', 'RM 6,990', 'RM 2,990', ''])
    expect([priceFigure(at(null), series(2)), priceFigure(at(6990), series(3)), priceFigure(at(null), series(3)), priceFigure(at(1), null)]).toEqual([{ rm: 'RM', figure: '3,990' }, { rm: '', figure: 'RM 6,990' }, { rm: '', figure: 'From RM 4,990' }, null])
    expect([tooLow(at(4000), series(3)), tooLow(at(4990), series(3)), tooLow(at(null), series(3)), tooLow(at(1), series(2)), tooLow(at(1), null)]).toEqual([true, false, false, false, false])
  })
  // The review, 2026-12-27: the page said RM 3,990 while the POS asked 4,290.
  it('follows the POS until somebody types one here, while the product stands where the POS has it', () => {
    const asks = (price: number, no: number | null = 2) => ({ series: no ? series(no).id : null, price })
    expect(priceOf({ price: null, asks: asks(4290) }, series(2))).toBe(4290)
    expect(priceOf({ price: null, asks: asks(4290) }, { ...series(2), price: 4500, own: true })).toBe(4500)
    // An Atelier's own: the POS's, until one is typed; none known, only what they start from.
    expect([priceOf({ price: null, asks: asks(5490, 3) }, series(3)), priceOf({ price: 6200, asks: asks(5490, 3) }, series(3)), priceOf({ price: null, asks: null }, series(3))]).toEqual([5490, 6200, null])
    // Put in another series here: that one says what it costs.
    expect([priceOf({ price: null, asks: asks(4290) }, series(1)), priceOf({ price: null, asks: asks(4290) }, series(3)), priceOf({ price: null, asks: asks(1490, null) }, null)]).toEqual([2990, null, 1490])
    expect(aiCard(doc('2392', { asks: asks(4290) }), series(2), HOME).price).toBe('RM 4,290')
  })
  it('wears its series’ colours; one made here has a tile of its own, its stories the plain look', () => {
    const own = { ...series(1), no: null, shade: 5 }
    expect([lookOf('2990', series(1)), lookOf('2990', series(2)), lookOf('2990', series(3)), lookOf('2990', own), lookOf('2990', null), lookOf('carres', own)]).toEqual(['0', '2', '3', '0', '0', 'car'])
    expect([tileOf(series(1)), tileOf(series(3)), tileOf(own), tileOf(null)]).toEqual(['0', '3', 's1', 'none'])
    expect([shortSeries('2990’s Beyond'), shortSeries('2990s Atelier'), shortSeries('Sleep well'), shortSeries('  ')]).toEqual(['Beyond', 'Atelier', 'Sleep well', 'No name yet'])
  })
})

describe('as customers see it', () => {
  it('a fact hidden from them is not there, nor a home without a yes, nor any while homes are off', () => {
    const d = doc('2392', { off: ['modules'], rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }, { id: 'legs', name: 'Legs', v: ' ' }], homes: [home('h1', true), home('h2', false)] })
    expect(specsOf(d).map(f => f.name)).toEqual(['Seat size', 'Fabric', 'Care'])
    expect(homesOf(d).map(h => h.id)).toEqual(['h1'])
    expect(homesOf({ ...d, homesOn: false })).toEqual([])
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
    expect([known.on, known.all]).toEqual([13, 24])
    expect(known.missing).toEqual(['Series: Tone', 'Series: Features', 'Spec: Size', 'Spec: Material', 'Spec: Frame', 'Spec: Foam', 'Spec: Legs', 'Spec: Storage', 'Spec: Care', 'Spec: Warranty', 'Homes: Customer’s home'])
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
  it('the card holds only what customers may see: no hidden fact, no home without a yes, no cost', () => {
    const d = doc('2392', {
      off: ['fabrics'], rows: [{ id: 'cover', name: 'Cover', v: 'Washable at 30°' }, { id: 'care', name: 'Care', v: '' }, { id: 'x', name: '', v: 'nameless' }],
      photos: [photo('p1'), photo('p2', { mime: 'video/mp4' })], hero: 'p1', homes: [home('h1', true), home('h2', false, { say: 'Not for anybody' })],
      items: [item('About', { m: 'p1', h: 'One line' }), item('Recliner', { two: true, b1: 'Upright', b2: '', m: 'p2', p1: 'p1' }), item('Empty', { t: '' })],
    })
    const card = aiCard(d, series(2), HOME)
    expect(card).toMatchObject({
      brand: '2990 Home', product: '2392', kind: 'Sofa', on_sale: true, for_customers: true, price: 'RM 3,990', options: { 'Seat size': '24″, 30″', Modules: '20' }, spec: { Cover: 'Washable at 30°', Care: null },
      story: [{ item: 'About', heading: 'One line', text: 'About says', read_more: null, photo: 1 }, { item: 'Recliner', positions: ['Upright', 'Position 2'], photo: 2 }],
      photos: [{ photo: 1, main: true, video: false, shows: ['About', 'Recliner'] }, { photo: 2, main: false, video: true, shows: ['Recliner'] }], homes: [{ area: 'Kajang', layout: 'L-shape', said: 'We love it' }],
    })
    expect(card.series?.name).toBe('Beyond')
    expect(card.missing).toEqual(['Series: Tone', 'Series: Features', 'Spec: Care'])
    const words = JSON.stringify(card)
    expect(/Not for anybody|Fabric|cost|margin|product\/p1|nameless|Empty/i.test(words)).toBe(false)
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
