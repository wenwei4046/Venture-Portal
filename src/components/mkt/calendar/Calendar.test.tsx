import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { calendarFromRow, calendarWork } from '@/lib/marketing/cal-days'
import { homePlace, onDay, seen, type CalView } from '@/lib/marketing/cal-views'
import { campaignsFromRow } from '@/lib/marketing/campaigns'
import { minutesListFromRow } from '@/lib/marketing/minutes-list'
import { talkFromRow } from '@/lib/marketing/talk'
import { mktMates } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleMinutes, sampleStaff } from '@/test/mkt-sample'
import { sampleCalBoard, sampleCalendar } from '@/test/mkt-sample-calendar'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { sampleTalk, sampleTalkCounts } from '@/test/mkt-sample-talk'

// 2026-12-27 — the Calendar of Marketing View v2 (note 11), drawn with the handoff's sample: the same days three ways, one person's
// or everybody's, one company's or all; something new on a day, days pulled over, a stage's card taken to another day with its
// Undo. What falls on a day and how it is laid out: lib/marketing/cal-days.test.ts and cal-views.test.ts.

const moves = vi.hoisted(() => ({ moveMktStage: vi.fn(), undoMktMove: vi.fn() }))
vi.mock('@/lib/marketing/calendar-actions', () => moves)
const actions = vi.hoisted(() => ({ changeMktSubtask: vi.fn(), deleteMktProject: vi.fn(), removeMktSubtask: vi.fn(), restoreMktProject: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const taskActions = vi.hoisted(() => ({ reassignMktStage: vi.fn() }))
vi.mock('@/lib/marketing/task-actions', () => taskActions)
const campActions = vi.hoisted(() => ({ linkMktCampaign: vi.fn(), deleteMktCampaign: vi.fn(), restoreMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => campActions)
const made = vi.hoisted(() => ({ openNewCampaign: vi.fn() }))
vi.mock('../campaign/open-new', () => made)
const madeMin = vi.hoisted(() => ({ openNewMinutes: vi.fn() }))
vi.mock('../minutes/open-new', () => madeMin)
const tasks = vi.hoisted(() => ({ newTask: vi.fn() }))
vi.mock('../newtask/open', () => ({ useNewTask: () => tasks.newTask }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
const nav = vi.hoisted(() => ({ query: '', router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => nav.router, useSearchParams: () => new URLSearchParams(nav.query) }))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc }) }))

import { LogosProvider } from '../frame/CoMark'
import { DropHost } from '../frame/Drop'
import { forgetTalks } from '../talk/store'
import { markFresh } from '../work/fresh'
import Calendar, { type CalendarProps } from './Calendar'

const TODAY = '2026-12-24'
const RACHEL = sampleStaff('Rachel')
const CAMPS = campaignsFromRow(sampleCampaigns()).rows
const READ = { from: '2026-08-01', to: '2027-08-31' }
const KEY_DATES = [{ id: 'k1', sub: 'co-CAR', day: '2026-12-30', name: 'Showroom birthday', short: 'Birthday', yearly: true }]

function props({ who = 'Rachel', manage = who === 'Rachel', own = true, view = 'days', d = '', whose = null }: { who?: string; manage?: boolean; own?: boolean; view?: CalView; d?: string; whose?: string | null } = {}): CalendarProps {
  const me = sampleStaff(who)
  const board = { ...boardFromRow(sampleCalBoard()), me }
  const extra = calendarFromRow({ ...sampleCalendar(), keyDates: KEY_DATES })
  const { rows, work } = calendarWork({ board, read: extra, minutes: minutesListFromRow(sampleMinutes()).rows, camps: CAMPS, viewer: { me, own, manage }, may: { manage, edit: own }, now: SAMPLE_NOW, ...READ })
  const home = homePlace('days', TODAY)
  return {
    rows, work, camps: CAMPS, mates: mktMates(board), companies: board.subs.map(s => ({ code: s.code, name: s.name, dot: s.dot })), holidays: [], today: TODAY, me, read: READ,
    opens: { place: seen(d ? onDay(home, d, TODAY) : home, view, TODAY), who: whose }, can: { create: own, link: own, all: manage },
  }
}
/** The page as it is drawn once something was made: a task for one person, due one day; the runs to come of a recurring one; a campaign. */
const CAR = { code: 'CAR', name: 'Carres' }
const withRow = (p: CalendarProps, kind: 'task' | 'camp', key: string, name: string): CalendarProps => ({ ...p, rows: [...p.rows, { ...p.rows.find(r => r.kind === kind)!, key, task: key, name, co: CAR, href: `/marketing/${key}` }] })
const withTask = (p: CalendarProps, key: string, who: string, due: string): CalendarProps => {
  const id = sampleStaff(who) ?? ''
  const next = withRow(p, 'task', key, 'Raya poster')
  return { ...next, work: { ...p.work, jobs: [...p.work.jobs, { key, runs: true, late: 0, hands: [id], steps: [{ idx: 0, name: 'Design', who: id, due, done: null, at: 'now', yes: [], asks: [], plan: null, sign: 'ring', move: null, pass: true }] }] } }
}
const withRuns = (p: CalendarProps, key: string, who: string, days: string[]): CalendarProps => {
  const id = sampleStaff(who) ?? ''
  const next = withRow(p, 'task', key, 'Weekly price check')
  return { ...next, work: { ...p.work, marks: [...p.work.marks, ...days.map((day, i) => ({ key, day, name: `Run ${i + 1}`, sign: 'repeat' as const, at: 'soon' as const, who: id, people: [id] }))] } }
}
const withCamp = (p: CalendarProps, key: string, from: string, until: string): CalendarProps => {
  const next = withRow(p, 'camp', key, 'Raya sofa fair')
  return { ...next, work: { ...p.work, camps: [...p.work.camps, { key, co: CAR, name: 'Raya sofa fair', from, until }] } }
}
const show = (p: CalendarProps) => <DropHost><Calendar {...p} /></DropHost>
/** As it was last seen: the server and the browser read the one cookie. */
const seenAs = (view: CalView) => { document.cookie = `vp-mkt-cal=${view}; path=/${view === 'days' ? '; max-age=0' : ''}` }
const draw = (o: Parameters<typeof props>[0] = {}) => {
  seenAs(o.view ?? 'days')
  return render(show(props(o)))
}

const press = async (el: Element, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
/** The bar's own; a phone has the same under it. */
const tool = (name: string | RegExp) => screen.getAllByRole('button', { name })[0]
const pick = async (of: RegExp, name: string | RegExp) => {
  await press(tool(of))
  await press(screen.getByRole('option', { name }))
}
const small = (day: string) => document.querySelector(`button[data-day="${day}"]`) as HTMLElement
const group = (day: string) => document.querySelector(`section[data-day="${day}"]`) as HTMLElement
/** What a day says in Day by day: its work by name, its campaigns' turns. */
const lines = (day: string) => [...(group(day)?.querySelectorAll('[data-row]') ?? [])].map(r => r.querySelector('b')?.textContent)
const row = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-row]')].find(r => within(r).queryByText(name)) as HTMLElement
const BACKDROP = 'Mid Valley fair booth backdrop'
const BANNER = 'Outlet year-end clearance banner'

/** What the pointer is over. */
let under: Element | null = null
const at = { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse' }
const letGo = () => act(async () => { fireEvent.pointerUp(window, { ...at, clientX: 60, clientY: 60 }) })
/** The click that comes with letting go opens nothing; the next one, a moment later, does. */
const later = () => act(async () => { await new Promise(r => setTimeout(r, 80)) })
/** Down on one thing and over to another. */
async function carry(from: Element, to: Element | null) {
  under = from
  fireEvent.pointerDown(from, { ...at, clientX: 10, clientY: 10 })
  under = to
  await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 60, clientY: 60 }) })
}
async function drag(from: Element, to: Element | null) {
  await carry(from, to)
  await letGo()
  await later()
}

