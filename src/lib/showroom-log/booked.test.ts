import { describe, expect, it } from 'vitest'
import { showroomFields } from '@/test/showroom-fields'
import { addPayload, addProblem, blankAdding, byWords, dayName, daysOf, factsOf, formFrom, isAsked, listOn, mayBeSaid, partiesOn, productsIn, timesOn, unsaid, type LinkBooking, type LinkCalendar } from './booked'
import { formProblem } from './model'

const TODAY = '2027-01-09', NOW = Date.parse('2027-01-09T14:30:00+08:00')
const booking = (more: Partial<LinkBooking> = {}): LinkBooking => ({
  id: 'b', start: '2027-01-09T06:00:00+00:00', minutes: 60, name: 'Mdm Lee', phone: '•••• 4721', people: 3, kinds: ['Sofa', 'Dining'], products: 'Sellat L-shape', note: '家里有猫', by: 'cs', byName: 'Wei Lam', state: 'booked', source: 'facebook', logged: '', ...more,
})
const calendar = (list: LinkBooking[], more: Partial<LinkCalendar> = {}): LinkCalendar => ({
  key: 'k', today: TODAY, days: 14, ahead: 14, adds: true, week: [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, on: true, from: '11:00', to: '21:00' })), specials: [], minutes: 60, places: 5, list, ...more,
})
const on = (day: string, time: string, more: Partial<LinkBooking> = {}) => booking({ id: `${day}T${time}${more.name ?? ''}`, start: `${day}T${time}:00+08:00`, ...more })

