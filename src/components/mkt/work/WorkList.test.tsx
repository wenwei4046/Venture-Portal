import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { campaignsFromRow } from '@/lib/marketing/campaigns'
import { minutesListFromRow, minutesPicks } from '@/lib/marketing/minutes-list'
import { talkFromRow } from '@/lib/marketing/talk'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleBoard, sampleMinutes, sampleStaff } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { sampleTalk, sampleTalkCounts } from '@/test/mkt-sample-talk'

// 2026-12-26 — the Work List of Marketing View v2 (note 05), drawn with the handoff's sample: one list searched, sorted and
// looked through by its tabs; a press opens a row, a right click passes it on or deletes it, pointing at it shows its audit
// trail. What a row says is lib/marketing/work-list.test.ts.

const actions = vi.hoisted(() => ({ changeMktSubtask: vi.fn(), deleteMktProject: vi.fn(), removeMktSubtask: vi.fn(), restoreMktProject: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const taskActions = vi.hoisted(() => ({ reassignMktStage: vi.fn(), setMktInCharge: vi.fn() }))
vi.mock('@/lib/marketing/task-actions', () => taskActions)
const campActions = vi.hoisted(() => ({ linkMktCampaign: vi.fn(), deleteMktCampaign: vi.fn(), restoreMktCampaign: vi.fn(), saveMktCampaign: vi.fn(), createMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => campActions)
const minActions = vi.hoisted(() => ({ linkMktMinutes: vi.fn(), removeMktMinutes: vi.fn(), restoreMktMinutes: vi.fn() }))
vi.mock('@/lib/marketing/minutes-actions', () => minActions)
const made = vi.hoisted(() => ({ openNewCampaign: vi.fn() }))
vi.mock('../campaign/open-new', () => made)
const madeMin = vi.hoisted(() => ({ openNewMinutes: vi.fn() }))
vi.mock('../minutes/open-new', () => madeMin)
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc }) }))

import { DropHost } from '../frame/Drop'
import { forgetTalks } from '../talk/store'
import { markFresh } from './fresh'
import { madeRows } from './made'
import WorkList from './WorkList'

const board = boardFromRow(sampleBoard())
const ROWS = workRows(board, minutesListFromRow(sampleMinutes()).rows, { me: sampleStaff('Rachel'), manage: true, own: true }, SAMPLE_NOW)
const seenAs = (view: 'list' | 'card') => { document.cookie = `vp-mkt-work=${view}; Path=/${view === 'list' ? '; Max-Age=0' : ''}` }
const draw = (view: 'list' | 'card' = 'list') => {
  seenAs(view)
  return render(<DropHost><WorkList rows={ROWS} mates={mktMates(board)} view={view} /></DropHost>)
}
const CAMPS = campaignsFromRow(sampleCampaigns()).rows
const WITH = workRows(board, minutesListFromRow(sampleMinutes()).rows, { me: sampleStaff('Rachel'), manage: true, own: true }, SAMPLE_NOW, CAMPS)
const drawAll = (can = { create: true, link: true }) =>
  render(<DropHost><WorkList rows={WITH} camps={CAMPS} minutes={minutesPicks(minutesListFromRow(sampleMinutes()).rows)} mates={mktMates(board)} today={board.today} can={can} view="list" /></DropHost>)
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')]
const row = (name: string) => rows().find(r => within(r).queryByText(name)) as HTMLElement
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const BACKDROP = 'Mid Valley fair booth backdrop'
const WALL = 'Measure the 6 m booth wall'

beforeEach(() => {
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(campActions), ...Object.values(minActions), ...Object.values(made), ...Object.values(madeMin), ...Object.values(router)]) f.mockReset()
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(campActions), ...Object.values(minActions)]) f.mockResolvedValue({ ok: true, page: null, batch: 'b1' })
  talk.writeMktTalk.mockReset().mockResolvedValue({ ok: true, talk: null })
  db.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  forgetTalks()
  sessionStorage.clear()
  seenAs('list')
})
afterEach(cleanup)