beforeEach(() => {
  for (const f of [...Object.values(moves), ...Object.values(actions), ...Object.values(taskActions), ...Object.values(campActions), ...Object.values(made), ...Object.values(madeMin), ...Object.values(tasks), ...Object.values(nav.router)]) f.mockReset()
  moves.moveMktStage.mockResolvedValue({ ok: true, event: 7, later: 1 })
  moves.undoMktMove.mockResolvedValue({ ok: true })
  actions.deleteMktProject.mockResolvedValue({ ok: true, batch: 'b1' })
  taskActions.reassignMktStage.mockResolvedValue({ ok: true, page: null })
  talk.writeMktTalk.mockReset().mockResolvedValue({ ok: true, talk: null })
  db.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  forgetTalks()
  nav.query = ''
  under = null
  document.elementsFromPoint = () => (under ? [under] : [])
  sessionStorage.clear()
  seenAs('days')
})
afterEach(() => {
  cleanup()
  markFresh(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the same days, three ways', () => {
  it('opens on one’s own, from today: late work first, in red, with what day by day still comes', () => {
    draw()
    expect([tool(/^Whose days/), tool(/^Company/)].map(b => b.getAttribute('aria-label'))).toEqual(['Whose days: Rachel', 'Company: All companies'])
    expect(lines(TODAY)).toEqual([BANNER, 'CNY sofa subscription reels', 'Before / after reno video', 'Mattress fair lead ads', 'Measure the 6 m booth wall', 'Weekly occupancy post'])
    expect(row(BANNER).dataset.at).toBe('late')
    expect(row(BANNER)).toHaveAccessibleName(`${BANNER}, 2990 Home, Final check, Rachel, 1 day late`)
    // A holiday and a company's own key date, each once; a campaign on the day it starts and the day it ends.
    expect(within(group('2026-12-25')).getByText('Christmas')).toBeInTheDocument()
    expect(within(group('2026-12-30')).getByText('Showroom birthday')).toBeInTheDocument()
    expect(within(group('2026-12-29')).getByText('Starts').closest('[data-row]')).toHaveTextContent('CNY sofa subscription')
    // Today is in sight: nothing leads back to it.
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  })

  it('a day holds the same work in the full month as day by day, what has no room in its +', async () => {
    draw({ whose: '' })
    const all = lines(TODAY)
    expect(all.length).toBeGreaterThan(6)
    await press(tool('Full month'))
    expect(document.cookie).toContain('vp-mkt-cal=full')
    expect(screen.getAllByText('December 2026').length).toBeGreaterThan(0)
    const cell = document.querySelector('[data-row][data-at="late"]')?.parentElement as HTMLElement
    expect([...cell.querySelectorAll('[data-row] > b:last-of-type')].map(b => b.textContent)).toEqual(all.slice(0, 3))
    await press(within(cell).getByRole('button', { name: `${all.length - 3} more` }))
    const list = within(screen.getByRole('dialog', { name: 'Thu 24 Dec' })).getAllByRole('link')
    expect(list.map(o => [...o.querySelectorAll('span')].at(-1)?.textContent)).toEqual(all)
    // By company: a row a company.
    await press(tool('By company'))
    expect(screen.getByRole('region', { name: '2990 Home' })).toHaveTextContent(BANNER)
    await press(tool('Day by day'))
    expect(document.cookie).not.toContain('vp-mkt-cal')
  })

  it('whose: anybody of the team, everyone at once only for a manager', async () => {
    const { unmount } = draw()
    await pick(/^Whose days/, /^Mei/)
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Mei')
    expect(lines('2026-12-28')).toEqual(['Reels 1/2'])
    await pick(/^Whose days/, 'Everyone')
    expect(lines('2026-12-28').length).toBeGreaterThan(6)
    unmount()
    // By company a manager looks at everybody's, until somebody is picked.
    const weeks = draw({ view: 'co' })
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Everyone')
    await press(tool('Day by day'))
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Rachel')
    weeks.unmount()
    draw({ who: 'Mei', view: 'co' })
    // By company she sees what she has a part in — opened, does or approves —, never everybody's.
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Mei')
    const hers = new Set(props({ who: 'Mei' }).work.jobs.filter(j => j.hands.includes(sampleStaff('Mei') ?? '')).map(j => j.key))
    const drawn = [...document.querySelectorAll<HTMLElement>('[data-board] [data-row]')].map(r => r.dataset.row ?? '').filter(k => !k.startsWith('CMP-'))
    expect([drawn.length > 3, drawn.filter(k => !hers.has(k))]).toEqual([true, []])
    await press(tool(/^Whose days/))
    expect(screen.queryByRole('option', { name: 'Everyone' })).toBeNull()
    await press(screen.getByRole('option', { name: /^Rachel/ }))
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Rachel')
  })

  it('one company: its work, its campaigns and its own key dates; a holiday is everybody’s', async () => {
    draw({ whose: '' })
    await pick(/^Company/, 'Houzs Century')
    const names = [...document.querySelectorAll('section[data-day] [data-row]')].map(r => r.getAttribute('aria-label') ?? '')
    expect(names.length).toBeGreaterThan(5)
    expect(names.every(n => n.includes('Houzs Century'))).toBe(true)
    expect(screen.queryByText('Showroom birthday')).toBeNull()
    expect(within(group('2026-12-25')).getByText('Christmas')).toBeInTheDocument()
  })

  // 2026-12-27, with the Library: a company's own logo is drawn wherever the company is.
  it('a company’s own logo stands in the list; where a month has room for a letter, a logo that is a word gives way to one', async () => {
    const mark = (r: Element | null | undefined) => { const m = r?.querySelector('[title="Carres"]'); return m && [m.tagName, m.getAttribute('style') ?? '', m.textContent] }
    const own = (wide: number) => <LogosProvider value={[{ code: 'CAR', name: 'Carres', logo: 'brand/c.png', wide }]}>{show(props())}</LogosProvider>
    const { rerender } = render(own(4))
    const REELS = 'CNY sofa subscription reels'
    expect(mark(row(REELS))?.[1]).toContain('/files/marketing/brand/c.png')
    await press(tool('Full month'))
    expect(mark(row(REELS))).toEqual(['B', '', 'Carres'])
    rerender(own(1.4))
    expect(mark(row(REELS))?.[1]).toContain('/files/marketing/brand/c.png')
  })

  it('back and forth, and home again; days that were not read are read', async () => {
    draw()
    const page = document.querySelector('[data-mv-scroll]') as HTMLElement
    page.scrollTop = 700
    await press(tool('Later'))
    expect(screen.getAllByText('18 Jan – 28 Feb').length).toBeGreaterThan(0)
    // Other days are seen from their beginning.
    expect(page.scrollTop).toBe(0)
    expect(nav.router.replace).not.toHaveBeenCalled()
    await press(tool('Today'))
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
    await press(tool('Full month'))
    for (let i = 0; i < 9; i++) await press(tool('Later'))
    expect(screen.getAllByText('September 2027').length).toBeGreaterThan(0)
    expect(nav.router.replace).toHaveBeenLastCalledWith('/marketing/calendar?d=2027-09-01', { scroll: false })
  })

  // 2026-12-27, found reading it over: the days read were today's again, the page stood on a month nobody had read.
  it('the menu’s Calendar, pressed far from today, leads home; its own asking for other days changes nothing it shows', async () => {
    const { rerender } = draw({ view: 'full' })
    await pick(/^Company/, 'Carres')
    for (let i = 0; i < 9; i++) await press(tool('Later'))
    nav.query = 'd=2027-09-01'
    rerender(show(props({ view: 'full' })))
    expect(screen.getAllByText('September 2027').length).toBeGreaterThan(0)
    nav.query = ''
    rerender(show(props({ view: 'full' })))
    expect(screen.queryByText('September 2027')).toBeNull()
    expect(screen.getAllByText('December 2026').length).toBeGreaterThan(0)
    expect(tool(/^Company/)).toHaveAccessibleName('Company: All companies')
  })

  it('a day chosen comes to the top, one with nothing on it too', async () => {
    draw()
    await press(small('2027-01-02'))
    expect(small('2027-01-02')).toHaveAttribute('aria-pressed', 'true')
    expect(within(group('2027-01-02')).getByRole('button', { name: 'New' })).toBeInTheDocument()
    // The days go by the arrow keys; one of them takes the Tab.
    small('2027-01-02').focus()
    fireEvent.keyDown(small('2027-01-02'), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(small('2027-01-09'))
    expect(document.querySelectorAll('button[data-day][tabindex="0"]').length).toBe(1)
  })

  it('come back to, it stands as it was left; asked for something else, it shows that', async () => {
    const { unmount } = draw()
    await pick(/^Whose days/, /^Siti/)
    await pick(/^Company/, 'Carres')
    await press(tool('Later'))
    await press(row('Raya campaign visuals'))
    unmount()
    const again = draw()
    expect([tool(/^Whose days/), tool(/^Company/)].map(b => b.getAttribute('aria-label'))).toEqual(['Whose days: Siti', 'Company: Carres'])
    expect(screen.getAllByText('18 Jan – 28 Feb').length).toBeGreaterThan(0)
    await press(row('Raya campaign visuals'))
    again.unmount()
    // Somebody else, signed in in the same tab: their own.
    const other = draw({ who: 'Mei' })
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Mei')
    expect(screen.queryByText('18 Jan – 28 Feb')).toBeNull()
    await press(document.querySelector('[data-row]') as HTMLElement)
    other.unmount()
    // The search's own link to somebody's days.
    nav.query = 'who=mei'
    draw({ whose: sampleStaff('Mei') })
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Mei')
    expect(screen.queryByText('18 Jan – 28 Feb')).toBeNull()
  })
})

// The review, 2026-12-27.
describe('come back to', () => {
  it('it is as it was last seen, whatever the page the router kept says — but for an address that asks', () => {
    const { unmount } = draw()
    unmount()
    seenAs('co')
    const back = render(show(props()))
    expect(tool('By company')).toHaveAttribute('aria-pressed', 'true')
    back.unmount()
    nav.query = 'view=full'
    render(show(props({ view: 'full' })))
    expect(tool('Full month')).toHaveAttribute('aria-pressed', 'true')
  })

  it('the list stands where it was: it is scrolled once what was left is drawn, not before', async () => {
    // As a browser: no further down than what is drawn goes.
    const tops = new WeakMap<Element, number>()
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get() { return tops.get(this as Element) ?? 0 }, set(v: number) { tops.set(this as Element, Math.min(v, screen.queryAllByText('18 Jan – 28 Feb').length ? 900 : 100)) } })
    try {
      const { unmount } = draw()
      await press(tool('Later'))
      const page = () => document.querySelector('[data-mv-scroll]') as HTMLElement
      page().scrollTop = 640
      await press(document.querySelector('[data-row]') as HTMLElement)
      unmount()
      draw()
      expect(page().scrollTop).toBe(640)
    } finally {
      Object.defineProperty(Element.prototype, 'scrollTop', own)
    }
  })
})

