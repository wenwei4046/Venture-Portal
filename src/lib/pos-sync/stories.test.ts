import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { keyMatchesHash, parseStoryDelivery } from './stories'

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
    expect(r.ok && r.delivery.stories[0].content).toMatchObject({ items: [{ name: 'About', t: 'Sellat', m: photo(1) }], homes: [{ area: 'PJ', say: 'Lovely' }] })
  })
  it('leaves out a draft, homes switched off and a photo that is not the POS’s', () => {
    expect(parse(story({ draft: true }))).toMatchObject({ ok: true, unreadable: 0, delivery: { stories: [] } })
    const r = parse(story({ homesOn: false, homes: [{ photo: photo(3), ok: true }], hero: { key: 'https://evil.example/x.jpg', kind: 'image' } }), 'junk')
    expect(r).toMatchObject({ ok: true, unreadable: 1, delivery: { stories: [{ content: { homes: [], hero: null } }] } })
  })
  it('refuses what is not a delivery', () => {
    expect(parseStoryDelivery({ stories: [] })).toMatchObject({ ok: false })
    expect(parseStoryDelivery({ snapshotAt: '2026-12-24T01:00:00Z' })).toMatchObject({ ok: false, error: 'stories must be a list' })
  })
  it('the key is checked against its hash, and nothing short or unset opens it', () => {
    const key = 'k'.repeat(64), hash = createHash('sha256').update(key).digest('hex')
    expect(keyMatchesHash(key, hash)).toBe(true)
    expect(keyMatchesHash('x'.repeat(64), hash)).toBe(false)
    expect(keyMatchesHash('', createHash('sha256').update('').digest('hex'))).toBe(false)
    expect(keyMatchesHash(key, '')).toBe(false)
  })
})
