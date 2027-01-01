import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_LOOK } from '@/lib/marketing/look'
import { sampleStaff } from '@/test/mkt-sample'
import { sampleFlowId, sampleNewTask } from '@/test/mkt-sample-newtask'

// 2026-12-27 — New Task as one window over the page one is on (Marketing View v2, note 08), drawn with the handoff's sample: a
// task written on the spot or taken from a saved workflow, by the pointer or by the keys alone; what is typed stays until it is
// made. What it reckons is lib/marketing/new-task.test.ts.

const actions = vi.hoisted(() => ({ createMktTask: vi.fn(), saveMktDraft: vi.fn(), dropMktDraft: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
const nav = vi.hoisted(() => ({ path: '/marketing/projects', push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => nav }))
// next/font, which only Next's compiler can run.
vi.mock('../fonts', () => ({
  nunito: { variable: '' }, plex: { variable: '' }, playfair: { variable: '' }, dmSerif: { variable: '' }, grotesk: { variable: '' }, lookFamily: (f: string) => f,
}))

import { DropHost } from '../frame/Drop'
import NewTaskAt from './NewTaskAt'
import NewTaskHost from './NewTaskHost'
import { useNewTask, type OpenHow } from './open'

const [MEI, SITI, AINA, RACHEL, HAFIZ] = ['Mei', 'Siti', 'Aina', 'Rachel', 'Hafiz'].map(n => sampleStaff(n) as string)
const REELS = sampleFlowId('Reels video')
let sheet: Record<string, unknown> = {}
let kept: Record<string, unknown> = {}
let who = 0

function Opener({ how }: { how?: OpenHow }) {
  const open = useNewTask()
  return <button type="button" onClick={e => open({ sub: 'CAR', day: '2026-12-31' }, { clientX: e.clientX, clientY: e.clientY, ...how })}>From a page</button>
}
const tree = (inside: React.ReactNode, may = true) => (
  <DropHost at={nav.path}>
    <NewTaskHost who={`login${who}`} may={may} look={DEFAULT_LOOK}><a href="/marketing/new?sub=HC" onClick={e => e.preventDefault()}>A link to it</a>{inside}</NewTaskHost>
  </DropHost>
)
const draw = (inside: React.ReactNode = <Opener />, may = true) => render(tree(inside, may))
const win = () => screen.getByRole('dialog', { name: 'New Task' })
const at = () => within(win())
const press = async (el: Element) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1 }) }) }
const open = async (inside?: React.ReactNode) => {
  const view = draw(inside)
  await press(screen.getByText('From a page'))
  await screen.findByRole('radiogroup', { name: 'Company' })
  return view
}
/** What stands on each of them to be read: nothing on one whose mark is its name. */
const written = () => Object.fromEntries(within(at().getByRole('radiogroup', { name: 'Company' })).getAllByRole('radio').map(r => [r.dataset.called, r.textContent]))
const cos = () => within(at().getByRole('radiogroup', { name: 'Company' })).getAllByRole('radio').map(r => r.dataset.called)
const stages = () => [...win().querySelectorAll<HTMLInputElement>('[data-name]')].map(x => x.value)
const write = async (name: string | RegExp, value: string) => { await act(async () => { fireEvent.change(at().getByRole('textbox', { name }), { target: { value } }) }) }
const create = () => at().getByRole('button', { name: 'Create' })
const made = () => actions.createMktTask.mock.calls.map(c => c[0])
const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }

/** The keys alone, as a browser takes them: a letter is written where the focus is, Tab goes on, Enter and Space press. */
async function keys(...list: string[]) {
  for (const k of list) {
    const key = /^(Enter|Tab|Escape|Backspace|Arrow\w+|Ctrl\+Enter|Shift\+Tab)$/.exec(k)?.[1]
    for (const c of key ? [key] : [...k]) {
      await act(async () => {
        const el = document.activeElement as HTMLElement
        const name = c.replace(/^(Ctrl|Shift)\+/, '')
        const go = fireEvent.keyDown(el, { key: name, ctrlKey: c.startsWith('Ctrl'), shiftKey: c.startsWith('Shift') })
        if (!go) return
        const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        if (name === 'Tab') {
          const all = [...document.querySelectorAll<HTMLElement>('button, a[href], input, textarea')].filter(x => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled)
          all[(all.indexOf(el) + (c.startsWith('Shift') ? -1 : 1) + all.length) % all.length]?.focus()
        } else if (!typing && (name === 'Enter' || name === ' ')) fireEvent.click(el, { detail: 0 })
        else if (typing && name.length === 1) fireEvent.change(el, { target: { value: el.value + name } })
      })
    }
  }
}

