import { describe, expect, it } from 'vitest'
import { LIST_2990, LIST_CARRES } from '@/test/lead-catalogue'
import { catalogueOf } from './catalogue'
import { TOOLS, schemaOf, type Answer, type ToolId } from './list'
import { adWords, look, readsOf, wordsOf, written } from './tools'

const cat = catalogueOf(LIST_2990)!, carres = catalogueOf(LIST_CARRES)!, none = catalogueOf({ v: 'n', brand: { id: 'b3', name: 'New brand' }, list: null, today: '2027-01-02' })!
const ask = (id: ToolId, input: unknown = {}, c = cat) => look(c, id, input)
const one = (product: string, more = {}) => ask('get_product', { product, layout: '', size: '', fabric: '', ...more })
const part = (a: Answer, title: RegExp) => a.parts.find(p => title.test(p.title))
const rows = (a: Answer, title: RegExp) => part(a, title)?.table?.rows
/** Everything any of them can say of this list. */
const EVERY = [
  ask('search_products'), ask('search_products', { budget: 9000 }), ask('search_products', { words: 'JATI' }), ...['MERANTI', 'Kapur', 'JATI', 'CENGAL', 'TENUN-FIRM', 'RUSA', 'BANTAL PILLOW', 'tenun', 'merantti'].map(p => one(p)), one('MERANTI', { fabric: 'pasar' }), one('MERANTI', { layout: 'pieces' }),
  ask('get_product_media', { product: 'MERANTI', show: 'photos' }), ask('get_product_media', { product: 'MERANTI', show: 'video' }), ask('get_promotions'), ask('get_campaigns'), ...['showrooms', 'instalments', 'delivery'].map(about => ask('get_store_info', { about })),
]

describe('the six', () => {
  it('are told to the AI as the API takes them: every part required, none beside them, the page’s own words left out', () => {
    expect(TOOLS.map(t => t.id)).toEqual(['search_products', 'get_product', 'get_product_media', 'get_promotions', 'get_campaigns', 'get_store_info'])
    for (const t of TOOLS) {
      const s = schemaOf(t)
      expect([s.type, s.additionalProperties, s.required]).toEqual(['object', false, Object.keys(t.fields)])
      for (const f of Object.values(s.properties)) expect([Object.keys(f).filter(k => !['type', 'description', 'enum'].includes(k)), f.description.length > 5]).toEqual([[], true])
      expect([t.about.length > 80, t.does.length > 20, t.name.length < 40]).toEqual([true, true, true])
    }
  })
  it('take whatever comes for an argument, and answer', () => {
    for (const t of TOOLS) for (const input of [null, 7, 'x', [], {}, { product: { a: 1 }, words: ['x'], seats: 'many', budget: -5, kind: 'boat', about: 9 }, { product: 'x'.repeat(5000), words: '<script>', seats: 1e99 }]) {
      const a = ask(t.id, input)
      expect([a.parts.length > 0, wordsOf(a).length < 9000]).toEqual([true, true])
    }
  })
  it('never say a supplier’s code, a customer’s town, or a price somebody wrote in a story', () => {
    const all = EVERY.map(wordsOf).join('\n')
    for (const word of ['PS-01', 'SK-01', 'KL-01', 'RF-01', 'Ipoh', 'Muar', 'XXX', 'testing', 'RM2,990', 'stays the same', 'empty']) expect([word, all.includes(word)]).toEqual([word, false])
  })
})

describe('1 · find a product', () => {
  const found = (input: object) => { const a = ask('search_products', input); return [a.is, a.parts[0].title, a.parts[0].table?.rows.map(r => r.slice(0, 4))] }
  it('by seats and shape, the cheapest first, with what the price is for', () => {
    expect(found({ kind: 'sofa', seats: 3, shape: 'L-shape' })).toEqual(['found', 'Products', [['MERANTI (7101)', 'sofa', 'RM2,900', 'L-shape for 3 (2-seater and a chaise), seat 24″, ordinary fabric']]])
    expect(found({ kind: 'bed frame', size: 'king' })).toEqual(['found', 'Products', [['GAJAH', 'bed frame', 'RM1,000', 'King, 6 ft'], ['RUSA', 'bed frame', 'RM1,400', 'King, 6 ft']]])
    expect(found({ covered: 'leather' })).toEqual(['found', 'Products', [['MERANTI (7101)', 'sofa', 'RM1,500', '1-seater, seat 24″, half leather']]])
    expect([found({ covered: 'SONGKET' })[2], found({ covered: 'gold', seats: 3 })[2], found({ covered: 'pearl' })[2]].map(r => (r as string[][]).map(x => [x[0], x[2]]))).toEqual([[['MERANTI (7101)', 'RM1,200']], [['MERANTI (7101)', 'RM2,600']], [['MERANTI (7101)', 'RM1,100'], ['CENGAL (7300)', 'RM3,000']]])
    expect(found({ covered: 'purple' })[0]).toBe('none')
  })
  it('over the budget is said, with the nearest; nothing like it is said', () => {
    expect(found({ kind: 'mattress', size: 'king', budget: 1500 })).toEqual(['found', 'Nothing within RM1,500; the nearest', [['TENUN-FIRM', 'mattress', 'RM2,300', 'King, 6 ft'], ['TENUN-SOFT', 'mattress', 'RM2,300', 'King, 6 ft']]])
    expect(found({ kind: 'sofa', seats: 8 })).toEqual(['none', 'Products', undefined])
  })
  it('one without a price is said to be sold without one, when it is asked for by name', () => {
    const a = ask('search_products', { words: '7200' })
    expect([a.is, part(a, /without a price/)?.lines, a.missing]).toEqual(['found', ['JATI (7200), sofa'], [{ what: 'price', about: 'JATI (7200)' }]])
  })
  it('“3 seater sofa” is no name, and is not looked for as one', () => expect(found({ words: '3 seater sofa', seats: 3, kind: 'sofa' })[0]).toBe('found'))
  it('five at most, and how many more there are', () => {
    const a = ask('search_products', { budget: 9000 })
    expect([a.parts[0].table!.rows.length, part(a, /More/)?.lines?.[0]]).toEqual([5, '3 more fit. Ask one thing to narrow it: how many seats, which shape, the budget.'])
  })
  it('“what do you sell?” is told by kind', () => {
    expect(ask('search_products').parts[0].table).toEqual({ head: ['Kind', 'How many', 'From'], rows: [['sofa', '3', 'RM1,100'], ['mattress', '2', 'RM2,000'], ['bed frame', '2', 'RM1,000'], ['accessory', '2', 'RM90']] })
    expect(ask('search_products', {}, carres).parts[0].table).toEqual({ head: ['Kind', 'How many'], rows: [['mattress', '1']] })
  })
  it('no width is made up', () => expect(ask('search_products', { kind: 'sofa' }).rules.join()).toContain('No width or length stands here'))
  it('a measure, an origin and a trial Marketing wrote are told under Details', () => {
    const raw = structuredClone(LIST_2990) as { docs: Array<{ rows: unknown[] }> }
    raw.docs[0].rows.push({ id: 'size', name: 'Size', v: '3-seater: W 210 × D 95 × H 100 cm' }, { id: 'made-in', name: 'Made in', v: 'Malaysia' }, { id: 'trial', name: 'Trial', v: '100 nights' })
    const a = look(catalogueOf(raw)!, 'get_product', { product: 'MERANTI' })
    expect(a.parts.find(p => p.title === 'Details')?.lines).toEqual(['Material: Solid wood', 'Size: 3-seater: W 210 × D 95 × H 100 cm', 'Made in: Malaysia', 'Trial: 100 nights'])
    expect(a.rules.join()).toContain('Of a trial say what stands here')
  })
})