describe('one list of everything', () => {
  // The review, 2026-12-27: the page the router kept for five minutes came back as it was drawn, not as it was last seen.
  it('comes back as it was last seen, whatever the page kept from before says', () => {
    seenAs('card')
    render(<DropHost><WorkList rows={ROWS} mates={mktMates(board)} view="list" /></DropHost>)
    expect(screen.getByRole('button', { name: 'Card' })).toHaveAttribute('aria-pressed', 'true')
  })

  // Loo, 28 Dec 2026 (B14): three of the group's marks are drawings, and nobody could tell whose a task was.
  it('says whose each is, in a row and on a card: by a mark that is its name, or a mark and the name', () => {
    const whose = (name: string) => { const r = row(name); return (r.querySelector('td') ?? r).textContent }
    const { unmount } = draw()
    expect(whose(BACKDROP)).toBe('Houzs Century')
    unmount()
    draw('card')
    expect(whose(BACKDROP)).toMatch(/^Houzs Century/)
  })

  it('a head sorts it, once more the other way; the search and the tabs narrow it', async () => {
    draw()
    const dates = screen.getByRole('columnheader', { name: 'Date' })
    expect(dates.getAttribute('aria-sort')).toBe('ascending')
    const names = () => rows().map(r => r.querySelector('a')?.textContent ?? '')
    await press(screen.getByRole('button', { name: 'Name' }))
    const up = names()
    expect([...up].sort((a, b) => a.localeCompare(b))).toEqual(up)
    await press(screen.getByRole('button', { name: 'Name' }))
    expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')).toBe('descending')
    expect(names()).toEqual([...up].reverse())
    await press(screen.getAllByRole('button', { name: 'Minutes' })[0])
    expect(rows().length).toBe(ROWS.filter(r => r.kind === 'min').length)
    await press(screen.getAllByRole('button', { name: 'All' })[0])
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'booth wall' } })
    expect(names()).toEqual([WALL])
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'nothing like it' } })
    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('a press anywhere on a row opens it, and coming back the list stands as it was left', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { unmount } = draw()
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'booth' } })
    await press(row(BACKDROP).children[4] as HTMLElement)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-021')
    await press(row(BACKDROP).children[4] as HTMLElement, { ctrlKey: true })
    expect(open).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-021', '_blank')
    unmount()
    draw()
    expect((screen.getAllByRole('searchbox')[0] as HTMLInputElement).value).toBe('booth')
    open.mockRestore()
  })

  // 2026-12-27, found by the review: every card is a link, which went on before the list heard the press.
  it('the press that closes a list opens nothing, a card neither; the next one does', async () => {
    draw('card')
    const card = () => row(BACKDROP)
    const link = vi.fn()
    card().addEventListener('click', link)
    fireEvent.contextMenu(card())
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.pointerDown(card())
    expect(screen.queryByRole('menu')).toBeNull()
    const closing = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    await act(async () => { card().dispatchEvent(closing) })
    expect([closing.defaultPrevented, link.mock.calls.length, sessionStorage.length]).toEqual([true, 0, 0])
    // Opened with the keys straight after, it opens.
    fireEvent.contextMenu(card())
    fireEvent.pointerDown(card())
    fireEvent.keyDown(card(), { key: 'Enter' })
    await act(async () => { card().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
    expect([link.mock.calls.length, sessionStorage.length]).toEqual([1, 1])
  })

  // 2026-12-27 — New Task (note 08): the new one stands on top with its ID, until one looks elsewhere.
  it('a task just made stands on top, a recurring one’s first run before it — until the list is searched or sorted', async () => {
    const whole = ROWS.filter(r => r.kind !== 'min' && !r.part)
    const [last, first] = [whole.at(-1)!, whole.at(-2)!].map(r => r.task)
    const top = () => rows().slice(0, 2).map(r => r.dataset.fresh)
    const codes = () => rows().map(r => r.children[1].textContent)
    madeRows([last, first], false)
    draw()
    expect([top(), codes().slice(0, 2), rows().filter(r => r.dataset.fresh).length]).toEqual([['true', 'true'], [whole.at(-1)!.code, whole.at(-2)!.code], 2])
    await press(screen.getByRole('button', { name: 'Name' }))
    expect(rows().some(r => r.dataset.fresh)).toBe(false)
    // Made over this very list: it hears of it, wherever it stood.
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'nothing like it' } })
    await act(async () => { madeRows([last], true) })
    expect([top()[0], (screen.getAllByRole('searchbox')[0] as HTMLInputElement).value]).toEqual(['true', ''])
    // The next visit is an ordinary one.
    cleanup()
    draw()
    expect(rows().some(r => r.dataset.fresh)).toBe(false)
  })

  it('cards instead of a list, kept for the next visit', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Card' }))
    expect(screen.queryByRole('table')).toBeNull()
    expect(rows().length).toBe(ROWS.length)
    expect(document.cookie).toContain('vp-mkt-work=card')
    await press(screen.getByRole('button', { name: 'List' }))
    expect(document.cookie).not.toContain('vp-mkt-work=card')
  })
})

