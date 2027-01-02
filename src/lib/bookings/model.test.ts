import { describe, expect, it } from 'vitest'
import { addDays, blankDraft, canSay, confirmText, dayOf, draftOf, draftPayload, draftProblem, figuresOf, holds, monthOf, placesOn, rangeOf, rangeWords, roomFor, roomsFor, slotsOn, stepped, timesOver, weekOf, whenWords, withTelling, writesChinese, type Booking, type Showroom } from './model'

const week = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, on: true, from: '11:00', to: '21:00' }))
const pj: Showroom = { id: 'PJ', name: '2990s PJ', taking: true, week, specials: [], minutes: 60, places: 5, days: 14, address: '51, Jln Utara', mapUrl: 'https://maps.app.goo.gl/x', outletIds: ['pj'], brandIds: ['home'], taken: { '2027-01-09T14:00': 2, '2027-01-09T15:00': 5 } }
const booking = (o: Partial<Booking> = {}): Booking => ({ id: 'b', shop: 'PJ', shopName: '2990s PJ', start: '2027-01-09T06:00:00+00:00', minutes: 60, contactId: 'c', brandId: 'home', name: 'Mdm Lee', phone: '', people: 3, kinds: ['Sofa', 'Dining'], products: 'Sellat L-shape', note: 'cats', by: 'cs', byName: 'Wei Lam', state: 'booked', log: [], createdAt: '', ...o })
const now = Date.parse('2027-01-09T13:30:00+08:00')

describe('a showroom’s times', () => {
  it('runs from opening to the last slot that still ends in time', () => {
    expect([slotsOn(pj, '2027-01-09')[0], slotsOn(pj, '2027-01-09').at(-1), slotsOn(pj, '2027-01-09').length]).toEqual(['11:00', '20:00', 10])
    expect(slotsOn({ ...pj, minutes: 90 }, '2027-01-09').at(-1)).toBe('18:30')
    expect(slotsOn({ ...pj, week: week.map(d => ({ ...d, from: '22:00', to: '00:00' })) }, '2027-01-09')).toEqual(['22:00', '23:00'])
  })
  it('is closed on a day of the week, on a holiday, and keeps a short day short', () => {
    const shut = { ...pj, week: week.map(d => ({ ...d, on: d.day !== 6 })) } // the 9th is a Saturday
    expect([slotsOn(shut, '2027-01-09'), slotsOn(shut, '2027-01-10').length]).toEqual([[], 10])
    const day = (mode: 'closed' | 'custom') => ({ ...shut, specials: [{ id: 'x', name: 'Eve', from: '2027-01-08', to: '2027-01-09', mode, open: '11:00', close: '13:00' }] })
    expect([slotsOn(day('closed'), '2027-01-09'), slotsOn(day('custom'), '2027-01-09')]).toEqual([[], ['11:00', '12:00']])
  })
  it('says what is left of each, and takes nothing from a visit for standing where it stands', () => {
    const at = (time: string, own?: string) => placesOn(pj, '2027-01-09', now, own).find(x => x.time === time)
    expect([at('12:00')?.past, at('13:00')?.past, at('14:00')?.left, at('15:00')?.left, at('15:00', '2027-01-09T15:00')?.left]).toEqual([true, false, 3, 0, 1])
  })
})