describe('2 · one product', () => {
  it('a sofa: every fabric that costs the same under one letter, its add-on in the price already, what is not sold as “-”', () => {
    const a = one('7101', { layout: 'L-shape', size: '24' })
    expect(part(a, /Fabrics/)?.lines).toEqual([
      'A: Price 2, ordinary fabric: PASAR', 'B: Price 2, ordinary fabric with a fabric add-on of RM100 (RM150 on a corner sofa): SONGKET', 'C: Price 2, ordinary fabric with a fabric add-on of RM200 (RM400 on a corner sofa): BATIK',
      'D: Price 3, half leather: KULIT', 'E: Price 5, full leather: KULIT',
    ])
    expect(rows(a, /whole sofa/)![0]).toEqual(['L-shape for 3 (2-seater and a chaise)', '2A + L, either side', '24″', '2,900', '3,000', '3,100', '3,900', '-'])
    expect(part(a, /whole sofa/)!.table!.rm).toBe(3)
  })
  it('a sofa sold one way round alone is never promised the other', () => {
    const a = one('7101', { layout: 'L-shape', size: '24', fabric: 'pasar' })
    expect(rows(a, /whole sofa/)!.map(r => [r[1], r[3]])).toEqual([['2A + L, either side', '2,900'], ['1A + 1NA + L, either side', '3,300'], ['2A + 1NA + L, this way round only', '3,500'], ['L + 1NA + 2A, this way round only', '3,700'], ['2A + 2NA + L, either side', '4,400']])
    expect([a.rules.some(r => r.startsWith('Pieces stand left to right')), one('7101', { layout: '3-seater' }).rules.some(r => r.startsWith('Pieces stand'))]).toEqual([true, false])
  })
  it('sizes that cost the same share a line', () => {
    const same = structuredClone(LIST_2990)
    for (const s of same.pos.skus) if (s.c === '7101-1S') s.l = [{ h: '24', t: 'PRICE_2', p: 1100 }, { h: '30', t: 'PRICE_2', p: 1100 }] as never
    expect(rows(look(catalogueOf(same)!, 'get_product', { product: '7101', layout: '1S', fabric: 'pasar' }), /whole sofa/)).toEqual([['1-seater', '1S', '24″, 30″', '1,100']])
  })
  it('just what was asked for: a layout, a size, a fabric by its series, its colour or its kind', () => {
    expect(rows(one('meranti', { layout: '3-seater', size: '30', fabric: 'gold' }), /whole sofa/)).toEqual([['3-seater', '1A + 2A', '30″', '2,800'], ['3-seater', '1A + 1NA + 1A', '30″', '3,200'], ['3-seater, 2 power seats', '1A(P) + 1NA + 1A(P)', '30″', '4,400']])
    expect(rows(one('meranti', { layout: '2A + 2A', size: '24', fabric: 'half leather' }), /whole sofa/)).toEqual([['4-seater', '2A + 2A', '24″', '4,400']])
    expect(part(one('meranti', { fabric: 'pasar' }), /Fabrics/)?.lines).toEqual(['A: Price 2, ordinary fabric: PASAR in Pearl'])
  })
  it('asked for what it is not sold in, it says so and gives what there is', () => {
    const a = one('meranti', { layout: '9-seater', size: '28', fabric: 'linen' })
    expect([/That fabric/, /That sofa/, /That seat size/].map(t => part(a, t)?.lines?.[0])).toEqual(['MERANTI does not come in linen. These are the fabrics it comes in.', 'MERANTI is not sold as 9-seater at a price in the system. These are the sofas it is sold as.', 'MERANTI does not come with a 28″ seat. It comes in 24″, 30″.'])
    expect(rows(a, /whole sofa/)!.length).toBeGreaterThan(10)
  })
  it('a leather it does not come in: said, with every fabric it does and what that costs', () => {
    const a = one('meranti', { layout: '3-seater', size: '24', fabric: 'full thick leather' })
    expect([part(a, /That fabric/)?.lines, part(a, /Fabrics/)!.lines!.length > 1, part(a, /^Price$/), rows(a, /whole sofa/)![0].slice(0, 4), a.missing.filter(m => m.what === 'price' && !/ in Price/.test(m.about))]).toEqual([['MERANTI does not come in full thick leather. These are the fabrics it comes in.'], true, undefined, ['3-seater', '1A + 2A', '24″', '2,500'], []])
  })
  it('a colour no fabric is called by: those near it, by the names they have', () => {
    const a = one('meranti', { layout: '3-seater', size: '24', fabric: 'yellow' })
    expect([part(a, /That colour/)?.lines, part(a, /Fabrics/)?.lines?.map(l => /(\w+) in /.exec(l)?.[1])]).toEqual([['No colour of MERANTI is called yellow. Near it, by their names: Gold.'], ['SONGKET']])
    expect([ask('search_products', { covered: 'off white' }).is, ask('search_products', { covered: 'purple' }).is]).toEqual(['found', 'none'])
  })
  it('single pieces, its left and its right once, and that a sofa is not always their sum', () => {
    const a = one('meranti', { layout: 'pieces', size: '24', fabric: 'fabric' })
    expect(rows(a, /Single pieces/)!.slice(0, 3)).toEqual([['1A', '24″', '1,000'], ['2A', '24″', '1,700'], ['L', '24″', '1,500']])
    expect(a.rules[0]).toMatch(/not always the sum/)
  })
  it('extras it may have, a special one where there is a corner', () => expect(part(one('meranti'), /Extras/)?.lines).toEqual(['Latex Seat: RM300 (RM600 on a corner sofa)', 'Headboard Cover: RM80']))
  it('no longer sold: no price, no story, what goes by that name and what is like it', () => {
    const a = one('Kapur')
    expect([a.is, a.parts.map(p => p.title), a.rules[0]]).toEqual(['off', ['Kapur (7055)', 'Still sold under that name', 'The nearest still sold'], 'Say Kapur is no longer sold. Do not describe it, price it or send a photo of it. Offer the nearest one by what the customer needs.'])
    expect(part(a, /Still sold/)?.lines).toEqual(['KAPUR LOUNGE CHAIR (KPR CHAIR), accessory, from RM700'])
    expect(part(a, /nearest/)?.lines?.[0]).toBe('MERANTI (7101), sofa, from RM1,100 (1-seater, seat 24″, ordinary fabric)')
  })
  it('sold, with no price: said, and listed as missing', () => {
    const a = one('JATI')
    expect([a.is, part(a, /^Price$/)?.lines, a.missing[0]]).toEqual(['found', ['No price is in the system for what was asked. Say a colleague will give the price.'], { what: 'price', about: 'JATI (7200)' }])
    expect(wordsOf(a)).not.toMatch(/RM\d/)
  })
  it('a fabric it comes in without a price is listed as missing too', () => expect(one('MERANTI').missing).toContainEqual({ what: 'price', about: 'MERANTI (7101) in Price 5, full leather' }))
  it('a mattress and a bed frame by their sizes', () => {
    expect([rows(one('tenun firm', { size: 'King' }), /Price in RM/), part(one('tenun firm'), /Thickness/)?.lines]).toEqual([[['King, 6 ft', '2,300']], ['28 cm']])
    const a = one('rusa')
    expect([rows(a, /Price in RM/), part(a, /Extras/)?.lines]).toEqual([[['Queen, 5 ft', '1,200'], ['King, 6 ft', '1,400']], ['Base height 8″: no extra', 'Base height 10″: RM120', 'Headboard Cover: RM80']])
    expect(part(one('rusa', { size: 'single' }), /That size/)?.lines).toEqual(['RUSA is not sold in single.'])
  })
  it('a name several share, one that only looks like one, one that is nothing', () => {
    expect([one('tenun'), one('Merantti'), one('wardrobe'), one('')].map(a => [a.is, a.parts[0].title, a.rules[0]])).toEqual([
      ['found', 'TENUN-FIRM, TENUN-SOFT', 'For what one of them is like, its thickness or its warranty, ask with its whole name.'], ['none', 'Nothing is called Merantti', 'These only look like it. Ask the customer whether one of them is meant.'],
      ['none', 'wardrobe', 'Ask for the name on the ad or a photo of it, or look for one like it with search_products.'], ['none', 'No product was named', 'Ask for the name on the ad or a photo of it, or look for one like it with search_products.'],
    ])
  })
})