describe('something new', () => {
  /** New Task in the list that is open: what its window is opened with. */
  const newTask = async () => {
    await press(screen.getByRole('menuitem', { name: 'New Task' }))
    return tasks.newTask.mock.lastCall?.[0]
  }
  const newOn = (day: string, name: string) => press(within(group(day)).getByRole('button', { name }))
  const whose = () => [tool(/^Whose days/), tool(/^Company/)].map(b => b.getAttribute('aria-label'))
  let scrolled = vi.fn()
  beforeEach(() => {
    scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
  })

  it('on a day: a task to have ready by then, minutes of a meeting then, a campaign from then, for the company in view', async () => {
    draw()
    await newOn('2026-12-28', 'New on Mon 28 Dec')
    expect(await newTask()).toEqual({ day: '2026-12-28' })
    await newOn('2026-12-28', 'New on Mon 28 Dec')
    await press(screen.getByRole('menuitem', { name: 'New Campaign' }))
    expect(made.openNewCampaign).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-12-28', sub: undefined }))
    await newOn('2026-12-28', 'New on Mon 28 Dec')
    await press(screen.getByRole('menuitem', { name: 'New Minutes' }))
    expect(madeMin.openNewMinutes).toHaveBeenCalledExactlyOnceWith({ day: '2026-12-28' })
    await pick(/^Company/, 'Carres')
    fireEvent.contextMenu(small('2026-12-30'))
    expect(await newTask()).toEqual({ day: '2026-12-30', sub: 'CAR' })
    // A day gone by is no day to have anything ready by.
    fireEvent.contextMenu(small('2026-12-22'))
    expect(await newTask()).toEqual({ sub: 'CAR' })
    expect(nav.router.push).not.toHaveBeenCalled()
  })

  it('a task made here is shown here, once it is in: everybody’s days where it is somebody else’s, every company, the weeks it is due in', async () => {
    const { rerender } = draw()
    await pick(/^Company/, 'Houzs Century')
    await newOn('2026-12-28', 'New on Mon 28 Dec')
    await newTask()
    const { onMade } = tasks.newTask.mock.calls[0][1]
    await act(async () => onMade([{ id: 't9', track: 'TSK-CAR-2612-020', open: 't9' }]))
    expect(whose()).toEqual(['Whose days: Rachel', 'Company: Houzs Century'])
    scrolled.mockClear()
    rerender(show(withTask(props(), 't9', 'Siti', '2027-02-10')))
    expect(whose()).toEqual(['Whose days: Everyone', 'Company: All companies'])
    expect(screen.getAllByText('8 Feb – 21 Mar').length).toBeGreaterThan(0)
    expect(lines('2027-02-10')).toContain('Raya poster')
    expect(row('Raya poster').dataset.fresh).toBe('true')
    expect(scrolled.mock.contexts).toEqual([row('Raya poster')])
    // Once: what one looks at next stays, however often the page is drawn again.
    await press(tool('Today'))
    await pick(/^Whose days/, /^Rachel/)
    rerender(show(withTask(props(), 't9', 'Siti', '2027-02-10')))
    expect(whose()).toEqual(['Whose days: Rachel', 'Company: All companies'])
  })

  it('whoever may not see everybody at once comes to whoever has it first; their own stays where it is', async () => {
    const { rerender } = draw({ who: 'Mei' })
    fireEvent.contextMenu(small('2026-12-30'))
    await newTask()
    const { onMade } = tasks.newTask.mock.calls[0][1]
    // A recurring one: no run of it is open yet, so it is the task that stands on the days its runs are due.
    await act(async () => onMade([{ id: 's9', track: 'RCR-CAR-2612-003', open: 'r9' }]))
    rerender(show(withRuns(props({ who: 'Mei' }), 's9', 'Siti', ['2026-12-30', '2027-01-06'])))
    expect(whose()).toEqual(['Whose days: Siti', 'Company: All companies'])
    expect([lines('2026-12-30').includes('Weekly price check'), lines('2027-01-06').includes('Weekly price check')]).toEqual([true, true])
    await pick(/^Whose days/, /^Mei/)
    fireEvent.contextMenu(small('2026-12-30'))
    await newTask()
    await act(async () => tasks.newTask.mock.lastCall?.[1].onMade([{ id: 't8', track: 'TSK-CAR-2612-021', open: 't8' }]))
    rerender(show(withTask(props({ who: 'Mei' }), 't8', 'Mei', '2026-12-30')))
    expect(whose()).toEqual(['Whose days: Mei', 'Company: All companies'])
    expect(row('Raya poster').dataset.fresh).toBe('true')
  })

  it('in a month with no room for it, the + of its day says where it is', async () => {
    const { rerender } = draw({ view: 'full', whose: '' })
    fireEvent.contextMenu(small(TODAY))
    expect(await newTask()).toEqual({ day: TODAY })
    scrolled.mockClear()
    await act(async () => tasks.newTask.mock.lastCall?.[1].onMade([{ id: 't9', track: 'TSK-CAR-2612-020', open: 't9' }]))
    rerender(show(withTask(props({ view: 'full', whose: '' }), 't9', 'Siti', TODAY)))
    const more = screen.getAllByRole('button', { name: /^\d+ more$/ }).filter(b => b.dataset.fresh)
    expect(more).toHaveLength(1)
    expect(scrolled.mock.contexts).toEqual(more)
    await press(more[0])
    expect(within(screen.getByRole('dialog', { name: 'Thu 24 Dec' })).getByRole('link', { name: /Raya poster/ }).dataset.fresh).toBe('true')
  })

  it('a campaign made here is shown where it starts', async () => {
    const { rerender } = draw()
    await newOn('2026-12-28', 'New on Mon 28 Dec')
    await press(screen.getByRole('menuitem', { name: 'New Campaign' }))
    const { onMade } = made.openNewCampaign.mock.calls[0][0]
    await act(async () => onMade({ id: 'c9' }))
    rerender(show(withCamp(props(), 'c9', '2027-03-01', '2027-03-07')))
    expect(screen.getAllByText('1 Mar – 11 Apr').length).toBeGreaterThan(0)
    expect(tool(/^Whose days/)).toHaveAccessibleName('Whose days: Rachel')
    // Beyond the days that were read, those are read.
    expect(nav.router.replace).not.toHaveBeenCalled()
    await act(async () => onMade({ id: 'c10' }))
    rerender(show(withCamp(props(), 'c10', '2027-12-01', '2027-12-05')))
    expect(nav.router.replace).toHaveBeenCalledExactlyOnceWith('/marketing/calendar?d=2027-11-29', { scroll: false })
  })

  it('what was made on another page a moment ago is tinted where it stands; nothing gives way to it', async () => {
    draw()
    const sale = CAMPS.find(c => c.name === 'Year-end clearance')?.id ?? ''
    await act(async () => markFresh(sale))
    expect(row('Year-end clearance').dataset.fresh).toBe('true')
    await act(async () => markFresh(null))
    await pick(/^Company/, 'Houzs Century')
    await act(async () => markFresh(sale))
    expect(whose()).toEqual(['Whose days: Rachel', 'Company: Houzs Century'])
  })

  it('a task made for a campaign by its right click is shown here too', async () => {
    draw()
    fireEvent.contextMenu(row('Year-end clearance'))
    expect((await newTask()) as string).toMatch(/^\/marketing\/new\?campaign=/)
    expect(tasks.newTask.mock.lastCall?.[1]).toEqual({ onMade: expect.any(Function) })
    fireEvent.contextMenu(row('Year-end clearance'))
    await press(screen.getByRole('menuitem', { name: 'Link a task' }))
    await newTask()
    expect(tasks.newTask).toHaveBeenCalledTimes(2)
  })

  it('days pulled over are a campaign for exactly those, the other way round too', async () => {
    draw({ view: 'full' })
    await carry(small('2026-12-28'), small('2026-12-31'))
    await letGo()
    expect(made.openNewCampaign).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-12-28', until: '2026-12-31', sub: undefined }))
    // The press that ends it is no press on the day; the next one is.
    await press(small('2026-12-31'))
    expect(screen.queryByRole('menu')).toBeNull()
    await later()
    await press(small('2026-12-31'))
    expect(screen.getByRole('menu', { name: 'Thu 31 Dec' })).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await drag(small('2026-12-31'), small('2026-12-28'))
    expect(made.openNewCampaign).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-12-28', until: '2026-12-31' }))
    expect(made.openNewCampaign).toHaveBeenCalledTimes(2)
  })

  // The review, 2026-12-27: past Sunday the pointer is over the list, whose days were taken for the month's.
  it('pulled on over the list beside the month, it stays at the last of the month’s days', async () => {
    draw()
    await carry(small('2026-12-30'), small('2027-01-03'))
    under = group(TODAY)
    await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 400, clientY: 60 }) })
    await letGo()
    await later()
    expect(made.openNewCampaign).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ from: '2026-12-30', until: '2027-01-03' }))
  })

  it('By company, a company’s weeks: a campaign of theirs', async () => {
    draw({ view: 'co' })
    const board = document.querySelector('[data-board="CAR"]') as HTMLElement
    vi.spyOn(board, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 400, top: 0, bottom: 100, width: 400, height: 100 } as DOMRect)
    fireEvent.pointerDown(board, { ...at, clientX: 110, clientY: 10 })
    await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 290, clientY: 10 }) })
    await letGo()
    await later()
    expect(made.openNewCampaign).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ from: '2026-12-28', until: '2027-01-10', sub: 'CAR' }))
  })

  it('Esc lets go of the days, a finger scrolls the page', async () => {
    draw({ view: 'full' })
    await carry(small('2026-12-28'), small('2026-12-31'))
    fireEvent.keyDown(window, { key: 'Escape' })
    await letGo()
    await later()
    under = small('2026-12-28')
    fireEvent.pointerDown(small('2026-12-28'), { ...at, pointerType: 'touch' })
    under = small('2026-12-31')
    await act(async () => { fireEvent.pointerMove(window, { ...at, pointerType: 'touch', clientX: 60, clientY: 60 }) })
    await letGo()
    expect(made.openNewCampaign).not.toHaveBeenCalled()
  })

  it('read only: no + on a day, none in the month — a day pressed there opens', async () => {
    draw({ own: false, manage: false, view: 'full' })
    fireEvent.contextMenu(small('2026-12-28'))
    expect(screen.queryByRole('menu')).toBeNull()
    await drag(small('2026-12-28'), small('2026-12-31'))
    expect(made.openNewCampaign).not.toHaveBeenCalled()
    await press(small('2027-01-02'))
    expect(tool('Day by day')).toHaveAttribute('aria-pressed', 'true')
    expect(within(group('2027-01-02')).getByText('Nothing')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^New/ })).toBeNull()
  })
})