// The window comes when it is asked for: here it is there already.
beforeAll(async () => { await import('./NewTaskWindow') }, 60_000)
beforeEach(() => {
  who++
  nav.path = '/marketing/projects'
  sheet = sampleNewTask()
  kept = {}
  localStorage.clear()
  sessionStorage.clear()
  for (const f of [...Object.values(actions), nav.push, nav.replace, db.rpc]) f.mockReset()
  db.rpc.mockImplementation(async (fn: string, args: { p_id?: string }) => ({ data: fn === 'mkt_new_task' ? sheet : fn === 'mkt_new_draft' ? kept[args.p_id ?? ''] ?? null : null, error: null }))
  actions.createMktTask.mockResolvedValue({ ok: true, id: 't1', track: 'TSK-CAR-2612-020', open: 't1', again: false })
  let n = 0
  actions.saveMktDraft.mockImplementation(async (id: string | null, rev: number | null) => ({ ok: true, id: id ?? `d${++n}`, rev: (rev ?? 0) + 1, at: '' }))
  actions.dropMktDraft.mockResolvedValue({ ok: true })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('opened', () => {
  it('from anywhere, with what a page hands to it: its company, the day it is due', async () => {
    await open()
    expect(at().getByRole('radio', { name: 'Carres' })).toBeChecked()
    // Whose each is can be read, also where its mark is only a drawing (Loo, 28 Dec 2026).
    expect(written()).toMatchObject({ Carres: '', '2990 Home': '', 'Houzs Century': 'Houzs Century', 'The Conts': 'The Conts' })
    expect(at().getByRole('button', { name: 'Due Thu, 31 Dec' })).toBeInTheDocument()
    expect(document.activeElement).toBe(at().getByRole('textbox', { name: 'Task name' }))
    // Nothing but the search, the workflows, a line to write on: the dots come with something to do.
    expect(at().queryByRole('button', { name: 'More' })).toBeNull()
  })
  it('by a plain press on a link to it, in place; with a key held the link is the browser’s', async () => {
    draw()
    const link = screen.getByRole('link', { name: 'A link to it' })
    await act(async () => { fireEvent.click(link, { ctrlKey: true }) })
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    await press(link)
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(at().getByRole('radio', { name: 'Houzs Century' })).toBeChecked()
    expect(nav.push).not.toHaveBeenCalled()
  })
  it('by its address, over the Work List, which is left once it is closed', async () => {
    nav.path = '/marketing/new'
    draw(<NewTaskAt links={{ sub: '2990' }} />)
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(at().getByRole('radio', { name: '2990 Home' })).toBeChecked()
    await press(at().getByRole('button', { name: 'Close' }))
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith('/marketing/projects')
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
  })
  it('by nobody who may not make one: there it is only an address', async () => {
    draw(<Opener />, false)
    await press(screen.getByText('From a page'))
    expect(nav.push).toHaveBeenCalledExactlyOnceWith('/marketing/new?sub=CAR&day=2026-12-31')
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
  })
  it('not read, it says so and reads again', async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    draw()
    await press(screen.getByText('From a page'))
    await press(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('radiogroup', { name: 'Company' })).toBeInTheDocument()
  })
  it('Esc closes the list that is open, then the window; the keys go back to what opened it', async () => {
    await open()
    screen.getByText('From a page').focus()
    cleanup()
    who++
    draw()
    const by = screen.getByText('From a page')
    by.focus()
    await act(async () => { fireEvent.click(by, { detail: 0 }) })
    await screen.findByRole('radiogroup', { name: 'Company' })
    await press(at().getByRole('button', { name: /^Choose, assignee of Stage 1/ }))
    expect(screen.getByRole('listbox', { name: 'Assignee' })).toBeInTheDocument()
    await keys('Escape')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(win()).toBeInTheDocument()
    await keys('Escape')
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    expect(document.activeElement).toBe(by)
  })
  it('another page is opened: it goes, what was typed is kept', async () => {
    const { rerender } = await open()
    await write('Task name', 'Raya')
    nav.path = '/marketing/calendar'
    await act(async () => { rerender(tree(<Opener />)) })
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    expect(actions.saveMktDraft).toHaveBeenCalledTimes(1)
    await press(screen.getByText('From a page'))
    expect(await screen.findByDisplayValue('Raya')).toBeInTheDocument()
  })
})

describe('a task for three people, with the keys alone', () => {
  it('its name, its company, three stages, who does each: made in well under a minute of keys', async () => {
    draw()
    screen.getByText('From a page').focus()
    let count = 0
    const go = async (...list: string[]) => { count += list.reduce((n, k) => n + (/^(Enter|Tab|Escape|Ctrl\+Enter)$/.test(k) ? 1 : k.length), 0); await keys(...list) }
    await go('Enter')
    await screen.findByRole('radiogroup', { name: 'Company' })
    // Enter goes on: from the name to the company (a letter finds it), to the stages, and past the last one to who does the first.
    await go('New year banner', 'Enter')
    expect(document.activeElement).toBe(at().getByRole('textbox', { name: 'Stage 1' }))
    await go('Copy', 'Enter', 'Design', 'Enter', 'Print', 'Enter', 'Enter')
    expect(document.activeElement).toHaveAccessibleName('Choose, assignee of Copy')
    await go('Enter', 'm', 'Enter')
    expect(document.activeElement).toHaveAccessibleName('Mei, assignee of Copy')
    await go('Ctrl+Enter', 'Enter', 's', 'Enter', 'Ctrl+Enter', 'Enter', 'Enter')
    expect(create()).toBeEnabled()
    await go('Ctrl+Enter')
    expect(made()).toHaveLength(1)
    expect(made()[0]).toMatchObject({ title: 'New year banner', kind: 'quick', due: '2026-12-31', stages: [{ name: 'Copy', who: MEI, sla: 1 }, { name: 'Design', who: SITI }, { name: 'Print', who: AINA }] })
    expect(count).toBeLessThan(60)
  })
  it('without a company Enter goes to them: a letter finds one, Enter takes it', async () => {
    await open(<PlainOpener />)
    await keys('Banner', 'Enter')
    expect(document.activeElement).toBe(at().getByRole('radio', { name: '2990 Home' }))
    await keys('c')
    expect(at().getByRole('radio', { name: 'Carres' })).toBeChecked()
    await keys('ArrowRight', 'Enter')
    expect(at().getByRole('radio', { name: 'Dreamcrafter' })).toBeChecked()
    expect(document.activeElement).toBe(at().getByRole('textbox', { name: 'Stage 1' }))
  })
})
function PlainOpener() {
  const open = useNewTask()
  return <button type="button" onClick={() => open()}>From a page</button>
}

describe('its stages', () => {
  it('a list pasted is one stage a line; Backspace in an empty one takes it away; Alt and an arrow move one', async () => {
    await open()
    const one = at().getByRole('textbox', { name: 'Stage 1' })
    await act(async () => { fireEvent.paste(one, { clipboardData: { getData: () => '1. Copy\n2. Design\n- Print' } }) })
    expect(stages()).toEqual(['Copy', 'Design', 'Print'])
    await write('Stage 2', '')
    await act(async () => { fireEvent.keyDown(at().getByRole('textbox', { name: 'Stage 2' }), { key: 'Backspace' }) })
    expect(stages()).toEqual(['Copy', 'Print'])
    expect(document.activeElement).toBe(at().getByRole('textbox', { name: 'Stage 1' }))
    await act(async () => { fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown', altKey: true }) })
    expect(stages()).toEqual(['Print', 'Copy'])
    expect(document.activeElement).toBe(at().getByRole('textbox', { name: 'Stage 2' }))
  })
  // 27 Dec 2026: Backspace held down went through the name and on through every stage, with no way back.
  it('Backspace held down empties a line and stops there', async () => {
    await open()
    await write('Stage 1', 'Copy')
    await act(async () => { fireEvent.keyDown(at().getByRole('textbox', { name: 'Stage 1' }), { key: 'Enter' }) })
    await act(async () => { for (let n = 0; n < 9; n++) fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Backspace', repeat: true }) })
    expect(stages()).toEqual(['Copy', ''])
    await act(async () => { fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Backspace' }) })
    // A line that says nothing is not missed.
    expect([stages(), screen.queryByRole('status')]).toEqual([['Copy'], null])
  })
  it('one that says anything goes with a way back, by its × too; what was changed meanwhile stays', async () => {
    await open()
    await act(async () => { fireEvent.paste(at().getByRole('textbox', { name: 'Stage 1' }), { clipboardData: { getData: () => 'Copy\nDesign\nPrint' } }) })
    await press(at().getByRole('button', { name: /^Choose, assignee of Design/ }))
    await press(screen.getByRole('option', { name: /Siti/ }))
    await write('Stage 2', '')
    await act(async () => { fireEvent.keyDown(at().getByRole('textbox', { name: 'Stage 2' }), { key: 'Backspace' }) })
    expect([stages(), screen.getByRole('status').textContent]).toEqual([['Copy', 'Print'], 'RemovedUndo'])
    await write('Stage 1', 'Words')
    await write('Task name', 'Banner')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(stages()).toEqual(['Words', '', 'Print'])
    expect(at().getByRole('button', { name: 'Siti, assignee of Stage 2' })).toBeInTheDocument()
    expect(at().getByRole('textbox', { name: 'Task name' })).toHaveValue('Banner')
    await press(at().getByRole('button', { name: 'Remove Print' }))
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(stages()).toEqual(['Words', '', 'Print'])
  })
  it('a saved workflow’s stage taken away: Undo, and the task follows the workflow again', async () => {
    await open()
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(at().getByRole('button', { name: 'Remove Shoot' }))
    expect([stages(), (at().getByRole('radio', { name: /^New workflow/ }) as HTMLElement).ariaChecked ?? at().getByRole('radio', { name: /^New workflow/ }).getAttribute('aria-checked')]).toEqual([['Script', 'Edit', 'Caption', 'Post'], 'true'])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(at().getByRole('radio', { name: /^Reels video/ })).toBeChecked()
    expect(stages()).toEqual(['Script', 'Shoot', 'Edit', 'Caption', 'Post'])
  })
  it('a word being composed is not one line yet', async () => {
    await open()
    const one = at().getByRole('textbox', { name: 'Stage 1' })
    await write('Stage 1', '文案')
    await act(async () => { fireEvent.keyDown(one, { key: 'Enter', isComposing: true }) })
    expect(stages()).toHaveLength(1)
  })
  it('longer, and the day it can be done by goes with it; a day too early shows the days that are past', async () => {
    await open(<PlainOpener />)
    await write('Stage 1', 'Copy')
    expect(at().getByRole('button', { name: 'Due Fri, 25 Dec' })).toBeInTheDocument()
    await press(at().getByRole('button', { name: '1d for Copy' }))
    await press(screen.getByRole('option', { name: '5 days' }))
    expect(at().getByRole('button', { name: 'Due Thu, 31 Dec' })).toBeInTheDocument()
    await act(async () => { fireEvent.keyDown(at().getByRole('textbox', { name: 'Stage 1' }), { key: 'Enter' }) })
    await write('Stage 2', 'Print')
    await press(at().getByRole('button', { name: 'Due Fri, 1 Jan' }))
    await press(screen.getByRole('button', { name: 'Month before' }))
    await press(screen.getByRole('option', { name: '25 Dec' }))
    expect(at().getByRole('button', { name: 'Due Fri, 25 Dec' })).toBeInTheDocument()
    // Print takes three days: when it is done by is counted again, over the day that was picked too (Loo, 31 Dec 2026) — said, with a way back.
    await press(at().getByRole('button', { name: '1d for Print' }))
    await press(screen.getByRole('option', { name: '3 days' }))
    expect([at().getByRole('button', { name: 'Due Tue, 5 Jan' }), screen.getByRole('status').textContent]).toEqual([expect.anything(), 'Due Tue, 5 JanUndo'])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(at().getByRole('button', { name: 'Due Fri, 25 Dec' })).toBeInTheDocument()
    expect(at().getByRole('button', { name: '22 Dec, before today: 5d for Copy' })).toHaveTextContent('22 Dec')
  })
  it('who says yes: the managers first, then the team, the PIC', async () => {
    await open()
    await press(at().getByRole('button', { name: 'Add approval, Stage 1' }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['No approval', 'RRachel', 'AAina', 'AAli', 'HHafiz', 'JJason', 'MMei', 'SSiti', 'WWei Lun', 'PIC'])
    await press(screen.getByRole('option', { name: /Rachel/ }))
    expect(at().getByRole('button', { name: 'Rachel approves Stage 1' })).toBeInTheDocument()
    // One here; more of them in the Builder.
    expect(at().queryByRole('button', { name: 'Add approval, Stage 1' })).toBeNull()
  })
  // The user, 27 Dec 2026, of his live test: "选人名单：没有 login 的人写 No login，现在只写 Free". The Builder has the same two lists.
  it('somebody without a login is said to have none, and can be chosen all the same', async () => {
    sheet = { ...sheet, team: (sheet.team as { first: string }[]).map(p => (p.first === 'Jason' || p.first === 'Mei' ? { ...p, login: false } : p)) }
    await open()
    await press(at().getByRole('button', { name: /^Choose, assignee of Stage 1/ }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['AAina1 task', 'AAli3 tasks', 'HHafiz3 tasks', 'JJasonNo login', 'MMei1 task · No login', 'RRachel8 tasks', 'SSiti2 tasks', 'WWei LunFree'])
    await press(screen.getByRole('option', { name: /Jason/ }))
    expect(at().getByRole('button', { name: 'Jason, assignee of Stage 1' })).toBeInTheDocument()
    await press(at().getByRole('button', { name: 'Add approval, Stage 1' }))
    expect(screen.getAllByRole('option').map(o => o.textContent).filter(x => /login/.test(x ?? ''))).toEqual(['JJasonNo login', 'MMeiNo login'])
  })
})

// 2026-12-31 — Loo: "在 due 那边加多一个 toggle，写 working day 跟 normal day … 上面的 day 改动的话，due 就根据选择的是 working day 还是 normal day，自动计算这个 task 几时会完成".
describe('working days, or every day there is', () => {
  const is = (name: string) => at().getByRole('button', { name })
  const on = () => within(at().getByRole('group', { name: 'Days counted' })).getAllByRole('button').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent)
  const takes = async (now: string, to: string) => { await press(is(now)); await press(screen.getByRole('option', { name: to })) }

  it('the day it is due follows the stages’ days, over the weekend or not; made, the task says which', async () => {
    // Written on the sample's own day: a day nobody picked is not sent once it has passed, and this one did on 2 Jan 2027.
    vi.useFakeTimers({ now: new Date('2026-12-24T04:00:00Z'), toFake: ['Date'] })
    await open(<PlainOpener />)
    await write('Stage 1', 'Copy')
    await takes('1d for Copy', '5 days')
    expect([on(), is('Due Thu, 31 Dec')]).toEqual([['Working day'], expect.anything()])
    await press(is('Normal day'))
    expect([on(), is('Due Tue, 29 Dec')]).toEqual([['Normal day'], expect.anything()])
    await takes('5d for Copy', '2 days')
    expect(is('Due Sat, 26 Dec')).toBeInTheDocument()
    // Nobody had picked a day: nothing is taken from anybody, and nothing is said.
    expect(screen.queryByRole('status')).toBeNull()
    await write('Task name', 'Banner')
    await press(at().getByRole('radio', { name: 'Carres' }))
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    // Its eight days from Thursday the 24th.
    expect(is('Due Fri, 1 Jan')).toBeInTheDocument()
    await press(create())
    expect(made()[0]).toMatchObject({ title: 'Banner', everyDay: true, due: '2027-01-01' })
  })
  it('turned, a day somebody had picked gives way — said, and taken back while it is said; as ever, a task says nothing of it', async () => {
    await open()
    await write('Task name', 'Banner')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    expect(is('Due Thu, 31 Dec')).toBeInTheDocument()
    await press(is('Normal day'))
    expect([is('Due Fri, 1 Jan'), screen.getByRole('status').textContent]).toEqual([expect.anything(), 'Due Fri, 1 JanUndo'])
    await press(screen.getByRole('button', { name: 'Undo' }))
    // The day alone is taken back: which days are counted is what was pressed.
    expect([on(), is('Due Thu, 31 Dec')]).toEqual([['Normal day'], expect.anything()])
    await press(is('Working day'))
    expect(is('Due Tue, 5 Jan')).toBeInTheDocument()
    await press(create())
    expect(made()[0]).not.toHaveProperty('everyDay')
    expect(made()[0]).toMatchObject({ due: '2027-01-05' })
  })
  it('one that repeats keeps the day it is first due: only the day it opens moves', async () => {
    await open()
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(is('Recurring'))
    await press(at().getByRole('button', { name: /^First due/ }))
    await press(screen.getByRole('button', { name: 'Month after' }))
    await press(screen.getByRole('option', { name: '29 Jan' }))
    expect([is('First due Fri, 29 Jan'), at().getByText('Opens Tue, 19 Jan')]).toEqual([expect.anything(), expect.anything()])
    await press(is('Normal day'))
    expect([is('First due Fri, 29 Jan'), at().getByText('Opens Thu, 21 Jan')]).toEqual([expect.anything(), expect.anything()])
  })
})

// 2026-12-31 — Loo: "for every task. i need to have a setting for me to set task pic, then the pic can be more than one".
describe('in charge', () => {
  const its = () => within(at().getByRole('group', { name: 'Linked' })).getByRole('button', { name: /^In charge/ })

  it('more than one, with a stage of it or without: said under its name, sent with it', async () => {
    await open()
    await press(its())
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Aina/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Hafiz/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Aina/ }))
    expect(its().textContent).toBe('In chargeRachel, Hafiz')
    await write('Task name', 'Banner')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(create())
    expect(made()[0]).toMatchObject({ inCharge: [RACHEL, HAFIZ] })
  })
  it('kept with what is typed; nobody, and nothing of it is sent', async () => {
    await open()
    await press(its())
    vi.useFakeTimers()
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    await wait(2000)
    // By itself it is nothing to keep, as a company or a day.
    expect(actions.saveMktDraft).not.toHaveBeenCalled()
    await write('Task name', 'Banner')
    await wait(800)
    expect(actions.saveMktDraft).toHaveBeenCalledExactlyOnceWith(null, null, expect.objectContaining({ title: 'Banner', charge: [RACHEL], allDays: false }))
    vi.useRealTimers()
    // The list stands open still.
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    expect(its().textContent).toBe('In charge')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(create())
    expect(made()[0]).not.toHaveProperty('inCharge')
  })
})

describe('a saved workflow', () => {
  it('its tile is its stages; its people and days are this task’s to change, and Create sends which one it follows', async () => {
    await open()
    await write('Task name', 'CNY reels')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    expect(stages()).toEqual(['Script', 'Shoot', 'Edit', 'Caption', 'Post'])
    expect(create()).toBeEnabled()
    await press(at().getByRole('button', { name: 'Mei, assignee of Script' }))
    await press(screen.getByRole('option', { name: /Hafiz/ }))
    expect(at().getByRole('radio', { name: /^Reels video/ })).toBeChecked()
    await press(create())
    expect(made()[0]).toMatchObject({ template: { id: REELS, version: 1 }, stages: [{ name: 'Script', who: HAFIZ, appr: [{ ids: [RACHEL], rule: 'any' }] }, {}, {}, {}, {}] })
  })
  it('its stages changed are this task’s own: said, and taken back while it is said, where something stood written here', async () => {
    await open()
    await write('Stage 1', 'Mine')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await write('Stage 1', 'Script it')
    expect(at().getByRole('radio', { name: /^New workflow/ })).toBeChecked()
    expect(stages()).toEqual(['Script it', 'Shoot', 'Edit', 'Caption', 'Post'])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(at().getByRole('radio', { name: /^Reels video/ })).toBeChecked()
    await press(at().getByRole('radio', { name: /^New workflow/ }))
    await keys('Escape')
    expect(stages()).toEqual(['Mine'])
  })
  it('the search: Enter takes the one found', async () => {
    await open()
    const find = at().getByRole('searchbox', { name: 'Search workflows' })
    await act(async () => { fireEvent.change(find, { target: { value: 'boo' } }) })
    expect(at().getAllByRole('radio').map(r => r.dataset.called ?? '').slice(7)).toEqual(['New workflow', 'Fair booth'])
    await act(async () => { fireEvent.keyDown(find, { key: 'Enter' }) })
    expect(at().getByRole('radio', { name: /^Fair booth/ })).toBeChecked()
  })
  it('recurring: how often, on the day it is first due', async () => {
    await open(<PlainOpener />)
    await write('Task name', 'Weekly numbers')
    await press(at().getByRole('radio', { name: 'Carres' }))
    await press(at().getByRole('radio', { name: /^Weekly post/ }))
    await press(at().getByRole('button', { name: 'Recurring' }))
    await press(at().getByRole('button', { name: 'Every week' }))
    await press(screen.getByRole('option', { name: /^Every month/ }))
    expect(at().getByRole('button', { name: 'First due Tue, 29 Dec' })).toBeInTheDocument()
    // The day it opens beside it (the user, 27 Dec 2026: "Opens 和 due 都写").
    const opens = () => at().queryByText(/^Opens /)?.textContent
    expect(opens()).toBe('Opens today')
    await press(at().getByRole('button', { name: 'One-time' }))
    expect(opens()).toBeUndefined()
    await press(at().getByRole('button', { name: 'Recurring' }))
    await press(at().getByRole('button', { name: 'Every week' }))
    await press(screen.getByRole('option', { name: /^Every month/ }))
    await press(create())
    expect(made()[0]).toMatchObject({ kind: 'recurring', due: null, recur: { freq: 'monthly', mday: '29', first: '2026-12-29' } })
  })
})

describe('how often', () => {
  it('every working day: a day at the weekend shows the Monday the first is due', async () => {
    await open(<PlainOpener />)
    await write('Stage 1', 'Numbers')
    await press(at().getByRole('button', { name: 'Recurring' }))
    await press(at().getByRole('button', { name: 'Every week' }))
    await press(screen.getByRole('option', { name: /^Every working day/ }))
    await press(at().getByRole('button', { name: /^First due/ }))
    await press(screen.getByRole('option', { name: '26 Dec' }))
    expect(at().getByRole('button', { name: 'First due Mon, 28 Dec' })).toBeInTheDocument()
    await press(at().getByRole('button', { name: /^First due/ }))
    await press(screen.getByRole('option', { name: '31 Dec' }))
    expect(at().getByText(/^Opens /).textContent).toBe('Opens Wed, 30 Dec')
  })
  // 27 Dec 2026: production holds a draft of the older page that repeats every Monday until 31 January.
  it('an older draft repeats as it did, its end said, until somebody picks another', async () => {
    sheet = sampleNewTask({ drafts: [{ id: 'd5', title: 'Weekly reel', sub: '', mode: 'recurring', updatedAt: '2026-11-02T02:00:00Z' }] })
    kept = { d5: { id: 'd5', rev: 8, updatedAt: '', data: { v: 1, title: 'Weekly reel', sub: sampleNewTaskSub('CAR'), mode: 'recurring', rule: { freq: 'weekly', days: [1], every: 1, start: '2026-11-02', endMode: 'date', end: '2027-01-31' }, stages: [{ name: 'Post', who: MEI, sla: 1 }] } } }
    await open(<PlainOpener />)
    await press(at().getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: /^Weekly reel/ }))
    const repeat = () => at().getByRole('button', { name: /^Every/ })
    await waitFor(() => expect(repeat()).toHaveTextContent('Every week on Monday until 31 Jan 2027'))
    expect(at().getByRole('button', { name: 'First due Tue, 29 Dec' })).toBeInTheDocument()
    await press(at().getByRole('button', { name: 'One-time' }))
    await press(at().getByRole('button', { name: 'Recurring' }))
    expect(repeat()).toHaveTextContent('until 31 Jan 2027')
    await press(repeat())
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Every week on Monday until 31 Jan 2027', 'Every working day', 'Every weekTue', 'Every 2 weeksTue', 'Every monthDay 29'])
    await press(screen.getByRole('option', { name: /until 31 Jan/ }))
    await press(create())
    expect(made()[0].recur).toEqual({ freq: 'weekly', days: [1], every: 1, start: '2026-11-02', endMode: 'date', end: '2027-01-31' })
  })
  it('…and once another is picked, it is that one', async () => {
    kept = { d5: { id: 'd5', rev: 8, updatedAt: '', data: { v: 1, title: 'Weekly reel', mode: 'recurring', rule: { freq: 'weekly', days: [1, 4], every: 1, start: '2026-11-02', endMode: 'never' }, stages: [] } } }
    localStorage.setItem(`mkt-new-task:login${who}`, 'd5')
    await open(<PlainOpener />)
    await press(await at().findByRole('button', { name: 'Every week on Monday, Thursday' }))
    await press(screen.getByRole('option', { name: /^Every 2 weeks/ }))
    expect(at().getByRole('button', { name: 'Every 2 weeks' })).toBeInTheDocument()
  })
})

describe('the Builder in this window', () => {
  it('a stage’s clip opens it; what is asked for goes with the task; Done and Esc lead back', async () => {
    await open()
    await write('Stage 1', 'Design')
    await press(at().getByRole('button', { name: /^To hand in, Design/ }))
    const builder = screen.getByRole('dialog', { name: 'New workflow' })
    await press(within(builder).getByRole('button', { name: 'To do' }))
    await act(async () => { fireEvent.change(within(builder).getByRole('textbox', { name: 'To do' }), { target: { value: 'Poster artwork' } }) })
    await press(within(builder).getByRole('button', { name: 'Done' }))
    expect(at().getByRole('button', { name: /^To hand in: Poster artwork, Design/ })).toBeInTheDocument()
    await press(at().getByRole('button', { name: /^To hand in: Poster artwork/ }))
    await keys('Escape')
    expect(win()).toBeInTheDocument()
    await write('Task name', 'Poster')
    await press(at().getByRole('button', { name: /^Choose, assignee of Design/ }))
    await press(screen.getByRole('option', { name: /Siti/ }))
    await press(create())
    expect(made()[0].stages[0].form).toMatchObject([{ label: 'Poster artwork', type: 'File', ask: 'photo', req: true, pic: true }])
  })
})

describe('made', () => {
  const ready = async (inside?: React.ReactNode) => {
    const view = await open(inside)
    await write('Task name', 'CNY reels')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    return view
  }
  it('it closes, and the Work List opens with it on top: here it is told, from elsewhere it is opened', async () => {
    const heard = vi.fn()
    window.addEventListener('mkt:made', heard)
    await ready()
    await press(create())
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    expect([heard.mock.calls.length, nav.push.mock.calls.length, sessionStorage.getItem('mkt-made')]).toEqual([1, 0, '["t1"]'])
    window.removeEventListener('mkt:made', heard)
    cleanup()
    who++
    nav.path = '/marketing/calendar'
    actions.createMktTask.mockResolvedValue({ ok: true, id: 's9', track: 'RCR-1', open: 'r9' })
    await ready()
    await press(create())
    expect(nav.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects')
    // A recurring one: its first run, then the task itself.
    expect(sessionStorage.getItem('mkt-made')).toBe('["r9","s9"]')
  })
  it('a page that asked hears of it, and stays', async () => {
    const heard = vi.fn()
    await ready(<Opener how={{ onMade: heard }} />)
    await press(create())
    expect(heard).toHaveBeenCalledExactlyOnceWith([{ id: 't1', track: 'TSK-CAR-2612-020', open: 't1' }])
    expect(nav.push).not.toHaveBeenCalled()
  })
  it('two presses make one', async () => {
    await ready()
    let done: (v: unknown) => void = () => undefined
    actions.createMktTask.mockReturnValue(new Promise(r => { done = r }))
    const by = create()
    await act(async () => { fireEvent.click(by); fireEvent.click(by); fireEvent.keyDown(win(), { key: 'Enter', ctrlKey: true }) })
    // Nor does it close while it is on its way.
    await keys('Escape')
    expect([made().length, win().isConnected]).toEqual([1, true])
    await act(async () => { done({ ok: true, id: 't1', track: 'T', open: 't1' }) })
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
  })
  it('refused, it says why and stands as it was', async () => {
    await ready()
    actions.createMktTask.mockResolvedValueOnce({ ok: false, reason: 'Pick the workflow again: it was saved with other stages.' })
    await press(create())
    expect(screen.getByRole('status')).toHaveTextContent('Pick the workflow again')
    expect(at().getByRole('textbox', { name: 'Task name' })).toHaveValue('CNY reels')
    await press(create())
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
  })
  // 27 Dec 2026: an answer lost on the way made a second task at the next press.
  it('no answer: it is asked once more, from the same draft; the one already made is the one that opens', async () => {
    await ready()
    vi.useFakeTimers()
    actions.createMktTask.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ ok: true, id: 't7', track: 'T7', open: 't7', again: true })
    await press(create())
    expect(made()).toHaveLength(1)
    await wait(700)
    expect(made().map(m => m.draft)).toEqual(['d1', 'd1'])
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    expect(sessionStorage.getItem('mkt-made')).toBe('["t7"]')
  })
  it('none again: said, and however much is typed before the next press, it is asked from what it was first', async () => {
    await ready()
    vi.useFakeTimers()
    actions.createMktTask.mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ ok: true, id: 't7', track: 'T7', open: 't7', again: true })
    await press(create())
    await wait(700)
    expect(screen.getByRole('status')).toHaveTextContent('No answer came back')
    // Its draft went with the task that was made: what is typed since goes on as one of its own, and stays.
    actions.saveMktDraft.mockResolvedValueOnce({ ok: false, reason: 'That draft is not there any more.' })
    await write('Task name', 'CNY reels, two')
    await wait(800)
    expect(actions.saveMktDraft.mock.calls.map(c => c[0])).toEqual([null, 'd1', null])
    await press(create())
    expect(made().map(m => [m.title, m.draft])).toEqual([['CNY reels', 'd1'], ['CNY reels', 'd1'], ['CNY reels, two', 'd1']])
    expect(actions.dropMktDraft).not.toHaveBeenCalled()
  })
  it('its draft could not be kept: an id of the window’s own does; the draft kept since goes with the task', async () => {
    await ready()
    vi.useFakeTimers()
    actions.saveMktDraft.mockResolvedValueOnce({ ok: false, reason: 'You have 30 drafts — discard one to keep another.' })
    actions.createMktTask.mockResolvedValueOnce({ ok: false, reason: 'Try once more' })
    await press(create())
    await press(create())
    const [one, two] = made().map(m => m.draft)
    expect([one, two]).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), one])
    expect(actions.dropMktDraft).toHaveBeenCalledExactlyOnceWith('d1')
  })
  it('made, nothing of it is taken back any more', async () => {
    await open()
    await write('Task name', 'Banner')
    await act(async () => { fireEvent.paste(at().getByRole('textbox', { name: 'Stage 1' }), { clipboardData: { getData: () => 'Copy\nDesign' } }) })
    await press(at().getByRole('button', { name: /^Choose, assignee of Copy/ }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(at().getByRole('button', { name: 'Remove Design' }))
    const undo = screen.getByRole('button', { name: 'Undo' })
    await press(create())
    vi.useFakeTimers()
    if (undo.isConnected) await press(undo)
    await wait(2000)
    expect(actions.saveMktDraft).toHaveBeenCalledTimes(1)
  })
  it('one of its stages asks the PIC, and the company names none: who they are, once', async () => {
    await open(<PlainOpener />)
    await write('Task name', 'Booth')
    await press(at().getByRole('radio', { name: 'Houzs Century' }))
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(at().getByRole('button', { name: 'Add approval, Shoot' }))
    await press(screen.getByRole('option', { name: 'PIC' }))
    await press(create())
    expect(made()).toHaveLength(0)
    const ask = within(screen.getByRole('dialog', { name: 'PIC' }))
    fireEvent.change(ask.getByRole('textbox', { name: 'PIC name' }), { target: { value: 'Mr Lim' } })
    fireEvent.change(ask.getByRole('textbox', { name: 'WhatsApp' }), { target: { value: '019-222 3333' } })
    await press(ask.getByRole('button', { name: 'Create' }))
    expect(made()[0]).toMatchObject({ pic: { name: 'Mr Lim', whatsapp: '019-222 3333' } })
  })
})

