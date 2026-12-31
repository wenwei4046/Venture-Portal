import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { readWindow } from '@/lib/marketing/calendar'
import { campaignsFromRow } from '@/lib/marketing/campaigns'
import { minutesListFromRow, minutesPicks } from '@/lib/marketing/minutes-list'
import type { SpaceTask } from '@/lib/marketing/space-lanes'
import { spaceTasks, spaceWorkFromRow, type SpaceWork } from '@/lib/marketing/space-tasks'
import { talkFromRow } from '@/lib/marketing/talk'
import { mktMates } from '@/lib/marketing/work-list'
import { back } from '@/test/mkt-pulse'
import { SAMPLE_NOW, SAMPLE_TODAY, sampleMinutes, sampleStaff } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { sampleSpaceBoard, sampleSpaceWork } from '@/test/mkt-sample-space'
import { sampleTalk, sampleTalkCounts } from '@/test/mkt-sample-talk'

// 2026-12-27 — My Space of Marketing View v2 (note 02), drawn with the handoff's sample on Thursday 24 December 2026, 5:05 pm.
// What is in which lane, week and month is lib/marketing/space-lanes.test.ts; here: a step from a card, by its button, by
// dragging and by the keys, drawn at once and taken back when it is refused; the right click; whose space; the months.

const actions = vi.hoisted(() => ({
  acceptMktStage: vi.fn(), startMktStage: vi.fn(), submitMktStage: vi.fn(), takeMktSubtask: vi.fn(), deliverMktSubtask: vi.fn(), changeMktSubtask: vi.fn(), removeMktSubtask: vi.fn(),
  nudgeMkt: vi.fn(), deleteMktProject: vi.fn(), restoreMktProject: vi.fn(), pressMktFor: vi.fn(),
}))
vi.mock('@/lib/marketing/actions', () => actions)
const taskActions = vi.hoisted(() => ({ reassignMktStage: vi.fn(), setMktInCharge: vi.fn() }))
vi.mock('@/lib/marketing/task-actions', () => taskActions)
const campActions = vi.hoisted(() => ({ linkMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => campActions)
const minActions = vi.hoisted(() => ({ linkMktMinutes: vi.fn() }))
vi.mock('@/lib/marketing/minutes-actions', () => minActions)
const made = vi.hoisted(() => ({ openNewCampaign: vi.fn() }))
vi.mock('../campaign/open-new', () => made)
const madeMin = vi.hoisted(() => ({ openNewMinutes: vi.fn() }))
vi.mock('../minutes/open-new', () => madeMin)
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc }) }))

import { DropHost } from '../frame/Drop'
import { forgetTalks } from '../talk/store'
import Space, { type SpaceProps } from './Space'

const id = (name: string) => sampleStaff(name) as string
const R = id('Rachel')
const board = boardFromRow(sampleSpaceBoard())
const mates = mktMates(board)
const CAMPS = campaignsFromRow(sampleCampaigns()).rows
const MINS = minutesPicks(minutesListFromRow(sampleMinutes()).rows)
const tasksOf = (who: string, over: { manage?: boolean; own?: boolean; me?: string } = {}) =>
  spaceTasks(board, spaceWorkFromRow(sampleSpaceWork(who)) as SpaceWork, { me: id(over.me ?? who), manage: over.manage ?? who === 'Rachel', own: over.own ?? true }, SAMPLE_NOW)
const RACHEL = tasksOf('Rachel')
const props = (over: Partial<SpaceProps> = {}): SpaceProps => ({
  at: SAMPLE_NOW.toISOString(), who: R, tasks: RACHEL, mates, viewer: { id: R, edit: true, manage: true }, picks: true, camps: CAMPS, minutes: MINS, can: { create: true, link: true }, self: null, month: null, read: readWindow(SAMPLE_TODAY), by: 'lane', buddy: null, ...over,
})
const draw = (over: Partial<SpaceProps> = {}) => {
  const page = (o: Partial<SpaceProps>) => <DropHost><Space {...props(o)} /></DropHost>
  const { rerender, unmount } = render(page(over))
  return { again: (o: Partial<SpaceProps>) => rerender(page({ ...over, ...o })), unmount }
}

const lanes = () => [...document.querySelectorAll<HTMLElement>('[data-lane]')].map(l => `${l.getAttribute('aria-label')} ${l.querySelectorAll('[data-row]').length}`)
const card = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-row]')].find(r => within(r).queryByText(name)) as HTMLElement
const laneOf = (name: string) => card(name)?.closest<HTMLElement>('[data-lane]')?.getAttribute('aria-label') ?? null
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const button = (name: string, of: string) => within(card(of)).getByRole('button', { name })
const list = () => screen.queryAllByRole('menuitem').map(o => o.textContent)
/** Another card's button follows only a moment later: a double click is one press. */
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 340)) })
/** The stage a card shows, as its step says it. */
const meant = (stage: number, ver = 0, level = 0) => ({ stage, ver, level })
/** The page read again: the same tasks, but for what is said of them. */
const readWith = (over: Record<string, Partial<SpaceTask>>) => RACHEL.map(t => (over[t.row.name] ? { ...t, ...over[t.row.name] } : t))
const later = () => {
  let answer: (r: unknown) => void = () => undefined
  return { answered: new Promise(r => { answer = r }), say: (r: unknown) => act(async () => { answer(r) }) }
}

const BANNER = 'Outlet year-end clearance banner'
const BACKDROP = 'Mid Valley fair booth backdrop'
const TAGS = 'New year price tags'

beforeEach(() => {
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(campActions), ...Object.values(minActions), ...Object.values(made), ...Object.values(madeMin), ...Object.values(router)]) f.mockReset()
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(campActions), ...Object.values(minActions)]) f.mockResolvedValue({ ok: true, already: false, batch: 'b1' })
  talk.writeMktTalk.mockReset().mockResolvedValue({ ok: true, talk: null })
  db.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  forgetTalks()
  sessionStorage.clear()
  document.cookie = 'vp-mkt-space=; Max-Age=0; Path=/'
})
afterEach(cleanup)