describe('a piece of work', () => {
  it('opens its own page, and by a right click its own list', async () => {
    draw()
    expect(row(BACKDROP)).toHaveAttribute('href', '/marketing/projects/TSK-HC-2612-021')
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    expect(actions.deleteMktProject).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021')
    expect(row(BACKDROP)).toBeUndefined()
    expect(screen.getByRole('status')).toHaveTextContent(`Deleted “${BACKDROP}”`)
  })

  // The review, 2026-12-27: whichever line was right clicked, the stage in hand changed hands.
  it('passed on, it is the stage the line stands for, by its name; a date that is no stage passes nothing on', async () => {
    const DISPLAY = 'CNY window display'
    const p = props()
    const job = p.work.jobs.find(j => p.rows.find(r => r.key === j.key)?.name === DISPLAY)!
    const final = job.steps.find(s => s.name === 'Final check')!
    expect(final.at).toBe('next')
    render(show({ ...p, work: { ...p.work, marks: [...p.work.marks, { key: job.key, day: '2027-01-02', name: 'Post day', sign: 'date', at: 'soon', who: RACHEL, people: [RACHEL ?? ''] }] } }))
    const line = (day: string) => within(group(day)).getByText(DISPLAY).closest('[data-row]') as HTMLElement
    fireEvent.contextMenu(line('2026-12-28'))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Rachel')
    await press(screen.getByRole('option', { name: /^Siti/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith(job.key, final.idx, sampleStaff('Siti'))
    expect(screen.getByRole('status')).toHaveTextContent(`${DISPLAY} · Final check → Siti`)
    fireEvent.contextMenu(line('2027-01-02'))
    expect(screen.getByRole('menuitem', { name: 'Link campaign' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Pass to' })).toBeNull()
  })

  it('by company it is the one in hand, as its sign says', async () => {
    draw({ view: 'co' })
    const now = props().work.jobs.find(j => j.key === 'TSK-HC-2612-021')!.steps.find(s => s.at === 'now')!
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    await press(screen.getByRole('option', { name: /^Mei/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', now.idx, sampleStaff('Mei'))
    expect(screen.getByRole('status')).toHaveTextContent(`${BACKDROP} · ${now.name} → Mei`)
  })

  it('its stage taken to another day is there at once, and Undo puts it back', async () => {
    draw()
    const card = row(BACKDROP)
    expect(card.dataset.card).toBe('TSK-HC-2612-021:0')
    await drag(card, small('2026-12-29'))
    expect(moves.moveMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 0, '2026-12-29', '2026-12-28')
    expect([lines('2026-12-28').includes(BACKDROP), lines('2026-12-29').includes(BACKDROP)]).toEqual([false, true])
    expect(screen.getByRole('status')).toHaveTextContent(`${BACKDROP} is due 29 Dec · 1 later stage moved too`)
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(moves.undoMktMove).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 7)
    expect(lines('2026-12-28')).toContain(BACKDROP)
    expect(screen.getByRole('status')).toHaveTextContent(`${BACKDROP} is back on its day`)
  })

  it('Ctrl Z takes the last one back, never while somebody types or a window stands over it', async () => {
    draw()
    await drag(row(BACKDROP), small('2026-12-29'))
    const field = document.body.appendChild(document.createElement('input'))
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true })
    field.remove()
    const window_ = document.body.appendChild(document.createElement('div'))
    window_.setAttribute('aria-modal', 'true')
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    window_.remove()
    expect(moves.undoMktMove).not.toHaveBeenCalled()
    await act(async () => { fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true }) })
    expect(moves.undoMktMove).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 7)
    // Once: there is nothing left to take back.
    await act(async () => { fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true }) })
    expect(moves.undoMktMove).toHaveBeenCalledTimes(1)
  })

  it('a day it may not land on is said and sends nothing; refused, it is back where it was and the page read again', async () => {
    draw()
    await drag(row(BACKDROP), small('2026-12-22'))
    expect(moves.moveMktStage).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Pick today or a later day')
    expect(nav.router.refresh).not.toHaveBeenCalled()
    moves.moveMktStage.mockResolvedValue({ ok: false, reason: 'Aina moved it a moment ago.' })
    await drag(row(BACKDROP), small('2026-12-29'))
    expect(screen.getByRole('status')).toHaveTextContent('Aina moved it a moment ago.')
    expect(lines('2026-12-28')).toContain(BACKDROP)
    expect(nav.router.refresh).toHaveBeenCalledTimes(1)
  })

  it('the window comes back: the page is read again, once nothing is held or on its way', async () => {
    let answer: (v: unknown) => void = () => undefined
    moves.moveMktStage.mockReturnValue(new Promise(r => { answer = r }))
    draw()
    await carry(row(BACKDROP), small('2026-12-29'))
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await letGo()
    expect([moves.moveMktStage.mock.calls.length, nav.router.refresh.mock.calls.length]).toEqual([1, 0])
    await act(async () => answer({ ok: true, event: 7, later: 0 }))
    expect(nav.router.refresh).toHaveBeenCalledTimes(1)
  })

  it('late work dropped on another day is late no more; let go where it stands, nothing changes', async () => {
    draw()
    await drag(row(BANNER), small(TODAY))
    expect(moves.moveMktStage).not.toHaveBeenCalled()
    await drag(row(BANNER), small('2026-12-29'))
    expect(moves.moveMktStage).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.any(Number), '2026-12-29', '2026-12-23')
    expect(within(group('2026-12-29')).getByText(BANNER).closest('[data-row]')).toHaveAttribute('data-at', 'turn')
  })

  // 27 Dec 2026 — a product's card did not open under a hand that moves a little; a line here neither, from six pixels on.
  it('let go before it left its line, it was a press: the click that comes opens it; past the line it does not', async () => {
    draw()
    const line = row(BACKDROP)
    vi.spyOn(line, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 400, top: 0, bottom: 40, width: 400, height: 40 } as DOMRect)
    const clicked = vi.fn((e: Event) => e.preventDefault())
    line.addEventListener('click', clicked)
    const nudge = async (y: number) => {
      under = line
      fireEvent.pointerDown(line, { ...at, clientX: 10, clientY: 10 })
      await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 30, clientY: y }) })
      expect(line.dataset.lifted).toBe('')
      await act(async () => { fireEvent.pointerUp(window, { ...at, clientX: 30, clientY: 12 }) })
      await press(line)
      await later()
    }
    await nudge(12)
    expect(clicked).toHaveBeenCalledTimes(1)
    await nudge(90)
    expect(clicked).toHaveBeenCalledTimes(1)
    expect(moves.moveMktStage).not.toHaveBeenCalled()
  })

  // The review, 2026-12-27: it was given the weekday late work stands on, today's.
  it('by company, late work taken to another week keeps the weekday it was due on', async () => {
    // Due on Tuesday the 22nd; today is a Thursday.
    const p = withTask(props({ view: 'co' }), 't9', 'Siti', '2026-12-22')
    const job = p.work.jobs.at(-1)!
    seenAs('co')
    render(show({ ...p, work: { ...p.work, jobs: [...p.work.jobs.slice(0, -1), { ...job, late: 2, steps: [{ ...job.steps[0], move: { from: TODAY, before: null } }] }] } }))
    const board = document.querySelector('[data-board="CAR"]') as HTMLElement
    vi.spyOn(board, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 400, top: 0, bottom: 100, width: 400, height: 100 } as DOMRect)
    const card = row('Raya poster')
    expect(card.dataset.at).toBe('late')
    fireEvent.pointerDown(card, { ...at, clientX: 10, clientY: 10 })
    await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 150, clientY: 10 }) })
    await act(async () => { fireEvent.pointerUp(window, { ...at, clientX: 150, clientY: 10 }) })
    await later()
    expect(moves.moveMktStage).toHaveBeenCalledExactlyOnceWith('t9', 0, '2026-12-29', '2026-12-22')
  })

  it('a pen holds it first, as a finger does; moved at once, it lifts nothing', async () => {
    draw()
    const pen = { ...at, pointerType: 'pen' }
    const go = async (wait: number) => {
      under = row(BACKDROP)
      fireEvent.pointerDown(row(BACKDROP), { ...pen, clientX: 10, clientY: 10 })
      await act(async () => { await new Promise(r => setTimeout(r, wait)) })
      under = small('2026-12-29')
      await act(async () => { fireEvent.pointerMove(window, { ...pen, clientX: 60, clientY: 60 }) })
      await act(async () => { fireEvent.pointerUp(window, { ...pen, clientX: 60, clientY: 60 }) })
    }
    await go(0)
    expect(moves.moveMktStage).not.toHaveBeenCalled()
    await go(340)
    expect(moves.moveMktStage).toHaveBeenCalledTimes(1)
  })

  it('somebody else’s stays where it is for whoever manages nobody', async () => {
    draw({ who: 'Mei', whose: RACHEL })
    expect(row(BACKDROP).dataset.card).toBeUndefined()
    await drag(row(BACKDROP), small('2026-12-29'))
    expect(moves.moveMktStage).not.toHaveBeenCalled()
  })

  it('what the server draws again stands, but for a card on its way', async () => {
    let answer: (v: unknown) => void = () => undefined
    moves.moveMktStage.mockReturnValue(new Promise(r => { answer = r }))
    const { rerender } = draw()
    await drag(row(BACKDROP), small('2026-12-29'))
    rerender(show(props()))
    expect(lines('2026-12-29')).toContain(BACKDROP)
    await act(async () => answer({ ok: true, event: 7, later: 0 }))
    rerender(show(props()))
    expect(lines('2026-12-28')).toContain(BACKDROP)
  })
})

