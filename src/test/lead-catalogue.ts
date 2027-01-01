// One brand's list as `lead_ai_catalogue` answers it, for the tests of Lead View's look-ups. Every product, price, fabric and place here is
// made up: the real list is nobody's to read in a public repository.

const BRAND = 'b1'
const LEFT = '(LHF)', RIGHT = '(RHF)'
const meranti = (() => {
  const two: Array<[string, number, number | null]> = [['1A', 1000, 1300], ['2A', 1700, 2200], ['L', 1500, 2000], ['1A(P)', 1600, null]]
  const one: Array<[string, number, number | null]> = [['1NA', 800, 1100], ['2NA', 1500, null], ['CNR', 1200, null], ['1S', 1100, 1500], ['2S', 1900, 2500]]
  const all = [...two.flatMap(([c, p, l]) => [[c + LEFT, p, l], [c + RIGHT, p, l]] as Array<[string, number, number | null]>), ...one]
  return { pieces: all.map(x => x[0]), skus: all.map(([c, p, l]) => ({ c: `7101-${c}`, m: 'm-meranti', n: `SOFA MERANTI ${c}`, s: null, l: [{ h: '24', t: 'PRICE_2', p }, { h: '30', t: 'PRICE_2', p: p + 100 }, ...(l ? [{ h: '24', t: 'PRICE_3', p: l }] : [])] })) }
})()
const sofa = (sizes: string[], compartments: string[], fabrics: string[], more = {}) => ({ sizes, compartments, fabrics, ...more })
const fabric = (code: string, series: string, name: string, level: string, sofaAddOn = 'none') => ({ code, series, name, active: true, sofaLevel: level, bedframeLevel: 'PRICE_2', sofaAddOn, bedframeAddOn: 'none' })
const bed = (code: string, model: string, size: string, feet: string, p: number, w?: number) => ({ c: `${code}-(${size})`, m: model, n: `${code} ${feet}`, s: feet, l: [{ t: 'PRICE_2', p, ...(w ? { w } : {}) }] })
const shot = (id: string, mime: string, size: number, more = {}) => ({ id, mime, size, path: `product/${id}/file`, ...more })