describe('what Marketing published of it', () => {
  it('its story without a heading nobody wrote and without what it says of money; its series the same', () => {
    expect(part(one('meranti'), /What it is like/)?.lines).toEqual(['About: It is low and wide.', 'Headrest: Lean back. It tilts by hand. Made with a steel hinge.', 'Pasir series: Calm lines. Made to last.'])
    expect(part(one('meranti'), /Details/)?.lines).toEqual(['Material: Solid wood'])
  })
  it('nothing published is said, and listed as missing', () => {
    const a = one('TENUN-SOFT')
    expect([part(a, /What it is like/)?.lines?.[0].startsWith('Nothing is published'), a.missing]).toEqual([true, [{ what: 'material and comfort', about: 'TENUN-SOFT' }, { what: 'warranty', about: 'TENUN-SOFT' }]])
  })
  const withWarranty = (v: string, live = true) => { const l = structuredClone(LIST_2990); l.docs[0].rows[2].v = v; l.docs[0].live = live; return look(catalogueOf(l)!, 'get_product', { product: '7101' }) }
  it('a sofa’s frame is covered for life, the frame alone; the rest as the card has it', () => {
    expect(part(one('meranti'), /Warranty/)?.lines).toEqual(['Frame: lifetime warranty. That is the frame alone.', 'Foam, fabric, leather and moving parts: not written. Say a colleague will check.'])
    expect(part(withWarranty('2 years on foam'), /Warranty/)?.lines).toEqual(['Frame: lifetime warranty. That is the frame alone.', 'Warranty: 2 years on foam'])
    expect(part(one('TENUN-FIRM'), /Warranty/)?.lines).toEqual(['Not written. Say a colleague will check.'])
  })
  it('a card that gives the frame another time makes two answers: neither is said', () => {
    const a = withWarranty('10 years on the frame, 2 on foam')
    expect([part(a, /Warranty/)?.lines, a.missing.some(m => m.what === 'warranty' && m.about === 'MERANTI (7101)')]).toEqual([['Two answers are written for its frame: say a colleague will check.', 'Not written. Say a colleague will check.'], true])
    expect(wordsOf(a)).not.toMatch(/10 years|lifetime/)
  })
  it('a row called Guarantee is its warranty', () => {
    const l = structuredClone(LIST_2990); l.docs[0].rows.push({ id: 'g', name: 'Guarantee', v: '5 years on foam' })
    const a = look(catalogueOf(l)!, 'get_product', { product: '7101' })
    expect([part(a, /Warranty/)?.lines, part(a, /Details/)?.lines, a.missing.some(m => m.what === 'warranty')]).toEqual([['Frame: lifetime warranty. That is the frame alone.', 'Guarantee: 5 years on foam'], ['Material: Solid wood'], false])
  })
  it('a draft is as good as nothing', () => expect(wordsOf(withWarranty('2 years on foam', false))).not.toMatch(/2 years|low and wide|Solid wood|Pasir/))
  it('a warranty of several lines is read line by line; one about money is left out, and said to be', () => {
    expect(part(withWarranty('Foam: 5 years\nCover:\n2 years\n\n- \nParts: 3 years'), /Warranty/)?.lines?.slice(1)).toEqual(['Warranty: Foam: 5 years', 'Cover: 2 years', 'Parts: 3 years'])
    expect(part(withWarranty('Foam: 5 years\nCollection fee RM200'), /Warranty/)?.lines?.slice(1)).toEqual(['Warranty: Foam: 5 years', 'Something of money is written with it: say a colleague will tell that part.'])
    const a = withWarranty('5 years, and RM200 after that')
    expect([part(a, /Warranty/)?.lines?.slice(1), a.missing.some(m => m.what === 'warranty')]).toEqual([['Something of money is written with it: say a colleague will tell that part.'], false])
  })
  it('what counts as written', () => {
    expect(['XXX', ' test ', 'Testing 2', 'TBC', 'n/a', '---', 'asdasd', 'empty', ''].map(written)).toEqual(['', '', '', '', '', '', '', '', ''])
    expect(['Tested for 10 years.', 'None', 'Soft. Priced at RM3,990, reflecting it. Deep.', '好坐。价钱一样。不塌陷。', 'Test it at home'].map(written)).toEqual(['Tested for 10 years.', 'None', 'Soft. Deep.', '好坐。 不塌陷。', 'Test it at home'])
  })
})

