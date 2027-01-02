import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, Showroom } from '@/lib/bookings/model'

// Lead View › Calendar and the visit's window (2027-01-02), at half past one on Saturday 9 January 2027.
const calls = vi.hoisted(() => ({ readShowrooms: vi.fn(), bookVisit: vi.fn(), changeVisit: vi.fn(), sayVisit: vi.fn(), saveShowroom: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/bookings/actions', () => calls)
vi.mock('@/lib/leads/actions', () => ({ handLeadToGroup: vi.fn(), markLeadLost: vi.fn(), reopenLead: vi.fn(), setLeadStage: vi.fn(async () => ({ ok: true })) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: calls.replace, refresh: calls.refresh, push: vi.fn() }) }))

import { leadSample } from '@/components/lead-app/sample'
import { setLeadStage } from '@/lib/leads/actions'
import CalendarView from './CalendarView'
import LeadsView from './LeadsView'

const NOW = Date.parse('2027-01-09T13:30:00+08:00')
const week = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, on: i !== 2, from: '11:00', to: '21:00' })) // closed on Wednesdays
const pj: Showroom = { id: 'PJ', name: '2990s PJ', taking: true, week, specials: [], minutes: 60, places: 2, days: 14, address: '', mapUrl: '', outletIds: [], brandIds: ['b'], taken: { '2027-01-09T15:00': 2, '2027-01-09T16:00': 1 } }
const visit = (id: string, start: string, o: Partial<Booking> = {}): Booking => ({ id, shop: 'PJ', shopName: '2990s PJ', start: `${start}:00+08:00`, minutes: 60, contactId: 'c1', brandId: 'b', name: `Visitor ${id}`, phone: '', people: 2, kinds: ['Sofa'], products: 'Sellat', note: '', by: 'cs', byName: 'Wei Lam', state: 'booked', log: [], createdAt: '2027-01-05T01:12:00Z', ...o })
const list = [visit('1', '2027-01-09T15:00'), visit('2', '2027-01-09T15:00', { by: 'ai', byName: '', state: 'confirmed', note: 'A cat at home' }), visit('3', '2027-01-09T16:00'), visit('4', '2027-01-08T19:00'), visit('5', '2027-01-08T12:00', { state: 'came' }), visit('6', '2027-01-08T12:00', { state: 'cancelled' })]
const draw = (o: Partial<Parameters<typeof CalendarView>[0]> = {}) => render(<CalendarView shops={[pj]} bookings={list} view="week" day="2027-01-09" shopId="PJ" today="2027-01-09" now={NOW} canEdit canSet={false} {...o} />)
const side = () => within(screen.getByRole('complementary', { name: 'Visits' })), names = () => screen.getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)
const ok = (data: unknown) => ({ ok: true, data })

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); vi.clearAllMocks(); calls.readShowrooms.mockResolvedValue(ok([pj])) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the week', () => {
  it('says how many are booked of an hour’s places and when it is full, and offers only what is still free', () => {
    draw()
    expect(names()).toEqual(expect.arrayContaining(['Sat 9 Jan, 3:00 pm: 2 of 2, full', 'Sat 9 Jan, 4:00 pm: 1 of 2', 'Fri 8 Jan, 12:00 pm: 1 of 2', 'Book Sat 9 Jan, 1:00 pm', 'Book Sun 10 Jan, 11:00 am']))
    expect(names().filter(n => /^Book (Sat 9 Jan, (11:00 am|12:00 pm|3:00 pm)|Fri 8 Jan|Wed)/.test(n ?? ''))).toEqual([]) // past, full, closed
    expect(screen.getByText('Closed')).toBeInTheDocument()
  })
  it('never counts one nobody has spoken of as not come', () => {
    draw()
    const figure = (label: string) => screen.getByText(label).parentElement!.textContent
    expect(['Booked', 'Came', 'No show', 'Nobody has said yet', 'Still to come'].map(l => figure(l === 'Booked' ? 'AI 1 · CS 4' : l))).toEqual(['5AI 1 · CS 4Booked', '1AI 0 · CS 1Came', '0AI 0 · CS 0No show', '1Nobody has said yet', '3Still to come'])
    expect(side().getByText('Did they come? · 1')).toBeInTheDocument()
  })
  it('opens who is there, and says that somebody came', async () => {
    calls.sayVisit.mockResolvedValue(ok({ ...list[1], state: 'came' }))
    draw()
    fireEvent.click(screen.getByRole('button', { name: /3:00 pm: 2 of 2/ }))
    fireEvent.click(side().getByRole('button', { name: /Visitor 2/ }))
    expect(['A cat at home', 'AI · Tue 5 Jan, 9:12 am'].map(t => side().getByText(t).tagName)).toEqual(['DD', 'DD'])
    expect(side().getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/leads?c=c1')
    expect(side().queryByRole('button', { name: /Book another/ })).toBeNull() // full
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Came' })) })
    expect(calls.sayVisit).toHaveBeenCalledWith('2', 'came')
  })
  it('takes back a Came said here, and none that the showroom logged on its link', () => {
    const card = (o: Partial<Booking>) => {
      draw({ bookings: [visit('5', '2027-01-08T12:00', { state: 'came', ...o })] })
      fireEvent.click(screen.getByRole('button', { name: /Fri 8 Jan, 12:00 pm: 1 of 2/ }))
      const found = [side().queryByText('Logged by the showroom') !== null, side().queryByRole('button', { name: 'Undo' }) !== null]
      cleanup()
      return found
    }
    expect([card({}), card({ logged: true })]).toEqual([[false, true], [true, false]])
  })
  it('keeps the cross over the name it stands beside, where it can be pressed', () => {
    // The name is drawn up into the cross's line (-40px) and covered it: a hand could not close a visit opened alone (live on 2 Jan 2027).
    const css = readFileSync(join(process.cwd(), 'src/app/(portal)/leads/_components/calendar.module.css'), 'utf8')
    expect(/\.panelHead\[data-one\] \{([^}]*)\}/.exec(css)![1]).toMatch(/position: relative; z-index: 1/)
  })
  it('lets somebody who may only look, look', () => {
    draw({ canEdit: false })
    fireEvent.click(screen.getByRole('button', { name: /4:00 pm: 1 of 2/ }))
    expect(names().filter(n => /^(Book|Came|No show|Change|Cancel|Hours)/.test(n ?? ''))).toEqual([])
  })
  it('asks before a visit is cancelled, and does not move one whose hour is over', async () => {
    calls.sayVisit.mockResolvedValue({ ok: false, reason: 'That visit is over.' })
    draw()
    fireEvent.click(screen.getByRole('button', { name: /Fri 8 Jan, 7:00 pm: 1 of 2/ }))
    expect(side().queryByRole('button', { name: 'Change' })).toBeNull()
    fireEvent.click(side().getByRole('button', { name: 'Cancel' }))
    expect(calls.sayVisit).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel visit' })) })
    expect(side().getByRole('alert')).toHaveTextContent('That visit is over.')
  })
  it('reads again each minute while it is looked at, and not while it is not', () => {
    vi.useFakeTimers({ now: NOW })
    draw()
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(calls.refresh).toHaveBeenCalledTimes(1)
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => { vi.advanceTimersByTime(300_000) })
    expect(calls.refresh).toHaveBeenCalledTimes(1)
    seen.mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(calls.refresh).toHaveBeenCalledTimes(2)
    seen.mockRestore()
  })
})

