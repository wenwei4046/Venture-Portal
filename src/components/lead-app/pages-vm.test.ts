import { describe, expect, it } from 'vitest'
import { phoneInsight } from '@/lib/leads/insight'
import type { LeadContact } from '@/lib/leads/types'
import { brandRateRows, campaignCards, funnelRows, hoursNow, infoSections, leaveRows, quickRows, specialRows, weekRows } from './pages-vm'
import { pagesSample } from './pages-sample'

const S = pagesSample()
const BRANDS: Record<string, string> = { 'b-2990': '2990s', 'b-mini': '2990s mini', 'b-carress': 'Carress' }
const brandName = (id: string) => BRANDS[id] ?? ''

describe('Insight on a phone (LeadPhone.dc.html › funnel, brandRates)', () => {
  it('each step as a share of the chats, its bar as wide; Got phone green, Closed ink', () => {
    expect(funnelRows(S.insight['30'].funnel)).toEqual([
      { label: 'Chats', n: 241, pct: '', width: '100%', tone: 'accent' },
      { label: 'Got phone', n: 132, pct: '55%', width: '55%', tone: 'pos' },
      { label: 'Handed to sales', n: 97, pct: '40%', width: '40%', tone: 'accent' },
      { label: 'Came to showroom', n: 41, pct: '17%', width: '17%', tone: 'accent' },
      { label: 'Closed', n: 18, pct: '7%', width: '7%', tone: 'fg' },
    ])
    expect(funnelRows([{ label: 'Chats', n: 0 }, { label: 'Got phone', n: 0 }]).map(r => r.width)).toEqual(['0%', '0%'])
  })
  it('phone rate by brand: the chats and the share that gave a phone', () => {
    expect(brandRateRows([{ name: '2990s', chats: 133, phones: 77 }, { name: 'Carress', chats: 1, phones: 0 }, { name: 'New', chats: 0, phones: 0 }]))
      .toEqual([{ name: '2990s', sub: '133 chats', rate: '58%' }, { name: 'Carress', sub: '1 chat', rate: '0%' }, { name: 'New', sub: '0 chats', rate: '—' }])
  })
  it('the server’s sum: tests left out unless they are all there is', () => {
    const c = (over: Partial<LeadContact>) => ({ id: Math.random().toString(36), brandId: 'b-2990', sourceAd: '', isTest: false, phone: null, handedAt: null, cameAt: null, shown: null, closedAt: null, ...over }) as LeadContact
    const brands = [{ id: 'b-2990', name: '2990s' }, { id: 'b-carress', name: 'Carress' }]
    const r = phoneInsight([c({ phone: '012' }), c({ phone: '013', handedAt: 'x', closedAt: 'y' }), c({}), c({ isTest: true, phone: '014' })], brands)
    expect(r.onlyTests).toBe(false)
    expect(r.funnel.map(s => s.n)).toEqual([3, 2, 1, 0, 1])
    expect(r.brands).toEqual([{ name: '2990s', chats: 3, phones: 2 }, { name: 'Carress', chats: 0, phones: 0 }])
    expect(phoneInsight([c({ isTest: true })], brands)).toMatchObject({ onlyTests: true, funnel: [{ label: 'Chats', n: 1 }, { n: 0 }, { n: 0 }, { n: 0 }, { n: 0 }] })
  })
})

describe('Campaigns on a phone', () => {
  it('Sent says when and what it did; Scheduled when it goes (the office’s day and time); Draft that it is not scheduled', () => {
    expect(campaignCards(S.campaigns, brandName)).toEqual([
      { id: 'c-raya', name: 'Raya sofa promo', brand: '2990s', status: 'Sent', dot: 'pos', line: '12 Nov · 184 sent · 9 bought' },
      { id: 'c-yearend', name: 'Year-end mattress sale', brand: 'Carress', status: 'Scheduled', dot: 'warn', line: 'Mon 30 Nov · 10:00' },
      { id: 'c-pj', name: 'New showroom PJ', brand: '2990s', status: 'Draft', dot: 'disabled', line: 'Not scheduled' },
    ])
  })
})