describe('3 · photos and a video', () => {
  const media = (show: string, of = '') => ask('get_product_media', { product: '7101', show, of })
  const files = (a: Answer) => a.parts.flatMap(p => p.media ?? []).map(m => [m.id, m.shows, m.path])
  it('three at most, the main one first, each with what it shows; one too large goes as its small copy, or not at all', () => {
    expect(files(media('photos'))).toEqual([['7101-p1', 'The MERANTI itself', 'product/p1/file'], ['7101-p3', 'Headrest: Lean back', 'product/p2/small.jpg'], ['7101-p4', 'In a customer’s home, 2A + L', 'product/h1/file']])
  })
  it('what was asked to be seen comes first', () => expect(files(media('photos', 'the headrest please'))[0][1]).toBe('Headrest: Lean back'))
  it('one video, and only one that arrives', () => expect(files(media('video'))).toEqual([['7101-v2', 'The MERANTI, another picture', 'product/v2/file']]))
  it('a home nobody uses, and one of a draft’s photos, are never there; a home in use is, published or not', () => {
    const l = structuredClone(LIST_2990)
    l.docs[0].live = false
    expect(files(look(catalogueOf(l)!, 'get_product_media', { product: '7101', show: 'photos' }))).toEqual([['7101-p1', 'In a customer’s home, 2A + L', 'product/h1/file']])
    l.docs[0].homes[0].ok = false
    expect(look(catalogueOf(l)!, 'get_product_media', { product: '7101', show: 'photos' }).is).toBe('none')
  })
  // 2027-01-02 — Loo: "so that ai if want to send to customer, or sales person want to show customer, then will send this prefer photo first. wont randomly pick to send".
  it('a home Marketing pinned goes before every other picture; what the customer asked for is still looked for first', () => {
    const c = catalogueOf(structuredClone(LIST_2990))!
    const [home] = c.products[0].doc!.homes
    c.products[0].doc!.homes = [{ ...home, id: 'h8', path: 'product/h8/file' }, { ...home, id: 'h9', path: 'product/h9/file', pin: true }]
    const sent = (more = {}) => files(look(c, 'get_product_media', { product: '7101', show: 'photos', ...more })).map(f => f[2])
    expect([sent(), sent({ of: 'the headrest' })]).toEqual([['product/h9/file', 'product/p1/file', 'product/p2/small.jpg'], ['product/p2/small.jpg', 'product/h9/file', 'product/p1/file']])
  })
  it('a home says condo or landed and its colour where they are known, never its town', () => {
    const l = structuredClone(LIST_2990)
    Object.assign(l.docs[0].homes[0], { facts: { homeType: 'Condo', colour: 'Pearl', town: 'Ipoh', deliveredMonth: '2026-12' } })
    const c = catalogueOf(l)!
    Object.assign(c.products[0].doc!.homes[0], { facts: { homeType: 'Condo', colour: 'Pearl', town: 'Ipoh', deliveredMonth: '2026-12' } })
    expect(files(look(c, 'get_product_media', { product: '7101', show: 'photos' }))[2][1]).toBe('In a customer’s home, condo, 2A + L, Pearl')
  })
  it('none: said, listed, and another product’s is never sent in its place', () => {
    const a = ask('get_product_media', { product: 'rusa', show: 'photos' })
    expect([a.is, a.missing, a.rules[0]]).toEqual(['none', [{ what: 'photos', about: 'RUSA' }], 'Say there is no photo to send. Never send another product’s in its place. Invite the customer to see it in the showroom.'])
    const l = structuredClone(LIST_2990)
    l.docs[0].photos = l.docs[0].photos.filter(p => p.id === 'v1')
    expect(look(catalogueOf(l)!, 'get_product_media', { product: '7101', show: 'video' }).missing).toEqual([{ what: 'smaller video (25 MB or less)', about: 'MERANTI (7101)' }])
  })
})