// Loo, 27 Dec 2026: whoever has it is late by a day of their own; the plan's stands beside it.
describe('late is one’s own', () => {
  const of = board.projects.find(p => p.trackId === 'TSK-HC-2612-021') as (typeof board.projects)[number]
  const came = (dueOn: string, dayOn: string) => workRows({ ...board, stages: board.stages.map(s => (s.project === of.id && s.idx === of.cur ? { ...s, dueOn, dayOn } : s)) }, [], { me: sampleStaff('Rachel'), manage: true, own: true }, SAMPLE_NOW)
  const cells = (dueOn: string, dayOn: string) => {
    const { unmount } = render(<DropHost><WorkList rows={came(dueOn, dayOn)} mates={mktMates(board)} view="list" /></DropHost>)
    const [, , , , , state, due] = row(BACKDROP).children
    const plan = due.querySelector('small')
    const seen = [state.textContent, due.firstElementChild?.textContent, plan?.textContent, plan?.title, plan ? 'over' in plan.dataset : null]
    unmount()
    return seen
  }
  it('came late: Ongoing, by its own day, the plan’s beside it — amber once it is over', () => {
    expect(cells('2026-12-22', '2026-12-29')).toEqual(['Ongoing', '29 Dec', 'Plan 22 Dec', '2 days behind the plan', true])
    expect(cells('2026-12-24', '2026-12-29')).toEqual(['Ongoing', '29 Dec', 'Plan 24 Dec', 'Still in time for the plan', false])
  })
  it('past its own day: late, by that day; as it was planned: one day, as ever', () => {
    expect(cells('2026-12-21', '2026-12-23')).toEqual(['1 day late', '23 Dec', 'Plan 21 Dec', '3 days behind the plan', true])
    expect(cells('2026-12-29', '2026-12-29')).toEqual(['Ongoing', '29 Dec', undefined, undefined, null])
  })
})

// 2026-12-31 — Loo: "PIC 不需要负责其中一个 subtask … 它更多的形式是 like person in charge"; "设置后，在 Worklist 里面可以看到".
describe('in charge', () => {
  const [AINA, HAFIZ] = [sampleStaff('Aina'), sampleStaff('Hafiz')] as string[]
  const led = (...who: string[]) => workRows({ ...board, projects: board.projects.map(p => (p.trackId === 'TSK-HC-2612-021' ? { ...p, inCharge: who } : p)) }, [], { me: sampleStaff('Rachel'), manage: true, own: true }, SAMPLE_NOW)
  const show = (view: 'list' | 'card', ...who: string[]) => render(<DropHost><WorkList rows={led(...who)} mates={mktMates(board)} view={view} /></DropHost>)
  const charge = (r: HTMLElement) => r.children[4].textContent
  const TASK = led().find(r => r.name === BACKDROP)!.task

  it('stands in a column of its own, on the sub-tasks too; sorted by it, what nobody is in charge of stays last', async () => {
    show('list', AINA, HAFIZ)
    expect([charge(row(BACKDROP)), charge(row(WALL)), screen.getByRole('columnheader', { name: 'In charge' }).textContent]).toEqual(['Aina, Hafiz', 'Aina, Hafiz', 'In charge'])
    for (const way of ['ascending', 'descending']) {
      await press(screen.getByRole('button', { name: 'In charge' }))
      expect([screen.getByRole('columnheader', { name: 'In charge' }).getAttribute('aria-sort'), charge(rows()[0]), charge(rows().at(-1)!)]).toEqual([way, 'Aina, Hafiz', ''])
    }
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'aina, hafiz' } })
    expect(rows().every(r => charge(r) === 'Aina, Hafiz')).toBe(true)
  })

  it('on a card, only where somebody is', () => {
    seenAs('card')
    show('card', AINA)
    expect([within(row(BACKDROP)).getByTitle('In charge').textContent, rows().filter(r => within(r).queryByTitle('In charge')).length]).toEqual(['In charge: Aina', led(AINA).filter(r => r.charge).length])
  })

  it('ticked from a right click, more than one, the list staying open; whoever has left stands there until taken off', async () => {
    show('list', AINA, 'gone-1')
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'In charge' }))
    const tick = (name: RegExp) => screen.getByRole('menuitemcheckbox', { name })
    expect(screen.getAllByRole('menuitemcheckbox').filter(o => o.getAttribute('aria-checked') === 'true').map(o => o.textContent)).toEqual([expect.stringMatching(/Somebody|–/), 'AAina'])
    await press(tick(/Hafiz/))
    expect(taskActions.setMktInCharge).toHaveBeenLastCalledWith(TASK, [AINA, 'gone-1', HAFIZ])
    await press(tick(/Aina/))
    expect(taskActions.setMktInCharge).toHaveBeenLastCalledWith(TASK, ['gone-1', HAFIZ])
    expect(tick(/Hafiz/)).toHaveAttribute('aria-checked', 'true')
  })

  it('refused, it is said and the page read again', async () => {
    taskActions.setMktInCharge.mockResolvedValue({ ok: false, reason: 'This task is closed.' })
    show('list')
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'In charge' }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Hafiz/ }))
    expect(screen.getByRole('status')).toHaveTextContent('This task is closed.')
  })
})