describe("Profile › Lead View's pages", () => {
  it('quick replies, the most used first, with the brand each is for', () => {
    const rows = quickRows(S.quick, brandName)
    expect(rows.slice(0, 3).map(r => [r.shortcut, r.brand, r.used])).toEqual([['/price', '2990s', 64], ['/phone', 'All brands', 57], ['/instal', 'All brands', 41]])
    expect(rows).toHaveLength(14)
  })
  it('general info: each category’s cards in use today, their filled fields and note; links open', () => {
    const s = infoSections(S.info, '2026-11-27', brandName)
    expect(s.map(x => [x.label, x.cards.map(c => c.name)])).toEqual([
      ['Showrooms', ['2990s Kelana Jaya', 'Carress Taman Maluri']], ['Delivery', ['Klang Valley']], ['Payment methods', ['Instalments']], ['Warranty and returns', ['Sofa warranty']],
    ])
    const kj = s[0].cards[0]
    expect(kj.brands).toBe('2990s')
    expect(kj.fields.map(f => [f.label, f.href])).toEqual([
      ['Address', null], ['Opening hours', null], ['Phone', 'tel:0378802990'], ['Google Maps', 'https://maps.app.goo.gl/kj2990'], ['Notes', null],
    ])
    expect(s[1].cards[0].brands).toBe('All brands')
  })
  it('working hours now: open, not yet, closed for the day, a special date closed', () => {
    expect(hoursNow(S.hours, '2026-11-27', '15:00')).toEqual({ open: true, line: 'Open now · closes 22:00' })
    expect(hoursNow(S.hours, '2026-11-27', '09:05')).toEqual({ open: false, line: 'Closed now · opens 10:00' })
    expect(hoursNow(S.hours, '2026-11-27', '22:00')).toEqual({ open: false, line: 'Closed now · opens tomorrow 10:00' })
    expect(hoursNow(S.hours, '2026-12-25', '12:00')).toEqual({ open: false, line: 'Closed today · Christmas · opens tomorrow 10:00' })
    const weekdays = { ...S.hours, week: S.hours.week.map(d => ({ ...d, on: d.day <= 5 })) }
    expect(hoursNow(weekdays, '2026-11-28', '12:00')).toEqual({ open: false, line: 'Closed today · opens Mon 10:00' })
    expect(hoursNow({ ...S.hours, week: S.hours.week.map(d => ({ ...d, to: '00:00' })) }, '2026-11-27', '23:30').open).toBe(true)
  })
  it('the week Monday first with today marked; special dates and leave from today on', () => {
    const w = weekRows({ ...S.hours, week: S.hours.week.map(d => ({ ...d, on: d.day !== 7 })) }, '2026-11-27')
    expect(w.map(r => [r.day, r.hours, r.today])).toEqual([
      ['Monday', '10:00 – 22:00', false], ['Tuesday', '10:00 – 22:00', false], ['Wednesday', '10:00 – 22:00', false], ['Thursday', '10:00 – 22:00', false],
      ['Friday', '10:00 – 22:00', true], ['Saturday', '10:00 – 22:00', false], ['Sunday', 'Closed', false],
    ])
    expect(specialRows(S.hours, '2026-11-27')).toEqual([{ id: 'sp-xmas', name: 'Christmas', when: '25 Dec', hours: 'Closed', now: false }])
    expect(specialRows(S.hours, '2026-12-26')).toEqual([])
    expect(leaveRows([...S.leave, { id: 'old', userId: null, name: 'Gone', from: '2026-11-01', to: '2026-11-02' }], '2026-11-27')).toEqual([{ id: 'lv-1', name: 'Kai Yee', when: '3 – 4 Dec', now: false }])
  })
})