describe('4 · promotions', () => {
  it('what to buy and what is got: at its special price only where that is less, free where a promo has none, and nothing of a product that stopped', () => {
    expect(ask('get_promotions').parts[0].lines).toEqual([
      'Buy any one of the mattresses TENUN-FIRM, TENUN-SOFT: for each, get the bed frame RUSA at RM900', 'Buy the mattress TENUN-SOFT: for each, get the mattress TENUN-SOFT free', 'Buy the mattress TENUN-FIRM (King): free with each, 2 × BANTAL PILLOW',
    ])
  })
  it('of one product: what it earns, and what it is got with', () => {
    expect(ask('get_promotions', { product: 'tenun firm' }).parts[0].lines).toEqual(['Buy the mattress TENUN-FIRM: for each, get the bed frame RUSA at RM900', 'Buy the mattress TENUN-FIRM (King): free with each, 2 × BANTAL PILLOW'])
    // A name that is two products is both of them: nobody is asked which one.
    const both = ask('get_promotions', { product: 'tenun' })
    expect([both.parts[0].title, both.parts[0].lines?.length]).toEqual(['Promotions with TENUN-FIRM, TENUN-SOFT', 3])
    expect(ask('get_promotions', { product: 'rusa' }).parts[0].lines).toEqual(['Buy any one of the mattresses TENUN-FIRM, TENUN-SOFT: for each, get the bed frame RUSA at RM900'])
    expect([ask('get_promotions', { product: 'meranti' }).is, ask('get_promotions', { product: 'kapur' }).is]).toEqual(['none', 'off'])
  })
})

describe('5 · campaigns', () => {
  const camp = (more = {}) => ({ name: 'Sofa week', kind: 'festive', theme: 'A new sofa for the new year', products: [{ id: 'model:m-meranti', name: 'MERANTI (7101)' }], from: '2026-12-29', until: '2027-02-05', ...more })
  const on = (...campaigns: object[]) => look(catalogueOf({ ...structuredClone(LIST_2990), campaigns })!, 'get_campaigns', {})
  it('none until Marketing opens one to customers', () => expect([ask('get_campaigns').is, ask('get_campaigns').rules]).toEqual(['none', ['Do not name a campaign or an event. For what is on, use get_promotions.']]))
  it('what it is about, on what, from when until when; what it gives is asked of the promotions', () => {
    const a = on(camp())
    expect([a.is, a.parts, a.rules[0]]).toEqual(['found', [{ title: 'Sofa week', lines: ['What it is about: A new sofa for the new year', 'On: MERANTI (7101)', 'From 29 Dec 2026 to 5 Feb 2027'] }], expect.stringMatching(/get_promotions and nowhere else/)])
  })
  it.each([['20% off all sofas'], ['RM500 off'], ['Buy 1 free 1'], ['买床垫送枕头'], ['全场 8 折'], ['Free delivery week'], ['Percuma bantal'], ['Voucher week'], ['Save 1500'], ['Diskaun akhir tahun'], ['免运费'], ['全马包运']])('no amount and nothing given is said of it: “%s”', words => {
    const a = on(camp({ name: words, theme: words, products: [{ id: '', name: words }] }))
    expect(a.parts).toEqual([{ title: 'A festive campaign', lines: ['From 29 Dec 2026 to 5 Feb 2027'] }])
  })
  it('a year and the brand’s own name are no amount', () => expect(on(camp({ name: 'CNY 2027 at 2990s', theme: '' })).parts[0].title).toBe('CNY 2027 at 2990s'))
  it('a whole kind, everything, a name typed; one no longer sold is left out', () => {
    expect(on(camp({ products: [{ id: 'all:SOFA', name: 'All sofas' }, { id: '', name: 'Corner shelf' }, { id: 'model:m-kapur', name: 'Kapur' }] })).parts[0].lines?.[1]).toBe('On: every sofa, Corner shelf')
    expect(on(camp({ products: [{ id: 'all', name: 'All' }] })).parts[0].lines?.[1]).toBe('On: everything in the showroom')
    expect(on(camp({ products: [{ id: 'model:m-kapur', name: 'Kapur' }] })).parts[0].lines).toHaveLength(2)
  })
  it('the page says how many are open today', () => expect([readsOf(cat, 'get_campaigns')[0].has, readsOf(catalogueOf({ ...structuredClone(LIST_2990), campaigns: [camp()] })!, 'get_campaigns')[0].has]).toEqual(['None open to customers', '1 campaign open to customers today']))
})

describe('the ad a customer came from', () => {
  const c = catalogueOf({ ...structuredClone(LIST_2990), ads: [
    { id: '1', name: 'Mattress reel', kind: 'mattress', products: [] }, { id: '2', name: '', kind: 'sofa', products: [{ key: 'm-meranti', name: 'MERANTI' }, { key: 'm-kapur', name: 'Kapur' }] }, { id: '3', name: '', kind: 'sofa', products: [{ key: 'gone', name: 'Old one' }] },
  ] })!
  it('is what somebody confirmed it sells, and nothing of one nobody did', () => {
    expect(['1', '2', '3', '4', '', null, undefined].map(id => adWords(c, id))).toEqual(['mattress, no one product', 'sofa: MERANTI (7101), Kapur (7055) (no longer sold)', 'sofa: Old one', '', '', '', ''])
  })
})

