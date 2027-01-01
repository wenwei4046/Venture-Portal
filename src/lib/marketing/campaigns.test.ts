import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, sampleBoard } from '@/test/mkt-sample'
import { sampleCampaign, sampleCampaigns, sampleCampKit } from '@/test/mkt-sample-campaigns'
import { boardFromRow } from './board'
import {
  aiReads, aiText, campsFor, campaignFromDoc, campaignPath, campaignsFromRow, campDays, campFinds, campHref, campKitFromRow, campLength, campLine, campStand, campTaskHref, dayBefore,
  EMPTY_KIT, fileWord, linesDone, newCampHref, noOffer, offerId, offerWords, productKey, shelfOf, taskPicks, wholeFigure, type CampDoc, type CampOffer,
} from './campaigns'

// 2026-12-27 — Marketing View v2, note 10: a campaign, every fact a field of its own. The handoff's own seven, on its day —
// Thursday 24 December 2026.

const { today, rows } = campaignsFromRow(sampleCampaigns())
const one = (code: string) => rows.find(r => r.code === code)!
const doc = (code: string) => campaignFromDoc(sampleCampaign(code)) as CampDoc
const offer = (v: Partial<CampOffer>): CampOffer => ({ id: 'x', kind: 'discount', text: '', value: null, stock: null, min: null, ...v })

describe('what the database answers', () => {
  it('each as a list needs it', () => {
    expect([today, rows.length]).toEqual(['2026-12-24', 7])
    expect(one('CMP-2990-2612-002')).toMatchObject({ name: 'Year-end clearance', co: { code: '2990', name: '2990 Home' }, kind: 'promotion', from: '2026-12-19', until: '2027-01-10', by: 'Rachel', mine: true, tasks: ['TSK-2990-2612-009'] })
    expect(one('CMP-2990-2612-002').offers[2]).toEqual({ id: 'o3', kind: 'voucher', text: 'For the next visit', value: 100, stock: 200, min: 1 })
  })

  it('a campaign is told to customers only where the database says so, word for word', () => {
    const at = (told: unknown) => campaignFromDoc({ ...(sampleCampaign('CMP-2990-2612-002') as object), told })?.told
    expect([doc('CMP-2990-2612-002').told, at(true), at('true'), at(null)]).toEqual([false, true, false, false])
  })

  it('nothing it does not know breaks it', () => {
    expect(campaignsFromRow(null)).toEqual({ today: '', rows: [] })
    expect(campaignFromDoc(null)).toBeNull()
    const odd = campaignFromDoc({ id: '1', kind: 'sale', products: [{ name: '' }, 5], offers: [{ kind: 'x' }, { id: 'a', kind: 'x', value: 'many' }], from: null })!
    expect([odd.kind, odd.products, odd.offers, odd.from, odd.files]).toEqual(['promotion', [], [{ id: 'a', kind: 'discount', text: '', value: null, stock: null, min: null }], '', []])
    expect(campKitFromRow(undefined)).toEqual(EMPTY_KIT)
  })
})

