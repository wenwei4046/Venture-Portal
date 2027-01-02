import { describe, expect, it } from 'vitest'
import { sampleProduct, type Row } from '@/test/mkt-sample-products'
import { arrange, productFromRow, type ProductDoc, type Series } from './stories'
import {
  mergeById, mergeMarks, moves, NEW_SERIES, newSeries, productClashes, productFields, productPatch, rebaseProduct, rebaseSeries, rebaseWarranty, seriesClashes, seriesFields, seriesPatch, standing, undone, untouched,
  warrantyClashes, warrantyPatch, type ProductFields,
} from './story-edit'

// What is sent of a product, and what two people who write at once are left with (note 15).

const item = (id: string, t = `${id} says`, more: Row = {}): Row => ({ id, name: id, h: '', t, f: '', two: false, b1: '', b2: '', m: null, p1: null, ...more })
const doc = (change: Row = {}) => productFromRow(sampleProduct('2990', 'Annsa', { telling: 't1', rev: 4, items: [item('about'), item('seat')], rows: [{ id: 'care', name: 'Care', v: '' }], photos: [], hero: null, ...change })) as ProductDoc
const fields = (change: Row = {}) => productFields(doc(change))
const type = (f: ProductFields, id: string, t: string): ProductFields => ({ ...f, items: f.items.map(x => (x.id === id ? { ...x, t } : x)) })

