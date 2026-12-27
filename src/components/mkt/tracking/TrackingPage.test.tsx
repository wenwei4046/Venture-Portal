import { Suspense, use, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { sampleStaff } from '@/test/mkt-sample'
import { SAMPLE_DAYS, sampleTracking, type TrackRow } from '@/test/mkt-sample-tracking'
import { readAt, writeAt } from './useTrackAt'

// 2026-12-27 — the Tracking Dashboard of Marketing View v2 (note 16), drawn with the handoff's sample: tiles, people, one
// beside the list and one level deeper; where one is stands in the address, so that a link, ‹, Esc and the browser's back
// all say the same. The figures and the words are lib/marketing/tracking.test.ts.

const actions = vi.hoisted(() => ({ nudgeMkt: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const nav = vi.hoisted(() => ({ ears: new Set<() => void>(), router: { push: vi.fn(), replace: vi.fn() } }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return {
    useRouter: () => nav.router, usePathname: () => '/marketing/tracking',
    useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) },
  }
})

import { DropHost } from '../frame/Drop'
import TrackingPage from './TrackingPage'

/** Where it stands with the days of the pictures: December so far, picked. */
const HOME = '/marketing/tracking'
const DEC = String(new URLSearchParams({ days: SAMPLE_DAYS }))
const id = (name: string) => sampleStaff(name) as string
/** The browser's history, as Next hears it. */
const put = window.history.replaceState.bind(window.history)
let stack: string[] = [], on = 0
const move = (to: number) => { on = to; put(null, '', stack[on]); nav.ears.forEach(ear => ear()) }
beforeEach(() => {
  vi.clearAllMocks()
  actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'Siti', already: false })
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  vi.spyOn(window.history, 'go').mockImplementation(n => { move(on + (n ?? 0)); window.dispatchEvent(new PopStateEvent('popstate')) })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const draw = ({ at = '', may = true, co = null as 'CAR' | null, change = undefined as ((r: TrackRow) => TrackRow) | undefined } = {}) => {
  if (at) { stack = [`${HOME}${at}`]; move(0) }
  return render(<DropHost><TrackingPage {...sampleTracking(co, change)} may={may} /></DropHost>)
}
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const key = async (el: Element, k: string) => { await act(async () => { fireEvent.keyDown(el, { key: k }) }) }
const name = (who: string) => screen.getByRole('button', { name: who })
const side = () => screen.getByRole('complementary')
const inSide = (text: string | RegExp) => within(side()).getByRole('button', { name: text })
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')]
const back = () => act(async () => { window.history.go(-1) })

describe('the people, and one of them', () => {
  it('opens on the team; a row shows its person, another takes the place, pressed again it closes', async () => {
    draw()
    expect(rows().map(r => within(r).getAllByRole('button')[0].textContent)).toEqual(['Siti', 'Jason', 'Mei', 'Aina', 'Wei Lun', 'Rachel', 'Ali', 'Hafiz'])
    expect(within(side()).getByRole('heading').textContent).toBe('Team')
    // Anywhere on the row.
    await press(rows()[5])
    expect([side().getAttribute('aria-label'), window.location.search, stack.length]).toEqual(['Rachel', `?who=${id('Rachel')}`, 2])
    expect(name('Rachel').getAttribute('aria-pressed')).toBe('true')
    expect(within(side()).getByText('Marketing manager')).toBeInTheDocument()
    await press(name('Ali'))
    expect([side().getAttribute('aria-label'), stack.length]).toEqual(['Ali', 2])
    await press(name('Ali'))
    expect([side().getAttribute('aria-label'), on, stack.length]).toEqual(['Team', 0, 2])
  })

  // 27 Dec 2026, the review of PR 15: a week looked at, closed by the phone's Back, and the side's × led out of the page.
  it('a list closed by the phone’s Back is no step of the page: what closes the side takes one back, as ever', async () => {
    stack = ['/marketing/more', HOME]
    move(1)
    draw()
    await press(name('Mei'))
    const at = [on, window.location.search]
    for (let n = 0; n < 3; n++) await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect([on, window.location.search]).toEqual(at)
    await press(name('Mei'))
    expect([side().getAttribute('aria-label'), on, window.location.pathname]).toEqual(['Team', 1, HOME])
    expect(vi.mocked(window.history.go).mock.calls).toEqual([[-1]])
  })

  it('one level deeper and back: ‹, Esc, the browser’s back; the focus returns to the line it came from', async () => {
    draw()
    await press(name('Ali'))
    await press(inSide(/^First-time OK/))
    expect(window.location.search).toBe(`?who=${id('Ali')}&show=first`)
    // The page takes the figure's colour, the list its figure, and the next person keeps it.
    expect(side().dataset.figure).toBe('f')
    expect(screen.getAllByRole('button', { name: 'First-time OK' })[0].getAttribute('aria-pressed')).toBe('true')
    await press(name('Hafiz'))
    expect([side().getAttribute('aria-label'), side().dataset.figure]).toEqual(['Hafiz', 'f'])
    await press(within(side()).getByRole('button', { name: 'Back' }))
    // Hafiz took Ali's place on this level: the step back is to Hafiz, in place.
    expect([side().getAttribute('aria-label'), side().dataset.figure]).toEqual(['Hafiz', 'p'])
    await press(inSide('On time'))
    await key(window as unknown as Element, 'Escape')
    expect([side().dataset.figure, document.activeElement?.textContent]).toEqual(['p', 'On time'])
    await key(window as unknown as Element, 'Escape')
    expect([side().getAttribute('aria-label'), window.location.search]).toEqual(['Team', ''])
  })

  it('a link opens the same page, and the browser’s back takes one step', async () => {
    draw({ at: `?who=${id('Mei')}&show=time` })
    expect([side().getAttribute('aria-label'), side().dataset.figure]).toEqual(['Mei', 't'])
    await press(within(side()).getByRole('button', { name: 'Close' }))
    expect([side().getAttribute('aria-label'), window.location.search]).toEqual(['Team', ''])
    await press(name('Siti'))
    await press(inSide('On time'))
    await back()
    expect([side().getAttribute('aria-label'), side().dataset.figure]).toEqual(['Siti', 'p'])
    await back()
    expect(side().getAttribute('aria-label')).toBe('Team')
  })

  it('the arrows go from name to name, and show whoever they come to once somebody is shown', async () => {
    draw()
    name('Siti').focus()
    await key(name('Siti'), 'ArrowDown')
    expect([document.activeElement?.textContent, side().getAttribute('aria-label')]).toEqual(['Jason', 'Team'])
    await press(name('Jason'))
    await key(name('Jason'), 'ArrowDown')
    expect([document.activeElement?.textContent, side().getAttribute('aria-label'), stack.length]).toEqual(['Mei', 'Mei', 2])
  })

  it('sorted by a head, by what is due, and the other way round', async () => {
    draw()
    const first = () => within(rows()[0]).getAllByRole('button')[0].textContent
    await press(screen.getByRole('button', { name: 'Due' }))
    expect([first(), window.location.search]).toEqual(['Ali', '?by=due'])
    await press(screen.getByRole('button', { name: 'Productivity' }))
    await press(screen.getByRole('button', { name: 'Productivity' }))
    expect([first(), window.location.search]).toEqual(['Hafiz', '?turn=1'])
  })
})

describe('what lies behind a figure', () => {
  it('a bar of the days chosen opens what was finished in it, each a link; one before them does not', async () => {
    draw()
    await press(name('Siti'))
    const bars = within(side()).getByRole('group', { name: /^Work finished by week/ })
    expect(within(bars).getAllByRole('button')).toHaveLength(4)
    await press(within(bars).getByRole('button', { name: /^7 – 13 Dec/ }))
    const list = screen.getByRole('menu', { name: '7 – 13 Dec' })
    expect(within(list).getAllByRole('menuitem').map(x => x.getAttribute('href'))).toContain('/marketing/projects/TSK-2990-2612-005')
    await key(window as unknown as Element, 'Escape')
    // The list alone is closed.
    expect([screen.queryByRole('menu'), side().getAttribute('aria-label')]).toEqual([null, 'Siti'])
  })

  it('the team’s lines lead to whose it is, a person’s open their jobs', async () => {
    draw({ at: '?show=first' })
    await press(within(side()).getAllByRole('button', { name: 'Edit' })[0])
    expect([side().getAttribute('aria-label'), side().dataset.figure]).toEqual(['Ali', 'f'])
    await press(inSide('Edit'))
    expect(within(screen.getByRole('menu', { name: 'Edit' })).getAllByRole('menuitem')).toHaveLength(2)
  })

  it('who is waited for, how long they take, and the companies: one of them picked, the page is asked again', async () => {
    draw()
    await press(inSide('Waiting for a yes'))
    expect(within(side()).getByText('Answered in 3.4 h on average')).toBeInTheDocument()
    expect(within(side()).getAllByRole('link')[0].getAttribute('href')).toBe('/marketing/projects/MKT-CAR-2612-003-D02')
    expect(within(side()).getByText('Kelvin (PIC)')).toBeInTheDocument()
    await press(within(side()).getByRole('button', { name: 'Back' }))
    await press(inSide('Days by company'))
    await press(inSide('Carres'))
    expect(nav.router.replace).toHaveBeenCalledExactlyOnceWith(`/marketing/tracking?show=companies&${DEC}&co=CAR`, { scroll: false })
  })
})

describe('who has left, and who has finished nothing yet (2026-12-27)', () => {
  const ALI = id('Ali')
  const gone = (r: TrackRow): TrackRow => ({ ...r, left: { [ALI]: '2026-12-18' }, people: r.people.map(p => (p.id === ALI ? { ...p, login: false, left: '2026-12-18' } : p)) })
  const names = () => rows().map(r => within(r).getAllByRole('button')[0].textContent)

  it('stands in the list and says so, with what they still have; not in the weeks to come', async () => {
    const { unmount } = draw({ at: `?who=${ALI}`, change: gone })
    expect(names()).toEqual(['Siti', 'Jason', 'Mei', 'Aina', 'Wei Lun', 'Rachel', 'Ali (left)', 'Hafiz'])
    expect(within(side()).getByText('Left 18 Dec')).toBeInTheDocument()
    expect([within(side()).queryByRole('button', { name: 'Next free' }), within(side()).queryByRole('button', { name: /^Nudge/ })]).toEqual([null, null])
    expect(within(side()).getByRole('link', { name: 'Bed frame product photos' }).closest('[title]')?.getAttribute('title')).toBe('Ali left 18 Dec')
    await press(screen.getByRole('button', { name: /At risk/ }))
    expect(screen.getAllByText('Ali left 18 Dec').every(x => x.className.includes('amber'))).toBe(true)
    unmount()
    draw({ at: '?see=next', change: gone })
    expect(names()).not.toContain('Ali (left)')
  })

  it('"–" and no red, in the list and beside it', () => {
    const none = (r: TrackRow): TrackRow => ({ ...r, began: Object.fromEntries(r.people.filter(p => p.id !== id('Hafiz')).map(p => [p.id, '2026-10-01'])) })
    draw({ at: `?who=${id('Hafiz')}`, change: none })
    const row = rows().at(-1) as HTMLElement
    expect([names().at(-1), within(row).getByText('–') !== null, row.querySelector('[data-empty]') !== null]).toEqual(['Hafiz', true, true])
    expect(within(side()).getByText('Nothing finished yet')).toBeInTheDocument()
    expect(within(side()).queryByText('0%')).toBeNull()
  })
})

describe('late is one’s own (2026-12-27)', () => {
  const BANNER = 'TSK-2990-2612-009'
  const change = (more: object) => (r: TrackRow): TrackRow => ({ ...r, jobs: r.jobs.map(j => (j.code === BANNER ? { ...j, ...more } : j)) })
  const line = () => within(side()).getByRole('link', { name: 'Outlet year-end clearance banner' }).closest<HTMLElement>('[title]') as HTMLElement
  it('a job that came late: at risk, for the plan is behind, and nobody late with it', async () => {
    draw({ at: `?who=${id('Rachel')}`, change: change({ due: '2026-12-28', planned: '2026-12-23' }) })
    expect(line().title).toBe('1 day behind the plan')
    expect([line(), rows()[5]].map(x => [within(x).getByText('28 Dec').className.includes('late'), within(x).queryByText(/late/)])).toEqual(Array(2).fill([false, null]))
    await press(screen.getByRole('button', { name: /Overdue/ }))
    expect(rows().length).toBe(2)
    await press(screen.getByRole('button', { name: /At risk/ }))
    expect(rows().length).toBe(8)
    expect(screen.getByText('1 day behind the plan').className).toContain('amber')
  })

  it('a yes past its day: under whoever has to say it, among what is overdue as well', async () => {
    const waits = change({ lane: 'ok', waits: [id('Siti')], since: '2026-12-21T10:00:00+08:00', due: '2026-12-23', planned: '2026-12-21' })
    const { unmount } = draw({ at: `?who=${id('Rachel')}`, change: waits })
    expect([within(line()).getByText('23 Dec').className.includes('late'), within(line()).queryByText(/late/)]).toEqual([false, null])
    unmount()
    draw({ at: `?who=${id('Siti')}&show=approve`, change: waits })
    expect(within(line()).getByText('3 d').className).toContain('late')
    await press(screen.getByRole('button', { name: /Overdue/ }))
    const row = screen.getByRole('link', { name: 'Outlet year-end clearance banner' }).closest<HTMLElement>('[data-row]') as HTMLElement
    expect([within(row).getByRole('button', { name: 'Siti' }).textContent, within(row).getByText('2990 · Final check by Rachel') !== null, within(row).getByText('Waiting for Siti’s yes, due 23 Dec') !== null]).toEqual(['Siti', true, true])
  })

  it('what was handed in before it was theirs is listed as that, and neither in time nor late', async () => {
    const before = (r: TrackRow): TrackRow => ({
      ...r, spans: r.spans.map(x => ({ ...x, [id('Siti')]: [3, 18, 0, 1, 0, 0, 0, 0] })), done: r.done.filter(d => d.who === id('Siti')).slice(0, 1).map(d => ({ ...d, timed: false, idle: true, over: 0, day: '2026-12-08' })),
    })
    draw({ at: `?who=${id('Siti')}&show=time`, change: before })
    expect(within(side()).getByText('Nothing that counts here')).toBeInTheDocument()
    await press(within(within(side()).getByRole('group', { name: /^On time by week/ })).getByRole('button', { name: /^7 – 13 Dec/ }))
    expect(within(screen.getByRole('menu')).getByRole('menuitem').textContent).toContain('Handed in before')
  })

  it('what waits for one of two: on each one’s page with their own name and since when they have it', () => {
    const two = (r: TrackRow): TrackRow => ({
      ...r, jobs: r.jobs.filter(j => j.code === 'TSK-2990-2612-009').map(j => ({ ...j, lane: 'ok', waits: [id('Siti'), id('Rachel')], since: '2026-12-21T10:00:00+08:00', took: { [id('Siti')]: '2026-12-24T16:00:00+08:00' } })),
    })
    const seen = ['Siti', 'Rachel'].map(who => {
      const { unmount } = draw({ at: `?who=${id(who)}&show=approve`, change: two })
      const x = [line().title, line().textContent]
      unmount()
      return x
    })
    expect(seen.map(([title]) => title?.replace(/^.* by \S+, /, ''))).toEqual(['with Siti since 24 Dec', 'with Rachel since 21 Dec'])
    expect(seen.map(([, text]) => /\d+ [hd]/.exec(text ?? '')?.[0])).toEqual(['1 h', '3 d'])
  })
})

describe('the jobs that stand one way, and a nudge', () => {
  it('a tile lists them in place of the people; another takes its place, pressed again everybody is back', async () => {
    draw()
    await press(screen.getByRole('button', { name: /Overdue/ }))
    expect([rows().length, window.location.search]).toEqual([3, '?only=late'])
    await press(screen.getByRole('button', { name: /At risk/ }))
    expect([rows().length, stack.length]).toEqual([7, 2])
    expect(screen.getByText('Not accepted since 23 Dec')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Image post 3/4' }).getAttribute('href')).toBe('/marketing/projects/MKT-CAR-2612-003-D03')
    await press(rows()[2])
    expect(nav.router.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-019')
    await press(screen.getByRole('button', { name: /At risk/ }))
    expect([rows().length, window.location.search]).toEqual([8, ''])
    await press(screen.getByRole('button', { name: /On track/ }))
    // What is on track nobody is nudged about; a name leads to its person.
    expect(screen.queryByRole('button', { name: /^Nudge/ })).toBeNull()
    await press(screen.getAllByRole('button', { name: 'Aina' })[0])
    expect([side().getAttribute('aria-label'), rows().length]).toEqual(['Aina', 8])
  })

  it('the bell nudges once, says so, and has done with it; oneself and the PIC have none', async () => {
    draw({ at: '?only=risk' })
    expect(screen.getAllByRole('button', { name: /^Nudge / }).map(b => b.title)).toEqual(['Nudge Hafiz', 'Nudge Siti', 'Nudge Mei'])
    await press(screen.getByTitle('Nudge Siti'))
    expect(screen.getByRole('status').textContent).toBe('Nudged Siti')
    await press(screen.getByTitle('Nudged Siti'))
    expect(actions.nudgeMkt).toHaveBeenCalledExactlyOnceWith('MKT-CAR-2612-003-D03')
    expect(nav.router.push).not.toHaveBeenCalled()
  })

  it('a sub-task is nudged by itself, not its task (2026-12-27, My Space)', async () => {
    const late = (r: TrackRow): TrackRow => ({ ...r, jobs: r.jobs.map(j => (j.part === 'TSK-HC-2612-021-S2' ? { ...j, due: '2026-12-22' } : j)) })
    draw({ at: '?only=late', change: late })
    await press(screen.getByRole('button', { name: 'Nudge Ali: Pick 5 photos from the last fair' }))
    expect(actions.nudgeMkt).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2')
  })

  it('says whom the database told: the job may have gone on to somebody else meanwhile', async () => {
    let answer: (r: object) => void = () => {}
    actions.nudgeMkt.mockReturnValue(new Promise(done => { answer = done }))
    draw({ at: '?only=risk' })
    await press(screen.getByTitle('Nudge Siti'))
    // A tick at once, and no name before it is known.
    expect([screen.getByTitle('Nudged').getAttribute('aria-disabled'), screen.queryByRole('status')?.textContent ?? '']).toEqual(['true', ''])
    await act(async () => { answer({ ok: true, who: 'MEI', already: false }) })
    expect([screen.getByRole('status').textContent, screen.queryByTitle('Nudged Mei') !== null, screen.queryByTitle(/Nudged? Siti/)]).toEqual(['Nudged Mei', true, null])
  })

  it('one that could not go is said and may be tried again', async () => {
    actions.nudgeMkt.mockResolvedValue({ ok: false, reason: 'Siti has no login yet.' })
    draw({ at: '?only=risk' })
    await press(screen.getByTitle('Nudge Siti'))
    expect([screen.getByRole('status').textContent, screen.queryByTitle('Nudge Siti') !== null]).toEqual(['Siti has no login yet.', true])
    actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'Siti', already: true })
    await press(screen.getByTitle('Nudge Siti'))
    expect(screen.getByRole('status').textContent).toBe('Siti was nudged within the hour')
  })

  it('viewing as somebody, nobody is nudged; nudged within the hour, the bell is a tick already', async () => {
    const { unmount } = draw({ at: '?only=risk', may: false })
    expect(screen.queryByTitle(/^Nudge/)).toBeNull()
    unmount()
    draw({ at: '?only=risk', change: r => ({ ...r, jobs: r.jobs.map(j => (j.code === 'MKT-CAR-2612-003-D03' ? { ...j, nudged: '2026-12-24T16:40:00+08:00' } : j)) }) })
    expect(screen.getByTitle('Nudged Siti').getAttribute('aria-disabled')).toBe('true')
  })
})

describe('the next four weeks, the days, the company', () => {
  it('a cell a day; one with work opens its jobs; Next free and Free now lead there', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'Next 4 weeks' })[0])
    expect([window.location.search, rows()[0].querySelectorAll('[title*="Dec"], [title*="Jan"]').length]).toEqual(['?see=next', 20])
    await press(within(rows()[0]).getByRole('button', { name: /^Mon 28 Dec/ }))
    expect(within(screen.getByRole('menu', { name: 'Mon 28 Dec' })).getAllByRole('menuitem').map(x => x.getAttribute('href'))).toContain('/marketing/projects/TSK-LUME-2612-001')
    await key(window as unknown as Element, 'Escape')
    await press(screen.getAllByRole('button', { name: 'Now' })[0])
    await press(name('Rachel'))
    expect(within(side()).getByText('31 Dec')).toBeInTheDocument()
    await press(inSide('Next free'))
    expect(window.location.search).toBe(`?who=${id('Rachel')}&see=next&side=0`)
  })

  it('asks the server for other days and another company, the rest of the address kept; the last thirty days are no address', async () => {
    draw({ at: `?who=${id('Ali')}&${DEC}` })
    await press(screen.getAllByTitle('Dates')[0])
    await press(screen.getByRole('button', { name: 'Last 7 days' }))
    expect(nav.router.replace).toHaveBeenLastCalledWith(`/marketing/tracking?who=${id('Ali')}&days=2026-12-18%7E2026-12-24`, { scroll: false })
    await press(screen.getAllByTitle('Company')[0])
    const list = screen.getByRole('listbox', { name: 'Company' })
    expect(within(list).getAllByRole('option')).toHaveLength(8)
    await press(within(list).getByRole('option', { name: /Hookka/ }))
    expect(nav.router.replace).toHaveBeenLastCalledWith(`/marketing/tracking?who=${id('Ali')}&${DEC}&co=HK`, { scroll: false })
    await press(screen.getAllByTitle('Dates')[0])
    await press(screen.getByRole('button', { name: 'Last 30 days' }))
    expect(nav.router.replace).toHaveBeenLastCalledWith(`/marketing/tracking?who=${id('Ali')}`, { scroll: false })
  })

  it('somebody pressed before the answer is in: there at once, and the company is asked for again', async () => {
    let answer = () => {}
    let wait: (p: Promise<void>) => void = () => {}
    const Server = () => { const [p, set] = useState<Promise<void> | null>(null); wait = set; if (p) use(p); return null }
    const slow = () => wait(new Promise<void>(done => { answer = done }))
    nav.router.replace.mockImplementationOnce(slow).mockImplementationOnce(slow)
    render(<DropHost><TrackingPage {...sampleTracking()} may /><Suspense><Server /></Suspense></DropHost>)
    await press(screen.getAllByTitle('Company')[0])
    await press(within(screen.getByRole('listbox', { name: 'Company' })).getByRole('option', { name: /Carres/ }))
    await press(name('Ali'))
    expect([side().getAttribute('aria-label'), window.location.search]).toEqual(['Ali', `?who=${id('Ali')}`])
    expect(nav.router.replace.mock.calls.map(c => c[0])).toEqual([`/marketing/tracking?${DEC}&co=CAR`, `/marketing/tracking?who=${id('Ali')}&${DEC}&co=CAR`])
    await act(async () => { answer() })
    await press(name('Mei'))
    expect(nav.router.replace).toHaveBeenCalledTimes(2)
  })

  it('nobody and nothing: still a page', () => {
    draw({ change: r => ({ ...r, people: [], jobs: [], done: [], load: [], answers: [], away: [], spans: r.spans.map(() => ({})) }) })
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    // A figure nobody can know is a dash.
    expect(within(side()).getByText('Nothing finished yet').previousSibling?.textContent).toBe('–')
  })
})

describe('the address', () => {
  it('says only what differs, and is read back as it was; words nobody wrote are nothing', () => {
    const at = (q: string) => readAt(new URLSearchParams(q))
    expect(at('')).toEqual({ see: 'now', only: null, who: '', page: null, by: 'mark', down: true, side: false })
    for (const q of ['', '?who=a', '?who=a&show=time', '?show=approve', '?only=risk', '?see=next', '?by=due', '?by=due&turn=1', '?turn=1', '?side=1', '?who=a&side=0', '?days=2026-12-01~2026-12-02&co=CAR']) {
      const p = new URLSearchParams(q)
      expect(new URLSearchParams(writeAt(p, readAt(p))).toString()).toBe(p.toString())
    }
    expect(at('only=no&show=x&by=y&see=z')).toEqual(at(''))
    // The jobs that stand one way are everybody's, now.
    expect(at('only=late&who=a&show=time&see=next')).toMatchObject({ only: 'late', who: '', page: null, see: 'now', side: false })
  })
})