// 2026-12-27 — note 07, carried over from the Work List: a comment on a line is about the whole of what it is.
describe('comments', () => {
  const DISPLAY = 'CNY window display'
  const reads = () => db.rpc.mockImplementation(async (fn: string, a?: { p_key: string }) => ({ data: fn === 'mkt_talk_counts' ? sampleTalkCounts() : sampleTalk(a?.p_key ?? ''), error: null }))
  const right = (el: HTMLElement) => { fireEvent.pointerDown(el, { button: 2, pointerType: 'mouse' }); fireEvent.contextMenu(el, { button: 2 }) }
  const says = () => screen.queryAllByRole('menuitem').map(x => x.textContent)
  const window_ = () => screen.queryByRole('dialog', { name: 'Comment' })
  const comment = async (el: HTMLElement) => {
    right(el)
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    return window_() as HTMLElement
  }
  /** As a mouse does it: down, then the click; what is left of it for the page. */
  const pressed = async (el: Element) => {
    fireEvent.pointerDown(el, at)
    const click = createEvent.click(el, { detail: 1 })
    await act(async () => { fireEvent(el, click) })
    return !click.defaultPrevented
  }

  it('the first line of every right click: a stage, a sub-task, a run to come, a campaign, minutes, a card by company', async () => {
    const p = withRuns(props({ whose: '' }), 'r1', 'Rachel', ['2026-12-29'])
    render(show(p))
    for (const name of [BACKDROP, 'Measure the 6 m booth wall', 'Weekly price check', 'Year-end clearance']) {
      right(row(name))
      expect(says()[0]).toBe('Comment')
      fireEvent.keyDown(window, { key: 'Escape' })
    }
    const minutes = [...document.querySelectorAll<HTMLElement>('[data-row]')].find(el => p.rows.find(r => r.key === el.dataset.row)?.kind === 'min') as HTMLElement
    right(minutes)
    expect(says()).toEqual(['Comment', 'New Task', 'Link a task', 'Edit', 'Link campaign', 'Delete'])
    fireEvent.keyDown(window, { key: 'Escape' })
    await press(tool('By company'))
    right(row(BACKDROP))
    expect(says()).toEqual(['Comment', 'Pass to', 'Link minutes', 'Link campaign', 'Delete'])
  })

  it('it is about the task, not its stage of that day: all its lines stand out, it goes under the task’s ID; the press that closes it opens nothing', async () => {
    reads()
    draw({ whose: '' })
    await act(async () => { await Promise.resolve() })
    const code = props().rows.find(r => r.name === DISPLAY)?.code ?? ''
    const line = within(group('2026-12-28')).getByText(DISPLAY).closest('[data-row]') as HTMLElement
    const its = [...document.querySelectorAll<HTMLElement>(`[data-row="${line.dataset.row}"]`)]
    expect(its.length).toBeGreaterThan(1)
    const box = await comment(line)
    expect(within(box).getByText(DISPLAY).tagName).toBe('B')
    expect(its.every(l => l.dataset.on === 'true')).toBe(true)
    // Nothing comes up beside it, nor is the page read again under what is being written.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    fireEvent.pointerOver(row(BACKDROP), { pointerType: 'mouse' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await new Promise(r => setTimeout(r, 260))
    })
    expect([row(BACKDROP).dataset.on, nav.router.refresh.mock.calls.length]).toEqual([undefined, 0])
    talk.writeMktTalk.mockImplementation(async (w: { thread: string; say: string; body: string }) => {
      const was = sampleTalk(code)
      const mine = { id: w.thread, part: 'top', name: '', says: [{ id: w.say, by: was.me, who: 'Rachel', mine: true, body: w.body, names: [], at: SAMPLE_NOW.toISOString() }] }
      return { ok: true, talk: talkFromRow({ ...was, threads: [mine] }) }
    })
    const write = within(box).getByRole('textbox')
    fireEvent.change(write, { target: { value: 'Red or gold?' } })
    await act(async () => { fireEvent.keyDown(write, { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: code, body: 'Red or gold?', at: { part: 'top', name: '', x: null, y: null, quote: null } }))
    expect(within(window_() as HTMLElement).getByText('Red or gold?')).toBeInTheDocument()
    expect(await pressed(row(BACKDROP))).toBe(false)
    expect([window_(), sessionStorage.getItem('mkt-calendar'), nav.router.refresh.mock.calls.length]).toEqual([null, null, 1])
    await pressed(row(BACKDROP))
    expect(sessionStorage.getItem('mkt-calendar')).toBeTruthy()
  })

  it('nearly all of a month is days: pressed to close it, a day opens nothing either', async () => {
    draw({ view: 'full' })
    await comment(row(DISPLAY))
    expect(window_()).toBeInTheDocument()
    await pressed(small('2026-12-30'))
    expect([window_(), screen.queryByRole('menu')]).toEqual([null, null])
    await pressed(small('2026-12-30'))
    expect(says()).toEqual(['New Task', 'New Minutes', 'New Campaign'])
  })

  it('how many are open stands on its line, day by day; pressed, its page with that one — and the calendar stays as it was', async () => {
    reads()
    draw()
    await act(async () => { await Promise.resolve() })
    const bubble = within(row(BANNER)).getByRole('img', { name: '1 comment' })
    expect(bubble.className).toMatch(/nNew/)
    expect(within(row(BACKDROP)).queryByRole('img', { name: /comment/ })).toBeNull()
    expect(await pressed(bubble)).toBe(false)
    expect(nav.router.push).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^\/marketing\/projects\/TSK-2990-2612-009#talk-/))
    expect(sessionStorage.getItem('mkt-calendar')).toBeTruthy()
  })

  it('whoever may only look may still say something; while viewing as somebody, nobody does', () => {
    draw({ own: false, manage: false })
    right(row(BACKDROP))
    expect(says()).toEqual(['Comment'])
    fireEvent.keyDown(window, { key: 'Escape' })
    document.cookie = 'vp-viewing-as=Rachel; Path=/'
    try {
      right(row(BACKDROP))
      expect(says()).toEqual([])
    } finally {
      document.cookie = 'vp-viewing-as=; Max-Age=0; Path=/'
    }
  })
})

