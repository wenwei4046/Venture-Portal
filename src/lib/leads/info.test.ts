import { describe, expect, it } from 'vitest'
import { HALF_HOURS, cardStatus, forBrand, infoKind, hoursProblem, infoEntries, infoMessage, infoShortcuts, isLive, slug, typedCode, type InfoCard, type LeadInfo } from './info'

const card = (over: Partial<InfoCard> = {}): InfoCard => ({
  id: 'k', catId: 'shop', brandId: 'b1', name: 'KL showroom', code: 'kl', status: 'on', validFrom: null, validUntil: null, note: '',
  fields: [{ key: 'address', label: 'Address', value: 'Jalan Klang Lama' }, { key: 'phone', label: 'Phone', value: '' }], uses: [], ...over,
})
const today = '2026-10-22'

describe('a General info card', () => {
  it('makes a shortcut of its name', () => {
    expect(slug('Instal Plan!')).toBe('instal-plan')
  })
  it('says where it stands', () => {
    expect(cardStatus(card({ status: 'draft' }), today).label).toBe('Draft')
    expect(cardStatus(card({ validFrom: '2026-11-08' }), today)).toEqual({ label: 'Starts 8 Nov', tone: 'none', keys: ['Scheduled'] })
    expect(cardStatus(card({ validUntil: '2026-10-20' }), today)).toEqual({ label: 'Expired', tone: 'red', keys: ['Expired', 'In use'] })
    expect(cardStatus(card({ validUntil: '2026-10-26' }), today)).toEqual({ label: 'Ends in 4 days', tone: 'amber', keys: ['Ending soon', 'In use'] })
    expect(cardStatus(card({ status: 'off' }), today).label).toBe('Off')
    expect(cardStatus(card(), today)).toEqual({ label: 'In use', tone: 'green', keys: ['In use'] })
  })
  it('is live only in use and inside its dates', () => {
    expect(isLive(card(), today)).toBe(true)
    expect(isLive(card({ status: 'off' }), today)).toBe(false)
    expect(isLive(card({ validUntil: '2026-10-21' }), today)).toBe(false)
    expect(isLive(card({ validFrom: '2026-10-22', validUntil: '2026-10-22' }), today)).toBe(true)
  })
})

describe('the Inbox’s menu and the tokens', () => {
  const info: LeadInfo = {
    cats: [{ id: 'shop', kind: 'showroom', label: 'Showrooms', icon: 'store', custom: false }],
    cards: [card(), card({ id: 'p', brandId: null, code: 'instal', name: 'Instalment', fields: [{ key: null, label: 'Plan', value: '0% 12 months' }], note: 'Min RM 1,000' }),
      card({ id: 'c', brandId: 'b2', code: 'puchong' }), card({ id: 'd', code: 'draft-one', status: 'draft' })],
  }
  it('offers the brand’s live cards and every brand’s, as the message each sends', () => {
    const e = infoEntries(info, 'b1', today)
    expect(e.map(x => x.card.code)).toEqual(['kl', 'instal'])
    expect(e[0].fields).toEqual([{ label: 'Address', value: 'Jalan Klang Lama' }])
    expect(e[1].message).toBe('Instalment\nPlan: 0% 12 months\nMin RM 1,000')
  })
  it('a message goes exactly as written: no name, no "Notes" (2026-12-14)', () => {
    const c = card({ name: '您好', fields: [{ key: null, label: '', value: '' }], note: '请问您在找什么尺寸？\n\nhttps://a.my/x ' })
    expect(infoMessage(c)).toBe('请问您在找什么尺寸？\n\nhttps://a.my/x')
    expect(infoEntries({ cats: [], cards: [c] }, 'b1', today)[0].message).not.toContain('Notes')
  })
  it('a card of pictures alone is offered; an empty one is not; each is a /shortcut', () => {
    const pic = { path: 'chat/tpl/00000000-0000-0000-0000-000000000001/a.jpg', name: 'a.jpg', mime: 'image/jpeg', size: 1 }
    const e = infoEntries({ cats: [], cards: [card({ fields: [], files: [pic] }), card({ id: 'z', fields: [] })] }, 'b1', today)
    expect(e.map(x => [x.message, x.files.length])).toEqual([['', 1]])
    expect(infoShortcuts(e).map(x => [x.id.startsWith('info:'), x.shortcut])).toEqual([[true, '/kl']])
  })
  it('keeps a shortcut to letters, digits and dashes', () => {
    expect(typedCode('/Christmas Tree!')).toBe('christmas-tree-')
    expect(typedCode('圣诞')).toBe('')
  })
})