describe('a right click', () => {
  it('passes a task on, a sub-task too; the one who has it already changes nothing', async () => {
    draw()
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Rachel')
    await press(screen.getByRole('option', { name: /Hafiz/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 0, sampleStaff('Hafiz'))
    expect(screen.getByRole('status')).toHaveTextContent(`${BACKDROP} → Hafiz`)
    fireEvent.contextMenu(row('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    // Never to whoever gave it.
    expect(screen.getByRole('option', { name: /Rachel/ })).toBeDisabled()
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect(actions.changeMktSubtask).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2', { staff: sampleStaff('Mei') })
  })

  it('says of somebody without a login that they have none', async () => {
    render(<DropHost><WorkList rows={ROWS} mates={mktMates(board).map(m => (m.name === 'Jason' ? { ...m, login: false } : m))} view="list" /></DropHost>)
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    expect([screen.getByRole('option', { name: /Jason/ }).textContent, screen.getByRole('option', { name: /Wei Lun/ }).textContent]).toEqual(['JJasonNo login', 'WWei LunFree'])
    await press(screen.getByRole('option', { name: /Jason/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 0, sampleStaff('Jason'))
  })

  it('deletes it — asked once more, its sub-tasks with it — and Undo gives it back', async () => {
    draw()
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(actions.deleteMktProject).not.toHaveBeenCalled()
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    expect(actions.deleteMktProject).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021')
    expect([row(BACKDROP), row(WALL)]).toEqual([undefined, undefined])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.restoreMktProject).toHaveBeenCalledExactlyOnceWith('b1')
    expect(row(BACKDROP)).toBeTruthy()
  })

  it('says how much goes with it, though the search shows it alone', async () => {
    draw()
    const more = async () => {
      fireEvent.contextMenu(row(BACKDROP))
      await press(screen.getByRole('menuitem', { name: 'Delete' }))
      const said = screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }).textContent
      fireEvent.keyDown(window, { key: 'Escape' })
      return said
    }
    const whole = await more()
    expect(whole).toMatch(/and \d+ more$/)
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'Rachel' } })
    expect(row(WALL)).toBeUndefined()
    expect(await more()).toBe(whole)
  })

  it('refused, it stays, the reason is said and the page read again; a sub-task is taken back for good', async () => {
    const counted = vi.fn()
    window.addEventListener('mkt:shell-reload', counted, { once: true })
    draw()
    actions.deleteMktProject.mockResolvedValue({ ok: false, reason: 'Whoever opened it deletes it.' })
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Whoever opened it deletes it.'))
    expect(row(BACKDROP)).toBeTruthy()
    expect([router.refresh.mock.calls.length, counted.mock.calls.length]).toEqual([1, 0])
    fireEvent.contextMenu(row('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Take back' }))
    await press(screen.getByRole('menuitem', { name: 'Take back Pick 5 photos from the last fair' }))
    expect(actions.removeMktSubtask).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    // What the menu counts is counted again.
    expect([router.refresh.mock.calls.length, counted.mock.calls.length]).toEqual([1, 1])
  })

  it('one deleted on its own page is said here, with the way back', async () => {
    sessionStorage.setItem('mkt-gone', JSON.stringify({ batch: 'b9', name: 'CNY reels' }))
    draw()
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “CNY reels”')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.restoreMktProject).toHaveBeenCalledExactlyOnceWith('b9')
  })
})

