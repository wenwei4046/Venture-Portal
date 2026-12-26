import { describe, expect, it } from 'vitest'
import { sampleProduct, type Row } from '@/test/mkt-sample-products'
import { productFromRow, type ProductDoc, type Series } from './stories'
import {
  mergeById, NEW_SERIES, newSeries, productClashes, productFields, productPatch, rebaseProduct, rebaseSeries, seriesClashes, seriesFields, seriesPatch, standing, undone, untouched, type ProductFields,
} from './story-edit'

// What is sent of a product, and what two people who write at once are left with (note 15).

const item = (id: string, t = `${id} says`, more: Row = {}): Row => ({ id, name: id, h: '', t, f: '', two: false, b1: '', b2: '', m: null, p1: null, ...more })
const doc = (change: Row = {}) => productFromRow(sampleProduct('2990', 'Annsa', { here: true, rev: 4, items: [item('about'), item('seat')], rows: [{ id: 'care', name: 'Care', v: '' }], photos: [], hero: null, ...change })) as ProductDoc
const fields = (change: Row = {}) => productFields(doc(change))
const type = (f: ProductFields, id: string, t: string): ProductFields => ({ ...f, items: f.items.map(x => (x.id === id ? { ...x, t } : x)) })

describe('what is sent', () => {
  it('nothing while nothing changed, then only the part that did', () => {
    const was = fields()
    expect(productPatch(was, was)).toEqual({})
    expect(productPatch(was, type(was, 'seat', 'Soft'))).toEqual({ items: [was.items[0], { ...was.items[1], t: 'Soft' }] })
    expect(productPatch(was, { ...was, live: true, series: 's1', price: 6990 })).toEqual({ live: true, series: 's1', price: '6990' })
    expect(productPatch({ ...was, price: 6990, hero: 'p1' }, { ...was, price: null, hero: null })).toEqual({ price: '', hero: null })
  })
  it('a photo as the database keeps it: never the address it is drawn from, nor who sent it', () => {
    const was = fields()
    const photos = [{ id: 'p1', path: 'product/p1/a.jpg', preview: 'product/p1/small.jpg', name: 'a.jpg', mime: 'image/jpeg', size: 9, by: 'Mei' }, { id: 'p2', lib: 'l1', path: 'library/x/b.jpg', mime: 'image/jpeg' }, { id: 'p3', pos: 'product-stories/k.jpg', url: 'https://pos.example/k.jpg', mime: 'image/jpeg' }]
    expect(productPatch(was, { ...was, photos }).photos).toEqual([{ id: 'p1', path: 'product/p1/a.jpg', preview: 'product/p1/small.jpg', name: 'a.jpg' }, { id: 'p2', lib: 'l1' }, { id: 'p3' }])
    // The same photos read again, with an address of the day: nothing to send.
    expect(productPatch({ ...was, photos }, { ...was, photos: photos.map(p => ({ ...p, size: 10, by: 'Siti' })) })).toEqual({})
  })
  it('a name left empty is not sent', () => {
    const was = fields()
    expect(productPatch(was, { ...was, name: '  ', kind: 'DINING' })).toEqual({ kind: 'DINING' })
  })
  it('what stands on the screen says how far it is', () => {
    const d = doc({ items: [], rows: null })
    expect([standing(d, productFields(d)).told, standing(d, { ...productFields(d), rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] }).told]).toEqual([false, true])
  })
})