describe('by status', () => {
  it('draws the lanes, each with its tasks counted, and one button a card', () => {
    draw()
    expect(lanes()).toEqual(['Assigned 2', 'Pending 1', 'Ongoing 2', 'Approval 3', 'Coming soon 8', 'Waiting 1', 'Done 6'])
    expect(within(card(TAGS)).getAllByRole('button').map(b => b.textContent)).toEqual(['Accept'])
    expect([button('Pass to Aina', BANNER), button('Continue', BACKDROP), button('Review', 'CNY sofa subscription reels')].every(Boolean)).toBe(true)
    // With somebody else, and hers later than next: nothing to press while it is not late.
    expect([laneOf('Bed frame product photos'), within(card('Bed frame product photos')).queryAllByRole('button')]).toEqual(['Waiting', []])
    expect(within(card(TAGS)).getByRole('img', { name: 'Stage 3 of 4' })).toBeTruthy()
  })

  it('an empty lane is not drawn; Assigned stands, the person’s own buddy in it', () => {
    draw({ who: id('Wei Lun'), viewer: { id: id('Wei Lun'), edit: true, manage: false }, picks: false, tasks: [], buddy: { kind: 'dog', name: 'Mochi' } })
    expect(lanes()).toEqual(['Assigned 0'])
    expect(screen.getByTitle('Mochi').getAttribute('src')).toBe('/buddies/dog.webp')
  })

  it('a press on a card opens it, its page behind Continue and Review too', async () => {
    draw()
    await press(card(TAGS).querySelector('div') as HTMLElement)
    expect(router.push).toHaveBeenLastCalledWith('/marketing/projects/TSK-2990-2612-008')
    await press(button('Continue', BACKDROP))
    expect(router.push).toHaveBeenLastCalledWith('/marketing/projects/TSK-HC-2612-021')
    await wait()
    await press(button('Review', 'Measure the 6 m booth wall'))
    expect(router.push).toHaveBeenLastCalledWith('/marketing/projects/TSK-HC-2612-021-S1')
    expect(Object.values(actions).every(f => !f.mock.calls.length)).toBe(true)
  })
})

// Loo, 27 Dec 2026: "他自己的 stage 其实已经过时了，所以他自己要加急去 cover 前面的人" — beside one's own day, the plan's.
describe('late is one’s own', () => {
  const of = board.projects.find(p => p.trackId === 'TSK-HC-2612-021') as (typeof board.projects)[number]
  const line = (dueOn: string, dayOn: string) => {
    const at = { ...board, stages: board.stages.map(s => (s.project === of.id && s.idx === of.cur ? { ...s, dueOn, dayOn } : s)) }
    const { unmount } = draw({ tasks: spaceTasks(at, spaceWorkFromRow(sampleSpaceWork('Rachel')) as SpaceWork, { me: R, manage: true, own: true }, SAMPLE_NOW) })
    const due = card(BACKDROP).querySelector('time') as HTMLElement
    const plan = card(BACKDROP).querySelector('small')
    const seen = [due.textContent, due.dataset.tone, plan?.textContent, plan?.title, plan ? 'over' in plan.dataset : null]
    unmount()
    return seen
  }
  it('came late: the card says its own day, and the plan’s in amber once that is over; red only past its own', () => {
    expect(line('2026-12-22', '2026-12-29')).toEqual(['29 Dec', undefined, 'Plan 22 Dec', '2 days behind the plan', true])
    expect(line('2026-12-24', '2026-12-29')).toEqual(['29 Dec', undefined, 'Plan 24 Dec', 'Still in time for the plan', false])
    expect(line('2026-12-21', '2026-12-23')).toEqual(['1 day late', 'late', 'Plan 21 Dec', '3 days behind the plan', true])
    expect(line('2026-12-29', '2026-12-29').slice(2)).toEqual([undefined, undefined, null])
  })
})