// 2026-12-27 — note 07: a comment on a row is about the whole of what it is; a small bubble says how many are open there.
describe('comments', () => {
  const BANNER = 'Outlet year-end clearance banner'
  const reads = (me?: string) => db.rpc.mockImplementation(async (fn: string, a?: { p_key: string }) => ({ data: fn === 'mkt_talk_counts' ? sampleTalkCounts(me) : sampleTalk(a?.p_key ?? '', me), error: null }))
  const lines = () => screen.getAllByRole('menuitem').map(x => x.textContent)
  const right = (el: HTMLElement) => { fireEvent.pointerDown(el, { button: 2 }); fireEvent.contextMenu(el, { button: 2 }) }

  it('how many are open on each, blue while one is unread; pressed, its page with that one, and the list stays as it was', async () => {
    reads('Ali')
    draw()
    await act(async () => { await Promise.resolve() })
    const bubble = within(row(BANNER)).getAllByRole('img', { name: '1 comment' })[0]
    expect(bubble.className).not.toMatch(/nNew/)
    expect(within(row('CNY sofa subscription reels')).getAllByRole('img', { name: '1 comment' })[0].className).toMatch(/nNew/)
    expect(within(row(BACKDROP)).queryByRole('img', { name: /comment/ })).toBeNull()
    await press(bubble)
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/marketing/projects/TSK-2990-2612-009#talk-${sampleTalkCounts().rows ? (sampleTalkCounts().rows as { one: string }[])[0].one : ''}`)
    expect(sessionStorage.getItem('mkt-work')).toBeTruthy()
  })

  it('a right click: Comment first, on a task, a sub-task, a campaign, minutes', async () => {
    drawAll()
    for (const name of [BACKDROP, WALL, 'Year-end clearance']) {
      right(row(name))
      expect(lines()[0]).toBe('Comment')
      fireEvent.keyDown(window, { key: 'Escape' })
    }
    const minutes = rows().find(r => r.dataset.kind === 'min') as HTMLElement
    right(minutes)
    expect(lines().slice(0, 2)).toEqual(['Comment', 'New Task'])
  })

  it('it is about the row: named in the window, marked in the list meanwhile, sent under its ID; the press that closes it opens nothing', async () => {
    reads()
    draw()
    right(row(BANNER))
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect([within(box).getByText(BANNER).tagName, row(BANNER).dataset.on]).toEqual(['B', 'true'])
    // The audit trail beside the pointer stands back.
    fireEvent.pointerOver(row(BACKDROP), { pointerType: 'mouse' })
    await act(async () => { await new Promise(r => setTimeout(r, 260)) })
    expect(row(BACKDROP).dataset.on).toBeUndefined()
    talk.writeMktTalk.mockImplementation(async (w: { thread: string; say: string; body: string }) => {
      const was = sampleTalk('TSK-2990-2612-009')
      const mine = { id: w.thread, part: 'top', name: '', x: null, y: null, quote: null, gone: null, doneAt: null, doneBy: null, fresh: false, says: [{ id: w.say, by: was.me, who: 'Rachel', mine: true, body: w.body, names: [], at: '2026-12-24T09:05:00Z' }] }
      return { ok: true, talk: talkFromRow({ ...was, threads: [mine, ...(was.threads as object[])] }) }
    })
    const write = within(box).getByRole('textbox')
    fireEvent.change(write, { target: { value: 'Is the size right?' } })
    await act(async () => { fireEvent.keyDown(write, { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: 'TSK-2990-2612-009', body: 'Is the size right?', at: { part: 'top', name: '', x: null, y: null, quote: null } }))
    expect(within(screen.getByRole('dialog', { name: 'Comment' })).getByText('Is the size right?')).toBeInTheDocument()
    const other = row(BACKDROP)
    fireEvent.pointerDown(other)
    await press(other)
    expect([screen.queryByRole('dialog'), router.push.mock.calls.length]).toEqual([null, 0])
    await press(other)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-021')
  })
})

// 2026-12-27 — note 10: a campaign stands in the list as its own row; a task made for one wears its sign.
describe('campaigns', () => {
  const SALE = 'Year-end clearance'
  const BANNER = 'Outlet year-end clearance banner'
  const names = () => rows().map(r => r.querySelector('a')?.textContent ?? '')

  it('a tab of their own: the running, those to come by their first day, the ended last; a period in place of a date', async () => {
    drawAll()
    expect(row('CNY sofa subscription')).toBeTruthy()
    await press(screen.getAllByRole('button', { name: 'Campaign' })[0])
    expect(names()).toEqual([SALE, 'CNY sofa subscription', 'New year, new home', 'Host sign-up', 'Mid Valley fair', 'Penang fair', '12.12 Sale'])
    expect([screen.getByRole('columnheader', { name: 'Campaign' }), screen.getByRole('columnheader', { name: 'Period' }).getAttribute('aria-sort')]).toEqual([expect.any(HTMLElement), 'ascending'])
    expect([...row(SALE).children].slice(3).map(x => x.textContent)).toEqual(['Rachel', '', 'Day 6 of 23', '19 Dec – 10 Jan'])
    expect(row(SALE).querySelector('a')).toHaveAttribute('href', '/marketing/campaigns/CMP-2990-2612-002')
    // Found by what the customer gets.
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'klang valley' } })
    expect(names()).toEqual([SALE])
  })

  it('none yet is said as it is, apart from a search that finds none', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'Campaign' })[0])
    expect(screen.getByText('No campaigns yet')).toBeInTheDocument()
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'raya' } })
    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('a task made for one says which', () => {
    drawAll()
    expect(within(row(BANNER)).getByRole('img', { name: SALE })).toBeInTheDocument()
    expect(within(row('CNY window display')).queryByRole('img', { name: /sale|clearance|sofa/i })).toBeNull()
  })

  it('a task is linked by a right click to its own company’s, a new one at the foot', async () => {
    drawAll()
    fireEvent.contextMenu(row(BANNER))
    await press(screen.getByRole('menuitem', { name: 'Link campaign' }))
    const list = screen.getByRole('menu', { name: 'Link a campaign' })
    // 2026-12-27 — the user's own test, point 14: no other company's.
    expect(within(list).getAllByRole('menuitemcheckbox').map(x => [x.querySelector('span')?.textContent, x.getAttribute('aria-checked')])).toEqual([
      [SALE, 'true'], ['New year, new home', 'false'], ['12.12 Sale', 'false']])
    await press(within(list).getByRole('menuitemcheckbox', { name: /New year, new home/ }))
    expect(campActions.linkMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-2990-2612-003', 'task', 'TSK-2990-2612-009', true)
    expect(screen.getByRole('status')).toHaveTextContent('Linked to New year, new home')
    fireEvent.contextMenu(row(BANNER))
    await press(screen.getByRole('menuitem', { name: 'Link campaign' }))
    await press(screen.getByRole('menuitem', { name: 'New Campaign' }))
    expect(made.openNewCampaign.mock.calls[0][0]).toMatchObject({ sub: '2990', task: 'TSK-2990-2612-009' })
    // Whoever may change nothing links nothing.
    cleanup()
    drawAll({ create: false, link: false })
    fireEvent.contextMenu(row(BANNER))
    expect(screen.queryByRole('menuitem', { name: 'Link campaign' })).toBeNull()
  })

  it('a campaign: a task made for it, one there is linked, deleted and given back', async () => {
    drawAll()
    fireEvent.contextMenu(row(SALE))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'New Task', 'Link a task', 'Delete'])
    // It runs already: no day is offered.
    expect(screen.getByRole('menuitem', { name: 'New Task' })).toHaveAttribute('href', '/marketing/new?campaign=CMP-2990-2612-002&sub=2990')
    await press(screen.getByRole('menuitem', { name: 'Link a task' }))
    expect(screen.queryByRole('menuitemcheckbox', { name: /CNY sofa subscription reels/ })).toBeNull()
    await press(screen.getByRole('menuitemcheckbox', { name: /New year price tags/ }))
    expect(campActions.linkMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-2990-2612-002', 'task', 'TSK-2990-2612-008', true)
    fireEvent.contextMenu(row(SALE))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(campActions.deleteMktCampaign).not.toHaveBeenCalled()
    await press(screen.getByRole('menuitem', { name: `Delete ${SALE}` }))
    expect(campActions.deleteMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-2990-2612-002')
    expect(row(SALE)).toBeUndefined()
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(campActions.restoreMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-2990-2612-002')
    expect(row(SALE)).toBeTruthy()
    expect([actions.deleteMktProject.mock.calls.length, actions.restoreMktProject.mock.calls.length]).toEqual([0, 0])
  })

  // 2026-12-27, the review: it proposed the 1st of January.
  it('what is made for one is due the working day before it starts — no holiday', async () => {
    const camps = CAMPS.map(c => (c.code === 'CMP-HC-2612-001' ? { ...c, from: '2027-01-04' } : c))
    const due = async (holidays?: string[]) => {
      cleanup()
      render(<DropHost><WorkList rows={WITH} camps={camps} mates={mktMates(board)} today={board.today} holidays={holidays} can={{ create: true, link: true }} view="list" /></DropHost>)
      fireEvent.contextMenu(row('Mid Valley fair'))
      return new URL(screen.getByRole('menuitem', { name: 'New Task' }).getAttribute('href') as string, 'https://x').searchParams.get('day')
    }
    expect([await due(), await due(['2027-01-01'])]).toEqual(['2027-01-01', '2026-12-31'])
  })

  it('pointed at, it says what it is: its photos, days, theme, products, offers and who does what', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    drawAll()
    fireEvent.pointerOver(row(SALE).children[4], { pointerType: 'mouse', clientX: 700, clientY: 300 })
    const look = await screen.findByRole('tooltip')
    expect(look).toHaveAccessibleName(`${SALE}, campaign`)
    const [photos, ...lines] = within(look).getAllByRole('listitem')
    expect(photos.querySelectorAll('img')).toHaveLength(3)
    expect(lines.map(l => [...l.children].slice(1).map(x => x.textContent).filter(Boolean).join(' | '))).toEqual([
      '19 Dec – 10 Jan | 23 days', 'Showroom pieces must go', 'Lotti, 2392, Annsa | +3', 'Up to 50% off display pieces', 'Free delivery in the Klang Valley', 'For the next visit | RM 100', `${BANNER} | Rachel | 23 Dec`])
    width.mockRestore()
  })

  it('one deleted on its own page is said here, with the way back; one just made is told apart', async () => {
    sessionStorage.setItem('mkt-gone', JSON.stringify({ campaign: 'k9', name: 'Raya' }))
    drawAll()
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “Raya”')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(campActions.restoreMktCampaign).toHaveBeenCalledExactlyOnceWith('k9')
    await act(async () => markFresh('CMP-HC-2612-001'))
    expect(row('Mid Valley fair')).toHaveAttribute('data-fresh', 'true')
    await press(screen.getAllByRole('button', { name: 'Campaign' })[0])
    expect(row('Mid Valley fair')).not.toHaveAttribute('data-fresh')
  })

  it('one just made is not hidden by a tab or a search; both are the person’s again at once', async () => {
    drawAll()
    const find = () => screen.getAllByRole('searchbox')[0] as HTMLInputElement
    await press(screen.getAllByRole('button', { name: 'Minutes' })[0])
    fireEvent.change(find(), { target: { value: 'price' } })
    expect(row('Mid Valley fair')).toBeUndefined()
    await act(async () => markFresh('CMP-HC-2612-001'))
    expect([row('Mid Valley fair').dataset.fresh, find().value, screen.getByRole('columnheader', { name: 'Campaign' }).tagName]).toEqual(['true', '', 'TH'])
    fireEvent.change(find(), { target: { value: 'sofa' } })
    expect([find().value, row('Mid Valley fair')]).toEqual(['sofa', undefined])
    await act(async () => markFresh(null))
  })
})