describe('6 · showrooms, instalments, delivery', () => {
  const store = (about: string) => ask('get_store_info', { about })
  it('a showroom as its card has it; hours nobody wrote are said and listed; one that ended is not there', () => {
    const a = store('showrooms')
    expect(a.parts.map(p => p.title)).toEqual(['Main showroom', 'Pop up'])
    expect(a.parts[0].lines).toEqual(['📍 1, Jalan Contoh, 50000 Kuala Lumpur', '11AM-9PM daily', 'https://maps.example/main'])
    expect([a.parts[1].lines?.at(-1), a.missing]).toEqual(['Opening hours: not written. Say a colleague will confirm them.', [{ what: 'opening hours', about: 'Pop up' }]])
  })
  it('bold letters out of the maths alphabet are read; nothing else is touched', () => {
    const l = structuredClone(LIST_2990)
    l.info.cards[0].note = '𝐌𝐚𝐢𝐧 (𝟏𝟏.𝟎𝟎𝐚𝐦 - 𝟖.𝟑𝟎𝐩𝐦)，营业'
    expect(look(catalogueOf(l)!, 'get_store_info', { about: 'showrooms' }).parts[0].lines).toEqual(['Main (11.00am - 8.30pm)，营业'])
  })
  it('instalments', () => expect(store('instalments').parts[0]).toEqual({ title: 'Installment', lines: ['12 months at 0% with Bank Contoh'] }))
  it('the delivery fee, what changes it, what may be added — and never free', () => {
    const a = store('delivery')
    expect(a.parts.map(p => p.lines)).toEqual([
      ['RM200 for an order.', 'A sofa does not come together with a mattress or a bed frame: the second delivery is RM100.', 'MERANTI (with a corner piece): RM400, and RM200 as the second delivery.'],
      ['Old sofa taken away: RM60 each', 'Carried upstairs: RM50 for each item and each floor above floor 2'],
    ])
    expect(a.rules[0]).toMatch(/Only when the customer asks about delivery.*Never offer, promise or hint at free delivery/)
  })
})

describe('a kind’s warranty, written once (2027-01-03)', () => {
  const MATTRESS = '15-year guarantee\n100-night trial (T&C apply)', SOFA = 'Lifetime Structural Warranty\n5-Year Seating Warranty\n3-Year Mechanism Warranty'
  const given = (of: Record<string, string>, own: string[] = [], from: object = LIST_2990) => catalogueOf({ ...from, warranty: { of, own, at: '2027-01-02T07:00:00Z' } })!
  const of = (c: ReturnType<typeof given>, product: string): [string[] | undefined, boolean] => { const a = ask('get_product', { product }, c); return [part(a, /^Warranty/)?.lines, a.missing.some(m => m.what === 'warranty')] }
  it('is told of every product of the kind that has nothing published, and is missing no more', () => {
    const c = given({ MATTRESS })
    expect([of(c, 'TENUN-FIRM'), of(c, 'TENUN-SOFT'), of(c, 'RUSA')]).toEqual([[['Warranty: 15-year guarantee', '100-night trial (T&C apply)'], false], [['Warranty: 15-year guarantee', '100-night trial (T&C apply)'], false], [['Not written. Say a colleague will check.'], true]])
  })
  it('with a trial comes that nothing says of money back', () => {
    const rule = (c: ReturnType<typeof given>, id: ToolId, input: object) => ask(id, input, c).rules.filter(r => /^Of a trial/.test(r)).length
    expect([['get_product', { product: 'TENUN-FIRM' }], ['get_product', { product: 'tenun' }], ['get_store_info', { about: 'warranty' }], ['get_product', { product: 'RUSA' }]].map(([id, input]) => [rule(given({ MATTRESS }), id as ToolId, input as object), rule(given({ MATTRESS: '15 years' }), id as ToolId, input as object)])).toEqual([[1, 0], [1, 0], [1, 0], [0, 0]])
  })
  it('beside the frame of a sofa, which has the owner’s word', () => {
    expect(of(given({ SOFA }), 'JATI')).toEqual([['Frame: lifetime warranty. That is the frame alone.', 'Warranty: Lifetime Structural Warranty', '5-Year Seating Warranty', '3-Year Mechanism Warranty'], false])
    for (const two of ['Frame: 10 years\nFoam: 5 years', 'Frame:\n10 years', '5 years on foam, 10 years on the structure', '骨架保修十年', 'Rangka 10 tahun; span 5 tahun']) expect([two, of(given({ SOFA: two }), 'JATI')]).toEqual([two, [['Two answers are written for its frame: say a colleague will check.', 'Not written. Say a colleague will check.'], true]])
    for (const one of ['Foam 5 years. Damage to the frame by moving it is not covered.', '骨架终身，海绵 5 年', 'Frame: lifetime, foam: 5 years']) expect([one, of(given({ SOFA: one }), 'JATI')[1]]).toEqual([one, false])
  })
  it('never of one somebody began to write another for: that one waits for Publish', () => {
    expect([of(given({ MATTRESS }, ['m-firm']), 'TENUN-FIRM'), of(given({ MATTRESS }, ['m-firm']), 'TENUN-SOFT')[1]]).toEqual([[['Not written. Say a colleague will check.'], true], false])
  })
  it('a published card says its own, its kind’s where its row is empty, and none where the row was taken off', () => {
    const card = (rows: object[]) => { const l = structuredClone(LIST_2990) as unknown as { docs: object[] }; l.docs[0] = { ...l.docs[0], rows, warranty: '5 years on foam' }; return of(given({ SOFA: '5 years on foam' }, [], l), 'MERANTI')[0]?.at(-1) }
    expect([card([{ id: 'w', name: 'Warranty', v: '2 years on foam' }]), card([{ id: 'w', name: 'Warranty', v: '' }]), card([])]).toEqual(['Warranty: 2 years on foam', 'Warranty: 5 years on foam', 'Foam, fabric, leather and moving parts: not written. Say a colleague will check.'])
  })
  it('a mattress’s Firm and Soft say it at once where it is the same of both', () => {
    const both = (own: string[] = []) => { const a = ask('get_product', { product: 'tenun' }, given({ MATTRESS }, own)); return [a.parts.map(p => p.title).slice(1), part(a, /^Warranty/)?.lines, a.rules[0]] }
    expect([both(), both(['m-soft'])]).toEqual([
      [['Price in RM', 'Warranty of each of them'], ['Warranty: 15-year guarantee', '100-night trial (T&C apply)'], 'For what one of them is like or its thickness, ask with its whole name.'],
      [['Price in RM'], undefined, 'For what one of them is like, its thickness or its warranty, ask with its whole name.'],
    ])
  })
  it('asked of no product, each kind sold has its own, and what nobody wrote is said', () => {
    const a = ask('get_store_info', { about: 'warranty' }, given({ MATTRESS, DINING: '1 year', ACCESSORY: 'XXX' }))
    expect([a.is, a.parts.map(p => [p.title, p.lines])]).toEqual(['found', [
      ['Warranty, sofa', ['Frame: lifetime warranty. That is the frame alone.', 'Foam, fabric, leather and moving parts: not written. Say a colleague will check.']],
      ['Warranty, mattress', ['Warranty: 15-year guarantee', '100-night trial (T&C apply)']], ['Warranty, the others', ['Nothing general is written for bed frame, accessory.']],
    ]])
    expect(a.rules[0]).toMatch(/one product may have its own.*get_product/)
  })
  it('Carres has Carres’s, and a brand without a list none', () => {
    const c = given({ MATTRESS: '10-year guarantee' }, [], LIST_CARRES)
    expect([of(c, 'NILAM')[0], ask('get_store_info', { about: 'warranty' }, c).parts.map(p => p.title), ask('get_store_info', { about: 'warranty' }, none).parts]).toEqual([['Warranty: 10-year guarantee'], ['Warranty, mattress'], [{ title: 'Warranty', lines: ['Nothing general is written of it.'] }]])
  })
  it('the Tools tab says for which kinds it is written', () => {
    const on = (c: ReturnType<typeof given>) => (['get_product', 'get_store_info'] as const).map(id => readsOf(c, id).find(r => /warranty/.test(r.from)))
    expect(on(given({ SOFA, MATTRESS }))).toEqual(Array(2).fill({ from: 'Marketing, warranty by kind', has: 'Written for sofa, mattress', at: '2027-01-02T07:00:00Z' }))
    expect(on(cat)).toEqual(Array(2).fill({ from: 'Marketing, warranty by kind', has: 'None written', at: null }))
  })
})