describe('its days', () => {
  const says = (from: string, until: string, on = today) => { const s = campStand({ from, until }, on); return [s.says, s.own.says, s.sign, s.tone, s.lane] }
  it('planned, running, over', () => {
    expect(says('2026-12-29', '2027-02-05')).toEqual(['In 5 days', 'Planned', 'date', 'grey', 'off'])
    expect(says('2026-12-25', '2026-12-25')).toEqual(['Tomorrow', 'Planned', 'date', 'grey', 'off'])
    expect(says('2026-12-24', '2026-12-24')).toEqual(['Day 1 of 1', 'Running', 'live', 'camp', 'off'])
    expect(says('2026-12-19', '2027-01-10')).toEqual(['Day 6 of 23', 'Running', 'live', 'camp', 'off'])
    expect(says('2026-12-01', '2026-12-24')).toEqual(['Day 24 of 24', 'Running', 'live', 'camp', 'off'])
    expect(says('2026-12-07', '2026-12-23')).toEqual(['Ended', 'Ended', 'tick', 'done', 'done'])
  })

  it('in words, and how many', () => {
    expect([campDays(one('CMP-CAR-2612-001')), campDays({ from: '2026-12-24', until: '2026-12-24' })]).toEqual(['29 Dec – 5 Feb', '24 Dec'])
    expect([campLength(one('CMP-CAR-2612-001')), campLength({ from: '2026-12-24', until: '2026-12-24' })]).toEqual([39, 1])
  })

  it('what is made for it is due the working day before', () => {
    expect(dayBefore('2026-12-29')).toBe('2026-12-28')
    // A Monday: the Friday before; a holiday then is no working day.
    expect(dayBefore('2026-12-28')).toBe('2026-12-25')
    expect(dayBefore('2026-12-28', new Set(['2026-12-25']))).toBe('2026-12-24')
    const c = one('CMP-CAR-2612-001')
    expect(campTaskHref(c, today)).toBe('/marketing/new?campaign=CMP-CAR-2612-001&day=2026-12-28&sub=CAR')
    // It runs already: no day is offered.
    expect(campTaskHref(one('CMP-2990-2612-002'), today)).toBe('/marketing/new?campaign=CMP-2990-2612-002&sub=2990')
  })
})

describe('what the customer gets', () => {
  it('in words, a voucher with its figures', () => {
    expect(doc('CMP-2990-2612-002').offers.map(offerWords)).toEqual(['Discount: Up to 50% off display pieces', 'Gift: Free delivery in the Klang Valley', 'Voucher: For the next visit, RM 100, 200 in stock, min. 1 item'])
    expect(offerWords(offer({ kind: 'voucher', value: 1200, stock: 5000, min: 2 }))).toBe('Voucher: RM 1,200, 5,000 in stock, min. 2 items')
    // 2026-12-27, the review: RM 299.90 was kept as 29,990.
    expect(['299.90', 'RM 1,299.90', '299.', '1,500', 'RM. 40', '.5', '', '12345678'].map(t => wholeFigure(t, 7))).toEqual([299, 1299, 299, 1500, 40, 5, null, 1234567])
    expect(wholeFigure('2.5', 3)).toBe(2)
  })
  it('a line with nothing on it', () => {
    expect([noOffer(offer({ text: '  ' })), noOffer(offer({ kind: 'voucher' })), noOffer(offer({ kind: 'voucher', stock: 0 })), noOffer(offer({ text: 'x' }))]).toEqual([true, true, false, false])
    // Figures typed before it became a gift are kept, and count for nothing.
    expect(noOffer(offer({ kind: 'gift', value: 50 }))).toBe(true)
  })
  it('each keeps an id of its own', () => {
    expect(offerId([], 1000)).toBe('rs')
    expect(offerId([{ id: 'rs' }, { id: 'rt' }], 1000)).toBe('ru')
  })
})