describe('a step', () => {
  it('is drawn at once in its next lane, first of it, and stays there once the answer is in', async () => {
    const { answered, say } = later()
    actions.acceptMktStage.mockReturnValue(answered)
    const page = draw()
    const shell = vi.fn()
    window.addEventListener('mkt:shell-reload', shell)
    await press(button('Accept', TAGS))
    expect(actions.acceptMktStage).toHaveBeenCalledExactlyOnceWith('TSK-2990-2612-008', meant(2))
    expect([laneOf(TAGS), lanes()[0], lanes()[1]]).toEqual(['Pending', 'Assigned 1', 'Pending 2'])
    expect(document.querySelector('[data-lane="todo"] [data-row]')).toBe(card(TAGS))
    expect(button('Start', TAGS)).toBeTruthy()
    await say({ ok: true })
    expect(shell).toHaveBeenCalledTimes(1)
    // The page read again has it so: what was drawn ahead of the answer goes.
    page.again({ at: new Date(SAMPLE_NOW.getTime() + 1000).toISOString(), tasks: RACHEL.map(t => (t.row.name === TAGS ? { ...t, lane: 'way', had: true } : t)) })
    expect(laneOf(TAGS)).toBe('Ongoing')
    window.removeEventListener('mkt:shell-reload', shell)
  })

  it('two cards one after the other: the second stays where it went while a reading knows of the first alone', async () => {
    const [first, second] = [later(), later()]
    actions.acceptMktStage.mockReturnValueOnce(first.answered).mockReturnValueOnce(second.answered)
    const page = draw()
    const FAIR = 'Penang fair booth'
    await press(button('Accept', TAGS))
    await wait()
    await press(button('Accept', FAIR))
    expect([laneOf(TAGS), laneOf(FAIR)]).toEqual(['Pending', 'Pending'])
    await first.say({ ok: true })
    // The first one's answer brings the page as it was then: the second is not in it yet.
    page.again({ at: '2026-12-24T17:05:03+08:00', tasks: readWith({ [TAGS]: { lane: 'todo', had: true } }) })
    expect([laneOf(TAGS), laneOf(FAIR)]).toEqual(['Pending', 'Pending'])
    await second.say({ ok: true })
    expect(laneOf(FAIR)).toBe('Pending')
    // …and still, however often a page without it comes; the first that has it is what stands.
    page.again({ at: '2026-12-24T17:05:04+08:00', tasks: readWith({ [TAGS]: { lane: 'todo', had: true } }) })
    expect(laneOf(FAIR)).toBe('Pending')
    page.again({ at: '2026-12-24T17:05:05+08:00', tasks: readWith({ [TAGS]: { lane: 'todo', had: true }, [FAIR]: { lane: 'way', had: true } }) })
    expect([laneOf(TAGS), laneOf(FAIR)]).toEqual(['Pending', 'Ongoing'])
  })

  it('one card taken two steps: a reading with the first alone does not take it back', async () => {
    const [accepted, started] = [later(), later()]
    actions.acceptMktStage.mockReturnValue(accepted.answered)
    actions.startMktStage.mockReturnValue(started.answered)
    const page = draw()
    await press(button('Accept', TAGS))
    await wait()
    await press(button('Start', TAGS))
    expect([laneOf(TAGS), actions.startMktStage.mock.lastCall]).toEqual(['Ongoing', ['TSK-2990-2612-008', meant(2)]])
    await accepted.say({ ok: true })
    await started.say({ ok: true })
    page.again({ at: '2026-12-24T17:05:03+08:00', tasks: readWith({ [TAGS]: { lane: 'todo', had: true } }) })
    expect(laneOf(TAGS)).toBe('Ongoing')
  })

  it('refused, the card goes back and says why', async () => {
    const { answered, say } = later()
    actions.startMktStage.mockReturnValue(answered)
    draw()
    await press(button('Start', 'Sofa care card'))
    expect(laneOf('Sofa care card')).toBe('Ongoing')
    await say({ ok: false, reason: 'Somebody passed it on.' })
    expect([laneOf('Sofa care card'), screen.getByRole('status').textContent]).toEqual(['Pending', 'Somebody passed it on.'])
    // What it shows is not so any more: the page is read again.
    expect(router.refresh).toHaveBeenCalledTimes(1)
    // No answer at all is a refusal too.
    await wait()
    actions.startMktStage.mockRejectedValue(new Error('offline'))
    await press(button('Start', 'Sofa care card'))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('It could not be saved. Please try again.'))
    expect(laneOf('Sofa care card')).toBe('Pending')
  })

  it('a double click is one step: its second press never meets another card', async () => {
    draw()
    await press(button('Accept', TAGS))
    await press(button('Accept', 'Penang fair booth'))
    expect(actions.acceptMktStage).toHaveBeenCalledTimes(1)
    await wait()
    await press(button('Accept', 'Penang fair booth'))
    expect(actions.acceptMktStage).toHaveBeenLastCalledWith('TSK-HC-2612-020', meant(1))
  })

  it('hands on as its page does: to the next person, to one picked, or a sub-task to whoever gave it', async () => {
    const pick = RACHEL.map((t): SpaceTask => (t.row.name === BANNER ? { ...t, go: { says: 'Pass to…', pick: [id('Aina'), id('Hafiz')] } } : t))
    const { unmount } = draw()
    await press(button('Pass to Aina', BANNER))
    // Loo, 31 Dec 2026: no stage of hers comes after it, so it is no more in her space; who has it now is said.
    expect([actions.submitMktStage.mock.lastCall, laneOf(BANNER), screen.getByRole('status').textContent]).toEqual([['TSK-2990-2612-009', null, meant(2)], null, `${BANNER} → Aina`])
    unmount()
    await wait()
    const second = draw({ tasks: pick })
    await press(button('Pass to…', BANNER))
    expect(actions.submitMktStage).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('option').map(o => o.textContent?.slice(1, 5))).toEqual(['Aina', 'Hafi'])
    await press(screen.getByRole('option', { name: /Hafiz/ }))
    expect(actions.submitMktStage).toHaveBeenLastCalledWith('TSK-2990-2612-009', id('Hafiz'), meant(2))
    second.unmount()
    await wait()
    draw({ who: id('Ali'), viewer: { id: id('Ali'), edit: true, manage: false }, picks: false, tasks: tasksOf('Ali') })
    await press(button('Pass to Rachel', 'Pick 5 photos from the last fair'))
    expect([actions.deliverMktSubtask.mock.lastCall, laneOf('Pick 5 photos from the last fair')]).toEqual([['TSK-HC-2612-021', 'TSK-HC-2612-021-S2'], 'Waiting'])
  })

  // As on its page: a workflow's Celebration is not lost for being finished from the card.
  it('Finish: into Done, and what its workflow plays then; a task made on the spot ends quietly', async () => {
    const last = RACHEL.map((t): SpaceTask => (t.row.name === BANNER ? { ...t, at: 3, stages: t.stages.map((s, i) => (i === 3 ? { ...s, who: R } : s)), go: { says: 'Finish', pick: null } } : t))
    const page = (finish: unknown) => ({ project: { title: BANNER, status: 'done', finish, wf: { category: 'Banner' } }, stages: [{ owner: 'a' }, { owner: 'b' }], team: [{ id: 'a', first: 'SITI', full: '' }, { id: 'b', first: 'Rachel', full: '' }] })
    actions.submitMktStage.mockResolvedValue({ ok: true, page: page(null) })
    const { unmount } = draw({ tasks: last })
    await press(button('Finish', BANNER))
    expect([laneOf(BANNER), screen.queryByTestId('tf-celebration')]).toEqual(['Done', null])
    unmount()
    await wait()
    actions.submitMktStage.mockResolvedValue({ ok: true, page: page({ celebration: 'confetti', gifPath: null }) })
    draw({ tasks: last })
    await press(button('Finish', BANNER))
    expect(screen.getByTestId('tf-celebration')).toHaveTextContent(`${BANNER} is done. Siti, Rachel each get +60 XP.`)
    await press(screen.getByRole('button', { name: 'Close the celebration' }))
    expect(screen.queryByTestId('tf-celebration')).toBeNull()
  })

  it('a sub-task given to one is accepted and begun by itself', async () => {
    const tasks = tasksOf('Ali').map((t): SpaceTask => (t.row.part && t.row.name.startsWith('Pick 5') ? { ...t, lane: 'new' } : t))
    draw({ who: id('Ali'), viewer: { id: id('Ali'), edit: true, manage: false }, picks: false, tasks })
    await press(button('Accept', 'Pick 5 photos from the last fair'))
    expect(actions.takeMktSubtask).toHaveBeenLastCalledWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2', false)
    await wait()
    await press(button('Start', 'Pick 5 photos from the last fair'))
    expect(actions.takeMktSubtask).toHaveBeenLastCalledWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2', true)
  })
})