describe('each brand its own', () => {
  it('Carres has its products and no price: none is said, whichever way it is asked', () => {
    const asked = [ask('search_products', { kind: 'mattress' }, carres), ask('get_product', { product: 'nilam' }, carres), ask('get_promotions', {}, carres), ask('get_store_info', { about: 'delivery' }, carres)]
    expect(asked.map(a => a.is)).toEqual(['found', 'found', 'unknown', 'unknown'])
    for (const a of asked) expect(wordsOf(a)).not.toMatch(/RM\s?\d|MERANTI/)
    expect(asked[0].parts[0].lines).toEqual(['NILAM, mattress'])
    expect(asked[1].missing).toContainEqual({ what: 'price', about: 'every product of Carres' })
    expect(ask('get_product', { product: 'delima' }, carres).is).toBe('off')
    expect(ask('get_product', { product: 'meranti' }, carres).is).toBe('none')
  })
  it('a brand without a list says so', () => expect([ask('search_products', {}, none).is, ask('get_product', { product: 'meranti' }, none).is, ask('get_store_info', { about: 'showrooms' }, none).is]).toEqual(['unknown', 'unknown', 'unknown']))
})

describe('where each reads', () => {
  it('what is there, and when it last changed', () => {
    expect(readsOf(cat, 'search_products')).toEqual([{ from: '2990 POS, Modular', has: '9 products sold, 1 no longer', at: '2026-12-31T20:26:00Z' }, { from: '2990 POS, price list', has: '8 with a price, 1 without', at: '2027-01-01T12:50:00Z' }])
    expect(readsOf(cat, 'get_product')[2]).toEqual({ from: 'Marketing, products', has: '1 story published of 9', at: '2026-12-28T10:46:00Z' })
    expect(readsOf(cat, 'get_product_media').map(r => r.has)).toEqual(['3 photos, 2 videos', '1 photo'])
    expect(readsOf(cat, 'get_store_info').map(r => r.has)).toEqual(['2 showrooms', '1 card', 'None written', 'RM200 an order'])
    expect([readsOf(carres, 'get_product')[1].has, readsOf(carres, 'get_promotions')[0].has, readsOf(none, 'get_product')]).toEqual(['None in the system', 'None in the system', [{ from: 'Products', has: 'None in the system', at: null }]])
  })
})