describe('what is typed stays', () => {
  it('kept as a draft a moment after the typing stops, only when something is typed; dropped when it is taken out again', async () => {
    await open()
    vi.useFakeTimers()
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await wait(2000)
    expect(actions.saveMktDraft).not.toHaveBeenCalled()
    await write('Task name', 'R')
    await write('Task name', 'Raya')
    await wait(800)
    expect(actions.saveMktDraft).toHaveBeenCalledExactlyOnceWith(null, null, expect.objectContaining({ v: 2, title: 'Raya', flow: REELS }))
    await write('Task name', 'Raya visual')
    await wait(800)
    expect(actions.saveMktDraft).toHaveBeenLastCalledWith('d1', 1, expect.objectContaining({ title: 'Raya visual' }))
    expect(localStorage.getItem(`mkt-new-task:login${who}`)).toBe('d1')
    await write('Task name', '')
    await wait(800)
    expect(actions.dropMktDraft).toHaveBeenCalledExactlyOnceWith('d1')
    expect(localStorage.getItem(`mkt-new-task:login${who}`)).toBeNull()
  })
  it('closed and opened again it stands as it was; one that nothing was typed in begins afresh', async () => {
    await open()
    await write('Task name', 'Raya')
    await write('Stage 1', 'Copy')
    await press(at().getByRole('button', { name: 'Close' }))
    await press(screen.getByText('From a page'))
    expect(await screen.findByDisplayValue('Raya')).toBeInTheDocument()
    expect(stages()).toEqual(['Copy'])
    cleanup()
    who++
    draw(<><Opener /><PlainOpener2 /></>)
    await press(screen.getByText('From a page'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    await press(at().getByRole('button', { name: 'Close' }))
    await press(screen.getByText('Plain'))
    await waitFor(() => expect(at().getByRole('radio', { name: 'Carres' })).not.toBeChecked())
  })
  it('on another day, from this browser’s own draft', async () => {
    localStorage.setItem(`mkt-new-task:login${who}`, 'd7')
    kept = { d7: { id: 'd7', rev: 4, updatedAt: '2026-12-23T09:00:00Z', data: { v: 2, title: 'From yesterday', sub: '', own: { stages: [{ sid: 'saaaaaaa', name: 'Copy', who: { mode: 'assign', cands: [MEI] }, sla: 2 }], canvas: {} } } } }
    await open()
    expect(await screen.findByDisplayValue('From yesterday')).toBeInTheDocument()
    expect(at().getByRole('radio', { name: 'Carres' })).toBeChecked()
    vi.useFakeTimers()
    await write('Task name', 'From yesterday, today')
    await wait(800)
    expect(actions.saveMktDraft).toHaveBeenLastCalledWith('d7', 4, expect.objectContaining({ title: 'From yesterday, today' }))
  })
  // 27 Dec 2026: a draft only looked at was written again, and jumped to the top of the list.
  it('one that is opened and closed again is as it was, also with a company and a day handed to it', async () => {
    kept = { d7: { id: 'd7', rev: 4, updatedAt: '2026-12-23T09:00:00Z', data: { v: 2, title: 'From yesterday', sub: '', own: { stages: [{ sid: 'saaaaaaa', name: 'Copy', who: { mode: 'assign', cands: [MEI] }, sla: 2 }], canvas: {} } } } }
    for (const inside of [<PlainOpener key="a" />, <Opener key="b" />]) {
      cleanup()
      localStorage.setItem(`mkt-new-task:login${who}`, 'd7')
      await open(inside)
      expect(await screen.findByDisplayValue('From yesterday')).toBeInTheDocument()
      await press(at().getByRole('button', { name: 'Close' }))
      await act(async () => { await new Promise(r => setTimeout(r, 0)) })
      who++
    }
    expect([actions.saveMktDraft.mock.calls.length, actions.dropMktDraft.mock.calls.length]).toEqual([0, 0])
  })
  it('a draft whose answer was lost is read back, and gone on from', async () => {
    await open()
    vi.useFakeTimers()
    await write('Task name', 'Raya')
    await wait(800)
    actions.saveMktDraft.mockImplementationOnce(async (_id: string, _rev: number, data: Record<string, unknown>) => {
      kept = { d1: { id: 'd1', rev: 2, updatedAt: '', data: Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(data))).reverse()) } }
      throw new Error('network')
    })
    await write('Task name', 'Raya 2')
    await wait(800)
    await write('Task name', 'Raya 3')
    await wait(800)
    expect(actions.saveMktDraft.mock.calls.map(c => [c[0], c[1]])).toEqual([[null, null], ['d1', 1], ['d1', 2]])
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('one changed in another window meanwhile is never written over: this goes on as one of its own', async () => {
    await open()
    vi.useFakeTimers()
    await write('Task name', 'Raya')
    await wait(800)
    actions.saveMktDraft.mockResolvedValueOnce({ ok: false, reason: 'This draft was changed in another window.' })
    await write('Task name', 'Raya 2')
    await wait(800)
    expect(actions.saveMktDraft.mock.calls.slice(1).map(c => c[0])).toEqual(['d1', null])
  })
  it('the dots: a brief, starting over (and back), the other drafts', async () => {
    sheet = sampleNewTask({ drafts: [{ id: 'd5', title: 'Older one', sub: '', mode: 'task', updatedAt: '2026-12-20T02:00:00Z' }] })
    kept = { d5: { id: 'd5', rev: 1, updatedAt: '', data: { v: 2, title: 'Older one', own: { stages: [], canvas: {} } } } }
    await open()
    await write('Task name', 'Raya')
    await press(at().getByRole('button', { name: 'More' }))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Brief', 'Start over', 'Older one20 Dec'])
    await press(screen.getByRole('menuitem', { name: 'Brief' }))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Brief' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Brief' }), { target: { value: 'Two sizes\nA1 and A3' } })
    await press(within(screen.getByRole('dialog', { name: 'Brief' })).getByRole('button', { name: 'Done' }))
    expect(at().getByRole('button', { name: /^Brief: Two sizes/ })).toHaveTextContent('Two sizes')
    await press(at().getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'Start over' }))
    expect(at().getByRole('textbox', { name: 'Task name' })).toHaveValue('')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(at().getByRole('textbox', { name: 'Task name' })).toHaveValue('Raya')
    await press(at().getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: /^Older one/ }))
    await waitFor(() => expect(at().getByRole('textbox', { name: 'Task name' })).toHaveValue('Older one'))
    // The one left stands on the list now.
    await press(at().getByRole('button', { name: 'More' }))
    expect(screen.getByRole('menuitem', { name: /^Raya/ })).toBeInTheDocument()
  })
})
function PlainOpener2() {
  const open = useNewTask()
  return <button type="button" onClick={() => open()}>Plain</button>
}