export const LIST_2990 = {
  v: 'v1', brand: { id: BRAND, name: '2990s' }, list: '2990', today: '2027-01-02', at: { prices: '2027-01-01T12:50:00Z', products: '2026-12-31T20:26:00Z', stories: '2026-12-28T10:46:00Z', info: null },
  pos: {
    models: [
      { id: 'm-meranti', code: '7101', name: 'MERANTI', kind: 'SOFA', on: true, o: sofa(['30', '24'], meranti.pieces, ['PS-01', 'PS-02', 'SK-01', 'BT-01', 'KL-01', 'KF-01', 'GONE-01'], { specials: ['Latex Seat', 'HB Cover'] }) },
      { id: 'm-kapur', code: '7055', name: 'Kapur', kind: 'SOFA', on: false, o: sofa(['24'], ['1A(LHF)', '1A(RHF)', '2A(LHF)', '2A(RHF)', 'L(LHF)', 'L(RHF)'], []) },
      { id: 'm-kapur-chair', code: 'KPR CHAIR', name: 'KAPUR LOUNGE CHAIR', kind: 'ACCESSORY', on: true, o: {} },
      { id: 'm-jati', code: '7200', name: 'JATI', kind: 'SOFA', on: true, o: sofa(['24'], ['2S'], ['PS-01']) },
      { id: 'm-cengal', code: '7300', name: 'CENGAL', kind: 'SOFA', on: true, o: sofa(['32', '36'], ['1B(LHF)', '1B(RHF)', 'L(LHF)', 'L(RHF)'], ['PS-01'], { sofa_accessories_needed: ['back'], mixed_seat_sizes: true }) },
      { id: 'm-firm', code: 'TENUN-FIRM', name: 'TENUN-FIRM', kind: 'MATTRESS', on: true, o: { sizes: ['K', 'Q'], mattress_thickness_cm: 28 } },
      { id: 'm-soft', code: 'TENUN-SOFT', name: 'TENUN-SOFT', kind: 'MATTRESS', on: true, o: { sizes: ['K', 'Q'] } },
      { id: 'm-rusa', code: 'rusa', name: 'RUSA', kind: 'BEDFRAME', on: true, o: { sizes: ['Q', 'K'], fabrics: ['RF-01'], divan_heights: ['8"', '10“'], specials: ['HB Cover'] } },
      { id: 'm-gajah', code: 'gajah', name: 'GAJAH', kind: 'BEDFRAME', on: true, o: { sizes: ['K'], fabrics: ['RF-01'] } },
      { id: 'm-bantal', code: 'BANTAL', name: 'BANTAL PILLOW', kind: 'ACCESSORY', on: true, o: {} },
    ],
    skus: [
      ...meranti.skus,
      ...['1B(LHF)', '1B(RHF)', 'L(LHF)', 'L(RHF)'].map(c => ({ c: `7300-${c}`, m: 'm-cengal', n: c, s: null, l: [{ h: '32', t: 'PRICE_2', p: 1400 }] })),
      { c: 'HOUSE TENUN-FIRM MATT (K)', m: 'm-firm', n: 'K', s: '6FT', l: [{ p: 2300 }] }, { c: 'HOUSE TENUN-FIRM MATT (Q)', m: 'm-firm', n: 'Q', s: '5FT', l: [{ p: 2000 }] },
      { c: 'HOUSE TENUN-SOFT MATT (K)', m: 'm-soft', n: 'K', s: '6FT', l: [{ p: 2300 }] }, { c: 'HOUSE TENUN-SOFT MATT (Q)', m: 'm-soft', n: 'Q', s: '5FT', l: [{ p: 2000 }] },
      bed('RUSA', 'm-rusa', 'Q', '5FT', 1200, 900), bed('RUSA', 'm-rusa', 'K', '6FT', 1400, 900), bed('GAJAH', 'm-gajah', 'K', '6FT', 1000, 1100),
      { c: 'BANTAL', m: 'm-bantal', n: 'BANTAL', s: null, l: [{ p: 90 }] }, { c: 'KPR CHAIR', m: 'm-kapur-chair', n: 'CHAIR', s: null, l: [{ p: 700 }] },
    ],
    sets: [
      { id: 's-3l', b: '7101', m: [['2A(LHF)'], ['1NA'], ['L(RHF)']], f: '2026-12-01', o: 1, i: [], l: { PRICE_2: { 24: 3500 } } },
      { id: 's-l', b: '7101', m: [['2A(LHF)'], ['L(RHF)']], f: '2026-12-01', o: 2, i: [], l: { PRICE_2: { 24: 2900, 30: 3100 }, PRICE_3: { 24: 3900 } } },
      { id: 's-l2', b: '7101', m: [['L(LHF)'], ['2A(RHF)']], f: '2026-12-01', o: 3, i: [], l: { PRICE_2: { 24: 2900, 30: 3100 }, PRICE_3: { 24: 3900 } } },
      { id: 's-3', b: '7101', m: [['1A(LHF)', '1A(RHF)'], ['2A(LHF)', '2A(RHF)']], f: '2026-12-01', o: 4, i: [], l: { PRICE_2: { 24: 2500, 30: 2700 } } },
      { id: 's-later', b: '7101', m: [['2S']], f: '2027-02-01', o: 0, i: [], l: { PRICE_2: { 24: 1, 30: 1 } } },
      { id: 's-c', b: '7300', m: [['1B(LHF)', '1B(RHF)'], ['L(LHF)', 'L(RHF)']], f: '2026-12-01', o: 1, i: [{ modelId: 'm-bantal', model: 'BANTAL PILLOW', qty: 2 }], l: { PRICE_2: { '36_32': 3000 } } },
    ],
    fabrics: [
      fabric('PS-01', 'PASAR', 'Pearl', 'PRICE_2'), fabric('PS-02', 'PASAR', 'empty', 'PRICE_2'), fabric('SK-01', 'SONGKET', 'Gold', 'PRICE_2', 'A'), fabric('BT-01', 'BATIK', 'Indigo', 'PRICE_2', 'B'),
      fabric('KL-01', 'KULIT', 'Tan', 'PRICE_3'), fabric('KF-01', 'KULIT', 'Black', 'PRICE_4'), fabric('RF-01', 'RANGKA', 'Grey', 'PRICE_2'), fabric('NO-01', 'LINEN', 'Snow', 'PRICE_2'),
    ],
    addOns: [{ on: 'sofa', ref: null, tier: 'PRICE_2', price: 100 }, { on: 'sofa', ref: null, tier: 'PRICE_3', price: 200 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_2', price: 150 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_3', price: 400 }],
    extras: [{ group: 'special', label: 'Latex Seat', when: null, price: 300 }, { group: 'special', label: 'Latex Seat', when: 'with CNR', price: 600 }, { group: 'special', label: 'HB Cover', when: null, price: 80 }, { group: 'divanHeights', label: '10"', when: null, price: 120 }],
    promotions: [
      { id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1, buy: [{ category: 'MATTRESS', modelId: 'm-firm' }, { category: 'MATTRESS', modelId: 'm-soft' }], get: [{ category: 'BEDFRAME', modelId: 'm-rusa' }, { category: 'BEDFRAME', modelId: 'm-gajah' }] },
      { id: 'p2', name: 'Promo 1', type: 'promo', active: true, qty: 1, buy: [{ category: 'MATTRESS', modelId: 'm-soft' }], get: [{ category: 'MATTRESS', modelId: 'm-soft' }] },
      { id: 'p3', name: 'Gift', type: 'free_gift', active: true, qty: 2, buy: [{ category: 'MATTRESS', modelId: 'm-firm', sizes: ['K'] }], get: [{ code: 'BANTAL', name: 'BANTAL' }] },
      { id: 'p4', name: 'Promo 2', type: 'promo', active: true, qty: 1, buy: [{ category: 'SOFA', modelId: 'm-kapur' }], get: [{ category: 'SOFA', modelId: 'm-kapur' }] },
    ],
    delivery: { base: 200, cross: 100, rules: [{ on: [{ category: 'SOFA', modelId: 'm-meranti', compartments: ['CNR'] }], fee: 400, cross: 200 }] },
    orderAddOns: [{ id: 'a', name: 'Old sofa taken away', about: '', price: 60, per: 'piece' }, { id: 'f', name: 'Carried upstairs', about: '', price: 50, per: 'floor_item', freeFloors: 2 }],
  },
  docs: [{
    key: 'm-meranti', name: 'MERANTI', kind: 'SOFA', code: '7101', on: true, live: true, series: 'sr-1', off: [], homesOn: true, hero: 'p1', warranty: '',
    options: { sizes: ['24', '30'], modules: 13, divan: null, total: null, thick: null, legs: null, fabrics: 6 },
    items: [
      { id: 'i1', name: 'About', h: 'XXX', t: 'It is low and wide. Yours today for RM2,990!', f: '', m: 'p1' }, { id: 'i2', name: 'Headrest', h: 'Lean back', t: 'It tilts by hand.', f: 'Made with a steel hinge.', m: 'p2' }, { id: 'i3', name: 'Foam', h: '', t: 'testing', f: '' },
    ],
    rows: [{ id: 'material', name: 'Material', v: 'Solid wood' }, { id: 'care', name: 'Care', v: 'XXX' }, { id: 'warranty', name: 'Warranty', v: '' }],
    photos: [shot('p3', 'image/png', 9_000_000), shot('p1', 'image/jpeg', 2_000_000), shot('p2', 'image/jpeg', 9_000_000, { preview: 'product/p2/small.jpg' }), shot('v1', 'video/mp4', 30_000_000), shot('v2', 'video/mp4', 5_000_000)],
    homes: [{ ...shot('h1', 'image/jpeg', 1_000_000), area: 'Ipoh', lay: '2A + L', say: '', ok: true }, { ...shot('h2', 'image/jpeg', 1_000_000), area: 'Muar', lay: 'Corner', say: '', ok: false }],
  }],
  series: [{ id: 'sr-1', name: 'Pasir', text: 'Calm lines. Across the collection the price stays the same: RM2,990. Made to last.', feat: '' }],
  info: {
    cats: [{ id: 'c-shop', kind: 'showroom', label: 'Showrooms' }, { id: 'c-pay', kind: 'topic', label: 'Payment methods' }],
    cards: [
      { id: 'k1', catId: 'c-shop', brandId: BRAND, brandIds: [BRAND], name: 'Main showroom', code: 'main', status: 'on', validFrom: null, validUntil: null, note: '📍 1, Jalan Contoh, 50000 Kuala Lumpur\n11AM-9PM daily\nhttps://maps.example/main', fields: [] },
      { id: 'k2', catId: 'c-shop', brandId: BRAND, brandIds: [BRAND], name: 'Pop up', code: 'pop', status: 'on', validFrom: null, validUntil: null, note: '2, Jalan Contoh, 10000 George Town', fields: [] },
      { id: 'k3', catId: 'c-shop', brandId: BRAND, brandIds: [BRAND], name: 'Closed one', code: 'old', status: 'on', validFrom: null, validUntil: '2026-12-31', note: '3, Jalan Contoh', fields: [] },
      { id: 'k4', catId: 'c-pay', brandId: BRAND, brandIds: [BRAND], name: 'Installment', code: 'pay', status: 'on', validFrom: null, validUntil: null, note: '12 months at 0% with Bank Contoh', fields: [] },
    ],
  },
}

export const LIST_CARRES = {
  v: 'c1', brand: { id: 'b2', name: 'Carres' }, list: 'CAR', today: '2027-01-02', at: {}, pos: null, docs: [], series: [], info: { cats: [], cards: [] },
  list_rows: [{ key: 'x1', name: 'NILAM', kind: 'MATTRESS', code: null, on: true }, { key: 'x2', name: 'DELIMA', kind: 'MATTRESS', code: null, on: false }],
}