describe('the days', () => {
  it('opens on today and the three days after it, by the office’s clock', () => {
    expect(daysOf(TODAY, 4)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12'])
    expect(daysOf(TODAY, 4).map(d => dayName(d, TODAY))).toEqual(['Today', 'Tomorrow', 'Mon', 'Tue'])
    // Eleven at night in Kuala Lumpur is still that day, whatever the clock of the phone says.
    expect(listOn(calendar([booking({ start: '2027-01-09T15:00:00+00:00' })]), TODAY)).toHaveLength(1)
  })
  it('counts the parties of a day, and nobody who cancelled', () => {
    const c = calendar([on(TODAY, '11:00', { state: 'came' }), on(TODAY, '12:00', { state: 'no_show' }), on(TODAY, '14:00'), on(TODAY, '15:00', { state: 'cancelled' }), on('2027-01-10', '11:00')])
    expect([partiesOn(c, TODAY), listOn(c, TODAY).length, partiesOn(c, '2027-01-10'), partiesOn(c, '2027-01-11')]).toEqual([3, 4, 1, 0])
  })
  it('keeps whoever nobody has said anything of, from the days before', () => {
    expect(unsaid(calendar([on('2027-01-08', '19:00'), on('2027-01-07', '11:00', { state: 'moved' }), on(TODAY, '11:00')])).map(b => b.start.slice(0, 10))).toEqual(['2027-01-08', '2027-01-07'])
  })
})

describe('what may be said of somebody', () => {
  const may = (more: Partial<LinkBooking>) => mayBeSaid(booking(more), TODAY, NOW)
  it('they came from the day itself on, they did not once their time has come', () => {
    expect(may({ start: `${TODAY}T14:00:00+08:00` })).toEqual({ came: true, noShow: true, undo: false, cancel: false })
    expect(may({ start: `${TODAY}T18:00:00+08:00` })).toEqual({ came: true, noShow: false, undo: false, cancel: false })
    expect(may({ start: '2027-01-10T11:00:00+08:00' })).toEqual({ came: false, noShow: false, undo: false, cancel: false })
    expect(may({ start: '2027-01-08T11:00:00+08:00' })).toMatchObject({ came: true, noShow: true })
  })
  it('somebody late comes after all; what is logged is logged; what was cancelled is over', () => {
    expect(may({ state: 'no_show' })).toEqual({ came: true, noShow: false, undo: true, cancel: false })
    expect(may({ state: 'came', logged: 'Elvis' })).toEqual({ came: false, noShow: false, undo: false, cancel: false })
    // Said in Lead View, and the visit not logged here yet.
    expect(may({ state: 'came' })).toMatchObject({ came: true, undo: false })
    expect(may({ state: 'cancelled' })).toEqual({ came: false, noShow: false, undo: false, cancel: false })
  })
  it('only what the showroom added is the showroom’s to cancel, and not once its hour is over', () => {
    expect([may({ by: 'showroom', start: '2027-01-10T11:00:00+08:00' }).cancel, may({ by: 'cs', start: '2027-01-10T11:00:00+08:00' }).cancel, may({ by: 'showroom', start: `${TODAY}T11:00:00+08:00` }).cancel]).toEqual([true, false, false])
  })
  it('asks once the hour is over and nobody has said', () => {
    expect([isAsked(booking({ start: `${TODAY}T13:00:00+08:00` }), NOW), isAsked(booking(), NOW), isAsked(booking({ start: `${TODAY}T13:00:00+08:00`, state: 'came' }), NOW)]).toEqual([true, false, false])
  })
  it('says who booked, and what is known', () => {
    expect([byWords({ by: 'ai', byName: '' }), byWords({ by: 'cs', byName: 'Wei Lam' }), byWords({ by: 'showroom', byName: 'Elvis' }), byWords({ by: 'cs', byName: '' })]).toEqual(['AI', 'Wei Lam', 'Elvis · showroom', 'the office'])
    expect([factsOf(booking()), factsOf(booking({ products: '', people: 1, phone: '' }))]).toEqual(['Sellat L-shape · 3 people · •••• 4721', '1 person · no phone'])
  })
})

const PRODUCTS = [{ name: "[2990's] Sofa - Sellat", label: 'SELLAT', category: 'Sofa' }, { name: "[2990's] Sofa - Blatt", label: 'Blatt', category: 'Sofa' }, { name: "[2990's] Sofa - Blatt Plus", label: 'Blatt Plus', category: 'Sofa' }, { name: "[2990's] Mattress - Arrus F", label: 'ARRUS-FIRM', category: 'Mattress' }, { name: 'XL', category: 'Sofa' }]
const home = { today: TODAY, from: '2026-12-26', brands: ["2990's"], meId: 'e', products: PRODUCTS, fields: showroomFields(["2990's"]), whys: [], sections: [{ v: 'visit', label: 'Visit' }, { v: 'customer', label: 'Customer' }, { v: 'looking', label: 'Looking for' }, { v: 'result', label: 'Result' }, { v: 'sold', label: 'When they buy' }], staff: [{ id: 'e', name: 'Elvis' }] }

describe('the visit’s form, as a booking fills it', () => {
  it('finds the products somebody’s words name, the longer name first', () => {
    expect(productsIn(PRODUCTS, 'Sellat L-shape, arrus firm queen')).toEqual(["[2990's] Sofa - Sellat", "[2990's] Mattress - Arrus F"])
    expect(productsIn(PRODUCTS, 'blatt plus 3-seater')).toEqual(["[2990's] Sofa - Blatt Plus"])
    expect(productsIn(PRODUCTS, 'Blatt Plus or Blatt')).toEqual(["[2990's] Sofa - Blatt", "[2990's] Sofa - Blatt Plus"])
    // A name within a word is no name, and two letters are none.
    expect([productsIn(PRODUCTS, 'Blattern XL'), productsIn(PRODUCTS, '')]).toEqual([[], []])
  })
  it('takes the name, the number as it is shown, how they wrote to us and what they come to see; the rest is asked', () => {
    const f = formFrom(booking(), home)
    expect([f.visitOn, f.name, f.phone, f.source, f.products, f.staff, f.status, f.repeat]).toEqual([TODAY, 'Mdm Lee', '•••• 4721', 'facebook', ["[2990's] Sofa - Sellat"], 'e', '', ''])
    expect(formProblem({ ...f, repeat: 'new', status: 'follow_up' }, home)).toBeNull()
  })
  it('puts no name there that the database hid, nor a source the showroom does not offer', () => {
    expect(formFrom(booking({ name: '••••', source: 'whatsapp' }), home)).toMatchObject({ name: '', source: '' })
    expect(formFrom(booking({ source: '' }), home).source).toBe('')
  })
  it('is of the day they were booked for, as far back as a visit may be logged', () => {
    expect([formFrom(booking({ start: '2027-01-08T11:00:00+08:00' }), home).visitOn, formFrom(booking({ start: '2026-12-20T11:00:00+08:00' }), home).visitOn, formFrom(booking({ start: '2027-01-12T11:00:00+08:00' }), home).visitOn]).toEqual(['2027-01-08', '2026-12-26', TODAY])
  })
})

describe('one the showroom adds', () => {
  it('has the hours that are left, with the places of each', () => {
    const c = calendar([...[1, 2, 3, 4, 5].map(n => on(TODAY, '19:00', { name: `P${n}` })), on(TODAY, '16:00'), on(TODAY, '17:00', { state: 'no_show' }), on(TODAY, '18:00', { state: 'cancelled' })])
    // Half past two: the hour from two on is still there, those before it are not. Whoever did not come keeps their place; a cancelled one is free.
    expect(timesOn(c, TODAY, NOW).map(t => `${t.time} ${t.left}`)).toEqual(['14:00 5', '15:00 5', '16:00 4', '17:00 4', '18:00 5', '19:00 0', '20:00 5'])
    expect(timesOn({ ...c, specials: [{ id: 'x', name: 'CNY', from: '2027-01-10', to: '2027-01-10', mode: 'closed', open: '11:00', close: '21:00' }] }, '2027-01-10', NOW)).toEqual([])
  })
  it('says what is missing, where it stands', () => {
    const a = { ...blankAdding(TODAY), kinds: ['Mattress' as const], time: '16:00', name: 'Ms Ong' }
    expect(addProblem(a)).toBeNull()
    expect([{ kinds: [] }, { day: '' }, { time: '' }, { name: ' ' }, { people: '40' }, { phone: '0123' }].map(x => addProblem({ ...a, ...x })?.at)).toEqual(['kinds', 'day', 'time', 'name', 'people', 'phone'])
    expect(addPayload({ ...a, name: ' Ms Ong ', phone: '012-345 6789 ' })).toEqual({ start: '2027-01-09T16:00:00+08:00', kinds: ['Mattress'], name: 'Ms Ong', people: '', phone: '012-345 6789', note: '' })
  })
})