// 2026-12-27 — note 09: minutes stand on their own, linked to no task, to one or to many.
describe('minutes', () => {
  const FAIR = 'Mid Valley fair briefing'
  const names = (list: HTMLElement) => within(list).getAllByRole('menuitemcheckbox').map(x => [x.querySelector('span')?.textContent, x.getAttribute('aria-checked')])

  it('a right click: a new task of them, one there is linked or let go, a campaign, opened to be changed, deleted', async () => {
    drawAll()
    fireEvent.contextMenu(row(FAIR))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'New Task', 'Link a task', 'Edit', 'Link campaign', 'Delete'])
    expect([screen.getByRole('menuitem', { name: 'New Task' }).getAttribute('href'), screen.getByRole('menuitem', { name: 'Edit' }).getAttribute('href')]).toEqual(['/marketing/new?minutes=MIN-2612-004', '/marketing/meeting-minutes/MIN-2612-004?edit=1'])
    await press(screen.getByRole('menuitem', { name: 'Link a task' }))
    // The two they are linked to stand on top; let go of one, the other keeps them.
    expect(names(screen.getByRole('menu', { name: 'Link a task' })).slice(0, 3).map(x => x[1])).toEqual(['true', 'true', 'false'])
    await press(screen.getByRole('menuitemcheckbox', { name: new RegExp(BACKDROP) }))
    expect(minActions.linkMktMinutes).toHaveBeenCalledExactlyOnceWith('MIN-2612-004', 'TSK-HC-2612-021', false)
    expect(screen.getByRole('status')).toHaveTextContent(`Taken off ${BACKDROP}`)
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(minActions.linkMktMinutes).toHaveBeenLastCalledWith('MIN-2612-004', 'TSK-HC-2612-021', true)
  })

  it('from a task: linked by a right click, new ones made for it at the foot', async () => {
    drawAll()
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Link minutes' }))
    expect(names(screen.getByRole('menu', { name: 'Link minutes' }))[0]).toEqual([FAIR, 'true'])
    await press(screen.getByRole('menuitemcheckbox', { name: /November review/ }))
    expect(minActions.linkMktMinutes).toHaveBeenCalledExactlyOnceWith('MIN-2612-001', 'TSK-HC-2612-021', true)
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Link minutes' }))
    await press(screen.getByRole('menuitem', { name: 'New Minutes' }))
    expect(madeMin.openNewMinutes).toHaveBeenCalledExactlyOnceWith({ task: { id: 'TSK-HC-2612-021', name: BACKDROP } })
    // A sub-task has none of its own; whoever may change nothing links nothing.
    fireEvent.contextMenu(row(WALL))
    expect(screen.queryByRole('menuitem', { name: 'Link minutes' })).toBeNull()
    cleanup()
    drawAll({ create: false, link: false })
    fireEvent.contextMenu(row(FAIR))
    expect(screen.queryByRole('menuitem', { name: /Link|New|Edit/ })).toBeNull()
  })

  it('deleted — asked once more — and given back; refused, they stay as they are', async () => {
    drawAll()
    fireEvent.contextMenu(row(FAIR))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: `Delete ${FAIR}` }))
    expect(minActions.removeMktMinutes).toHaveBeenCalledExactlyOnceWith('MIN-2612-004')
    // Their tasks stay.
    expect([row(FAIR), row(BACKDROP)]).toEqual([undefined, expect.any(HTMLElement)])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(minActions.restoreMktMinutes).toHaveBeenCalledExactlyOnceWith('MIN-2612-004')
    expect([row(FAIR) === undefined, actions.deleteMktProject.mock.calls.length]).toEqual([false, 0])
    // Deleted on their own page: said here.
    cleanup()
    sessionStorage.setItem('mkt-gone', JSON.stringify({ minutes: 'm9', name: 'Old notes' }))
    drawAll()
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “Old notes”')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(minActions.restoreMktMinutes).toHaveBeenLastCalledWith('m9')
  })

  it('pointed at, they say what was decided and who does what', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    drawAll()
    fireEvent.pointerOver(row('CNY campaign kickoff').children[4], { pointerType: 'mouse', clientX: 700, clientY: 300 })
    const look = await screen.findByRole('tooltip')
    expect(look).toHaveAccessibleName('CNY campaign kickoff, minutes')
    expect(within(look).getAllByRole('listitem').map(l => [...l.children].slice(1).map(x => x.textContent).filter(Boolean).join(' | '))).toEqual([
      'The reel goes live on 29 Dec', 'Kelvin approves within one day', 'Script | Mei | 16 Dec', 'Shoot at the house | Ali | 17 Dec', 'Caption and post | Jason | 29 Dec'])
    width.mockRestore()
  })
})