describe('what is sent', () => {
  it('nothing while nothing changed, then only the part that did', () => {
    const was = fields()
    expect(productPatch(was, was)).toEqual({})
    expect(productPatch(was, type(was, 'seat', 'Soft'))).toEqual({ items: [was.items[0], { ...was.items[1], t: 'Soft' }] })
    expect(productPatch(was, { ...was, live: true, series: 's1' })).toEqual({ live: true, series: 's1' })
    expect(productPatch({ ...was, hero: 'p1' }, { ...was, hero: null })).toEqual({ hero: null })
  })
  // Two press at once, or a series is moved while somebody reads another beside Publish: only what was read is published.
  it('published goes with the series it was read in, none as well; again for a series or a first story that waits', () => {
    const said = (series: string | null, story = true) => ({ by: 'here' as const, series, story })
    const was = fields()
    expect([productPatch(was, { ...was, live: true, said: said('s1') }), productPatch(was, { ...was, live: true, said: said(null) }), productPatch({ ...was, live: true }, was)]).toEqual([{ live: 's1' }, { live: '' }, { live: false }])
    const out = { ...was, live: true, said: said('s1') }
    expect([productPatch(out, { ...out, said: said('s2') }), productPatch({ ...out, said: said('s1', false) }, out), productPatch(out, { ...out, said: said('s1') })]).toEqual([{ live: 's2' }, { live: 's1' }, {}])
    // …and stands so at once: what waited waits no more.
    const d = doc({ live: true, series: 's2', shown: said('s1') })
    expect([productFields(d).said, standing(d, { ...productFields(d), said: said('s2') }).shown, standing(d, productFields(d)).shown]).toEqual([said('s1'), said('s2'), said('s1')])
    // Where nobody picked a series here Publish answers with the POS's: that is what was pressed, and nothing is left to send. The review of
    // 27 December (7): it never said "is published", and sent it again with every save.
    const pos = doc({ live: true, series: null, shown: { by: 'pos', series: null, story: true } })
    const pressed = { ...productFields(pos), said: said(null) }
    expect([productPatch(productFields(pos), pressed), standing(pos, pressed).shown, productPatch(productFields(pos), { ...pressed, live: false })]).toEqual([{}, { by: 'pos', series: null, story: true }, { live: false }])
    // A spec that was a draft at the switch waits: pressed, it is sent.
    const held = doc({ live: true, series: 's1', shown: { by: 'pos', series: 's1', story: true, held: true } })
    expect(productPatch(productFields(held), { ...productFields(held), said: said('s1') })).toEqual({ live: 's1' })
  })
  it('of one that is not published they have its homes alone: the words of a draft move nothing there', () => {
    expect([{ items: [] }, { rows: [] }, { photos: [] }, { homes: [] }, { homesOn: false }, { live: true }].map(p => moves(p, false))).toEqual([false, false, false, true, true, true])
  })
  it('while something a tablet shows is not kept, the tablets have what stood there before', () => {
    expect([{ items: [] }, { rows: [] }, { homesOn: false }, { live: '' }, { telling: '' }].map(p => moves(p, true))).toEqual([true, true, true, true, true])
    expect([{}, { series: 's1' }, { off: [] }, { name: 'x', on: true }].map(p => moves(p, true))).toEqual([false, false, false, false])
  })
  it('a photo as the database keeps it: never the address it is drawn from, nor who sent it', () => {
    const was = fields()
    const photos = [{ id: 'p1', path: 'product/p1/a.jpg', preview: 'product/p1/small.jpg', name: 'a.jpg', mime: 'image/jpeg', size: 9, by: 'Mei' }, { id: 'p2', lib: 'l1', path: 'library/x/b.jpg', mime: 'image/jpeg' }, { id: 'p3', pos: 'product-stories/k.jpg', url: 'https://pos.example/k.jpg', mime: 'image/jpeg' }]
    expect(productPatch(was, { ...was, photos }).photos).toEqual([{ id: 'p1', path: 'product/p1/a.jpg', preview: 'product/p1/small.jpg', name: 'a.jpg' }, { id: 'p2', lib: 'l1' }, { id: 'p3' }])
    // The same photos read again, with an address of the day: nothing to send.
    expect(productPatch({ ...was, photos }, { ...was, photos: photos.map(p => ({ ...p, size: 10, by: 'Siti' })) })).toEqual({})
  })
  // 2027-01-02, mig 20270110100000: put up here alone, it goes by itself.
  it('the photo its POS shows: alone, or that it has none; nothing a tablet reads moves with it', () => {
    const was = { ...fields(), posPhoto: { id: 'f1', path: 'product/f1/front.jpg', preview: 'product/f1/small.jpg', name: 'a.jpg', mime: 'image/jpeg', size: 9, by: 'Mei', at: '2027-01-02' } }
    const to = { id: 'f2', path: 'product/f2/front.jpg', name: 'b.jpg', mime: 'image/jpeg' }
    expect([productPatch(was, { ...was, posPhoto: to }), productPatch(was, { ...was, posPhoto: null }), productPatch(was, { ...was, posPhoto: { ...was.posPhoto, by: 'Siti' } })]).toEqual([{ posPhoto: { id: 'f2', path: 'product/f2/front.jpg', name: 'b.jpg' } }, { posPhoto: null }, {}])
    expect([moves({ posPhoto: null }, true), moves({ posPhoto: null }, false)]).toEqual([false, false])
    // Two at once: the one who changed it has it; somebody who did not takes theirs.
    const theirs = { ...was, posPhoto: { ...to, id: 'f3' } }
    expect([rebaseProduct({ ...was, posPhoto: to }, was, theirs).posPhoto?.id, rebaseProduct(type(was, 'seat', 'Soft'), was, theirs).posPhoto?.id]).toEqual(['f2', 'f3'])
    expect([undone({ ...was, posPhoto: to }, was, false).posPhoto?.id, 'posPhoto' in undone(type(was, 'seat', 'Soft'), was, false)]).toEqual(['f1', false])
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
    const mine = { ...type(was, 'about', 'Mine'), rows: [{ id: 'care', name: 'Care', v: 'Vacuum' }] }
    const theirs = { ...type(was, 'about', 'Theirs'), rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] }
    const now = rebaseProduct(mine, was, theirs)
    expect([now.items[0].t, now.rows[0].v]).toEqual(['Mine', 'Vacuum'])
    const both = productClashes(mine, was, theirs)
    expect(both.map(x => [x.field, x.words])).toEqual([['short text of about', 'Theirs'], ['care', 'Wipe it']])
    const taken = both.reduce((f, x) => ({ ...f, ...x.take(f) }), now)
    expect([taken.items[0].t, taken.rows[0].v]).toEqual(['Theirs', 'Wipe it'])
  })
  // The review, 2026-12-27: B hid the divan height on a page opened before A hid the leg height — which customers saw again.
  it('a fact each of them hid stays hidden, one each showed again is shown', () => {
    const was = fields({ off: ['sizes'] })
    expect(rebaseProduct({ ...was, off: ['sizes', 'divan'] }, was, { ...was, off: ['sizes', 'legs'] }).off).toEqual(['sizes', 'legs', 'divan'])
    expect(rebaseProduct({ ...was, off: [] }, was, { ...was, off: ['sizes', 'legs'] }).off).toEqual(['legs'])
    expect([mergeMarks(['a'], ['a', 'b'], ['a', 'b']), mergeMarks(['a', 'b'], ['a', 'b'], ['b']), mergeMarks(['b'], [], ['b'])]).toEqual([['a'], ['b'], ['b']])
  })
  // …and A's *+ Text* went as B tinted another section.
  it('the long page is laid out section by section: one written by either stays, one moved is moved', () => {
    const own = { id: 'own1', own: 'text' as const, h: 'Why we made it', t: 'For small rooms', m: null, lay: 'text' as const, tint: false, hide: false }
    const was = fields()
    const laid = arrange(was)
    // Nobody had laid it out yet: over the one that lays itself out.
    const mine = { ...was, secs: laid.map(e => (e.id === 'seat' ? { ...e, tint: !e.tint } : e)) }
    const now = rebaseProduct(mine, was, { ...was, secs: [...laid, own] }).secs!
    expect([now.map(e => e.id), now.find(e => e.id === 'own1')?.t, now.find(e => e.id === 'seat')?.tint]).toEqual([['about', 'seat', 'own1'], 'For small rooms', !laid[1].tint])
    // Laid out by itself again by one of them: what the other wrote for the page alone is still on it.
    const by = { ...was, secs: laid }
    expect(rebaseProduct({ ...by, secs: null }, by, { ...by, secs: [...laid, own] }).secs).toEqual([own])
    expect(rebaseProduct({ ...by, secs: null }, by, by).secs).toBeNull()
  })
  it('the same words of a section by both are said as any others', () => {
    const sec = (t: string) => [{ id: 'own1', own: 'text' as const, h: '', t, m: null, lay: 'text' as const, tint: false, hide: false }]
    const was = { ...fields(), secs: sec('Once') }
    const [mine, theirs] = [{ ...was, secs: sec('Mine') }, { ...was, secs: sec('Theirs') }]
    const now = rebaseProduct(mine, was, theirs)
    const both = productClashes(mine, was, theirs)
    expect([now.secs![0].t, both.map(x => [x.field, x.words]), both[0].take(now)]).toEqual(['Mine', [['text of a section', 'Theirs']], { secs: sec('Theirs') }])
    expect(both[0].take({ ...now, secs: null })).toEqual({})
  })
})