describe('its products', () => {
  const kit = campKitFromRow(sampleCampKit())
  const sub = (code: string) => kit.subs.find(s => s.code === code)!.id
  it('a company’s own list: everything, a whole kind, each', () => {
    const shelf = shelfOf(kit, sub('2990'))
    expect(shelf.slice(0, 3).map(g => [g.id, g.name, g.n])).toEqual([['all', 'All products', 76], ['all:SOFA', 'All sofas', 35], ['all:MATTRESS', 'All mattresses', 16]])
    expect(shelf.find(g => g.name === 'Lotti')).toEqual({ sub: sub('2990'), id: 'model:7a91dcc6', name: 'Lotti', cat: 'Sofa', brand: '' })
    expect(shelf.find(g => g.id === 'all:FABRIC_ACCESSORY')?.name).toBe('All sofa accessories')
    expect(shelfOf(kit, sub('HC'))).toEqual([])
  })
  // 2026-12-27 — the user's own test, point 14: Carres's products come from its Product page, the ones off sale too.
  it('one off sale stands last, says so and is in no count; a kind of nothing else is no line of its own', () => {
    const k = campKitFromRow({ models: [
      { sub: 'car', id: 'model:1', name: 'AM 9038', kind: 'SOFA', off: true }, { sub: 'car', id: 'model:2', name: 'AM 9015', kind: 'SOFA', face: 'product/2/small.jpg' }, { sub: 'car', id: 'model:3', name: 'DSL 8019', kind: 'BEDFRAME', off: true }] })
    expect(k.models.map(m => [m.name, m.pic, m.face, m.off])).toEqual([['AM 9038', null, null, true], ['AM 9015', null, 'product/2/small.jpg', false], ['DSL 8019', null, null, true]])
    expect(shelfOf(k, 'car').map(g => [g.id, g.name, g.n, !!g.off])).toEqual([
      ['all', 'All products', 1, false], ['all:SOFA', 'All sofas', 1, false], ['model:2', 'AM 9015', undefined, false], ['model:1', 'AM 9038', undefined, true], ['model:3', 'DSL 8019', undefined, true]])
    expect(shelfOf({ ...k, models: k.models.filter(m => m.off) }, 'car').map(g => g.name)).toEqual(['AM 9038', 'DSL 8019'])
  })
  it('two of the same', () => {
    expect([productKey({ id: 'all', name: 'All products' }), productKey({ name: ' Queen Mattresses' })]).toEqual(['all', 'name:queen mattresses'])
  })
})

describe('its tasks', () => {
  // As picture 10b draws them.
  it('each on a line: the stage now, who and by when — or done', () => {
    const c = doc('CMP-CAR-2612-001')
    const lines = c.tasks.map(t => campLine(t, SAMPLE_NOW))
    expect(lines.map(l => [l.code, l.name, l.stage, l.who, l.day, l.done, l.stand.says])).toEqual([
      ['TSK-CAR-2612-014', 'CNY sofa subscription reels', 'Edit', 'Ali', '24 Dec', false, 'Approval'],
      ['MKT-CAR-2612-003-D02', 'Image post 2/4', 'Caption & schedule', 'Jason', '28 Dec', false, 'Approval'],
      ['MKT-CAR-2612-003-D03', 'Image post 3/4', 'Design', 'Siti', '28 Dec', false, 'Not accepted'],
      ['MKT-CAR-2612-003-D05', 'Reels 1/2', 'Script', 'Mei', '28 Dec', false, 'Pending'],
    ])
    expect([linesDone(lines), linesDone([])]).toEqual(['0 of 4', ''])
    const done = campLine({ ...c.tasks[0], project: { ...c.tasks[0].project, status: 'done', doneAt: '2026-12-23T17:30:00+00:00' } }, SAMPLE_NOW)
    expect([done.stage, done.who, done.day, done.done]).toEqual(['', '', '24 Dec', true])
  })
})

describe('what it may be linked to', () => {
  const board = boardFromRow(sampleBoard())
  it('every task that is work of its own, with its line; a series by its runs, nothing cancelled', () => {
    const picks = taskPicks(board, SAMPLE_NOW)
    const reels = picks.find(p => p.id === 'TSK-CAR-2612-014')!
    expect([reels.name, reels.co?.code, reels.due, reels.done, reels.line.stage, reels.line.who]).toEqual(['CNY sofa subscription reels', 'CAR', '2026-12-24', false, 'Edit', 'Ali'])
    expect(reels.find).toContain('TSK-CAR-2612-014')
    const [first] = board.projects
    const run = { ...first, id: 'run', trackId: 'RCR-X-1-R01', kind: 'recurring' as const, series: 'all', run: 1 }
    const series = { ...first, id: 'all', trackId: 'RCR-X-1', kind: 'recurring' as const, series: null, run: null }
    const odd = { ...board, projects: [first, { ...first, id: 'gone', status: 'cancelled' as const }, series, run], stages: [] }
    expect(taskPicks(odd, SAMPLE_NOW).map(p => p.id)).toEqual([first.id, 'run'])
    expect(taskPicks({ ...odd, projects: [series] }, SAMPLE_NOW).map(p => p.id)).toEqual(['all'])
  })

  it('a task’s page keeps its own campaigns, and those not over for two months yet', () => {
    const old = { ...one('CMP-2990-2612-001'), id: 'old', until: '2026-10-24', tasks: ['t1'] }
    const near = { ...old, id: 'near', until: '2026-10-25', tasks: [] }
    expect(campsFor([old, near], 't1', today).map(c => c.id)).toEqual(['old', 'near'])
    expect(campsFor([old, near], 't2', today).map(c => c.id)).toEqual(['near'])
  })
})