describe('pointing at a row', () => {
  it('its audit trail shows after a moment, goes to the next row at once, and leaves with the pointer', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    draw()
    const over = (name: string) => fireEvent.pointerOver(row(name).children[4], { pointerType: 'mouse', clientX: 700, clientY: 300 })
    over(BACKDROP)
    expect(screen.queryByRole('tooltip')).toBeNull()
    const look = await screen.findByRole('tooltip')
    expect(within(look).getAllByRole('listitem').map(x => x.children[1].textContent)).toEqual(['Created', 'Brief', 'Design', 'Print & install'])
    expect(look.querySelector('[aria-current="step"]')).toHaveTextContent('Rachel')
    over('Before / after reno video')
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveAccessibleName('Before / after reno video, Audit Trail'))
    // Sent back: what has to change stands under its stage.
    expect(screen.getByRole('tooltip').querySelector('q')).toBeTruthy()
    fireEvent.pointerLeave(row(BACKDROP).parentElement as HTMLElement, { pointerType: 'mouse' })
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    width.mockRestore()
  })

  // 2026-12-27: the row left behind took the next one's trail with it a moment later.
  it('by the keys it goes along from row to row, and stays', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    const seen = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) { return s === ':focus-visible' ? document.activeElement === this : this.closest(s) === this })
    try {
      draw()
      const go = (name: string) => act(async () => { (row(name).querySelector('a') as HTMLElement).focus() })
      await go(BACKDROP)
      await go('Before / after reno video')
      await act(async () => { await new Promise(r => setTimeout(r, 90)) })
      expect(screen.getByRole('tooltip')).toHaveAccessibleName('Before / after reno video, Audit Trail')
    } finally {
      seen.mockRestore()
      width.mockRestore()
    }
  })
})