describe('the window', () => {
  const dialog = () => within(screen.getByRole('dialog'))
  it('opens on the hour that was pressed, says what is left, and books it once', async () => {
    calls.bookVisit.mockResolvedValue(ok(visit('9', '2027-01-10T11:00', { name: 'Mr Khoo' })))
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Book Sun 10 Jan, 11:00 am' }))
    await waitFor(() => expect(dialog().getByRole('button', { name: /^11:00 am/ })).toHaveAttribute('aria-pressed', 'true'))
    expect([dialog().getByTitle('Wed 13 Jan'), dialog().getByTitle('Fri 8 Jan')].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, true])
    fireEvent.click(dialog().getByRole('button', { name: 'Book' }))
    expect(dialog().getByRole('alert')).toHaveTextContent('What do they come to see?')
    fireEvent.click(dialog().getByRole('button', { name: 'Sofa' }))
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Mr Khoo' } })
    await act(async () => { fireEvent.click(dialog().getByRole('button', { name: 'Book' })) })
    expect(calls.bookVisit).toHaveBeenCalledTimes(1)
    expect(calls.bookVisit.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ shop: 'PJ', day: '2027-01-10', time: '11:00', kinds: ['Sofa'], name: 'Mr Khoo' }), null])
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('told that the hour filled up meanwhile, reads what is free again and lets go of it — the words stay', async () => {
    calls.readShowrooms.mockResolvedValueOnce(ok([{ ...pj, taken: {} }]))
    calls.bookVisit.mockResolvedValue({ ok: false, reason: '2990s PJ is full at Sat 9 Jan, 3:00 pm. Choose another time.' })
    draw({ bookings: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Book Sat 9 Jan, 3:00 pm' }))
    await waitFor(() => dialog().getByRole('button', { name: /^3:00 pm 2 left/ }))
    fireEvent.click(dialog().getByRole('button', { name: 'Sofa' }))
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Mr First' } })
    await act(async () => { fireEvent.click(dialog().getByRole('button', { name: 'Book' })) })
    expect(dialog().getByRole('alert')).toHaveTextContent('is full at Sat 9 Jan, 3:00 pm')
    expect(dialog().getByRole('button', { name: /^3:00 pm Full/ })).toBeDisabled()
    expect([dialog().getByRole('button', { name: /^3:00 pm/ }).getAttribute('aria-pressed'), (dialog().getByLabelText('Name') as HTMLInputElement).value]).toEqual(['false', 'Mr First'])
  })
  it('changes a visit standing in a full hour without taking its place from itself', async () => {
    calls.changeVisit.mockResolvedValue(ok(list[0]))
    draw()
    fireEvent.click(screen.getByRole('button', { name: /3:00 pm: 2 of 2/ }))
    fireEvent.click(side().getByRole('button', { name: /Visitor 1/ }))
    fireEvent.click(side().getByRole('button', { name: 'Change' }))
    await waitFor(() => expect(dialog().getByRole('button', { name: /^3:00 pm 1 left/ })).toHaveAttribute('aria-pressed', 'true'))
    await act(async () => { fireEvent.click(dialog().getByRole('button', { name: 'Save' })) })
    expect(calls.changeVisit).toHaveBeenCalledWith('1', expect.objectContaining({ day: '2027-01-09', time: '15:00', products: 'Sellat' }))
  })
})