describe('what AI reads', () => {
  it('every field, in plain words', () => {
    const rows = aiReads(doc('CMP-2990-2612-002'), SAMPLE_NOW)
    expect(rows.map(r => r.k)).toEqual(['ID', 'Campaign', 'Company', 'Type', 'Theme', 'Products', 'Offer', 'Period', 'Status', 'Photos', 'Tasks'])
    expect(aiText(rows)).toBe(`ID: CMP-2990-2612-002
Campaign: Year-end clearance
Company: 2990 Home
Type: Promotion
Theme: Showroom pieces must go
Products:
- Lotti (Sofa)
- 2392 (Sofa)
- Annsa (Sofa)
- Booqit (Sofa)
- Qubbu (Sofa)
- Trrbu (Sofa)
Offer:
- Discount: Up to 50% off display pieces
- Gift: Free delivery in the Klang Valley
- Voucher: For the next visit, RM 100, 200 in stock, min. 1 item
Period: 19 Dec 2026 to 10 Jan 2027, 23 days
Status: Running until 10 Jan 2027
Photos:
- 16 sofa designs.jpg
- Lotti.jpg
- 16 sofa designs, Chinese.jpg
Tasks: Outlet year-end clearance banner (Final check, Rachel, 23 Dec)`)
  })
  it('nothing there is a dash; its minutes when there are any; one day is one day', () => {
    const c = { ...doc('CMP-HC-2612-002'), from: '2026-12-20', until: '2026-12-20', theme: '', products: [], tasks: [], minutes: [{ id: 'm', code: 'MIN-2612-003', title: 'Kickoff', status: 'draft', project: null, trackId: null }] }
    const text = aiText(aiReads(c, SAMPLE_NOW))
    expect(text).toContain('Theme: -\nProducts: -\n')
    expect(text).toContain('Period: 20 Dec 2026, 1 day\nStatus: Ended on 20 Dec 2026\nPhotos: -\nTasks: -\nMinutes: Kickoff (MIN-2612-003)')
  })
})

describe('where it is', () => {
  it('its page, the window of a new one, its files', () => {
    expect(campHref('CMP-CAR-2612-001')).toBe('/marketing/campaigns/CMP-CAR-2612-001')
    expect(newCampHref({ company: 'CAR', from: '2027-01-02', until: '2027-01-05', task: undefined })).toBe('/marketing/campaigns/new?company=CAR&from=2027-01-02&until=2027-01-05')
    expect(newCampHref()).toBe('/marketing/campaigns/new')
    expect(campaignPath('CNY 沙发 (1).JPG', 'u')).toBe('campaign/u/CNY-1.jpg')
    expect([fileWord('Floor plan.pdf'), fileWord('README')]).toEqual(['PDF', 'File'])
  })
  it('a search finds it by its theme, its products and its offers', () => {
    const words = campFinds(one('CMP-2990-2612-002')).toLowerCase()
    for (const w of ['campaign', 'showroom pieces', 'qubbu', 'klang valley gift', 'voucher', 'promotion']) expect(words).toContain(w)
  })
})