// 2027-01-02 — Loo: "add one pin action … will send this prefer photo first".
describe('a home’s pin', () => {
  const home = (more = {}) => ({ id: 'h1', area: 'Klang', lay: '', say: '', ok: true, path: 'product/h1/a.jpg', ...more }) as ProductFields['homes'][number]
  const sent = (homes: ProductFields['homes'], was = [home()]) => productPatch({ ...fields(), homes: was }, { ...fields(), homes }).homes?.map(h => h.pin)
  it('is sent, and so is that it has none any more; one nobody uses has none', () => {
    expect([sent([home({ pin: true })]), sent([home({ say: 'x' })], [home({ pin: true })]), sent([home({ ok: false, pin: true })])]).toEqual([[true], [false], [false]])
  })
  it('pinned by one while another wrote on it: both stand', () => {
    const was = { ...fields(), homes: [home()] }
    expect(rebaseProduct({ ...was, homes: [home({ say: 'So bright' })] }, was, { ...was, homes: [home({ pin: true })] }).homes).toEqual([home({ say: 'So bright', pin: true })])
  })
})

// The second look at #1380. A yes is somebody's to a photo of their own home: taken back by whoever else, it comes back with a new tick alone.
describe('a home’s yes', () => {
  const home = (more = {}) => ({ id: 'h1', area: 'Klang', lay: '', say: '', ok: true, path: 'product/h1/a.jpg', ...more }) as ProductFields['homes'][number]
  it('of a home somebody else took off while one wrote on it: the words stay, the yes does not', () => {
    const was = { ...fields(), homes: [home()] }
    const mine = { ...was, homes: [home({ area: 'Klang Valley' })] }
    expect(rebaseProduct(mine, was, { ...was, homes: [] }).homes).toEqual([home({ area: 'Klang Valley', ok: false })])
    expect(rebaseProduct(mine, was, { ...was, homes: [home({ ok: false })] }).homes).toEqual([home({ area: 'Klang Valley', ok: false })])
    // Another's, or one put on here, as it was.
    expect(rebaseProduct({ ...was, homes: [home(), home({ id: 'h2' })] }, was, { ...was, homes: [home({ say: 'So bright' })] }).homes).toEqual([home({ say: 'So bright' }), home({ id: 'h2' })])
  })
  it('Undo changes brings the home back, never the yes', () => {
    const before = { ...fields(), homes: [home()] }
    expect(undone({ ...before, homes: [home({ ok: false, say: 'x' })] }, before, true)).toEqual({ homes: [home({ ok: false })] })
    expect(undone({ ...before, homes: [] }, before, true)).toEqual({ homes: [home({ ok: false })] })
    expect(undone({ ...before, homes: [home({ say: 'x' })] }, before, true)).toEqual({ homes: [home()] })
    // Only the yes was taken back: there is nothing to put back.
    expect(undone({ ...before, homes: [home({ ok: false })] }, before, true)).toEqual({})
  })
})

