import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, Showroom } from '@/lib/bookings/model'

// Lead View › Calendar and the visit's window (2027-01-02), at half past one on Saturday 9 January 2027.
const calls = vi.hoisted(() => ({ readShowrooms: vi.fn(), bookVisit: vi.fn(), changeVisit: vi.fn(), sayVisit: vi.fn(), saveShowroom: vi.fn(), remindedByHand: vi.fn(), readReminders: vi.fn(), saveReminders: vi.fn(), tryReminders: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/bookings/actions', () => calls)
vi.mock('@/lib/leads/actions', () => ({ handLeadToGroup: vi.fn(), markLeadLost: vi.fn(), reopenLead: vi.fn(), setLeadStage: vi.fn(async () => ({ ok: true })) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: calls.replace, refresh: calls.refresh, push: vi.fn() }) }))

import { leadSample } from '@/components/lead-app/sample'
import { SAMPLES, type Tried } from '@/lib/bookings/nino-samples'
import type { Reminder, ReminderRow, Todo } from '@/lib/bookings/remind'
import { setLeadStage } from '@/lib/leads/actions'
import CalendarView from './CalendarView'
import LeadsView from './LeadsView'

const NOW = Date.parse('2027-01-09T13:30:00+08:00')
const week = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, on: i !== 2, from: '11:00', to: '21:00' })) // closed on Wednesdays
const pj: Showroom = { id: 'PJ', name: '2990s PJ', taking: true, week, specials: [], minutes: 60, places: 2, days: 14, address: '', mapUrl: '', outletIds: [], brandIds: ['b'], taken: { '2027-01-09T15:00': 2, '2027-01-09T16:00': 1 } }
const visit = (id: string, start: string, o: Partial<Booking> = {}): Booking => ({ id, shop: 'PJ', shopName: '2990s PJ', start: `${start}:00+08:00`, minutes: 60, contactId: 'c1', brandId: 'b', name: `Visitor ${id}`, phone: '', people: 2, kinds: ['Sofa'], products: 'Sellat', note: '', by: 'cs', byName: 'Wei Lam', state: 'booked', log: [], createdAt: '2027-01-05T01:12:00Z', ...o })
const list = [visit('1', '2027-01-09T15:00'), visit('2', '2027-01-09T15:00', { by: 'ai', byName: '', state: 'confirmed', note: 'A cat at home' }), visit('3', '2027-01-09T16:00'), visit('4', '2027-01-08T19:00'), visit('5', '2027-01-08T12:00', { state: 'came' }), visit('6', '2027-01-08T12:00', { state: 'cancelled' })]
const draw = (o: Partial<Parameters<typeof CalendarView>[0]> = {}) => render(<CalendarView shops={[pj]} bookings={list} todo={[]} view="week" day="2027-01-09" shopId="PJ" today="2027-01-09" now={NOW} canEdit canSet={false} {...o} />)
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