describe('on a phone', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
  })

  // The review, 2026-12-27: there the weeks stand one after the other, and where one pressed sideways moved the day.
  it('by company nothing is taken to another week, nor pulled over', async () => {
    draw({ view: 'co' })
    const board = document.querySelector('[data-board="HC"]') as HTMLElement
    vi.spyOn(board, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 400, top: 0, bottom: 100, width: 400, height: 100 } as DOMRect)
    // As far as the fourth week would be: one the card may go to.
    const sideways = async (from: Element) => {
      fireEvent.pointerDown(from, { ...at, clientX: 10, clientY: 10 })
      await act(async () => { fireEvent.pointerMove(window, { ...at, clientX: 390, clientY: 10 }) })
      await act(async () => { fireEvent.pointerUp(window, { ...at, clientX: 390, clientY: 10 }) })
      await later()
    }
    expect(row(BACKDROP).dataset.card).toBeTruthy()
    await sideways(row(BACKDROP))
    await sideways(board)
    expect([moves.moveMktStage.mock.calls.length, made.openNewCampaign.mock.calls.length]).toEqual([0, 0])
  })

  it('a day of the full month opens day by day', async () => {
    draw({ view: 'full' })
    await press(small('2026-12-28'))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(small('2026-12-28')).toHaveAttribute('aria-pressed', 'true')
    expect(lines('2026-12-28')).toContain(BACKDROP)
  })
})