describe('Undo changes', () => {
  it('puts back the words and pictures, never where it stands', () => {
    const before = fields()
    const now = { ...type(before, 'about', 'Other words'), live: true, series: 's1', off: ['modules'] }
    expect(undone(now, before, true)).toEqual({ items: before.items, off: [] })
    expect(undone({ ...before, live: true }, before, true)).toEqual({})
  })
  it('of a story that was the POS’s when it was opened, the POS’s stands again', () => {
    const before = fields({ telling: '' })
    const now = { ...type(before, 'about', 'Other words'), telling: 't2', rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }] }
    expect(undone(now, before, true)).toEqual({ telling: '', rows: before.rows })
  })
  // The review, 2026-12-27: 92 of the 93 products of 2990 have no story in the POS, and Undo asked for it all the same.
  it('where the POS has none, what was written is taken out of it, and the POS is not asked for one', () => {
    const before = fields({ telling: '', items: [] })
    const now = { ...before, telling: 't2', items: fields().items }
    expect(undone(now, before, false)).toEqual({ items: [] })
    // Kept by the database, nothing is left to undo.
    expect(undone({ ...before, telling: '' }, before, false)).toEqual({})
  })
  it('of one written here that another took the place of, that one stands again, as it was', () => {
    const before = fields()
    expect(undone({ ...before, telling: '', items: [] }, before, true)).toEqual({ telling: 't1', items: before.items })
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

describe('what each kind is covered for', () => {
  const was = { SOFA: '10 years', MATTRESS: '5 years' }
  it('sends the kinds that changed, one that was emptied too', () => {
    expect([warrantyPatch(was, was), warrantyPatch(was, { ...was, DINING: '' }), warrantyPatch(was, { ...was, SOFA: '', DINING: '1 year' })]).toEqual([{}, {}, { SOFA: '', DINING: '1 year' }])
  })
  it('two at once, kind by kind; the same one written by both is said, with the way to theirs', () => {
    const [mine, theirs] = [{ ...was, SOFA: '12 years', DINING: '1 year' }, { MATTRESS: '7 years', SOFA: '15 years', BEDFRAME: '3 years' }]
    expect(rebaseWarranty(mine, was, theirs)).toEqual({ SOFA: '12 years', MATTRESS: '7 years', BEDFRAME: '3 years', DINING: '1 year' })
    expect(warrantyClashes(mine, was, theirs).map(x => [x.field, x.words, x.take(mine)])).toEqual([['sofa warranty', '15 years', { SOFA: '15 years' }]])
    // Taken out by them, left alone here: gone. The same words by both are no clash.
    expect([rebaseWarranty(was, was, { SOFA: '10 years' }), warrantyClashes({ SOFA: 'x' }, was, { SOFA: 'x' })]).toEqual([{ SOFA: '10 years', MATTRESS: '' }, []])
  })
})