describe('what waits for a person', () => {
  const todo = (id: string, o: Partial<Todo> = {}): Todo => ({ ...visit(id, '2027-01-10T14:00'), todo: 'before', why: 'No chat with them.', hold: '', words: 'Hi Visitor: Sun 10 Jan\n\nThis reminder was sent by our AI assistant. Reply here and our team will read it.', seen: 12, phone: '0123334721', contactId: null, ...o })
  it('opens WhatsApp with the words ready, and says that they were reminded', async () => {
    const tab = { opener: window, location: { href: '' }, close: vi.fn() }, open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    calls.remindedByHand.mockResolvedValue(ok({}))
    draw({ todo: [todo('7'), todo('8', { phone: '', why: 'Messenger allows none by itself: they wrote too long ago.', contactId: 'c8' })] })
    expect(side().getByText('Remind by hand · 2')).toBeInTheDocument()
    expect(side().getByText('No chat with them.')).toBeInTheDocument()
    // One with no number is told apart, and has their chat.
    expect([side().getAllByRole('button', { name: 'WhatsApp' }).length, side().getByText('No phone').tagName, side().getByRole('link', { name: 'Open chat' }).getAttribute('href')]).toEqual([1, 'SPAN', '/leads?c=c8'])
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'WhatsApp' })) })
    // A tab readied in the press, and the words in it only once the database has said that the visit stands as it was pressed.
    expect([open.mock.calls[0], tab.opener, tab.location.href]).toEqual([['', '_blank'], null, 'https://wa.me/60123334721?text=Hi%20Visitor%3A%20Sun%2010%20Jan'])
    expect(calls.remindedByHand).toHaveBeenCalledWith(expect.objectContaining({ id: '7', start: todo('7').start, shop: 'PJ', seen: 12 }), 'before')
    expect(side().getByText('Remind by hand · 1')).toBeInTheDocument()
  })
  it('has plain words ready where the agent wrote none', async () => {
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window); calls.remindedByHand.mockResolvedValue(ok({}))
    draw({ todo: [todo('7', { words: '' })] })
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'WhatsApp' })) })
    expect(decodeURIComponent(tab.location.href.split('text=')[1])).toBe('Hi Visitor 7, a reminder of your visit:\nSun 10 Jan, 2:00 pm\n2990s PJ\n\nWill you be coming?')
  })
  it('has the chat read first where the agent would not write, with no message to send', async () => {
    calls.remindedByHand.mockResolvedValue(ok({}))
    draw({ todo: [todo('7', { hold: 'waiting', why: 'They asked about parking.', words: '', contactId: 'c7' }), todo('8', { hold: 'unsure', why: 'They bought elsewhere.', words: '', contactId: 'c8' }), todo('9', { hold: 'another_time', why: 'They agreed on Tuesday.', words: '', contactId: 'c9' })] })
    expect([side().getByText('Read the chat first · 2') !== null, side().getByText('Need another time · 1') !== null, side().queryByText(/Remind by hand/), side().queryByRole('button', { name: 'WhatsApp' })]).toEqual([true, true, null, null])
    expect([side().getAllByRole('link', { name: 'Open chat' }).length, side().getAllByRole('button', { name: 'Change' }).length]).toEqual([3, 1])
    await act(async () => { fireEvent.click(side().getAllByRole('button', { name: 'Done' })[0]) })
    expect([calls.remindedByHand.mock.calls[0][0].id, calls.remindedByHand.mock.calls[0][1], side().queryByText('They agreed on Tuesday.'), side().getByText('Read the chat first · 2') !== null]).toEqual(['9', 'before', null, true])
  })
  it('has the chat read too where they wrote back to one', async () => {
    calls.remindedByHand.mockResolvedValue(ok({}))
    draw({ todo: [todo('7', { todo: 'wrote', why: 'They wrote back.', words: '', contactId: 'c7', phone: '0123334721' })] })
    expect([side().getByText('Read the chat first · 1') !== null, side().queryByRole('button', { name: 'WhatsApp' })]).toEqual([true, null])
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Done' })) })
    expect([calls.remindedByHand.mock.calls[0][1], side().queryByText('They wrote back.')]).toEqual(['wrote', null])
  })
  it('opens none of a visit that was moved since, keeps it, and reads the list again', async () => {
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    calls.remindedByHand.mockResolvedValue({ ok: false, reason: 'Moved since to Mon 11 Jan, 4:00 pm. Look again first.' })
    draw({ todo: [todo('7')] })
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'WhatsApp' })) })
    expect([tab.location.href, tab.close.mock.calls.length, calls.refresh.mock.calls.length]).toEqual(['', 1, 1])
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Done' })) })
    expect(side().getByText('Remind by hand · 1')).toBeInTheDocument()
  })
  it('has whoever asks for another time, to be moved, or booked anew where they missed it', async () => {
    draw({ todo: [todo('7', { todo: 'change', why: 'They asked.', contactId: 'c7' }), todo('8', { todo: 'change', why: 'They asked.', contactId: 'c8', state: 'no_show' })] })
    expect(side().getByText('Need another time · 2')).toBeInTheDocument()
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Change' })) })
    expect(screen.getByRole('dialog')).toHaveTextContent('Change')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Book' })) })
    calls.bookVisit.mockResolvedValue({ ok: false, reason: 'x' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
  it('has whoever is booked when the showroom is closed, to be moved, or said done where somebody opens for them', async () => {
    calls.remindedByHand.mockResolvedValue(ok({}))
    draw({ todo: [todo('7', { todo: 'closed', why: 'The showroom is closed then.', contactId: 'c7' })] })
    expect([side().getByText('Need another time · 1') !== null, side().getByText('The showroom is closed then.') !== null, side().getByRole('button', { name: 'Change' }) !== null, side().queryByRole('button', { name: 'WhatsApp' })]).toEqual([true, true, true, null])
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Done' })) })
    expect([calls.remindedByHand.mock.calls[0][1], side().queryByText(/Need another time/)]).toEqual(['closed', null])
  })
  it('says so when it could not be read, and shows nothing to press to who may only look', () => {
    draw({ todo: null })
    expect(screen.getByText('What is to be done by hand could not be read.')).toBeInTheDocument()
    cleanup()
    draw({ canEdit: false, todo: [todo('7')] })
    expect([side().getByText('Remind by hand · 1') !== null, side().queryByRole('button', { name: 'WhatsApp' }), side().queryByRole('button', { name: 'Done' })]).toEqual([true, null, null])
  })
  it('tells on a visit what it was reminded of and what they said', async () => {
    const r = (o: Partial<Reminder>): Reminder => ({ kind: 'before', at: '2027-01-09T10:02:00Z', state: 'sent', hold: '', why: '', by: '', seenBy: '', answer: null, answeredAt: null, ...o })
    calls.sayVisit.mockResolvedValue(ok({}))
    draw({ bookings: [visit('3', '2027-01-09T16:00', { reminders: [r({ answer: 'change' })] })] })
    expect(screen.getByText('Asks to change')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /4:00 pm: 1 of 2/ }))
    expect(side().getByText('Sent Sat 9 Jan, 6:02 pm · asks for another time')).toBeInTheDocument()
    // They said on the phone that they will come after all.
    await act(async () => { fireEvent.click(side().getByRole('button', { name: 'Will come' })) })
    expect(calls.sayVisit).toHaveBeenCalledWith('3', 'confirmed')
  })
})