describe('Leads', () => {
  const open = (over: object) => {
    const { config, contacts, outlets } = leadSample('2026-11-27'), lead = { ...contacts[0], handedAt: null, apptAt: null, cameAt: null, closedAt: null, lostAt: null, appt: 'unknown' as const, shown: 'unknown' as const, ...over }
    render(<LeadsView config={config} contacts={[lead]} range="month" from="" to="" today="2027-01-09" now={NOW} stagesReady canEdit openLead={lead.id} outlets={outlets} />)
    return lead
  }
  const step = (name: string) => within(screen.getByRole('dialog')).getByRole('button', { name: new RegExp(name) })
  it('books the visit where Appointment is pressed, handed over or not', async () => {
    open({})
    fireEvent.click(step('Appointment booked'))
    await waitFor(() => screen.getByText('Book a visit'))
    expect([setLeadStage].map(f => vi.mocked(f).mock.calls.length)).toEqual([0])
  })
  it('says Came of a visit that is booked, and does not say that a step skipped was taken', async () => {
    const lead = open({ apptAt: '2027-01-05T02:00:00Z', appt: 'booked', phone: null, phoneState: 'none' })
    expect(['Handed to sales', 'Contacted by sales', 'Appointment booked'].map(s => screen.getByText(s).hasAttribute('data-done'))).toEqual([false, false, true])
    await act(async () => { fireEvent.click(step('Came to showroom')) })
    expect(setLeadStage).toHaveBeenCalledWith(lead.id, 'came')
  })
})