describe('two at once', () => {
  const line = (id: string, v = id) => ({ id, v })
  it('a line of a list: put on, taken off and moved by either stands', () => {
    const was = [line('a'), line('b'), line('c')]
    // Put on after one they took off: it stands after the one before that.
    expect(mergeById([line('a'), line('b'), line('new'), line('c')], was, [line('a'), line('c')]).map(x => x.id)).toEqual(['a', 'new', 'c'])
    expect(mergeById([line('first'), ...was], was, [...was, line('last')]).map(x => x.id)).toEqual(['first', 'a', 'b', 'c', 'last'])
    expect(mergeById([line('c'), line('a'), line('b')], was, [line('a'), line('b'), line('c'), line('d')]).map(x => x.id)).toEqual(['c', 'd', 'a', 'b'])
    // Taken off by them while it was written on here: it stays, with what was written.
    expect(mergeById([line('a'), line('b', 'mine'), line('c')], was, [line('a'), line('c')])).toEqual([line('a'), line('b', 'mine'), line('c')])
  })
  it('each keeps the fields they wrote, of the same item', () => {
    const was = fields()
    const mine = type(was, 'about', 'Mine')
    const theirs = { ...was, items: was.items.map(x => (x.id === 'about' ? { ...x, h: 'Their heading' } : x)), series: 's2', rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] }
    const now = rebaseProduct(mine, was, theirs)
    expect(now.items[0]).toMatchObject({ t: 'Mine', h: 'Their heading' })
    expect([now.series, now.rows[0].v]).toEqual(['s2', 'Wipe it'])
    expect(productClashes(mine, was, theirs)).toEqual([])
  })
  it('the same words by both: ours stand, theirs are said and can be taken', () => {
    const was = fields()
    const mine = { ...type(was, 'about', 'Mine'), rows: [{ id: 'care', name: 'Care', v: 'Vacuum' }], price: 6000 }
    const theirs = { ...type(was, 'about', 'Theirs'), rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }], price: 7000 }
    const now = rebaseProduct(mine, was, theirs)
    expect([now.items[0].t, now.rows[0].v, now.price]).toEqual(['Mine', 'Vacuum', 6000])
    const both = productClashes(mine, was, theirs)
    expect(both.map(x => [x.field, x.words])).toEqual([['price', 'RM 7,000'], ['short text of about', 'Theirs'], ['care', 'Wipe it']])
    const taken = both.reduce((f, x) => ({ ...f, ...x.take(f) }), now)
    expect([taken.items[0].t, taken.rows[0].v, taken.price]).toEqual(['Theirs', 'Wipe it', 7000])
  })
})

describe('Undo changes', () => {
  it('puts back the words and pictures, never where it stands', () => {
    const before = fields()
    const now = { ...type(before, 'about', 'Other words'), live: true, series: 's1', off: ['modules'] }
    expect(undone(now, before)).toEqual({ items: before.items, off: [] })
    expect(undone({ ...before, live: true }, before)).toEqual({})
  })
  it('of a story that was the POS’s when it was opened, the POS’s stands again', () => {
    const before = fields({ here: false })
    const now = { ...type(before, 'about', 'Other words'), here: true, rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] }
    expect(undone(now, before)).toEqual({ here: false, rows: before.rows })
  })
})

describe('a series', () => {
  const s: Series = { id: 's1', no: 2, name: 'Beyond', text: 'One idea further', tone: '', feat: '', price: 3990, from: false, shade: 0, rev: 3, by: '', at: '' }
  it('sends what changed; without a name it has nothing to be kept under', () => {
    const was = seriesFields(s)
    expect([seriesPatch(s, was), seriesPatch(s, { ...was, tone: 'Calm' }), seriesPatch(s, { ...was, name: ' ', tone: 'Calm' })]).toEqual([{}, { tone: 'Calm' }, { tone: 'Calm' }])
  })
  it('one just begun is nowhere until something is written of it; then all of it is sent', () => {
    const made = newSeries('n1', 1)
    expect([untouched(made, seriesFields(made)), seriesPatch(made, seriesFields(made)), made.name]).toEqual([true, {}, NEW_SERIES])
    expect(seriesPatch(made, { ...seriesFields(made), text: 'For small rooms' })).toEqual({ name: NEW_SERIES, text: 'For small rooms' })
    expect(untouched({ rev: 1 }, seriesFields(made))).toBe(false)
  })
  it('two at once, field by field', () => {
    const was = seriesFields(s)
    const [mine, theirs] = [{ ...was, tone: 'Calm', name: 'Further' }, { ...was, feat: 'Soft', name: 'Beyond us' }]
    expect(rebaseSeries(mine, was, theirs)).toEqual({ name: 'Further', text: 'One idea further', tone: 'Calm', feat: 'Soft' })
    expect(seriesClashes(mine, was, theirs).map(x => [x.field, x.words, x.take(mine)])).toEqual([['name', 'Beyond us', { name: 'Beyond us' }]])
  })
})
