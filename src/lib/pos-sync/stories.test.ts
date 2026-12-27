import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { customerContent, keyMatchesHash, parseStoryDelivery } from './stories'

const photo = (n: number) => ({ key: `product-stories/00000000-0000-4000-8000-00000000000${n}.jpg`, kind: 'image' })
const story = (content = {}) => ({ id: 's1', modelId: 'm1', modelName: '2392', category: 'Sofa', series: 2, price: 3990, updatedByName: 'STAFF NAME',
  content: { items: [{ name: 'About', t: 'Sellat', m: photo(1), pics: [photo(2)] }, { name: 'Empty', t: ' ' }], ...content } })
const parse = (...stories: unknown[]) => parseStoryDelivery({ snapshotAt: '2026-12-24T01:00:00Z', mediaBase: 'https://api.example.com/m/', stories })

describe('product stories from the 2990 POS', () => {
  it('keeps what a customer sees and nothing else', () => {
    const r = parse(story({ homes: [
      { photo: photo(3), area: 'PJ', say: 'Lovely', ok: true, okBy: 'CONSENT BY' }, { photo: photo(4), area: 'NO CONSENT', ok: false }] }))
    expect(JSON.stringify(r)).not.toMatch(/STAFF NAME|CONSENT|0002\.jpg|pics/)
    expect(r.ok && r.delivery.mediaBase).toBe('https://api.example.com/m')
    expect(r.ok && r.delivery.stories![0].content).toMatchObject({ items: [{ name: 'About', t: 'Sellat', m: photo(1) }], homes: [{ area: 'PJ', say: 'Lovely' }] })
  })
  it('leaves out a draft, homes switched off and a photo that is not the POS’s', () => {
    expect(parse(story({ draft: true }))).toMatchObject({ ok: true, unreadable: 0, delivery: { stories: [] } })
    const r = parse(story({ homesOn: false, homes: [{ photo: photo(3), ok: true }], hero: { key: 'https://evil.example/x.jpg', kind: 'image' } }), 'junk')
    expect(r).toMatchObject({ ok: true, unreadable: 1, delivery: { stories: [{ content: { homes: [], hero: null } }] } })
  })
  it('refuses what is not a delivery', () => {
    expect(parseStoryDelivery({ stories: [] })).toMatchObject({ ok: false })
    const tell = (more: object) => parseStoryDelivery({ snapshotAt: '2026-12-24T01:00:00Z', ...more })
    expect([tell({}), tell({ stories: 'x' })]).toEqual([{ ok: false, error: 'a delivery holds stories or prices' }, { ok: false, error: 'stories must be a list' }])
    // Prices take the place of those held: what cannot be read as any takes none away.
    expect([tell({ prices: 5 }), tell({ stories: [], prices: { products: {} } })]).toEqual(Array(2).fill({ ok: false, error: 'prices must be what each series and each product asks' }))
  })
  // 27 December 2026: back to one position, an item keeps the names and the photo of its other one there.
  it('an item back at one position is told without its second one', () => {
    const r = parse(story({ items: [{ name: 'Recliner', t: 'It leans', two: false, b1: 'Upright', b2: 'Reclined', m: photo(1), p1: photo(2) }] }))
    expect(r.ok && (r.delivery.stories![0].content as { items: unknown[] }).items).toEqual([{ name: 'Recliner', h: '', t: 'It leans', f: '', b1: '', b2: '', m: photo(1), p1: null }])
  })
  // Shared with the database's own (tests/member-sql/validate-marketing-products-to-the-pos.mjs): a story reads the same whoever wrote it.
  it('keeps a story as the portal keeps its own', () => {
    const { content, kept } = JSON.parse(readFileSync('tests/member-sql/pos-story.json', 'utf8'))
    expect(customerContent(content)).toEqual(kept)
  })
  it('its prices, what its series say and which products stand in them: numbers that are one, words that fit', () => {
    const r = parseStoryDelivery({
      snapshotAt: '2026-12-27T09:00:00Z', mediaBase: null, prices: { series: { 1: 2990, 2: 3990, 3: 4990, 10: 1, x: 2 }, products: { 'm-1': 6990, 'm-2': 0, 'm-3': '5990', "'; drop": 1 }, secret: 1 },
      series: [{ series: 1, name: 'Signature', description: 'd', tone: 't', features: 'f', updatedByName: 'STAFF NAME' }, { series: 2, name: ' ' }, { series: 12, name: 'x' }], seriesOf: { 'm-1': 2, 'm-2': 0, 'm-4': 12 },
    })
    expect(r).toEqual({ ok: true, unreadable: 7, delivery: {
      snapshotAt: '2026-12-27T09:00:00Z', mediaBase: null, prices: { series: { 1: 2990, 2: 3990, 3: 4990 }, products: { 'm-1': 6990 } },
      series: [{ series: 1, name: 'Signature', description: 'd', tone: 't', features: 'f' }], seriesOf: { 'm-1': 2 },
    } })
    // Prices alone say nothing of stories: the ones held stay.
    expect(r.ok && 'stories' in r.delivery).toBe(false)
  })
  it('the key is checked against its hash, and nothing short or unset opens it', () => {
    const key = 'k'.repeat(64), hash = createHash('sha256').update(key).digest('hex')
    expect(keyMatchesHash(key, hash)).toBe(true)
    expect(keyMatchesHash('x'.repeat(64), hash)).toBe(false)
    expect(keyMatchesHash('', createHash('sha256').update('').digest('hex'))).toBe(false)
    expect(keyMatchesHash(key, '')).toBe(false)
  })
})