describe('what it is made for', () => {
  it('opened from another task: said, and taken off with a press', async () => {
    sheet = sampleNewTask({ from: { id: 'p1', track: 'TSK-CAR-2612-009', title: 'Raya visual', sub: sampleNewTaskSub('CAR') } })
    draw(<FromOpener />)
    await press(screen.getByText('From a page'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(db.rpc).toHaveBeenCalledWith('mkt_new_task', { p_links: { from: 'TSK-CAR-2612-009' } })
    expect(at().getByRole('group', { name: 'Linked' })).toHaveTextContent('Raya visual')
    await press(at().getByRole('button', { name: 'Not from Raya visual' }))
    expect(at().getByRole('group', { name: 'Linked' }).textContent).toBe('In charge')
  })
  it('a campaign: its name stands under the task’s, its company is picked, its day waits; linked once made, or taken off', async () => {
    sheet = sampleNewTask({ about: [{ kind: 'campaign', name: 'Raya sale', sub: sampleNewTaskSub('CAR') }] })
    draw(<CampOpener />)
    await press(screen.getByText('From a campaign'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(db.rpc).toHaveBeenCalledWith('mkt_new_task', { p_links: { campaign: 'c1' } })
    expect(at().getByRole('group', { name: 'Linked' })).toHaveTextContent('Raya sale')
    expect(at().getByRole('radio', { name: 'Carres' })).toBeChecked()
    // 2026-12-27 — the user's own test, point 14: no other company is offered; one stays on it whatever is pressed.
    expect(cos()).toEqual(['Carres'])
    at().getByRole('radio', { name: 'Carres' }).focus()
    await keys('ArrowRight', 'h')
    expect(at().getByRole('radio', { name: 'Carres' })).toBeChecked()
    expect(at().getByRole('button', { name: 'Due Fri, 15 Jan' })).toBeInTheDocument()
    await write('Task name', 'Banner')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(create())
    expect(made()[0]).toMatchObject({ title: 'Banner', links: { campaign: 'c1' }, due: '2027-01-15' })
  })
  it('…taken off, it is for none, and any company’s', async () => {
    sheet = sampleNewTask({ about: [{ kind: 'campaign', name: 'Raya sale', sub: sampleNewTaskSub('CAR') }] })
    draw(<CampOpener />)
    await press(screen.getByText('From a campaign'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    await press(at().getByRole('button', { name: 'Not for Raya sale' }))
    expect(at().getByRole('group', { name: 'Linked' }).textContent).toBe('In charge')
    expect([cos().length, at().getByRole('radio', { name: 'Carres' }).getAttribute('aria-checked')]).toEqual([7, 'true'])
    await press(at().getByRole('radio', { name: 'Houzs Century' }))
    expect(at().getByRole('radio', { name: 'Houzs Century' })).toBeChecked()
    expect(at().getByRole('button', { name: 'Due Fri, 25 Dec' })).toBeInTheDocument()
  })
  it('a product sold: a task for each of its workflows, one after another; what was made stays made when one is refused', async () => {
    sheet = sampleNewTask({ pack: { name: 'Launch pack', every: '', jobs: [REELS, sampleFlowId('Design photo')] } })
    await open()
    expect(at().getAllByRole('radio').map(r => r.dataset.called ?? '').slice(7)).toEqual(['Reels video', 'Design photo'])
    actions.createMktTask.mockResolvedValueOnce({ ok: true, id: 'a', track: 'A', open: 'a' }).mockResolvedValueOnce({ ok: false, reason: 'Try once more' })
    await press(create())
    expect(made().map(m => m.title)).toEqual(['Reels video', 'Design photo'])
    await press(create())
    expect(made().map(m => m.title)).toEqual(['Reels video', 'Design photo', 'Design photo'])
    expect(sessionStorage.getItem('mkt-made')).toBe('["a","t1"]')
    // Each is made from an id of its own, the same at the second press.
    const [a, b, c] = made().map(m => m.draft)
    expect([a === b, b === c]).toEqual([false, true])
    // It is Billing's to begin again: no draft of one's own.
    expect(actions.saveMktDraft).not.toHaveBeenCalled()
  })
  it('…the product stands beside its tasks, and the name on top is the one’s that is open', async () => {
    const PHOTO = sampleFlowId('Design photo')
    sheet = sampleNewTask({ pack: { name: 'Launch pack, Dealers', note: 'Dealers', every: '', jobs: [REELS, PHOTO, PHOTO], parts: [{ flow: REELS, n: 1, of: 1 }, { flow: PHOTO, n: 1, of: 2 }, { flow: PHOTO, n: 2, of: 2 }] } })
    await open()
    const name = () => at().getByRole('textbox', { name: 'Task name' }) as HTMLInputElement
    expect(within(at().getByRole('group', { name: 'Linked' })).getByTitle('Product')).toHaveTextContent('Launch pack, Dealers')
    expect(name().value).toBe('Reels video, Dealers')
    await press(at().getByRole('radio', { name: /^Design photo 2/ }))
    expect(name().value).toBe('Design photo 2, Dealers')
    await write('Task name', 'Hero shot')
    await press(at().getByRole('radio', { name: /^Design photo 1/ }))
    expect(name().value).toBe('Design photo 1, Dealers')
    await press(create())
    expect(made().map(m => m.title)).toEqual(['Reels video, Dealers', 'Design photo 1, Dealers', 'Hero shot'])
  })
  it('…closed after that and opened again at once, it is read anew: what was made is not offered twice', async () => {
    const PHOTO = sampleFlowId('Design photo')
    const pack = (...jobs: string[]) => sampleNewTask({ pack: { name: 'Launch pack', every: '', jobs } })
    const offered = () => at().getAllByRole('radio').map(r => r.dataset.called ?? '').slice(1)
    sheet = pack(REELS, PHOTO)
    draw(<SoldOpener />)
    await press(screen.getByText('From a line'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    // 2026-12-27 — the user's own test, point 6: "从 Billing 开 task 可以换公司，要锁住" — it is sold to that one.
    expect(cos()).toEqual(['Carres'])
    actions.createMktTask.mockResolvedValueOnce({ ok: true, id: 'a', track: 'A', open: 'a' }).mockResolvedValueOnce({ ok: false, reason: 'Try once more' })
    await press(create())
    await press(at().getByRole('button', { name: 'Close' }))
    sheet = pack(PHOTO)
    await press(screen.getByText('From a line'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(offered()).toEqual(['Design photo'])
    expect(db.rpc.mock.calls.filter(c => c[0] === 'mkt_new_task').map(c => c[1])).toEqual([{ p_links: { sold: 'l1' } }, { p_links: { sold: 'l1' } }])
  })
})

// 2026-12-27, the review of #1383.
describe('what it is made for, not as it was', () => {
  const CAR = () => sampleNewTaskSub('CAR')
  const without = (more = {}) => sampleNewTask({ subs: (sampleNewTask().subs as { code: string }[]).filter(s => s.code !== 'CAR'), ...more })
  const draft = (to: object) => ({ id: 'd7', rev: 3, data: { v: 2, title: 'Old stock', sub: CAR(), mode: 'task', flow: REELS, to }, updatedAt: '' })
  /** The plain sheet offers Carres no more; asked for its campaign, it is there. */
  const answers = (whole: Record<string, unknown> | null) => db.rpc.mockImplementation(async (fn: string, args: { p_links?: { campaign?: string } }) =>
    fn === 'mkt_new_draft' ? { data: draft({ campaign: { id: 'c1', name: 'Raya sale', sub: CAR() } }), error: null }
      : args.p_links?.campaign ? (whole ? { data: whole, error: null } : { data: null, error: { message: 'down' } }) : { data: without(), error: null })
  const reopen = async () => {
    localStorage.setItem(`mkt-new-task:login${who}`, 'd7')
    draw(<PlainOpener2 />)
    await press(screen.getByText('Plain'))
  }

  it('a draft for a campaign whose company is offered no more keeps it, and shows it', async () => {
    answers(sampleNewTask())
    await reopen()
    await waitFor(() => expect(cos()).toEqual(['Carres']))
    expect([at().getByRole('radio', { name: 'Carres' }).getAttribute('aria-checked'), at().getByRole('group', { name: 'Linked' }).textContent]).toEqual(['true', 'In chargeRaya sale'])
    await press(create())
    expect(made()[0]).toMatchObject({ sub: CAR(), links: { campaign: 'c1' } })
  })
  it('…one that is not there at all: it is taken off the campaign, and that is said', async () => {
    answers(without())
    await reopen()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Raya sale is not there any more'))
    expect([at().getByRole('group', { name: 'Linked' }).textContent, cos().length, create().title]).toEqual(['In charge', 6, 'Company'])
  })
  it('…and where nobody answered it is asked again, not guessed', async () => {
    answers(null)
    await reopen()
    await waitFor(() => expect(at().getByRole('button', { name: 'Try again' })).toBeInTheDocument())
    answers(sampleNewTask())
    await press(at().getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(cos()).toEqual(['Carres']))
  })
  it('made, and not linked: that is said', async () => {
    sheet = sampleNewTask({ about: [{ kind: 'campaign', name: 'Raya sale', sub: CAR() }] })
    actions.createMktTask.mockResolvedValue({ ok: true, id: 't1', track: 'TSK-HC-2612-020', open: 't1', again: false, unlinked: 'Only a task of Carres goes with this campaign.' })
    draw(<CampOpener />)
    await press(screen.getByText('From a campaign'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    await write('Task name', 'Banner')
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(create())
    expect(screen.queryByRole('dialog', { name: 'New Task' })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('TSK-HC-2612-020: Only a task of Carres goes with this campaign.')
    // It stands until it is read.
    vi.useFakeTimers()
    await wait(60_000)
    expect(screen.getByRole('status')).toHaveTextContent('Only a task of Carres')
    await press(screen.getByRole('button', { name: 'OK' }))
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('a line sold with nothing left to start: what stood half typed is not made for it, and it is said', async () => {
    draw(<><PlainOpener2 /><SoldOpener /></>)
    await press(screen.getByText('Plain'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    await write('Task name', 'Half typed')
    await press(at().getByRole('radio', { name: 'Houzs Century' }))
    await press(at().getByRole('radio', { name: /^Reels video/ }))
    await press(at().getByRole('button', { name: 'Close' }))
    await press(screen.getByText('From a line'))
    await screen.findByRole('radiogroup', { name: 'Company' })
    expect(screen.getByRole('status')).toHaveTextContent('Nothing of it is left to start')
    expect([(at().getByRole('textbox', { name: 'Task name' }) as HTMLInputElement).value, cos().length, at().getByRole('radio', { name: 'Houzs Century' }).getAttribute('aria-checked')]).toEqual(['Half typed', 7, 'true'])
    await press(create())
    expect(made()[0]).toMatchObject({ sub: sampleNewTaskSub('HC'), links: {} })
  })
})
function FromOpener() {
  const open = useNewTask()
  return <button type="button" onClick={() => open({ from: 'TSK-CAR-2612-009' })}>From a page</button>
}
function SoldOpener() {
  const open = useNewTask()
  return <button type="button" onClick={() => open({ sub: 'CAR', sold: 'l1' })}>From a line</button>
}
function CampOpener() {
  const open = useNewTask()
  return <button type="button" onClick={() => open('/marketing/new?campaign=c1&day=2027-01-15')}>From a campaign</button>
}
const sampleNewTaskSub = (code: string) => (sampleNewTask().subs as { id: string; code: string }[]).find(s => s.code === code)!.id
