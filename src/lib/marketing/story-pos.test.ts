import { describe, expect, it } from 'vitest'
import { customerContent } from '@/lib/pos-sync/stories'
import { sampleProduct, type Row } from '@/test/mkt-sample-products'
import { productFromRow, type ProductDoc } from './stories'
import { posKeys, publicStory, toSend } from './story-pos'

// The way back to the POS (note 15, step 2 — used by nothing yet): what this page keeps, as its `publicStory`.

const key = (n: number, end = 'jpg') => `product-stories/00000000-0000-4000-8000-00000000000${n}.${end}`
const item = (id: string, more: Row = {}): Row => ({ id, name: ` ${id} `, h: ' A heading ', t: `${id} says\n`, f: '', two: false, b1: 'left over', b2: '', m: null, p1: null, ...more })
const doc = (change: Row = {}) => productFromRow(sampleProduct('2990', 'Annsa', {
  telling: 't1', hero: 'p1',
  photos: [{ id: 'p1', pos: key(1), url: 'https://pos.example/1.jpg', mime: 'image/jpeg' }, { id: 'p2', path: 'product/p2/b.mp4', mime: 'video/mp4' }, { id: 'p3', path: 'product/p3/c.jpg', mime: 'image/jpeg' }],
  items: [item('About', { m: 'p1' }), item('Recliner', { two: true, b1: 'Upright', b2: 'Reclined', m: 'p2', p1: 'p1' }), item('Empty', { t: ' ' })],
  homes: [{ id: 'h1', pos: key(4), url: 'https://pos.example/4.jpg', mime: 'image/jpeg', area: 'Kajang', lay: '', say: 'We love it', ok: true }, { id: 'h2', pos: key(5), url: 'https://pos.example/5.jpg', mime: 'image/jpeg', area: 'Klang', lay: '', say: '', ok: false }],
  ...change,
})) as ProductDoc

describe('as the POS shows a story', () => {
  it('what a customer sees and nothing else: no item without words, no home without a yes, no name of a button left over', () => {
    expect(publicStory(doc(), posKeys({ p2: key(2, 'mp4') }))).toEqual({
      hero: { key: key(1), kind: 'image' },
      items: [
        { name: 'About', h: 'A heading', t: 'About says', f: '', b1: '', b2: '', m: { key: key(1), kind: 'image' }, p1: null },
        { name: 'Recliner', h: 'A heading', t: 'Recliner says', f: '', b1: 'Upright', b2: 'Reclined', m: { key: key(2, 'mp4'), kind: 'video' }, p1: { key: key(1), kind: 'image' } },
      ],
      homes: [{ area: 'Kajang', lay: '', say: 'We love it', photo: { key: key(4), kind: 'image' } }],
    })
    expect(publicStory(doc({ homesOn: false })).homes).toEqual([])
  })
  it('a photo the POS has no copy of is not in it, and is on the list of what goes there first', () => {
    expect(publicStory(doc()).items[1].m).toBeNull()
    expect(toSend(doc()).map(f => f.id)).toEqual(['p2'])
    expect(toSend(doc({ hero: 'p3' })).map(f => f.id)).toEqual(['p2', 'p3'])
    expect(posKeys()({ id: 'x', mime: 'image/jpeg', pos: '../secrets.jpg' })).toBeNull()
  })
  it('goes round: read back as a story of the POS is, nothing of it is lost', () => {
    const story = publicStory(doc(), posKeys({ p2: key(2, 'mp4') }))
    // The POS keeps the owner's yes beside each home.
    expect(customerContent({ ...story, homes: story.homes.map(h => ({ ...h, ok: true })) })).toEqual(story)
  })
})