describe('days, as the office has them', () => {
  it('reads an instant by the office’s clock', () => {
    expect([dayOf('2027-01-08T16:30:00Z'), whenWords('2027-01-09T06:00:00+00:00')]).toEqual(['2027-01-09', 'Sat 9 Jan, 2:00 pm'])
  })
  it('draws a week from Monday and a month in whole weeks', () => {
    expect([weekOf('2027-01-10')[0], weekOf('2027-01-04')[6]]).toEqual(['2027-01-04', '2027-01-10'])
    const jan = monthOf('2027-01-09')
    expect([jan.length, jan[0][0], jan.at(-1)!.at(-1), monthOf('2027-02-10').length]).toEqual([5, '2026-12-28', '2027-01-31', 4])
    expect(rangeOf('month', '2027-01-09')).toEqual({ from: '2026-12-28', to: '2027-01-31' })
    // Never more than the database answers in one (62 days).
    for (let m = 0; m < 24; m++) { const r = rangeOf('month', addDays('2027-01-15', m * 30)); expect(addDays(r.from, 62) >= r.to).toBe(true) }
  })
  it('says which days these are', () => {
    expect([rangeWords('day', '2027-01-09'), rangeWords('week', '2027-01-09'), rangeWords('week', '2027-01-01'), rangeWords('month', '2027-01-09')]).toEqual(['Sat 9 Jan 2027', '4 – 10 Jan 2027', '28 Dec – 3 Jan 2027', 'Jan 2027'])
  })
  it('keeps a row for who was booked before the hours were changed', () => {
    const rows = timesOver({ ...pj, minutes: 120 }, ['2027-01-09', '2027-01-10'], [booking({ start: '2027-01-09T06:30:00Z' }), booking({ start: '2027-01-12T05:00:00Z' })])
    expect(rows).toEqual(['11:00', '13:00', '14:30', '15:00', '17:00', '19:00'])
  })
  it('steps a day, a week, a month', () => {
    expect([stepped('day', '2027-01-31', 1), stepped('week', '2027-01-09', -1), stepped('month', '2027-01-31', 1), stepped('month', '2027-01-01', -1), stepped('month', '2027-12-31', 1)]).toEqual(['2027-02-01', '2027-01-02', '2027-02-01', '2026-12-01', '2028-01-01'])
  })
})

describe('what the days add up to', () => {
  it('never counts one nobody has spoken of as not come, and leaves out the cancelled', () => {
    const list = [booking(), booking({ state: 'moved', start: '2027-01-08T06:00:00Z' }), booking({ state: 'came', by: 'ai' }), booking({ state: 'no_show' }), booking({ state: 'confirmed', by: 'showroom' }), booking({ state: 'cancelled' })]
    const f = figuresOf(list, now)
    expect(f).toMatchObject({ booked: 5, came: 1, noShow: 1, unsaid: 1, toCome: 2, by: { ai: { booked: 1, came: 1, noShow: 0 }, cs: { booked: 3, came: 0, noShow: 1 }, showroom: { booked: 1, came: 0, noShow: 0 } } })
    expect(f.came + f.noShow + f.unsaid + f.toCome).toBe(f.booked)
  })
  it('gives a place away for a visit that is cancelled, and for no other', () => {
    expect((['booked', 'confirmed', 'moved', 'came', 'no_show', 'cancelled'] as const).filter(state => !holds({ state }))).toEqual(['cancelled'])
  })
  it('lets nobody have come before the day', () => {
    expect([canSay(booking(), '2027-01-08'), canSay(booking(), '2027-01-09'), canSay(booking({ state: 'cancelled' }), '2027-01-09')]).toEqual([false, true, false])
  })
})