describe('dragged', () => {
  const at = (el: HTMLElement, box: [number, number, number, number]) => {
    el.getBoundingClientRect = () => ({ x: box[0], y: box[1], left: box[0], top: box[1], width: box[2], height: box[3], right: box[0] + box[2], bottom: box[1] + box[3], toJSON: () => ({}) })
  }
  /** The lanes side by side, 200 wide. */
  const lay = () => document.querySelectorAll<HTMLElement>('[data-lane]').forEach((l, i) => at(l, [i * 220, 0, 200, 800]))
  const spot = (lane: string) => { const b = (document.querySelector(`[data-lane="${lane}"]`) as HTMLElement).getBoundingClientRect(); return { clientX: b.left + 100, clientY: 300 } }
  const move = async (to: { clientX: number; clientY: number }) => {
    await act(async () => { fireEvent.pointerMove(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse', ...to }) })
    await act(async () => { await new Promise(r => requestAnimationFrame(() => r(null))) })
  }
  const take = async (name: string) => {
    lay()
    const from = card(name).closest<HTMLElement>('[data-lane]')?.dataset.lane as string
    await act(async () => { fireEvent.pointerDown(card(name), { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, ...spot(from) }) })
    await move({ clientX: spot(from).clientX + 9, clientY: 300 })
  }
  const drops = () => [...document.querySelectorAll<HTMLElement>('[data-drop]')].map(l => `${l.dataset.lane} ${l.dataset.drop}`)

  it('to a lane it may go to: the step of its button; from Assigned straight to Ongoing', async () => {
    draw()
    await take('Penang fair booth')
    expect(drops()).toEqual(['todo may', 'way may'])
    await move(spot('way'))
    expect(drops()).toEqual(['todo may', 'way on'])
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse' }) })
    expect(actions.startMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-020', meant(1))
    expect(laneOf('Penang fair booth')).toBe('Ongoing')
    // The press that let it go opens nothing.
    await press(card('Penang fair booth'))
    expect(router.push).not.toHaveBeenCalled()
  })

  it('anywhere else, or with Esc: back where it was, nothing done', async () => {
    draw()
    await take('Sofa care card')
    await move(spot('done'))
    expect(drops()).toEqual(['way may'])
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse' }) })
    expect(document.querySelector('[data-held]')).toBeNull()
    await take('Sofa care card')
    await move(spot('way'))
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(document.querySelector('[data-held], [data-drop]')).toBeNull()
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse' }) })
    await press(card('Sofa care card'))
    expect([laneOf('Sofa care card'), actions.startMktStage.mock.calls.length, router.push.mock.calls.length]).toEqual(['Pending', 0, 0])
  })

  it('under In charge it is looked at, not moved', async () => {
    draw({ tasks: RACHEL.map((t): SpaceTask => (t.row.name === 'Penang fair booth' ? { ...t, charge: [R] } : t)) })
    lay()
    const it_ = document.querySelector<HTMLElement>('[data-lane="charge"] [data-row]') as HTMLElement
    await act(async () => { fireEvent.pointerDown(it_, { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, ...spot('charge') }) })
    await move({ clientX: spot('charge').clientX + 30, clientY: 300 })
    expect(document.querySelector('[data-held], [data-drop]')).toBeNull()
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse' }) })
    // Lifted in its own lane, the one under In charge stays as it is.
    await take('Penang fair booth')
    expect([...document.querySelectorAll('[data-held]')].map(x => x.closest<HTMLElement>('[data-lane]')?.dataset.lane)).toEqual(['new'])
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
  })

  it('with something still to be filled in, or somebody else’s: it stays', async () => {
    draw()
    await take(BACKDROP)
    expect(document.querySelector('[data-held], [data-drop]')).toBeNull()
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse' }) })
    await press(card(BACKDROP))
    expect(router.push).not.toHaveBeenCalled()
    await take('CNY window display')
    expect(document.querySelector('[data-held], [data-drop]')).toBeNull()
  })

  // 27 Dec 2026 — a product's card did not open under a hand that moves a little; a card here neither, from six pixels on.
  it('let go before it left its own place, it was a press: it opens — with something still to be filled in too', async () => {
    draw()
    for (const [name, page] of [[TAGS, 'TSK-2990-2612-008'], [BACKDROP, 'TSK-HC-2612-021']]) {
      router.push.mockClear()
      lay()
      const lane = card(name).closest<HTMLElement>('[data-lane]')?.dataset.lane as string
      const { clientX, clientY } = spot(lane)
      at(card(name), [clientX - 90, clientY - 40, 180, 80])
      await act(async () => { fireEvent.pointerDown(card(name), { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX, clientY }) })
      await move({ clientX: clientX + 20, clientY: clientY + 9 })
      expect(document.querySelector('[data-held]')).toBe(name === TAGS ? card(TAGS) : null)
      await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, isPrimary: true, pointerType: 'mouse', clientX: clientX + 20, clientY: clientY + 9 }) })
      // The browser's own goes to the lane under a card that was in the hand, and to one that was not.
      await press(name === TAGS ? card(name).closest('[data-lane]') as HTMLElement : card(name))
      expect(router.push.mock.calls).toEqual([[`/marketing/projects/${page}`]])
      // A click right after a card was let go is nobody's, for 350 ms (useCarry's `quiet`).
      await act(async () => { await new Promise(r => setTimeout(r, 400)) })
    }
    expect(Object.values(actions).every(f => !f.mock.calls.length)).toBe(true)
  })

  it('a finger that holds a card and lets it go where it was has its list', async () => {
    vi.useFakeTimers()
    try {
      draw()
      lay()
      const finger = { pointerId: 2, isPrimary: true, pointerType: 'touch', button: 0, clientX: 40, clientY: 60 }
      fireEvent.pointerDown(card(TAGS), finger)
      act(() => { vi.advanceTimersByTime(320) })
      expect(document.querySelector('[data-held]')).toBe(card(TAGS))
      act(() => { fireEvent.pointerUp(card(TAGS), finger) })
      expect(list()).toEqual(['Comment', 'Accept', 'Start', 'Pass to', 'In charge', 'Link minutes', 'Link campaign', 'Delete'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the right click', () => {
  it('offers what may be done with it now', () => {
    draw()
    fireEvent.contextMenu(card(TAGS))
    expect(list()).toEqual(['Comment', 'Accept', 'Start', 'Pass to', 'In charge', 'Link minutes', 'Link campaign', 'Delete'])
    fireEvent.contextMenu(card('Before / after reno video'))
    expect(list()).toEqual(['Comment', 'Nudge', 'Pass to', 'In charge', 'Link minutes', 'Link campaign', 'Delete'])
    // A sub-task is its task's.
    fireEvent.contextMenu(card('Pick 5 photos from the last fair'))
    expect(list()).toEqual(['Comment', 'Nudge', 'Pass to', 'Take back'])
    fireEvent.contextMenu(card('Google review QR standee'))
    expect(list()).toEqual(['Comment', 'Link minutes', 'Link campaign', 'Delete'])
  })

  // As on the Work List (note 10): drawn at once, said with its Undo, taken back where it is refused.
  it('links it to a campaign of its own company, or to a new one', async () => {
    draw()
    const open = async () => {
      fireEvent.contextMenu(card(BANNER))
      await press(screen.getByRole('menuitem', { name: 'Link campaign' }))
      return screen.getByRole('menu', { name: 'Link a campaign' })
    }
    const camp = CAMPS.find(c => c.co.code === '2990' && !c.tasks.includes('TSK-2990-2612-009')) as (typeof CAMPS)[number]
    // 2026-12-27 — the user's own test, point 14: no other company's.
    expect(within(await open()).getAllByRole('menuitemcheckbox').map(x => x.querySelector('span')?.textContent).sort()).toEqual(CAMPS.filter(c => c.co.code === '2990').map(c => c.name).sort())
    await press(within(screen.getByRole('menu', { name: 'Link a campaign' })).getByRole('menuitemcheckbox', { name: new RegExp(camp.name) }))
    expect(campActions.linkMktCampaign).toHaveBeenCalledExactlyOnceWith(camp.id, 'task', 'TSK-2990-2612-009', true)
    expect(screen.getByRole('status')).toHaveTextContent(`Linked to ${camp.name}`)
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(campActions.linkMktCampaign).toHaveBeenLastCalledWith(camp.id, 'task', 'TSK-2990-2612-009', false)
    campActions.linkMktCampaign.mockResolvedValue({ ok: false, reason: 'That campaign is not there any more.' })
    await press(within(await open()).getByRole('menuitemcheckbox', { name: new RegExp(camp.name) }))
    expect(screen.getByRole('status')).toHaveTextContent('That campaign is not there any more.')
    await press(within(await open()).getByRole('menuitem', { name: 'New Campaign' }))
    expect(made.openNewCampaign.mock.calls[0][0]).toMatchObject({ sub: '2990', task: 'TSK-2990-2612-009' })
  })

  // Note 09: linked to one, to some or to none.
  it('links it to minutes, or to new ones; a project’s own stay with it', async () => {
    draw()
    const open = async () => {
      fireEvent.contextMenu(card(BANNER))
      await press(screen.getByRole('menuitem', { name: 'Link minutes' }))
      return screen.getByRole('menu', { name: 'Link minutes' })
    }
    const min = MINS.find(m => !m.of && !m.tasks.includes('TSK-2990-2612-009')) as (typeof MINS)[number]
    const it_ = async () => within(await open()).getByRole('menuitemcheckbox', { name: new RegExp(min.title) })
    await press(await it_())
    expect(minActions.linkMktMinutes).toHaveBeenCalledExactlyOnceWith(min.id, 'TSK-2990-2612-009', true)
    expect(screen.getByRole('status')).toHaveTextContent(`Linked to ${min.title}`)
    // Drawn as it is now: ticked, and on top.
    expect(await it_()).toHaveAttribute('aria-checked', 'true')
    await press(await it_())
    expect(minActions.linkMktMinutes).toHaveBeenLastCalledWith(min.id, 'TSK-2990-2612-009', false)
    minActions.linkMktMinutes.mockResolvedValue({ ok: false, reason: 'Those minutes are not there any more.' })
    await press(await it_())
    expect(screen.getByRole('status')).toHaveTextContent('Those minutes are not there any more.')
    expect(await it_()).toHaveAttribute('aria-checked', 'false')
    await press(within(await open()).getByRole('menuitem', { name: 'New Minutes' }))
    expect(madeMin.openNewMinutes).toHaveBeenCalledExactlyOnceWith({ task: { id: 'TSK-2990-2612-009', name: BANNER } })
  })

  it('passes it on: new to whoever has it now', async () => {
    draw()
    fireEvent.contextMenu(card(BANNER))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    await press(screen.getByRole('option', { name: /Hafiz/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('TSK-2990-2612-009', 2, id('Hafiz'))
    // Nothing of hers is left on it but that she opened it: it is hers to look up on the Work List, not here.
    expect([laneOf(BANNER), screen.getByRole('status').textContent]).toEqual([null, `${BANNER} → Hafiz`])
  })

  it('deletes it, asked once more, with all that goes with it; Undo gives it back', async () => {
    draw()
    fireEvent.contextMenu(card(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(list()).toEqual(['Keep', `Delete ${BACKDROP}and 2 more`])
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    expect(actions.deleteMktProject).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021')
    expect([card(BACKDROP), card('Measure the 6 m booth wall')]).toEqual([undefined, undefined])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.restoreMktProject).toHaveBeenCalledExactlyOnceWith('b1')
    expect(card(BACKDROP)).toBeTruthy()
  })

  it('takes a sub-task back for good; refused, it stands again', async () => {
    actions.removeMktSubtask.mockResolvedValue({ ok: false, reason: 'It was approved meanwhile.' })
    draw()
    fireEvent.contextMenu(card('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Take back' }))
    await press(screen.getByRole('menuitem', { name: /^Take back Pick 5/ }))
    expect(actions.removeMktSubtask).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2')
    expect([screen.getByRole('status').textContent, laneOf('Pick 5 photos from the last fair')]).toEqual(['It was approved meanwhile.', 'Coming soon'])
  })
})

// 2026-12-27 — note 07: a comment on a card is about the whole of its task; a small bubble says how many are open there.
describe('comments', () => {
  const reads = (me?: string) => db.rpc.mockImplementation(async (fn: string, a?: { p_key: string }) => ({ data: fn === 'mkt_talk_counts' ? sampleTalkCounts(me) : sampleTalk(a?.p_key ?? '', me), error: null }))
  const settled = () => act(async () => { await Promise.resolve() })

  it('how many are open on each card, blue while one is unread; pressed, its page with that one', async () => {
    reads()
    draw()
    await settled()
    const bubble = within(card(BANNER)).getByRole('img', { name: '1 comment' })
    expect(bubble.className).toMatch(/nNew/)
    expect(within(card(BACKDROP)).queryByRole('img', { name: /comment/ })).toBeNull()
    await press(bubble)
    expect(router.push).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^\/marketing\/projects\/TSK-2990-2612-009#talk-/))
  })

  it('it is about the card: named in the window, the card marked meanwhile, sent under its ID; the press that closes it opens nothing', async () => {
    reads()
    draw()
    fireEvent.pointerDown(card(BACKDROP), { button: 2 })
    fireEvent.contextMenu(card(BACKDROP), { button: 2 })
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect([within(box).getByText(BACKDROP).tagName, card(BACKDROP).dataset.on]).toEqual(['B', 'true'])
    // The window comes back: no card moves under what is being written.
    await back()
    expect(router.refresh).not.toHaveBeenCalled()
    talk.writeMktTalk.mockImplementation(async (w: { thread: string; say: string; body: string }) => {
      const was = sampleTalk('TSK-HC-2612-021')
      const mine = { id: w.thread, part: 'top', name: '', says: [{ id: w.say, by: was.me, who: 'Rachel', mine: true, body: w.body, names: [], at: SAMPLE_NOW.toISOString() }] }
      return { ok: true, talk: talkFromRow({ ...was, threads: [mine, ...(was.threads as object[])] }) }
    })
    const write = within(box).getByRole('textbox')
    fireEvent.change(write, { target: { value: 'Is the wall 6 m?' } })
    await act(async () => { fireEvent.keyDown(write, { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: 'TSK-HC-2612-021', body: 'Is the wall 6 m?', at: { part: 'top', name: '', x: null, y: null, quote: null } }))
    fireEvent.pointerDown(card(TAGS))
    await press(card(TAGS))
    expect([screen.queryByRole('dialog'), router.push.mock.calls.length, router.refresh.mock.calls.length]).toEqual([null, 0, 1])
    await press(card(TAGS))
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-2990-2612-008')
  })
})

describe('nudge', () => {
  it('is on whatever comes to her next; further off only on what is late or not accepted — once an hour, the card keeps its place', async () => {
    draw()
    const order = () => [...document.querySelectorAll('[data-lane="soon"] [data-row]')].map(r => (r as HTMLElement).dataset.row)
    const before = order()
    // Loo, 31 Dec 2026: "主要目的是让他知道可以去 follow up 跟谁，谁还没有做完，然后要 pass 到他手上".
    expect([laneOf('CNY window display'), button('Nudge Hafiz', 'CNY window display')]).toEqual(['Coming soon', expect.anything()])
    expect(within(card('Bed frame product photos')).queryByRole('button')).toBeNull()
    await press(button('Nudge Siti', 'Image post 3/4'))
    expect(actions.nudgeMkt).toHaveBeenCalledExactlyOnceWith('MKT-CAR-2612-003-D03')
    expect(screen.getByRole('status')).toHaveTextContent('Nudged Siti')
    expect(button('Nudged Siti', 'Image post 3/4')).toBeDisabled()
    expect(order()).toEqual(before)
    // Whom the database told: the job had gone on since this was read.
    await wait()
    actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'MEI', already: false })
    await press(button('Nudge Hafiz', 'Weekly occupancy post'))
    expect(screen.getByRole('status')).toHaveTextContent('Nudged Mei')
    // A sub-task by itself; said when somebody else had just done it.
    actions.nudgeMkt.mockResolvedValue({ ok: true, already: true })
    fireEvent.contextMenu(card('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Nudge' }))
    expect(actions.nudgeMkt).toHaveBeenLastCalledWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2')
    expect(screen.getByRole('status')).toHaveTextContent('Ali was nudged within the hour')
  })

  it('is for whoever waits, not only a manager', () => {
    draw({ who: id('Jason'), viewer: { id: id('Jason'), edit: true, manage: false }, picks: false, tasks: tasksOf('Jason', { manage: false }) })
    expect(laneOf('Weekly occupancy post')).toBe('Coming soon')
    expect(button('Nudge Hafiz', 'Weekly occupancy post')).toBeEnabled()
    fireEvent.contextMenu(card('Weekly occupancy post'))
    expect(list()).toEqual(['Comment', 'Nudge', 'Link minutes', 'Link campaign'])
  })
})

// 2026-12-31 — Loo: "PIC 不需要负责其中一个 subtask … 它更多的形式是 like person in charge"; "在 My Space 这一边，应该多一个 column 叫 In Charge".
describe('in charge', () => {
  const led = (...names: string[]) => RACHEL.map((t): SpaceTask => (names.includes(t.row.name) ? { ...t, charge: [R] } : t))
  const cards = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-row]')].filter(r => within(r).queryByText(name))
  const places = (name: string) => cards(name).map(r => r.closest<HTMLElement>('[data-lane]')?.getAttribute('aria-label'))

  it('stands there whoever has it, and in its own lane too where it is hers to do; there it is only looked at', async () => {
    draw({ tasks: led(TAGS, 'CNY window display') })
    expect([places(TAGS), places('CNY window display'), lanes().includes('In charge 2')]).toEqual([['Assigned', 'In charge'], ['Coming soon', 'In charge'], true])
    const [does, leads] = cards(TAGS)
    expect([within(does).queryByRole('button', { name: 'Accept' }), within(leads).queryByRole('button', { name: 'Accept' })]).toEqual([expect.anything(), null])
    // Taken on in its own lane, it is the same task in both.
    await press(within(does).getByRole('button', { name: 'Accept' }))
    expect([places(TAGS), actions.acceptMktStage.mock.calls.length]).toEqual([['Pending', 'In charge'], 1])
    // The list of a right click is the task's, wherever it stands.
    fireEvent.contextMenu(cards(TAGS)[1])
    expect(list()).toEqual(['Comment', 'Start', 'Pass to', 'In charge', 'Link minutes', 'Link campaign', 'Delete'])
  })

  it('ticked from a right click, one after the other; refused, it is said and the page read again', async () => {
    draw()
    fireEvent.contextMenu(card(TAGS))
    await press(screen.getByRole('menuitem', { name: 'In charge' }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Hafiz/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    const task = RACHEL.find(t => t.row.name === TAGS)!.row.task
    expect(taskActions.setMktInCharge.mock.calls).toEqual([[task, [id('Hafiz')]], [task, [id('Hafiz'), R]]])
    expect(router.refresh).not.toHaveBeenCalled()
    taskActions.setMktInCharge.mockResolvedValue({ ok: false, reason: 'This task is closed.' })
    await press(screen.getByRole('menuitemcheckbox', { name: /Hafiz/ }))
    expect(screen.getByRole('status')).toHaveTextContent('This task is closed.')
    // Read again once the list is shut: nothing moves under it.
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('handed on, it stays there: nothing is gone, so nothing is said; finished, it is under Done alone', async () => {
    const { again } = draw({ tasks: led(BANNER) })
    await press(button('Pass to Aina', BANNER))
    expect([places(BANNER), screen.queryByRole('status')?.textContent ?? '']).toEqual([['In charge'], ''])
    again({ at: '2026-12-24T17:09:00+08:00', tasks: led(BANNER).map(t => (t.row.name === BANNER ? { ...t, at: t.stages.length - 1, lane: 'done', done: '2026-12-24T17:08:00+08:00' } : t)) })
    expect(places(BANNER)).toEqual(['Done'])
  })
})

describe('read again', () => {
  it('when the window comes back — but nothing is taken from under a hand', async () => {
    const { answered, say } = later()
    actions.acceptMktStage.mockReturnValue(answered)
    draw()
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(1)
    // A step on its way, then a list that is open: it waits for them.
    await press(button('Accept', TAGS))
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(1)
    await say({ ok: true })
    expect(router.refresh).toHaveBeenCalledTimes(2)
    fireEvent.contextMenu(card(BACKDROP), { clientX: 10, clientY: 10 })
    expect(list().length).toBeGreaterThan(0)
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(2)
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
    expect([list().length, router.refresh.mock.calls.length]).toEqual([0, 3])
    // Hidden is not back.
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(3)
    vi.restoreAllMocks()
  })
})

describe('whose space', () => {
  const choose = (name: RegExp) => press(screen.getByRole('option', { name }))

  it('a manager picks anybody on the team, by the address', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Whose space: Rachel' }))
    await choose(/Aina/)
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/marketing?who=${id('Aina')}`)
  })

  it('…and back to their own, which has no name in it', async () => {
    draw({ who: id('Aina'), tasks: tasksOf('Aina', { manage: true, me: 'Rachel' }) })
    await press(screen.getByRole('button', { name: 'Whose space: Aina' }))
    await choose(/Rachel/)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing')
  })

  it('somebody else’s is read only, but for what a manager may do on the task page', () => {
    draw({ who: id('Ali'), tasks: tasksOf('Ali', { manage: true, me: 'Rachel' }) })
    expect(lanes()).toContain('Ongoing 3')
    expect(document.querySelectorAll('[data-lane="way"] button')).toHaveLength(0)
    fireEvent.contextMenu(card('Bed frame product photos'))
    expect(list()).toEqual(['Comment', 'Nudge', 'Pass to', 'In charge', 'Link minutes', 'Link campaign', 'Delete'])
  })

  it('staff have their own, and nobody to pick; seen as somebody, nothing is written', () => {
    const { unmount } = draw({ who: id('Ali'), viewer: { id: id('Ali'), edit: true, manage: false }, picks: false, tasks: tasksOf('Ali') })
    expect(screen.queryByRole('button', { name: /Whose space/ })).toBeNull()
    expect(screen.getByTitle('Ali')).toBeTruthy()
    unmount()
    draw({ viewer: { id: R, edit: false, manage: false }, can: { create: false, link: false }, tasks: tasksOf('Rachel', { manage: false, own: false }) })
    expect(document.querySelectorAll('[data-row] button')).toHaveLength(0)
    document.cookie = 'vp-viewing-as=Rachel; Path=/'
    fireEvent.contextMenu(card(TAGS))
    expect(list()).toEqual([])
    // Whoever may only look at Marketing's work may still say something about it.
    document.cookie = 'vp-viewing-as=; Max-Age=0; Path=/'
    fireEvent.contextMenu(card(TAGS))
    expect(list()).toEqual(['Comment'])
    fireEvent.keyDown(window, { key: 'Escape' })
    // What they may look at stays theirs to look at.
    expect(screen.getByRole('button', { name: 'Whose space: Rachel' })).toBeTruthy()
  })

  it('a manager who is on nobody’s team finds themselves first in the list', async () => {
    const me = { id: 'boss', name: 'Lim', hue: 10, login: true }
    draw({ who: id('Aina'), viewer: { id: 'boss', edit: true, manage: true }, self: me, tasks: tasksOf('Aina') })
    await press(screen.getByRole('button', { name: 'Whose space: Aina' }))
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Lim')
    await choose(/Lim/)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing?who=boss')
  })
})

// 2026-12-27 — Loo: "Manager 和 assistant manager 可以跳去同事的 workspace（My Space）看 … 在那里可以帮同事 Accept task，也可以帮他们按其他的 action"; "画面上
// 清楚写着现在是在帮谁按，避免按错人". What the database lets through: tests/member-sql/validate-marketing-help.mjs.
describe('a manager works for a colleague', () => {
  const A = id('Aina')
  const theirs = (over: Partial<SpaceProps> = {}, who = 'Aina') => ({ who: id(who), tasks: tasksOf(who, { manage: true, me: 'Rachel' }), approveFor: true, ...over })
  const band = () => document.querySelector('[data-mv-help]')?.textContent ?? null
  const address = () => window.location.pathname + window.location.search
  const acts = (lane: string) => [...document.querySelectorAll<HTMLElement>(`[data-lane="${lane}"] article`)].map(c => [...c.querySelectorAll('button')].map(b => b.textContent).filter(Boolean).at(-1) ?? c.querySelector('[class*="why"]')?.textContent)
  beforeEach(() => window.history.replaceState(null, '', `/marketing?who=${A}`))
  afterEach(() => window.history.replaceState(null, '', '/marketing'))

  it('she looks: no button, and why; then she says so — a band, the address, and each button says for whom', async () => {
    draw(theirs())
    const looked = [...document.querySelectorAll('article')].filter(c => ['new', 'todo', 'way', 'ok'].includes(c.closest<HTMLElement>('[data-lane]')?.dataset.lane ?? ''))
    expect(looked.length).toBeGreaterThan(0)
    expect(looked.map(c => c.querySelectorAll('button').length)).toEqual(looked.map(() => 0))
    expect(looked.every(c => /Aina/.test(c.querySelector('[class*="why"]')?.textContent ?? ''))).toBe(true)
    expect(band()).toBeNull()
    await press(screen.getAllByRole('button', { name: 'Work for Aina' })[0])
    expect([band(), address(), screen.queryAllByRole('button', { name: 'Work for Aina' })]).toEqual(['AYou are working for AinaStop', `/marketing?who=${A}&for=${A}`, []])
    expect(['new', 'todo', 'way', 'ok'].flatMap(acts).every(x => / for Aina$/.test(x ?? ''))).toBe(true)
    // Its cards open on her behalf too.
    expect([...document.querySelectorAll('[data-row] a, a[data-row]')].every(a => a.getAttribute('href')?.endsWith(`?for=${A}`))).toBe(true)
    await press(screen.getByRole('button', { name: 'Stop' }))
    expect([band(), address(), document.querySelector('[data-row] a')?.getAttribute('href')?.includes('for=')]).toEqual([null, `/marketing?who=${A}`, false])
  })

  it('her steps, from a card, a right click and a drag’s list, go through the one door — never as one’s own', async () => {
    window.history.replaceState(null, '', `/marketing?who=${id('Mei')}&for=${id('Mei')}`)
    const mine = tasksOf('Rachel', { me: 'Rachel' }).find(t => t.row.name === TAGS)!
    // Two of Rachel's as they would stand with Mei: one to accept, one ready to go on, and a sub-task.
    const with_ = (t: SpaceTask, over: Partial<SpaceTask> = {}) => ({ ...t, stages: t.stages.map((s, i) => (i === t.at ? { ...s, who: id('Mei') } : s)), ...over })
    const ready = with_(RACHEL.find(t => t.row.name === BANNER)!)
    const part = with_({ ...mine, row: { ...mine.row, key: 'x-1', code: 'X-S1', part: 'sub-1', name: 'Cut the card' }, over: 'Fair', at: 0, stages: [{ name: 'Delivery', who: id('Mei'), due: null, doneAt: null, yes: [] }, { name: 'Review', who: R, due: null, doneAt: null, yes: [], review: true }] })
    draw({ who: id('Mei'), tasks: [with_(mine), ready, part], approveFor: true })
    await press(button('Accept for Mei', TAGS))
    expect(actions.pressMktFor).toHaveBeenLastCalledWith(id('Mei'), { step: 'accept', project: 'TSK-2990-2612-008', at: meant(2) })
    expect(laneOf(TAGS)).toBe('Pending')
    await wait()
    await press(button('Pass to Aina for Mei', BANNER))
    expect(actions.pressMktFor).toHaveBeenLastCalledWith(id('Mei'), { step: 'submit', project: ready.row.task, at: { stage: ready.row.idx, ver: ready.ver, level: ready.level }, pick: null })
    fireEvent.contextMenu(card('Cut the card'))
    expect(list()).toEqual(expect.arrayContaining(['Accept for Mei', 'Start for Mei']))
    await press(screen.getByRole('menuitem', { name: 'Start for Mei' }))
    expect(actions.pressMktFor).toHaveBeenLastCalledWith(id('Mei'), { step: 'sub_start', project: mine.row.task, subtask: 'sub-1' })
    expect(laneOf('Cut the card')).toBe('Ongoing')
    expect([actions.acceptMktStage, actions.startMktStage, actions.submitMktStage, actions.takeMktSubtask].map(f => f.mock.calls.length)).toEqual([0, 0, 0, 0])
  })

  it('refused — it is somebody else’s by now: the card goes back, and it is said', async () => {
    window.history.replaceState(null, '', `/marketing?who=${R}&for=${R}`)
    actions.pressMktFor.mockResolvedValue({ ok: false, reason: 'It is Siti’s now. Look at it again.' })
    // The shared login, on nobody's record, for Rachel.
    draw({ viewer: { id: '', edit: true, manage: true }, approveFor: true })
    await press(button('Accept for Rachel', TAGS))
    expect([laneOf(TAGS), screen.getAllByRole('status').at(-1)?.textContent]).toEqual(['Assigned', 'It is Siti’s now. Look at it again.'])
  })

  it('a yes for somebody is there only where it may be given; what waits for others says for whom', () => {
    window.history.replaceState(null, '', `/marketing?who=${R}&for=${R}`)
    const { unmount } = draw({ viewer: { id: '', edit: true, manage: true }, approveFor: false })
    // A sub-task's review is no approver's.
    expect(acts('ok')).toEqual(['With Rachel to approve', 'With Rachel to approve', 'Review for Rachel'])
    expect([acts('soon').includes('With Hafiz'), acts('wait')]).toEqual([true, ['With Ali']])
    unmount()
    draw({ viewer: { id: '', edit: true, manage: true }, approveFor: true })
    expect(acts('ok')).toEqual(['Review for Rachel', 'Review for Rachel', 'Review for Rachel'])
  })

  it('another month stays in the same hands; another person is only looked at', async () => {
    window.history.replaceState(null, '', `/marketing?who=${A}&for=${A}`)
    draw(theirs({ read: { from: '2026-12-01', to: '2026-12-31' } }))
    await press(screen.getAllByRole('button', { name: /^January 2027/ })[0])
    expect(router.push).toHaveBeenLastCalledWith(`/marketing?who=${A}&month=2027-01&for=${A}`)
    await press(screen.getByRole('button', { name: 'Whose space: Aina' }))
    await press(screen.getByRole('option', { name: /Siti/ }))
    expect(router.push).toHaveBeenLastCalledWith(`/marketing?who=${id('Siti')}`)
  })

  it('nobody but a manager, and never in one’s own: the address opens nothing', () => {
    window.history.replaceState(null, '', `/marketing?who=${R}&for=${R}`)
    const { unmount } = draw()
    expect([band(), button('Accept', TAGS)]).toEqual([null, expect.anything()])
    unmount()
    window.history.replaceState(null, '', `/marketing?who=${A}&for=${A}`)
    for (const viewer of [{ id: R, edit: true, manage: false }, { id: R, edit: false, manage: false }]) {
      const page = draw(theirs({ viewer, as: null }))
      expect([band(), screen.queryAllByRole('button', { name: 'Work for Aina' }), document.querySelectorAll('[data-lane="new"] article button').length]).toEqual([null, [], 0])
      page.unmount()
    }
  })

  it('without a login: said so, and worked for like anybody else; seen as somebody, the page says as whom', async () => {
    const none = mates.map(m => (m.id === R ? { ...m, login: false } : m))
    window.history.replaceState(null, '', `/marketing?who=${R}`)
    const { unmount } = draw({ viewer: { id: '', edit: true, manage: true }, mates: none, approveFor: true })
    expect(acts('new')).toEqual(['Rachel has no login', 'Rachel has no login'])
    await press(screen.getAllByRole('button', { name: 'Work for Rachel' })[0])
    expect(acts('new')).toEqual(['Accept for Rachel', 'Accept for Rachel'])
    unmount()
    window.history.replaceState(null, '', '/marketing')
    draw({ viewer: { id: R, edit: false, manage: false }, as: 'Rachel' })
    expect([acts('new'), acts('wait').includes('Viewing as Rachel')]).toEqual([['Viewing as Rachel', 'Viewing as Rachel'], false])
  })
})

describe('by month and by week', () => {
  const next = () => screen.getAllByRole('button', { name: /^January 2027/ })[0]

  it('› says how many are accepted for later; a month shows what is due in it', async () => {
    draw()
    expect(next().getAttribute('aria-label')).toBe('January 2027, 3 to come')
    await press(next())
    expect(lanes()).toEqual(['Pending 3'])
    await press(screen.getAllByRole('button', { name: 'Today' })[0])
    expect(lanes()[0]).toBe('Assigned 2')
    await press(screen.getAllByRole('button', { name: 'November' })[0])
    expect(lanes()).toEqual(['Done 5'])
  })

  it('a month nobody has a task in says so; one that was not read is read', async () => {
    draw()
    for (const m of ['January 2027', 'February 2027', 'March 2027']) await press(screen.getAllByRole('button', { name: new RegExp(`^${m}`) })[0])
    expect([lanes(), !!screen.getByText('No tasks')]).toEqual([[], true])
    for (const m of ['April', 'May', 'June', 'July']) await press(screen.getAllByRole('button', { name: `${m} 2027` })[0])
    expect(router.push).not.toHaveBeenCalled()
    // Its last week goes on into September, which was not.
    await press(screen.getAllByRole('button', { name: 'August 2027' })[0])
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing?month=2027-08')
  })

  it('by week: to do, then done, one line a stage — kept for the next visit', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'By week' })[0])
    const weeks = screen.getAllByRole('region').map(w => [w.getAttribute('aria-label'), ...[...w.querySelectorAll('h3')].map(h => h.textContent)].join(' '))
    expect(weeks).toEqual(['Week 1, 7–13 Dec To do0 Done3', 'Week 2, 14–20 Dec To do0 Done2', 'Week 3, 21–27 Dec To do4 Done2', 'Week 4, 28 Dec – 3 Jan To do3 Done0'])
    expect(within(screen.getByRole('region', { name: /^Week 1/ })).getByRole('img', { name: 'All done' })).toBeTruthy()
    expect(document.cookie).toContain('vp-mkt-space=week')
    const line = screen.getByRole('link', { name: new RegExp(BANNER) })
    expect([line.getAttribute('href'), within(line).getByText('1 day late').getAttribute('data-tone')]).toEqual(['/marketing/projects/TSK-2990-2612-009', 'late'])
    await press(screen.getAllByRole('button', { name: 'By status' })[0])
    expect(document.cookie).not.toContain('vp-mkt-space=week')
    expect(lanes()).toHaveLength(7)
  })

  it('folds what waits and what is over; the month and the folds stand on coming back from a task', async () => {
    const { unmount } = draw()
    const fold = () => screen.getByRole('button', { name: 'Waiting' })
    // What comes to one next stands open: it is there to be followed up.
    expect(screen.queryByRole('button', { name: 'Coming soon' })).toBeNull()
    expect(fold().getAttribute('aria-expanded')).toBe('false')
    await press(fold())
    expect(fold().getAttribute('aria-expanded')).toBe('true')
    await press(card(TAGS).querySelector('div') as HTMLElement)
    unmount()
    draw()
    expect(fold().getAttribute('aria-expanded')).toBe('true')
    // Read once: a visit after that opens as ever.
    cleanup()
    draw()
    expect(fold().getAttribute('aria-expanded')).toBe('false')
  })
})

it('a task that lands out of sight says where it went, and leads there', async () => {
  const far = RACHEL.map((t): SpaceTask => (t.row.name === TAGS ? { ...t, stages: t.stages.map((s, i) => (i === t.at ? { ...s, due: '2027-01-12' } : s)) } : t))
  draw({ tasks: far })
  await press(button('Accept', TAGS))
  // Accepted for January: it waits there.
  expect(laneOf(TAGS)).toBeNull()
  const pill = screen.getByRole('button', { name: 'January 2027' })
  await press(pill)
  expect([laneOf(TAGS), lanes()]).toEqual(['Pending', ['Pending 4']])
})