describe('a showroom’s reminders', () => {
  const rows: ReminderRow[] = [{ shop: 'PJ', brandId: 'b', brand: '2990s', agent: 'Nino', most: null, steps: null }, { shop: 'CKJ', brandId: 'c', brand: 'Carres', agent: 'The AI Agent', most: null, steps: null }]
  const open = async () => { calls.readReminders.mockResolvedValue(ok(rows)); draw({ canSet: true }); await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reminders' })) }) }
  const box = (name: string) => within(screen.getByRole('region', { name }))
  it('are all off until one is switched on, and are kept whole', async () => {
    await open()
    expect(screen.getAllByRole('switch').map(x => [x.getAttribute('aria-label'), x.getAttribute('aria-checked')])).toEqual([['Before the day', 'false'], ['On the day', 'false'], ['Did not come', 'false']])
    expect([box('Before the day').getByLabelText('How many days before'), box('Before the day').getByLabelText('Before the day, at'), box('On the day').getByLabelText('On the day, at'), box('Did not come').getByLabelText('Did not come, at')].map(x => (x as HTMLSelectElement).value)).toEqual(['1', '18:00', '10:00', '12:00'])
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('switch', { name: 'Before the day' }))
    fireEvent.change(box('Before the day').getByLabelText('How many days before'), { target: { value: '2' } })
    calls.saveReminders.mockResolvedValue(ok(null))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) })
    const kept = calls.saveReminders.mock.calls[0][0]
    expect([kept.shop, kept.brandId, kept.most, kept.steps.before.on, kept.steps.before.days, kept.steps.day.on, kept.steps.missed.on]).toEqual(['PJ', 'b', 3, true, 2, false, false])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
  it('are tried on made-up customers, a few at a time, each beside the chat that was read', async () => {
    await open()
    const at = (n: number, o: Partial<Tried> = {}): Tried => ({ n, send: 'yes', text: `Message ${n}`, buttons: ['会到', '改时间'], why: '', stopped: [], ...o })
    calls.tryReminders.mockImplementation(async (_s: string, _b: string, from: number) => ok(SAMPLES.slice(from, from + 4).map((s, i) => (s.goes ? at(from + i) : at(from + i, { send: from + i > 27 ? 'not_needed' : 'waiting', text: '', buttons: [], why: `Why ${from + i}` })))))
    fireEvent.click(screen.getByRole('button', { name: 'Try it' }))
    expect(screen.getByText('30 made-up customers: 20 to write to, 10 to leave alone. Nothing is sent.')).toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Start/ })) })
    expect(calls.tryReminders.mock.calls.map(c => c)).toEqual([0, 4, 8, 12, 16, 20, 24, 28].map(n => ['PJ', 'b', n]))
    const first = within(screen.getByRole('region', { name: 'Wong Mei Ling' })), held = within(screen.getByRole('region', { name: 'Carmen' }))
    expect([first.getByText('Message 0') !== null, first.getByText('Goes') !== null, first.getByText(/两只猫/) !== null, held.getByText('Why 23') !== null, held.getByText('Left to Customer Service') !== null, screen.getAllByText('Not needed').length]).toEqual([true, true, true, true, true, 2])
    expect([screen.getAllByText('Goes').length, screen.queryByText(/Should/), calls.saveReminders.mock.calls.length]).toEqual([20, null, 0])
  })
  it('say where one went the wrong way, and stop where the agent cannot be reached', async () => {
    await open()
    calls.tryReminders.mockResolvedValueOnce(ok([{ n: 0, send: 'unsure', text: '', buttons: [], why: 'x', stopped: [] }, { n: 20, send: 'yes', text: 'See you', buttons: [], why: '', stopped: ['It names an hour.'] }])).mockResolvedValue({ ok: false, reason: 'Nino could not be read. Please try again.' })
    fireEvent.click(screen.getByRole('button', { name: 'Try it' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Start/ })) })
    expect([screen.getByText('Should have gone') !== null, screen.getByText('Should not have gone') !== null, screen.getByText('Written twice. First: It names an hour.') !== null, screen.getByRole('alert').textContent, calls.tryReminders.mock.calls.length, screen.getByRole('button', { name: 'Try again' }) !== null])
      .toEqual([true, true, true, 'Nino could not be read. Please try again.', 2, true])
  })
})