describe('the form', () => {
  it('offers a brand its own showrooms that take bookings; one with none, any', () => {
    const kj = { ...pj, id: 'CKJ', brandIds: ['carres'] }, all = [pj, kj, { ...pj, id: 'X', taking: false }]
    expect([roomsFor(all, 'home'), roomsFor(all, 'mini'), roomsFor(all, null)].map(l => l.map(s => s.id))).toEqual([['PJ'], ['PJ', 'CKJ'], ['PJ', 'CKJ']])
  })
  it('opens on the showroom the chat is of', () => {
    const kj = { ...pj, id: 'CKJ', brandIds: ['home', 'carres'], outletIds: ['kj', 'kj-carres'] }, all = [kj, pj]
    expect([roomFor(all, 'home', 'pj'), roomFor(all, 'home', 'kj'), roomFor(all, 'home', null), roomFor(all, 'carres', 'pj'), roomFor([], 'home', 'pj')]).toEqual(['PJ', 'CKJ', 'CKJ', 'CKJ', ''])
  })
  it('asks what they come to see, a day, a time and a name', () => {
    const d = blankDraft('PJ')
    expect([draftProblem({ ...d, shop: '' }), draftProblem(d), draftProblem({ ...d, kinds: ['Sofa'] }), draftProblem({ ...d, kinds: ['Sofa'], day: '2027-01-09', time: '14:00' }), draftProblem({ ...d, kinds: ['Sofa'], day: '2027-01-09', time: '14:00', name: 'Lee', people: '31' }), draftProblem({ ...d, kinds: ['Sofa'], day: '2027-01-09', time: '14:00', name: 'Lee' })])
      .toEqual(['Choose a showroom.', 'What do they come to see?', 'Pick a day and a time.', 'Whose visit is it? A name, please.', 'How many people: 1 to 30.', null])
  })
  it('sends back what it was given', () => {
    expect(draftPayload(draftOf(booking()), 'c')).toEqual({ shop: 'PJ', start: '2027-01-09T14:00:00+08:00', contactId: 'c', name: 'Mdm Lee', phone: '', people: '3', kinds: ['Sofa', 'Dining'], products: 'Sellat L-shape', note: 'cats' })
  })
})

describe('what the customer is told', () => {
  it('says the day, the time, where, and asks once for a number it has not', () => {
    expect(confirmText(booking(), pj, true)).toBe('帮你约好了 😊\n礼拜六 9 Jan，2:00 pm\n2990s PJ · 51, Jln Utara\nhttps://maps.app.goo.gl/x\n要看：沙发、餐桌 · Sellat L-shape\n\n方便留 WhatsApp 号码吗？只是用来提醒你，不留也没关系。')
    expect(confirmText(booking({ phone: '0171234567' }), { ...pj, mapUrl: '' }, false)).toBe('Your visit is booked 😊\nSat 9 Jan, 2:00 pm\n2990s PJ · 51, Jln Utara\nTo see: Sofa, Dining · Sellat L-shape')
  })
  it('says a new time as one, and asks for nothing', () => {
    expect([confirmText(booking(), pj, true, true).split('\n').slice(0, 2), confirmText(booking(), pj, false, true).endsWith('To see: Sofa, Dining · Sellat L-shape')]).toEqual([['时间帮你改好了 😊', '礼拜六 9 Jan，2:00 pm'], true])
  })
  it('never says what was written for the showroom', () => { expect(confirmText(booking({ note: 'haggles' }), pj, false)).not.toContain('haggles') })
  it('never leaves two times in the reply box, nor one of a visit that is cancelled', () => {
    const first = { words: 'Booked: 2 pm', fresh: 'Booked: 2 pm', was: [] }, moved = { words: 'Moved: 4 pm', fresh: 'Booked: 4 pm', was: ['Booked: 2 pm', 'Booked: 2 pm'] }
    expect([withTelling('', first), withTelling('Hi Mdm Lee ', first)]).toEqual(['Booked: 2 pm', 'Hi Mdm Lee\n\nBooked: 2 pm'])
    expect([withTelling('Hi Mdm Lee\n\nBooked: 2 pm', moved), withTelling('', moved), withTelling('see you', moved)]).toEqual(['Hi Mdm Lee\n\nBooked: 4 pm', 'Moved: 4 pm', 'see you\n\nMoved: 4 pm'])
    const gone = { words: '', fresh: '', was: ['Booked: 2 pm', 'Booked: 2 pm'] }
    expect([withTelling('Hi\n\nBooked: 2 pm', gone), withTelling('see you', gone)]).toEqual(['Hi', 'see you'])
  })
  it('goes by how they write', () => {
    expect([writesChinese(['hi', '礼拜六可以吗']), writesChinese(['你好', '请问价钱', 'ok']), writesChinese(['hello', 'how much']), writesChinese([])]).toEqual([true, true, false, false])
  })
})