describe('business hours', () => {
  const week = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, on: i < 5, from: '10:00', to: '22:00' }))
  it('lists every half hour as the handoff writes it', () => {
    expect(HALF_HOURS).toHaveLength(48)
    expect([HALF_HOURS[0].l, HALF_HOURS[1].l, HALF_HOURS[24].l, HALF_HOURS[47].l]).toEqual(['12:00 AM', '12:30 AM', '12:00 PM', '11:30 PM'])
  })
  it('says what the save would refuse', () => {
    expect(hoursProblem({ week, specials: [] })).toBeNull()
    expect(hoursProblem({ week: week.map(d => (d.day === 2 ? { ...d, to: '09:00' } : d)), specials: [] })).toBe('Tuesday closes before it opens.')
    expect(hoursProblem({ week: week.map(d => (d.day === 2 ? { ...d, to: '00:00' } : d)), specials: [] })).toBeNull()
    expect(hoursProblem({ week, specials: [{ id: 's', name: 'Deepavali', from: '2026-11-09', to: '2026-11-08', mode: 'closed', open: '10:00', close: '18:00' }] }))
      .toBe('Deepavali ends before it starts.')
  })
})

describe('forBrand (mig 20261102130000)', () => {
  it('reads the brands list, empty = every brand; else the one brand', () => {
    expect(forBrand({ brandId: null, brandIds: [] }, 'b1')).toBe(true)
    expect(forBrand({ brandId: null, brandIds: ['b1', 'b2'] }, 'b2')).toBe(true)
    expect(forBrand({ brandId: null, brandIds: ['b1', 'b2'] }, 'b3')).toBe(false)
    expect(forBrand({ brandId: 'b1' }, 'b1')).toBe(true)
    expect(forBrand({ brandId: null }, 'b9')).toBe(true)
    expect(forBrand({ brandId: 'b1' }, 'b2')).toBe(false)
  })
})

describe('infoKind (General info v2)', () => {
  const c = (o: Partial<Pick<InfoCard, 'status' | 'validFrom' | 'validUntil'>>) => ({ status: 'on' as const, validFrom: null, validUntil: null, ...o })
  it('reads the dates as the handoff does', () => {
    expect(infoKind(c({}), '2026-11-02')).toEqual({ kind: 'live', label: 'In use' })
    expect(infoKind(c({ validFrom: '2026-11-08' }), '2026-11-02')).toEqual({ kind: 'scheduled', label: 'Starts 8 Nov' })
    expect(infoKind(c({ validUntil: '2026-10-30' }), '2026-11-02')).toEqual({ kind: 'expired', label: 'Expired 30 Oct' })
    expect(infoKind(c({ validUntil: '2026-11-16' }), '2026-11-02')).toEqual({ kind: 'soon', label: 'Ends in 14 days' })
    expect(infoKind(c({ validUntil: '2026-11-17' }), '2026-11-02')).toEqual({ kind: 'live', label: 'In use' })
    expect(infoKind(c({ validUntil: '2026-11-03' }), '2026-11-02').label).toBe('Ends in 1 day')
  })
  it('reads a card switched off, or a draft, as Paused', () => {
    expect(infoKind(c({ status: 'off' }), '2026-11-02').kind).toBe('paused')
    expect(infoKind(c({ status: 'draft' }), '2026-11-02').kind).toBe('paused')
  })
})