describe('what the rehearsal of 2027-01-02 showed', () => {
  it('full leather is the thick one too, and one that is asked for by its thickness is that one', () => {
    const l = structuredClone(LIST_2990)
    l.pos.fabrics.push({ code: 'KT-01', series: 'KULIT TEBAL', name: 'Black', active: true, sofaLevel: 'PRICE_FTL', bedframeLevel: 'PRICE_2', sofaAddOn: 'none', bedframeAddOn: 'none' })
    ;(l.pos.models[0].o as { fabrics: string[] }).fabrics.push('KT-01')
    const c = catalogueOf(l)!, groups = (fabric: string) => part(ask('get_product', { product: 'MERANTI', fabric }, c), /Fabrics it comes in/)!.lines!.map(x => x.slice(3).split(':')[0])
    expect([groups('full leather'), groups('full leather thick'), groups('half leather'), groups('leather').length]).toEqual([['Price 5, full leather', 'Price 6, full leather, thick'], ['Price 6, full leather, thick'], ['Price 3, half leather'], 3])
  })
  it('a mattress may be looked for as firm or soft', () => expect([ask('search_products', { words: 'soft' }), ask('search_products', { words: 'firm', kind: 'mattress', size: 'queen' })].map(a => a.parts[0].table?.rows.map(r => r[0]))).toEqual([['TENUN-SOFT'], ['TENUN-FIRM']]))
  it('a name nobody has only looks like the one it shares a word with', () => {
    expect(ask('get_product', { product: 'Tenun Hushy' }).parts[0].title).toBe('Nothing is called Tenun Hushy')
  })
  it('a sofa bed is neither of the two', () => expect([ask('search_products', { words: 'sofa bed' }).is, ask('search_products', { words: 'sofa' }).is]).toEqual(['none', 'found']))
  it('a fabric’s short name is not found inside another word', () => {
    const l = structuredClone(LIST_2990)
    l.pos.fabrics[0].series = 'D'
    const c = catalogueOf(l)!, found = (covered: string) => ask('search_products', { covered }, c).is
    expect([found('pet friendly fabric'), found('D'), found('fabric D'), found('songket gold')]).toEqual(['unknown', 'found', 'found', 'found'])
  })
  it('a mattress’s Firm and Soft are priced side by side; of anything else that shares a name, the customer is asked', () => {
    const both = ask('get_product', { product: 'tenun', size: 'queen' })
    expect([both.parts[1].table, rows(ask('get_product', { product: 'tenun' }), /^Price/)?.length]).toEqual([{ head: ['Product', 'Size', 'Price'], rows: [['TENUN-FIRM', 'Queen, 5 ft', '2,000'], ['TENUN-SOFT', 'Queen, 5 ft', '2,000']], rm: 2 }, 4])
    const l = structuredClone(LIST_2990)
    for (const n of ['KECIL', 'BESAR']) { l.pos.models.push({ id: `m-${n}`, code: n, name: `DAMAR ${n}`, kind: 'BEDFRAME', on: true, o: { sizes: ['K'], fabrics: ['RF-01'] } } as never); l.pos.skus.push({ c: `${n}-(K)`, m: `m-${n}`, n, s: '6FT', l: [{ t: 'PRICE_2', p: 1500 }] } as never) }
    const a = ask('get_product', { product: 'damar' }, catalogueOf(l)!)
    expect([a.is, a.parts[0].title, a.rules[0]]).toEqual(['none', 'More than one goes by damar', 'Ask the customer which one.'])
  })
  it('the warranty every sofa has needs no product', () => {
    expect([part(ask('get_store_info', { about: 'warranty' }), /^Warranty, sofa/)?.lines?.[0], ask('get_store_info', { about: 'warranty' }, carres).is]).toEqual(['Frame: lifetime warranty. That is the frame alone.', 'unknown'])
  })
  it('what narrows a search is what that kind has', () => {
    const l = structuredClone(LIST_2990)
    for (let i = 0; i < 6; i++) { l.pos.models.push({ id: `m-x${i}`, code: `X${i}`, name: `TIDUR${i}-FIRM`, kind: 'MATTRESS', on: true, o: { sizes: ['Q'] } } as never); l.pos.skus.push({ c: `X${i} (Q)`, m: `m-x${i}`, n: 'Q', s: '5FT', l: [{ p: 1000 + i }] } as never) }
    expect(part(ask('search_products', { kind: 'mattress' }, catalogueOf(l)!), /More/)?.lines?.[0]).toBe('3 more fit. Ask one thing to narrow it: the size, firm or soft, the budget.')
  })
})

describe('what the rehearsal of the exam showed (2027-01-03)', () => {
  it('a kind is asked of the promotions as it is said', () => {
    const mattress = ask('get_promotions', { product: 'mattress' }), sofa = ask('get_promotions', { product: 'any sofa' })
    expect([mattress.is, mattress.parts[0].title, mattress.parts[0].lines?.length, ask('get_promotions', { product: '床垫' }).parts[0].title]).toEqual(['found', 'Promotions with a mattress', 3, 'Promotions with a mattress'])
    expect([sofa.is, sofa.parts[0]]).toEqual(['none', { title: 'Promotions with a sofa', lines: ['None.'] }])
  })
  it('for some of a kind, it says that it is for those alone', () => {
    expect(ask('get_promotions').rules.at(-1)).toMatch(/say “selected sofas” or “selected mattresses”/)
    expect(ask('get_promotions', { product: 'tenun firm' }).rules).toHaveLength(1)
  })
  it('a name of two words is the product with both, before all that share one; no longer sold, it is said to be', () => {
    const l = structuredClone(LIST_2990)
    l.pos.models.push({ id: 'm-silk', code: 'SILK', name: 'SILK LATEX PILLOW', kind: 'ACCESSORY', on: false, o: {} } as never)
    const c = catalogueOf(l)!
    for (const product of ['latex pillow', 'pillow, latex']) expect(wordsOf(ask('get_product', { product }, c))).toMatch(/SILK LATEX PILLOW \(SILK\) is no longer sold/)
    expect(ask('get_product', { product: 'bantal pillow' }, c).is).toBe('found')
    // What is offered in its place is a pillow, before whatever else is an accessory.
    expect(part(ask('get_product', { product: 'latex pillow' }, c), /nearest/)?.lines?.[0]).toMatch(/^BANTAL PILLOW/)
  })
  it('what a fabric can do is not known, where a colour nobody has is a no', () => {
    const a = ask('search_products', { covered: 'anti scratch fabric' })
    expect([a.is, a.rules[0], a.missing[0].what, ask('search_products', { covered: '防水' }).is, ask('search_products', { covered: 'purple' }).is]).toEqual(['unknown', 'Say a colleague will check. Neither promise it nor deny it of any fabric or leather.', 'material and comfort', 'unknown', 'none'])
  })
  it('a kind that is sold without a price is said to be sold', () => {
    const l = structuredClone(LIST_2990)
    l.pos.models.push({ id: 'm-table', code: 'TABLE', name: 'DINING TABLE', kind: 'DINING', on: true, o: {} } as never)
    const a = ask('search_products', { kind: 'dining' }, catalogueOf(l)!)
    expect([a.is, a.parts.find(p => /without a price/.test(p.title))?.lines]).toEqual(['found', ['DINING TABLE (TABLE), dining']])
  })
  it('a sofa with no price at all does not promise a list of those it is sold as', () => {
    const a = one('JATI', { layout: '3-seater' })
    expect([part(a, /That sofa/), part(a, /^Price$/)?.lines]).toEqual([undefined, ['No price is in the system for what was asked. Say a colleague will give the price.']])
  })
})
