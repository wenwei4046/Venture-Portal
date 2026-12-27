import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { taskPicks } from '@/lib/marketing/campaigns'
import { minutesFromDoc, newMinutes, picksFromRow, type MinDoc, type MinPatch } from '@/lib/marketing/minutes-doc'
import type { TaskViewer } from '@/lib/marketing/task'
import { mktMates } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleBoard, sampleStaff, SAMPLE_TODAY } from '@/test/mkt-sample'
import { sampleNote, samplePicks } from '@/test/mkt-sample-minutes'

// 2026-12-27 — meeting minutes on a page of their own (Marketing View v2, note 09), drawn with the handoff's: kept as typed, and
// nothing lost by two people at once, by an answer that never came, by a refusal; Done, and what it still waits for; the PIC's
// link; the tasks they are linked to and the ones made of them. What the database does with it: validate-marketing-minutes-v3.mjs.

const acts = vi.hoisted(() => ({ writeMktMinutes: vi.fn(), finishMktMinutes: vi.fn(), stopMktMinutesLink: vi.fn(), linkMktMinutes: vi.fn(), taskFromMinutes: vi.fn(), removeMktMinutes: vi.fn(), restoreMktMinutes: vi.fn() }))
vi.mock('@/lib/marketing/minutes-actions', () => acts)
const taskActs = vi.hoisted(() => ({ deleteMktProject: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => taskActs)
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const db = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => ({ upload: db.upload, remove: db.remove }) } }) }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/marketing/meeting-minutes/x' }))
// The task beside them is a task's own page: TaskPage.test.tsx.
vi.mock('./Beside', () => ({ default: ({ task }: { task: string }) => <aside aria-label="Beside">{task}</aside> }))
const library = vi.hoisted(() => ({ asked: null as null | { co: string | null; kinds: readonly string[]; onDone: (add: unknown[], off: string[], late: string[]) => void } }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))

import { resetToast, useCurrentToast } from '@/components/hrv/toast'
import { DropHost } from '../frame/Drop'
import { forgetTalks } from '../talk/store'
import { goneNow } from '../work/gone'
import { useFresh } from '../work/fresh'
import MinutesPage from './MinutesPage'

type Row = Record<string, unknown>
const board = boardFromRow(sampleBoard())
const picks = taskPicks(board, SAMPLE_NOW)
const mates = mktMates(board)
const subs = board.subs.map(x => ({ id: x.id, code: x.code, name: x.name }))
const ALL: TaskViewer = { edit: true, approve: true, manage: true, create: true }
const NONE: TaskViewer = { edit: false, approve: false, manage: false, create: false }
const id = (name: string) => sampleStaff(name) as string
const KICK = 'MIN-2612-002'

// ── The database ──
/** What `mkt_minutes_whole` answers: null, none are there. */
let rows: Row | null
/** At which count each part was written last. */
let touched: Record<string, number>
/** What is said on them. */
let threads: Row[]
/** An id of its own each time: what the browser remembers of one is no other's. */
let n = 0
const partsOf = ({ vals, open: _, ...rest }: MinPatch) => [...Object.keys(rest).filter(k => ['title', 'on', 'writer', 'people', 'pic'].includes(k)), ...Object.keys(vals ?? {}).map(k => `v:${k}`)]
const stands = () => { const r = rows as Row; return { ok: true as const, code: String(r.code), rev: r.rev as number, status: String(r.status) } }
const BEHIND = { ok: false as const, reason: 'Siti changed these minutes since you opened them.', behind: true }
/** Somebody, here or elsewhere, wrote this: they are a draft again, and another PIC gets a link of their own. */
const lay = (patch: MinPatch) => {
  const { vals, open: _, pic, ...rest } = patch
  const was = rows as Row
  rows = {
    ...was, ...rest, vals: { ...(was.vals as Row), ...vals }, rev: (was.rev as number) + 1, ...(was.status === 'draft' ? {} : { status: 'draft', signed: {} }),
    ...(pic ? { pic: { ...pic, linkCode: null, sentAt: null, reply: null } } : {}),
  }
  for (const k of partsOf(patch)) touched[k] = rows.rev as number
  return stands()
}
/** `mkt_minutes_write`: refused only when that very part was written since it was read — or when they are finished, and nobody pressed
 * Edit. */
const write = async (key: string, rev: number | null, patch: MinPatch & { tasks?: string[] }) => {
  if (rev === null && !rows) {
    rows = { ...sampleNote(KICK), id: key, code: 'MIN-2612-006', rev: 0, status: 'draft', signed: {}, pic: {}, vals: {}, links: [], template: samplePicks()[1] as Row }
    return lay({ title: patch.title, on: patch.on, writer: patch.writer, people: patch.people, vals: patch.vals })
  }
  if (rev !== null && !partsOf(patch).length) return stands()
  if (partsOf(patch).some(k => (touched[k] ?? 0) > (rev ?? 1)) || ((rows as Row).status !== 'draft' && !patch.open)) return BEHIND
  return lay(patch)
}
/** Siti pressed Done, somewhere else: each time is another. */
const siti = (more: Row = {}) => {
  const rev = ((rows as Row).rev as number) + 1
  rows = { ...(rows as Row), rev, status: 'sent', signed: { by: { name: 'Siti', staff: id('Siti'), at: `2026-12-24T17:${10 + rev}:00+08:00` } }, ...more }
}
/** The words sent, save by save. */
const sent = () => acts.writeMktMinutes.mock.calls.map(c => c[2])

const Toast = () => <p data-testid="toast">{useCurrentToast()?.message}</p>
const Fresh = () => <p data-testid="fresh">{useFresh()}</p>
const drawn = (doc: MinDoc, can: TaskViewer, write_ = false, me: { id: string; name: string } | null = null, cos: Parameters<typeof MinutesPage>[0]['subs'] = subs) => (
  <DropHost><MinutesPage key={doc.id} initial={doc} write={write_} picks={picks} mates={mates} me={me} subs={cos} can={can} at={SAMPLE_NOW.toISOString()} /></DropHost>
)
/** One of the sample's, being written unless `over` says otherwise. */
const draw = (code = KICK, over: Row = { status: 'draft', signed: {} }, can = ALL, write_ = false) => {
  rows = { ...sampleNote(code, over), id: `min-${n}` }
  return render(drawn(minutesFromDoc(rows) as MinDoc, can, write_))
}
const NEW = { me: id('Mei'), team: mates.map(m => m.id), today: SAMPLE_TODAY, links: [], camps: [], picFor: null }
const drawNew = (over = {}, me: { id: string; name: string } | null = null, pick = picksFromRow(samplePicks())[1]) => {
  rows = null
  return render(drawn(newMinutes(`min-${n}`, pick, { ...NEW, ...over }), ALL, false, me))
}
/** They are opened once more, as they stand now. */
const drawAgain = () => render(drawn(minutesFromDoc(rows) as MinDoc, ALL))
const press = async (el: Element, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const field = (name: string | RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const section = (name: string) => screen.getByRole('region', { name })
const said = () => screen.queryByRole('status')?.textContent
const undo = () => press(screen.getByRole('button', { name: 'Undo' }))
const words = (name: string, what: string) => within(section(name)).queryAllByRole('textbox', { name: new RegExp(`^${what}`) }).map(x => (x as HTMLInputElement).value)

beforeEach(() => {
  n += 1
  touched = {}
  threads = []
  forgetTalks()
  vi.useFakeTimers({ now: SAMPLE_NOW, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { f(0); return 0 })
  for (const f of [...Object.values(acts), ...Object.values(taskActs), ...Object.values(talk), ...Object.values(db), ...Object.values(router)]) f.mockReset()
  talk.writeMktTalk.mockResolvedValue({ ok: true, talk: null })
  acts.writeMktMinutes.mockImplementation(write)
  acts.finishMktMinutes.mockImplementation(async (_id: string, rev: number, pic: { name: string; wa: string } | null) => {
    const was = rows as Row
    if (rev !== was.rev) return BEHIND
    // Opened, and nothing was changed: signed and approved as they are.
    if (was.status !== 'draft' && (!pic || pic.wa === (was.pic as Row).wa)) return stands()
    const by = { name: 'Mei', staff: id('Mei'), at: '2026-12-24T17:05:00+08:00' }
    rows = { ...was, rev: rev + 1, status: pic ? 'sent' : 'completed', signed: { by }, pic: pic ? { name: pic.name, wa: pic.wa, linkCode: 'c'.repeat(32), sentAt: by.at, reply: null } : {} }
    return stands()
  })
  for (const f of [acts.linkMktMinutes, acts.removeMktMinutes, taskActs.deleteMktProject]) f.mockResolvedValue({ ok: true })
  db.rpc.mockImplementation(async (fn: string, a?: { p_key?: string }) => ({
    data: fn === 'mkt_minutes_whole' ? rows : fn === 'mkt_talk' ? { doc: { kind: 'minutes', id: `min-${n}`, code: a?.p_key, name: 'x' }, user: 'login', me: id('Mei'), people: [], threads } : [], error: null,
  }))
  db.upload.mockResolvedValue({ error: null })
  db.remove.mockResolvedValue({ error: null })
  sessionStorage.clear()
  resetToast()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('every change is kept at once', () => {
  it('words a moment after the typing stops, that section alone; the other pages hear of them once the page is left', async () => {
    draw()
    type(field('Objective'), 'Sell 150')
    await pass(500)
    type(field('Objective'), 'Sell 150 sofas')
    await pass(700)
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
    await pass(200)
    expect(acts.writeMktMinutes.mock.calls).toEqual([[`min-${n}`, 4, { vals: { Objective: 'Sell 150 sofas' } }, true]])
    fireEvent.blur(field('Objective'))
    await pass(0)
    expect(acts.writeMktMinutes).toHaveBeenLastCalledWith(`min-${n}`, 5, {}, false)
  })

  it('a pick at once: the day, who writes, who was there', async () => {
    draw()
    await press(within(screen.getByRole('region', { name: 'Assignee' })).getByRole('button'))
    await press(screen.getByRole('option', { name: /Siti/ }))
    await pass(0)
    await press(screen.getByRole('button', { name: /14 Dec/ }))
    await press(screen.getByRole('option', { name: '16 Dec' }))
    await pass(0)
    await press(within(section('People')).getByRole('button', { name: /Ali/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Aina/ }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Ali/ }))
    await pass(0)
    expect(sent().slice(0, 2)).toEqual([{ writer: id('Siti') }, { on: '2026-12-16' }])
    expect((rows as Row).people).toEqual([id('Jason'), id('Mei'), id('Rachel'), id('Aina')])
  })

  it('one that is not taken is said and waits on the screen; it holds nothing else back', async () => {
    acts.writeMktMinutes.mockImplementation(async (key: string, rev: number, patch: MinPatch) =>
      (patch.vals && 'Objective' in patch.vals ? { ok: false, bad: true, reason: '"Objective" is too long.' } : write(key, rev, patch)))
    draw()
    type(field('Objective'), 'Too long')
    type(field('Budget'), 'RM 4,000')
    await pass(900)
    expect([said(), field('Objective').value]).toEqual(['"Objective" is too long.', 'Too long'])
    expect(((rows as Row).vals as Row).Budget).toBe('RM 4,000')
    type(field('Budget'), 'RM 5,000')
    await pass(900)
    expect([sent().at(-1), ((rows as Row).vals as Row).Budget]).toEqual([{ vals: { Budget: 'RM 5,000' } }, 'RM 5,000'])
  })
})

describe('a list', () => {
  const at = () => (document.activeElement as HTMLInputElement | null)?.getAttribute('aria-label')

  it('Enter starts the next line, Backspace takes an empty one away; a blank one is never sent', async () => {
    draw()
    const first = field('Decision 1')
    first.focus()
    fireEvent.keyDown(first, { key: 'Enter' })
    expect([words('Decisions', 'Decision'), at()]).toEqual([['The reel goes live on 29 Dec', '', 'Kelvin approves within one day'], 'Decision 2'])
    // One stands there already: Enter goes to it.
    first.focus()
    fireEvent.keyDown(first, { key: 'Enter' })
    expect([words('Decisions', 'Decision').length, at()]).toEqual([3, 'Decision 2'])
    await pass(900)
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
    fireEvent.keyDown(field('Decision 2'), { key: 'Backspace' })
    expect([words('Decisions', 'Decision').length, at()]).toEqual([2, 'Decision 1'])
    // With a word on it, and while Chinese is being composed, the keys are the field's own.
    fireEvent.keyDown(field('Decision 2'), { key: 'Backspace' })
    fireEvent.keyDown(field('Decision 1'), { key: 'Enter', isComposing: true })
    expect(words('Decisions', 'Decision')).toHaveLength(2)
  })

  it('a line taken off is said, and put back where it was — beside what was written meanwhile', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Remove line 1' }))
    await pass(0)
    expect([said(), words('Decisions', 'Decision'), sent()]).toEqual(['RemovedUndo', ['Kelvin approves within one day'], [{ vals: { Decisions: { rows: [['Kelvin approves within one day']], ids: ['d1'] } } }]])
    type(field('Decision 1'), 'Kelvin approves within a day')
    await undo()
    await pass(900)
    expect(((rows as Row).vals as Row).Decisions).toEqual({ rows: [['The reel goes live on 29 Dec'], ['Kelvin approves within a day']], ids: ['d0', 'd1'] })
    // An empty one goes without a word.
    await press(within(section('Decisions')).getByRole('button', { name: 'Decision' }))
    await press(screen.getByRole('button', { name: 'Remove line 3' }))
    expect(words('Decisions', 'Decision')).toHaveLength(2)
  })

  it('a list pasted on an empty line is that many lines, without its bullets', async () => {
    draw()
    await press(within(section('Decisions')).getByRole('button', { name: 'Decision' }))
    const last = field('Decision 3')
    expect(document.activeElement).toBe(last)
    const paste = createEvent.paste(last, { clipboardData: { getData: () => '1. No price in the reel\r\n• Two captions\n\n- Post at 8 pm' } })
    fireEvent(last, paste)
    expect(words('Decisions', 'Decision').slice(2)).toEqual(['No price in the reel', 'Two captions', 'Post at 8 pm'])
  })
})

describe('two people at once', () => {
  it('what somebody else writes comes in under what is being typed here', async () => {
    draw()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    lay({ vals: { Budget: 'RM 9,000' }, people: [id('Siti')] })
    await pass(15_000)
    expect([field('Budget').value, field('Objective').value]).toEqual(['RM 9,000', 'Sell 150'])
    expect(within(section('People')).getByText('Siti')).toBeInTheDocument()
  })

  it('…at the same count too: what the database left out as they were made', async () => {
    draw()
    rows = { ...(rows as Row), people: [id('Siti')] }
    await pass(15_000)
    expect(within(section('People')).getByRole('button').textContent).toBe('SSiti')
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
  })

  it('both on the same section: read again, put together and sent once more — both stand', async () => {
    draw()
    lay({ vals: { Decisions: { rows: [['The reel goes live on 28 Dec'], ['Kelvin approves within one day'], ['Siti calls Kelvin']], ids: ['d0', 'd1', 'x9'] } } })
    type(field('Decision 2'), 'Kelvin approves the same day')
    await pass(900)
    const all = [['The reel goes live on 28 Dec'], ['Kelvin approves the same day'], ['Siti calls Kelvin']]
    expect(((rows as Row).vals as Row).Decisions).toEqual({ rows: all, ids: ['d0', 'd1', 'x9'] })
    expect([words('Decisions', 'Decision'), said()]).toEqual([all.flat(), undefined])
    expect(acts.writeMktMinutes.mock.calls.map(c => c[1])).toEqual([4, 5])
  })

  it('…and where they could not be read again just then, it goes with the next look: nobody has to type once more', async () => {
    draw()
    lay({ vals: { Budget: 'RM 9,000 for ads, inside the monthly package.' } })
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    type(field('Budget'), 'RM 3,000 for ads, inside the monthly package. Ask Kelvin.')
    await pass(900)
    expect([said(), acts.writeMktMinutes.mock.calls.length]).toEqual(['It could not be saved. Please try again.', 1])
    await pass(15_000)
    const both = 'RM 9,000 for ads, inside the monthly package. Ask Kelvin.'
    expect([((rows as Row).vals as Row).Budget, field('Budget').value]).toEqual([both, both])
  })

  it('the same words written by both: neither is lost', async () => {
    draw()
    lay({ vals: { Objective: 'Sell 120 sofa subscriptions before Chinese New Year. In Penang too.' } })
    type(field('Objective'), 'First: Sell 120 sofa subscriptions before Chinese New Year.')
    await pass(900)
    expect(((rows as Row).vals as Row).Objective).toBe('First: Sell 120 sofa subscriptions before Chinese New Year. In Penang too.')
    expect(field('Objective').value).toBe('First: Sell 120 sofa subscriptions before Chinese New Year. In Penang too.')
  })

  it('finished by somebody else, they are read — but a word being written stays on the screen', async () => {
    draw()
    siti({ status: 'completed' })
    field('Objective').focus()
    await pass(15_000)
    expect([said(), !!screen.queryByRole('textbox', { name: 'Objective' })]).toEqual(['Siti finished these minutes', true])
    cleanup()
    n += 1
    draw()
    siti({ status: 'completed' })
    await pass(15_000)
    expect(screen.queryByRole('textbox', { name: 'Objective' })).toBeNull()
  })

  // Mei's page held count 7 with the old Objective, and wrote it over Siti's.
  it('what somebody else wrote and could not be read is never written over: it is read before anything goes there', async () => {
    draw()
    lay({ vals: { Objective: 'Siti: sell 200' } })
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    type(field('Budget'), 'RM 9,000')
    await pass(900)
    // Hers is kept; Siti's words could not be read.
    expect([(rows as Row).rev, field('Objective').value]).toEqual([6, 'Sell 120 sofa subscriptions before Chinese New Year.'])
    type(field('Objective'), 'Sell 120 sofa subscriptions before Chinese New Year. Mei too.')
    await pass(900)
    const kept = String(((rows as Row).vals as Row).Objective)
    expect([kept.includes('Siti: sell 200'), kept.includes('Mei too.'), field('Objective').value === kept]).toEqual([true, true, true])
    expect(((rows as Row).vals as Row).Budget).toBe('RM 9,000')
  })

  it('…and stands there with the next look', async () => {
    draw()
    lay({ vals: { Objective: 'Siti: sell 200' } })
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    type(field('Budget'), 'RM 9,000')
    await pass(900)
    await pass(15_000)
    expect([field('Objective').value, field('Budget').value]).toEqual(['Siti: sell 200', 'RM 9,000'])
  })

  it('deleted by somebody else: said, and nothing more is written', async () => {
    draw()
    rows = null
    await pass(15_000)
    expect([!!screen.getByText('These minutes were deleted.'), screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'More' })]).toEqual([true, null, null])
  })
})

describe('an answer that never came', () => {
  it('is looked up before anything else is sent: what had arrived is not written twice', async () => {
    draw()
    // It arrived; only the answer was lost.
    acts.writeMktMinutes.mockImplementationOnce(async (key: string, rev: number, patch: MinPatch) => { await write(key, rev, patch); throw new Error('Failed to fetch') })
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect(said()).toBe('It could not be saved. Please try again.')
    type(field('Budget'), 'RM 4,000')
    await pass(6000)
    expect(acts.writeMktMinutes.mock.calls.map(c => [c[1], c[2]])).toEqual([[4, { vals: { Objective: 'Sell 150' } }], [5, { vals: { Budget: 'RM 4,000' } }]])
    expect((rows as Row).vals).toMatchObject({ Objective: 'Sell 150', Budget: 'RM 4,000' })
  })

  it('had not arrived: it goes again', async () => {
    draw()
    acts.writeMktMinutes.mockRejectedValueOnce(new Error('Failed to fetch'))
    type(field('Objective'), 'Sell 150')
    await pass(900)
    await pass(6000)
    expect(((rows as Row).vals as Row).Objective).toBe('Sell 150')
    expect(acts.writeMktMinutes).toHaveBeenCalledTimes(2)
  })

  it('left while it could not be kept: it stands there when they are opened next, and is kept', async () => {
    const { unmount } = draw()
    render(<Toast />)
    acts.writeMktMinutes.mockRejectedValue(new Error('Failed to fetch'))
    type(field('Objective'), 'Sell 150')
    await pass(900)
    unmount()
    await pass(0)
    acts.writeMktMinutes.mockImplementation(write)
    render(drawn(minutesFromDoc(rows) as MinDoc, ALL))
    expect(field('Objective').value).toBe('Sell 150')
    await pass(7000)
    expect(((rows as Row).vals as Row).Objective).toBe('Sell 150')
  })
})

// A word, or a photo, that came in after Done opened them again by itself: whoever had signed, and the PIC, were asked once more.
describe('finished while something was still on its way', () => {
  const waits = () => screen.queryByRole('group', { name: 'Not in them yet' })
  const signed = () => ((rows as Row).signed as { by?: { name: string } }).by?.name

  it('Siti’s signature stands; what was typed here since waits, and goes in only when it is said', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect([signed(), (rows as Row).status, ((rows as Row).vals as Row).Objective]).toEqual(['Siti', 'sent', 'Sell 120 sofa subscriptions before Chinese New Year.'])
    expect([waits()?.textContent, field('Objective').value, screen.queryByRole('button', { name: 'Done' })]).toEqual(['Siti finished these minutes. What was added since is not in them.Leave it outAdd it', 'Sell 150', null])
    // Nor by itself, however long it waits.
    await pass(60_000)
    expect(acts.writeMktMinutes).toHaveBeenCalledTimes(1)
    await press(screen.getByRole('button', { name: 'Add it' }))
    await pass(0)
    expect(sent().at(-1)).toEqual({ vals: { Objective: 'Sell 150' }, open: true })
    expect([(rows as Row).status, ((rows as Row).vals as Row).Objective, waits(), !!screen.getByRole('button', { name: 'Done' })]).toEqual(['draft', 'Sell 150', null, true])
  })

  // Edit was for the signatures it was pressed on: whoever signed after it was asked once more, unasked.
  it('put in, its answer lost, and signed by Siti once more: her signature stands, the next word waits', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    acts.writeMktMinutes.mockImplementationOnce(async (...a: Parameters<typeof write>) => { await write(...a); throw new Error('Failed to fetch') })
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } })
    await press(screen.getByRole('button', { name: 'Add it' }))
    await pass(0)
    expect([(rows as Row).status, ((rows as Row).vals as Row).Objective]).toEqual(['draft', 'Sell 150'])
    siti()
    type(field('Objective'), 'Sell 150 by Sunday')
    await pass(20_000)
    expect([signed(), (rows as Row).status, ((rows as Row).vals as Row).Objective, !!waits(), field('Objective').value]).toEqual(['Siti', 'sent', 'Sell 150', true, 'Sell 150 by Sunday'])
    await press(screen.getByRole('button', { name: 'Add it' }))
    await pass(0)
    expect([(rows as Row).status, ((rows as Row).vals as Row).Objective]).toEqual(['draft', 'Sell 150 by Sunday'])
  })

  it('Edit pressed, and approved by the PIC before a word was typed: the approval stands, and that is said', async () => {
    draw(KICK, {}, ALL, true)
    field('Objective').focus()
    rows = { ...(rows as Row), status: 'completed', signed: { ...((rows as Row).signed as Row), pic: { name: 'KELVIN TAN', at: '2026-12-24T18:00:00+08:00' } } }
    await pass(15_000)
    expect(said()).toBe('Kelvin Tan approved these minutes')
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect([(rows as Row).status, Object.keys((rows as Row).signed as Row), waits()?.textContent]).toEqual(['completed', ['by', 'pic'], 'Kelvin Tan approved these minutes. What was added since is not in them.Leave it outAdd it'])
  })

  it('left out: they are read as they were finished — with a way back for as long as it is said', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    await press(screen.getByRole('button', { name: 'Leave it out' }))
    expect([said(), screen.queryByRole('textbox'), waits(), !!screen.getByText('Sell 120 sofa subscriptions before Chinese New Year.')]).toEqual(['Left outUndo', null, null, true])
    await undo()
    await pass(0)
    expect([field('Objective').value, !!waits(), signed()]).toEqual(['Sell 150', true, 'Siti'])
  })

  it('opened again by somebody else meanwhile, they take it: nobody has to press anything', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect(!!waits()).toBe(true)
    lay({ vals: { Budget: 'RM 9,000' }, open: true })
    await pass(15_000)
    expect([waits(), (rows as Row).vals]).toEqual([null, expect.objectContaining({ Objective: 'Sell 150', Budget: 'RM 9,000' })])
    expect(sent().at(-1)).toEqual({ vals: { Objective: 'Sell 150' } })
  })

  it('left out, and taken back once somebody else has written on: theirs stands', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    await press(screen.getByRole('button', { name: 'Leave it out' }))
    lay({ vals: { Budget: 'RM 9,000' }, open: true })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await pass(0)
    await undo()
    await pass(0)
    expect((rows as Row).vals).toMatchObject({ Objective: 'Sell 150', Budget: 'RM 9,000' })
  })

  it('words that could not be kept, opened again once the PIC has approved: they wait, and wipe nothing', async () => {
    const { unmount } = draw()
    acts.writeMktMinutes.mockRejectedValue(new Error('Failed to fetch'))
    type(field('Objective'), 'Sell 150')
    await pass(900)
    unmount()
    await pass(0)
    acts.writeMktMinutes.mockImplementation(write)
    siti({ status: 'completed' })
    rows = { ...(rows as Row), signed: { ...((rows as Row).signed as Row), pic: { name: 'Kelvin Tan', at: '2026-12-24T18:00:00+08:00' } } }
    acts.writeMktMinutes.mockClear()
    drawAgain()
    await pass(20_000)
    expect([acts.writeMktMinutes.mock.calls.length, (rows as Row).status, Object.keys((rows as Row).signed as Row), !!waits(), field('Objective').value]).toEqual([0, 'completed', ['by', 'pic'], true, 'Sell 150'])
  })

  /** A photo on its way, until it is let land. */
  const picture = async () => {
    const land: (() => void)[] = []
    db.upload.mockImplementation(() => new Promise(r => { land.push(() => r({ error: null })) }))
    const { unmount } = draw('MIN-2612-003')
    const into = section('Reference')
    await press(within(into).getByRole('button', { name: 'Add photo to Reference' }))
    await press(screen.getByRole('menuitem', { name: 'Upload' }))
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload'), { target: { files: [new File(['x'], 'Lamp.pdf', { type: 'application/pdf' })] } }) })
    await pass(0)
    return { unmount, land: async () => { await act(async () => { land.shift()?.() }); await pass(0) } }
  }
  const reference = () => (((rows as Row).vals as Row).Reference as Row[]).map(x => x.name)

  it('Done waits for a photo on its way, and signs it along', async () => {
    const { land } = await picture()
    await press(screen.getByRole('button', { name: 'Done' }))
    await pass(5000)
    expect(acts.finishMktMinutes).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Uploading' }) as HTMLButtonElement).disabled).toBe(true)
    await land()
    expect(reference()).toEqual(['Bedroom, evening light.jpg', 'Headboard close-up.jpg', 'Lamp.pdf'])
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5, { name: 'Kelvin Tan', wa: '012-345 6789' })
    await pass(20_000)
    expect((rows as Row).status).toBe('sent')
  })

  it('one that does not arrive is said, and they are not done without it unasked', async () => {
    draw('MIN-2612-003')
    let refuse = () => undefined as void
    db.upload.mockImplementation(() => new Promise(r => { refuse = () => r({ error: { message: 'The file is too large.' } }) }))
    await press(within(section('Reference')).getByRole('button', { name: 'Add photo to Reference' }))
    await press(screen.getByRole('menuitem', { name: 'Upload' }))
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload'), { target: { files: [new File(['x'], 'Lamp.pdf', { type: 'application/pdf' })] } }) })
    await pass(0)
    await press(screen.getByRole('button', { name: 'Done' }))
    await act(async () => { refuse() })
    await pass(0)
    expect([acts.finishMktMinutes.mock.calls.length, said(), (screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled]).toEqual([0, 'The file is too large.', false])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect(acts.finishMktMinutes).toHaveBeenCalledTimes(1)
  })

  it('one that lands once the page was left, on minutes finished since: they stay finished, it is said, and it waits', async () => {
    const { unmount, land } = await picture()
    render(<Toast />)
    unmount()
    siti({ status: 'completed' })
    await land()
    expect([(rows as Row).status, signed(), reference()]).toEqual(['completed', 'Siti', ['Bedroom, evening light.jpg', 'Headboard close-up.jpg']])
    expect(screen.getByTestId('toast').textContent).toContain('They were finished meanwhile. What was added since is not in them.')
    drawAgain()
    await pass(0)
    expect([!!waits(), [...section('Reference').querySelectorAll<HTMLElement>('[data-shot] > :first-child')].map(x => x.title).at(-1)]).toEqual([true, 'Lamp.pdf'])
  })
})

describe('something the database does not take', () => {
  /** The day alone is refused. */
  const noDay = () => acts.writeMktMinutes.mockImplementation(async (key: string, rev: number | null, patch: MinPatch) => (patch.on ? { ok: false, bad: true, reason: 'Pick the day of the meeting.' } : write(key, rev, patch)))

  it('Done says it again, each time it is pressed; everything else still goes', async () => {
    noDay()
    draw()
    await press(screen.getByRole('button', { name: /14 Dec/ }))
    await press(screen.getByRole('option', { name: '16 Dec' }))
    await pass(0)
    expect(said()).toBe('Pick the day of the meeting.')
    for (let i = 0; i < 2; i++) {
      await pass(4000)
      expect(said()).toBeUndefined()
      await press(screen.getByRole('button', { name: 'Done' }))
      expect([said(), acts.finishMktMinutes.mock.calls.length]).toEqual(['Pick the day of the meeting.', 0])
    }
    // An action item is a task all the same: its own section is there.
    acts.taskFromMinutes.mockResolvedValue({ ok: true, id: 'p-new', track: 'TSK-CAR-2612-030', title: 'Script', sub: 'co-CAR' })
    type(field('What, row 1'), 'Script, first cut')
    await press(screen.getByRole('button', { name: 'Make Script, first cut a task' }))
    expect(acts.taskFromMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 'f0', 'co-CAR')
    expect((((rows as Row).vals as Row)['Action items'] as { rows: string[][] }).rows[0][0]).toBe('Script, first cut')
    // Taken by then, it goes with Done.
    acts.writeMktMinutes.mockImplementation(write)
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([(rows as Row).on, acts.finishMktMinutes.mock.calls.length]).toEqual(['2026-12-16', 1])
  })

  it('on new ones too: they are made without it, and with everything else', async () => {
    acts.writeMktMinutes.mockImplementation(async (key: string, rev: number | null, patch: MinPatch) =>
      (patch.vals && 'Objective' in patch.vals ? { ok: false, bad: true, reason: '"Objective" is too long.' } : write(key, rev, patch)))
    drawNew()
    type(field('Objective'), 'Too long')
    type(field('Budget'), 'RM 4,000')
    type(field('Title'), 'Raya kickoff')
    await pass(900)
    expect([said(), field('Objective').value, screen.getByText('MIN-2612-006').tagName]).toEqual(['"Objective" is too long.', 'Too long', 'SMALL'])
    expect([(rows as Row).title, (rows as Row).people, ((rows as Row).vals as Row).Budget, 'Objective' in ((rows as Row).vals as Row)]).toEqual(['Raya kickoff', [id('Mei')], 'RM 4,000', false])
    expect(((rows as Row).vals as Record<string, { rows: string[][] }>).Discussion.rows).toEqual([['Look and tone', ''], ['Where to shoot', '']])
  })
})

// A director, or Finance, may be open to Marketing and is on nobody's team there.
describe('somebody who is not on the team', () => {
  const ME = { id: 'off-1', name: 'MOK YEE LING' }
  const people = () => within(section('People')).getByRole('button')
  const list = () => screen.getAllByRole('menuitemcheckbox').filter(x => x.textContent?.includes('Mok')).map(x => x.getAttribute('aria-checked'))

  it('writes new minutes by name, was there, and can say that they were not', async () => {
    drawNew({ me: ME.id, name: ME.name }, ME)
    expect([within(screen.getByRole('region', { name: 'Assignee' })).getByRole('button').textContent, people().textContent]).toEqual(['MMok Yee Ling', 'MMok Yee Ling'])
    await press(people())
    expect(list()).toEqual(['true'])
    await press(screen.getByRole('menuitemcheckbox', { name: /Mok Yee Ling/ }))
    expect(list()).toEqual(['false'])
    await pass(0)
    expect([(rows as Row).writer, (rows as Row).people]).toEqual([ME.id, []])
    // Given to somebody on the team, and taken back.
    await press(within(screen.getByRole('region', { name: 'Assignee' })).getByRole('button'))
    await press(screen.getByRole('option', { name: /Siti/ }))
    await press(within(screen.getByRole('region', { name: 'Assignee' })).getByRole('button'))
    expect(screen.getByRole('option', { name: /Mok Yee Ling/ })).toBeInTheDocument()
  })

  it('whoever has left since is named in them, and can be taken off', async () => {
    draw(KICK, { status: 'draft', signed: {}, people: ['gone-1', id('Mei')], names: { 'gone-1': 'LIM SOO HAN', [id('Mei')]: 'Mei' } })
    expect(people().textContent).toBe('LLim Soo HanMMei')
    await press(people())
    await press(screen.getByRole('menuitemcheckbox', { name: /Lim Soo Han/ }))
    await pass(0)
    expect(sent()).toEqual([{ people: [id('Mei')] }])
  })

  it('new minutes start without whoever is always there on the template and has left', () => {
    const [, pick] = picksFromRow(samplePicks())
    drawNew({}, null, { ...pick, people: ['gone-1', id('Siti')] })
    expect(people().textContent).toBe('SSiti')
  })
})

describe('new ones', () => {
  it('are nowhere until something is changed on them; then they are made whole, and are read from there', async () => {
    const state = vi.spyOn(window.history, 'replaceState')
    const { unmount } = drawNew()
    expect([field('Title').value, document.activeElement]).toEqual(['Kickoff', field('Title')])
    expect(words('Discussion', 'Topic')).toEqual(['Look and tone', 'Where to shoot'])
    unmount()
    await pass(1000)
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
    n += 1
    drawNew()
    type(field('Title'), 'Raya kickoff')
    await pass(900)
    expect(acts.writeMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, null, {
      template: 'form-kickoff', version: 1, tasks: [], campaign: null, title: 'Raya kickoff', on: SAMPLE_TODAY, writer: id('Mei'), people: [id('Mei')],
      vals: { Discussion: { rows: [['Look and tone', ''], ['Where to shoot', '']], ids: [expect.any(String), expect.any(String)] } },
    }, true)
    expect(state).toHaveBeenLastCalledWith(null, '', '/marketing/meeting-minutes/x')
    expect(screen.getByText('MIN-2612-006')).toBeInTheDocument()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect(acts.writeMktMinutes).toHaveBeenLastCalledWith(`min-${n}`, 1, { vals: { Objective: 'Sell 150' } }, true)
    state.mockRestore()
  })

  it('made with the task they are linked to: a press on a task makes them', async () => {
    drawNew()
    await press(screen.getByRole('button', { name: 'Link a task' }))
    const [task] = picks
    await press(screen.getByRole('menuitemcheckbox', { name: new RegExp(task.name) }))
    await pass(0)
    expect(acts.writeMktMinutes.mock.calls[0][2].tasks).toEqual([task.id])
    // Asked once more: linked is linked.
    expect(acts.linkMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, task.id, true)
  })

  it('…and one pressed while they are being made is linked too', async () => {
    drawNew()
    let make = () => undefined as void
    acts.writeMktMinutes.mockImplementationOnce((key: string, rev: number | null, patch: MinPatch) => new Promise(r => { make = () => r(write(key, rev, patch)) }))
    type(field('Title'), 'Raya kickoff')
    await pass(900)
    const [task] = picks
    acts.linkMktMinutes.mockImplementation(async () => { rows = { ...(rows as Row), links: [{ id: task.id, trackId: task.code, title: task.name, sub: 'co-CAR', item: null }] }; return { ok: true } })
    await press(screen.getByRole('button', { name: 'Link a task' }))
    await press(screen.getByRole('menuitemcheckbox', { name: new RegExp(task.name) }))
    await pass(0)
    expect(acts.linkMktMinutes).not.toHaveBeenCalled()
    await act(async () => { make() })
    await pass(0)
    expect(acts.writeMktMinutes.mock.calls[0][2].tasks).toEqual([])
    expect(acts.linkMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, task.id, true)
    expect(section('Tasks').querySelector(`[data-link="${task.id}"]`)).not.toBeNull()
  })

  it('not made before the page was left: come back to, the words stand there, no line of the template twice', async () => {
    const { unmount } = drawNew()
    render(<Toast />)
    acts.writeMktMinutes.mockRejectedValue(new Error('Failed to fetch'))
    type(field('Title'), 'Raya kickoff')
    type(field('Topic 1'), 'Look, tone and price')
    await pass(900)
    unmount()
    await pass(0)
    acts.writeMktMinutes.mockImplementation(write)
    drawNew()
    expect([field('Title').value, words('Discussion', 'Topic')]).toEqual(['Raya kickoff', ['Look, tone and price', 'Where to shoot']])
    await pass(7000)
    expect([(rows as Row).title, ((rows as Row).vals as Record<string, { rows: string[][] }>).Discussion.rows]).toEqual(['Raya kickoff', [['Look, tone and price', ''], ['Where to shoot', '']]])
  })
})

describe('Done', () => {
  const done = () => press(screen.getByRole('button', { name: 'Done' }))

  it('leads to what is missing, and signs nothing until it is there', async () => {
    draw(KICK, { status: 'draft', signed: {}, vals: { Objective: 'Sell 150' } })
    const into = vi.fn()
    Element.prototype.scrollIntoView = into
    await done()
    expect(acts.finishMktMinutes).not.toHaveBeenCalled()
    expect([(into.mock.contexts[0] as HTMLElement).dataset.name, document.activeElement?.closest('section')?.dataset.name]).toEqual(['Deliverables', 'Deliverables'])
    // Every section that has to be filled in has its star; what is hidden from the PIC says so.
    expect(screen.getAllByRole('img', { name: 'Has to be filled in' }).map(x => x.closest('section')?.dataset.name)).toEqual(['Objective', 'Deliverables', 'Decisions', 'Action items'])
    expect(within(section('Budget')).getByRole('img', { name: 'Hidden from the PIC' })).toBeInTheDocument()
  })

  it('signs them, sends the PIC their link, and they are read', async () => {
    draw()
    type(field('Objective'), 'Sell 150')
    await done()
    // What was typed goes first; then they are signed on the count it left.
    expect(sent()).toEqual([{ vals: { Objective: 'Sell 150' } }])
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5, { name: 'Kelvin Tan', wa: '012-345 6789' })
    expect([screen.queryByRole('textbox'), router.push.mock.calls.length]).toEqual([null, 0])
    expect(within(section('Signatures')).getAllByRole('listitem').map(x => x.textContent)).toEqual(['MMei24 Dec, 5:05 pm', 'Kelvin Tan (PIC)Waiting'])
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await press(screen.getByRole('button', { name: 'Send link' }))
    await press(screen.getByRole('menuitem', { name: 'WhatsApp Kelvin' }))
    expect(decodeURIComponent(String(open.mock.calls[0][0]))).toContain(`https://wa.me/60123456789?text=Hi Kelvin, the minutes of “CNY campaign kickoff” are ready for your approval: ${window.location.origin}/t/${'c'.repeat(32)}`)
    open.mockRestore()
  })

  it('asks who approves where nobody knows: a name and a number they can be reached at', async () => {
    draw(KICK, { status: 'draft', signed: {}, pic: { name: null, wa: null, linkCode: null, sentAt: null, reply: null } })
    await done()
    const ask = screen.getByRole('dialog', { name: 'Who approves' })
    expect(within(ask).getByRole('button', { name: 'Done' })).toBeDisabled()
    type(within(ask).getByRole('textbox', { name: 'PIC’s name' }), ' Hana ')
    type(within(ask).getByRole('textbox', { name: 'PIC’s WhatsApp' }), '012-999 8888')
    await press(within(ask).getByRole('button', { name: 'Done' }))
    expect(sent()).toEqual([{ pic: { name: 'Hana', wa: '012-999 8888' } }])
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5, { name: 'Hana', wa: '012-999 8888' })
  })

  it('with nobody to approve them they go into the list, on top', async () => {
    draw('MIN-2612-005')
    render(<Fresh />)
    await done()
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 4, null)
    expect([router.push.mock.calls, screen.getByTestId('fresh').textContent]).toEqual([[['/marketing/projects']], `min-${n}`])
  })

  it('signed, and what stands there could not be read just then: they are read as finished all the same', async () => {
    draw(KICK, { status: 'draft', signed: {}, pic: { name: 'Kelvin Tan', wa: '012-345 6789', linkCode: null, sentAt: null, reply: null } })
    const rpc = db.rpc.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    db.rpc.mockImplementation(async (fn: string, ...a: unknown[]) => (fn === 'mkt_minutes_whole' ? { data: null, error: { message: 'Failed to fetch' } } : rpc(fn, ...a)))
    await done()
    expect([screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'Done' }), !!screen.getByText('Done')]).toEqual([null, null, true])
    db.rpc.mockImplementation(rpc)
    await pass(15_000)
    expect(screen.getByRole('button', { name: 'Send link' })).toBeInTheDocument()
  })

  it('refused, they stay as they are; nobody answered, what stands there says whether they were signed', async () => {
    draw('MIN-2612-005')
    acts.finishMktMinutes.mockResolvedValueOnce({ ok: false, reason: 'Not open to your account.' })
    await done()
    expect([said(), !!field('Since last week')]).toEqual(['Not open to your account.', true])
    const really = acts.finishMktMinutes.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    acts.finishMktMinutes.mockImplementationOnce(async (...a: unknown[]) => { await really(...a); throw new Error('Failed to fetch') })
    await done()
    expect([screen.queryByRole('textbox'), router.push.mock.calls]).toEqual([null, [['/marketing/projects']]])
  })
})

describe('finished', () => {
  it('they are read: only what was written, the words of it alone; Edit opens them, and asks again whoever signed', async () => {
    draw(KICK, { vals: { ...(sampleNote(KICK).vals as Row), Budget: '' } })
    expect([screen.queryByRole('textbox'), screen.queryByRole('region', { name: 'Budget' }), screen.queryByRole('button', { name: 'Done' })]).toEqual([null, null, null])
    expect(within(section('Action items')).getAllByRole('row').map(x => x.textContent)).toEqual(['WhatWhoDue', 'ScriptMMei16 Dec', 'Shoot at the houseAAli17 Dec', 'Caption and postJJason29 Dec'])
    expect(within(section('Signatures')).getAllByRole('listitem').map(x => x.textContent)).toEqual(['RRachel14 Dec, 4:10 pm', 'Kelvin Tan (PIC)14 Dec, 5:05 pm'])
    await press(screen.getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect(sent()).toEqual([{ vals: { Objective: 'Sell 150' }, open: true }])
    expect(within(section('Signatures')).getAllByRole('listitem').map(x => x.textContent)).toEqual(['RRachel', 'Kelvin Tan (PIC)'])
    // Done again: they stay here.
    await press(screen.getByRole('button', { name: 'Done' }))
    expect(router.push).not.toHaveBeenCalled()
  })

  it('Edit, then Done with nothing changed: nothing is written, whoever signed and approved them stays', async () => {
    draw(KICK, {})
    const was = rows
    await press(screen.getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'Edit' }))
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([acts.writeMktMinutes.mock.calls.length, rows === was, screen.queryByRole('textbox')]).toEqual([0, true, null])
    expect(within(section('Signatures')).getAllByRole('listitem').map(x => x.textContent)).toEqual(['RRachel14 Dec, 4:10 pm', 'Kelvin Tan (PIC)14 Dec, 5:05 pm'])
  })

  // Keep only remembered it on the page: Done said nothing and changed nothing.
  it('a wrong number of the PIC is put right: Edit, Who approves, Keep — and Done sends it there', async () => {
    draw(KICK, { status: 'sent', signed: { by: { name: 'Mei', staff: id('Mei'), at: '2026-12-24T17:05:00+08:00' } }, pic: { name: 'Kelvin Tan', wa: '012-345 6780', linkCode: 'a'.repeat(32), sentAt: '2026-12-24T17:05:00+08:00', reply: null } })
    await press(screen.getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'Edit' }))
    await press(screen.getByRole('button', { name: 'Kelvin Tan (PIC): Who approves' }))
    const ask = screen.getByRole('dialog', { name: 'Who approves' })
    type(within(ask).getByRole('textbox', { name: 'PIC’s WhatsApp' }), '012-345 6789')
    await press(within(ask).getByRole('button', { name: 'Keep' }))
    await pass(0)
    // The old link is closed with it.
    expect([sent(), (rows as Row).pic]).toEqual([[{ pic: { name: 'Kelvin Tan', wa: '012-345 6789' }, open: true }], { name: 'Kelvin Tan', wa: '012-345 6789', linkCode: null, sentAt: null, reply: null }])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5, { name: 'Kelvin Tan', wa: '012-345 6789' })
    expect([(rows as Row).status, ((rows as Row).pic as Row).linkCode]).toEqual(['sent', 'c'.repeat(32)])
  })

  it('the PIC’s link stops when it is asked twice: they are being written again', async () => {
    draw('MIN-2612-004', { status: 'sent', signed: { by: { name: 'Mei', staff: id('Mei'), at: '2026-12-24T17:05:00+08:00' } }, pic: { name: 'Kelvin Tan', wa: '012-345 6789', linkCode: 'a'.repeat(32), sentAt: '2026-12-24T17:05:00+08:00', reply: null } })
    acts.stopMktMinutesLink.mockImplementation(async () => { rows = { ...(rows as Row), rev: 5, status: 'draft', signed: {}, pic: { ...((rows as Row).pic as Row), linkCode: null, sentAt: null } }; return { ok: true } })
    await press(screen.getByRole('button', { name: 'Send link' }))
    await press(screen.getByRole('menuitem', { name: 'Stop link' }))
    expect(acts.stopMktMinutesLink).not.toHaveBeenCalled()
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Keep', 'Stop link'])
    await press(screen.getByRole('menuitem', { name: 'Stop link' }))
    await pass(0)
    expect(acts.stopMktMinutesLink).toHaveBeenCalledExactlyOnceWith(`min-${n}`)
    expect([said(), screen.queryByRole('button', { name: 'Send link' }), !!screen.getByRole('button', { name: 'Done' })]).toEqual(['Link stopped', null, true])
  })

  it('one they have approved is still open to them until it is stopped: under the dots', async () => {
    draw(KICK, { pic: { name: 'Kelvin Tan', wa: '012-345 6789', linkCode: 'a'.repeat(32), sentAt: '2026-12-24T17:05:00+08:00', reply: null } })
    expect(screen.queryByRole('button', { name: 'Send link' })).toBeNull()
    await press(screen.getByRole('button', { name: 'More' }))
    await press(screen.getByRole('menuitem', { name: 'PIC link' }))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Copy link', 'Stop link'])
  })

  it('what the PIC asked for stands over them while they are written again', () => {
    draw(KICK, { status: 'draft', signed: {}, pic: { name: 'Kelvin Tan', wa: '012-345 6789', linkCode: null, sentAt: null, reply: { decision: 'changes', name: 'Kelvin Tan', reason: 'Add the Penang date.', at: '2026-12-15T09:00:00+08:00' } } })
    expect(screen.getByText('Add the Penang date.').closest('p')?.textContent).toBe('Add the Penang date.Kelvin Tan, 15 Dec, 9:00 am')
  })

  it('whoever may only look has no field, no list and no link to hand out', async () => {
    draw('MIN-2612-004', {}, NONE)
    expect([screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'More' }), screen.queryByRole('button', { name: 'Send link' }), screen.queryByRole('button', { name: 'Link a task' })]).toEqual([null, null, null, null])
    // Whoever may open them may say something on them.
    fireEvent.contextMenu(screen.getByText('MIN-2612-004'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment'])
    expect(screen.getByRole('link', { name: 'Hall 2 floor plan.pdf' })).toHaveAttribute('href', '/files/marketing/minutes/00000000-0000-4000-8000-000000000009/Hall 2 floor plan.pdf')
  })

  it('Delete asks once, goes to the Work List and leaves it to say so; refused, they stay', async () => {
    draw()
    const go = async () => {
      await press(screen.getByRole('button', { name: 'More' }))
      await press(screen.getByRole('menuitem', { name: 'Delete' }))
      await press(screen.getByRole('menuitem', { name: 'Delete CNY campaign kickoff' }))
    }
    acts.removeMktMinutes.mockResolvedValueOnce({ ok: false, reason: 'Only whoever made them, or a manager, deletes them.' })
    await go()
    expect([said(), router.replace.mock.calls.length]).toEqual(['Only whoever made them, or a manager, deletes them.', 0])
    await go()
    expect([router.replace.mock.calls[0], goneNow()]).toEqual([['/marketing/projects'], { minutes: `min-${n}`, name: 'CNY campaign kickoff' }])
    cleanup()
    n += 1
    draw(KICK, { status: 'draft', signed: {}, mine: false })
    await press(screen.getByRole('button', { name: 'More' }))
    expect(screen.queryAllByRole('menuitem').map(x => x.textContent)).toEqual(['New Task', 'Link a task'])
  })
})

describe('its tasks', () => {
  const FAIR = 'MIN-2612-004'
  const beside = () => screen.queryByRole('complementary', { name: 'Beside' })?.textContent ?? null
  const caps = () => [...section('Tasks').querySelectorAll<HTMLElement>('[data-link]')].map(x => x.dataset.link)

  it('one stands beside them; another is a press away', async () => {
    draw(FAIR)
    expect([caps(), beside()]).toEqual([['TSK-HC-2612-021', 'TSK-HC-2612-018'], 'TSK-HC-2612-021'])
    const second = section('Tasks').querySelector('[data-link="TSK-HC-2612-018"]') as HTMLElement
    expect(second.getAttribute('aria-pressed')).toBe('false')
    await press(second)
    expect([second.getAttribute('aria-pressed'), beside()]).toEqual(['true', 'TSK-HC-2612-018'])
  })

  it('linked and let go at once, with Undo; refused, as it was', async () => {
    draw(FAIR)
    await press(screen.getByRole('button', { name: 'Link a task' }))
    const [task] = picks.filter(p => !p.id.startsWith('TSK-HC'))
    await press(screen.getByRole('menuitemcheckbox', { name: new RegExp(task.name) }))
    expect(acts.linkMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, task.id, true)
    expect([caps(), beside(), said()]).toEqual([['TSK-HC-2612-021', 'TSK-HC-2612-018', task.id], task.id, `Linked to ${task.name}Undo`])
    await undo()
    expect([acts.linkMktMinutes.mock.lastCall, caps()]).toEqual([[`min-${n}`, task.id, false], ['TSK-HC-2612-021', 'TSK-HC-2612-018']])
    // The other task keeps them.
    const capsule = () => section('Tasks').querySelector('[data-link="TSK-HC-2612-021"]') as HTMLElement
    fireEvent.contextMenu(capsule())
    await press(screen.getByRole('menuitem', { name: 'Take off' }))
    expect([acts.linkMktMinutes.mock.lastCall, caps(), beside()]).toEqual([[`min-${n}`, 'TSK-HC-2612-021', false], ['TSK-HC-2612-018'], 'TSK-HC-2612-018'])
    await undo()
    acts.linkMktMinutes.mockResolvedValueOnce({ ok: false, reason: 'That task is not there.' })
    fireEvent.contextMenu(capsule())
    await press(screen.getByRole('menuitem', { name: 'Take off' }))
    expect([said(), caps().includes('TSK-HC-2612-021')]).toEqual(['That task is not there.', true])
  })
})

describe('an action item made a task', () => {
  const item = (what: string) => screen.getByRole('button', { name: `Make ${what} a task` })
  const made = { ok: true, id: 'p-new', track: 'TSK-CAR-2612-030', title: 'Script', sub: 'co-CAR' }

  it('in one press, for the company they are for; its sign leads there; Undo takes the task away', async () => {
    draw()
    acts.taskFromMinutes.mockResolvedValue(made)
    await press(item('Script'))
    expect(acts.taskFromMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 'f0', 'co-CAR')
    expect(said()).toBe('Script is a task nowUndo')
    expect(screen.getByRole('link', { name: 'Open the task of Script' })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-030')
    await undo()
    expect([taskActs.deleteMktProject.mock.calls, !!item('Script')]).toEqual([[['p-new']], true])
  })

  it('asks who does it and whose it is, where the minutes do not say; what was typed is kept first', async () => {
    draw('MIN-2612-001', { status: 'draft', signed: {} })
    acts.taskFromMinutes.mockResolvedValue({ ...made, title: 'Call the printer' })
    await press(within(section('Next month')).getByRole('button', { name: 'Row' }))
    type(field('What, row 3'), 'Call the printer')
    await press(item('Call the printer'))
    await press(within(screen.getByRole('menu', { name: 'Who' })).getByRole('menuitem', { name: /Hafiz/ }))
    await press(within(screen.getByRole('menu', { name: 'Company' })).getByRole('menuitem', { name: 'The Conts' }))
    const [line] = acts.taskFromMinutes.mock.calls[0].slice(1)
    expect(acts.taskFromMinutes.mock.calls[0][2]).toBe('co-CONTS')
    const kept = ((rows as Row).vals as Record<string, { rows: string[][]; ids: string[] }>)['Next month']
    expect([kept.rows[2], kept.ids[2]]).toEqual([['Call the printer', id('Hafiz'), ''], line])
  })

  // The user's own test, 27 Dec 2026 (9): a company that has stopped was still there to choose.
  it('is for no company that is closed; the minutes of one still make theirs', async () => {
    const shut = (code: string) => subs.map(x => (x.code === code ? { ...x, closed: true as const } : x))
    rows = { ...sampleNote('MIN-2612-001', { status: 'draft', signed: {} }), id: `min-${n}` }
    const { unmount } = render(drawn(minutesFromDoc(rows) as MinDoc, ALL, false, null, shut('CONTS')))
    await press(within(section('Next month')).getByRole('button', { name: 'Row' }))
    type(field('What, row 3'), 'Call the printer')
    await press(item('Call the printer'))
    await press(within(screen.getByRole('menu', { name: 'Who' })).getByRole('menuitem', { name: /Hafiz/ }))
    const offered = within(screen.getByRole('menu', { name: 'Company' })).getAllByRole('menuitem').map(x => x.getAttribute('aria-label') ?? x.textContent)
    expect([offered.length, offered.some(x => /Conts/.test(x ?? ''))]).toEqual([subs.length - 1, false])
    unmount()
    acts.taskFromMinutes.mockResolvedValue(made)
    rows = { ...sampleNote(KICK, { status: 'draft', signed: {} }), id: `min-${n}-own` }
    render(drawn(minutesFromDoc(rows) as MinDoc, ALL, false, null, shut('CAR')))
    await press(item('Script'))
    expect(acts.taskFromMinutes.mock.calls.at(-1)?.[2]).toBe('co-CAR')
  })

  it('refused, it is said and nothing is a task', async () => {
    draw()
    acts.taskFromMinutes.mockResolvedValue({ ok: false, reason: 'Starting a task is not open to your account.' })
    await press(item('Script'))
    expect([said(), !!item('Script')]).toEqual(['Starting a task is not open to your account.', true])
  })
})

// Note 07: on a section, on one line of its list, on the very spot of a photo.
describe('its comments', () => {
  const said_ = (part: string, more: Row = {}): Row => ({
    id: '0b5f1c3e-0000-4000-8000-000000000001', part, name: '', x: null, y: null, quote: null, gone: null, doneAt: null, doneBy: null, fresh: true,
    says: [{ id: '0b5f1c3e-0000-4000-8000-000000000011', by: id('Jason'), who: 'Jason', mine: false, body: 'By Friday?', names: [], at: '2026-12-24T08:00:00Z' }], ...more,
  })
  const at = () => screen.getByRole('button', { name: 'Jason: By Friday?' }).closest<HTMLElement>('[data-part]')?.dataset.part
  const lines = () => screen.getAllByRole('menuitem').map(x => x.textContent)

  it('one on an action item stays with it wherever it stands, and on its section once it is gone', async () => {
    threads = [said_('p:f|f1', { name: 'Shoot at the house' })]
    draw()
    await pass(0)
    expect([at(), screen.getByRole('button', { name: 'Jason: By Friday?' }).closest('tr')?.dataset.name]).toEqual(['p:f|f1', 'Shoot at the house'])
    await press(screen.getByRole('button', { name: '1 comment' }))
    expect(within(screen.getByRole('dialog', { name: 'Comments' })).getByText('Shoot at the house')).toBeInTheDocument()
    await press(within(section('Action items')).getByRole('button', { name: 'Remove row 2' }))
    expect(at()).toBe('p:f')
  })

  it('read, it stands on the same line, and on a photo of theirs', async () => {
    threads = [said_('p:d|00000000-0000-4000-8000-000000000001', { x: 0.5, y: 0.5 })]
    draw('MIN-2612-003', {})
    await pass(0)
    expect(at()).toBe('p:d|00000000-0000-4000-8000-000000000001')
    await press(screen.getByRole('button', { name: 'Headboard close-up.jpg' }))
    expect(within(screen.getByRole('dialog', { name: 'Headboard close-up.jpg' })).getByRole('button', { name: 'Jason: By Friday?' })).toBeInTheDocument()
  })

  it('a right click on an item: Comment first, then what is the item’s own; what is sent says where', async () => {
    draw(KICK, {})
    await pass(0)
    const item = screen.getByRole('row', { name: /^Script/ })
    fireEvent.contextMenu(item)
    expect(lines()).toEqual(['Comment', 'Make it a task'])
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    // The writer hears of it: theirs is the name it is said to.
    const field_ = within(box).getByRole('textbox')
    expect([within(box).getByText('Script').tagName, field_.getAttribute('placeholder')]).toEqual(['B', 'Comment to Rachel'])
    type(field_, 'First cut by Friday?')
    await act(async () => { fireEvent.keyDown(field_, { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: KICK, at: { part: 'p:f|f0', name: 'Script', x: null, y: null, quote: null } }))
  })

  it('new ones have none before they are kept', async () => {
    drawNew()
    fireEvent.contextMenu(screen.getByRole('heading', { name: /Budget/ }))
    expect(lines()).not.toContain('Comment')
    fireEvent.keyDown(document, { key: 'Escape' })
    type(field('Title'), 'Raya kickoff')
    await pass(900)
    fireEvent.contextMenu(screen.getByRole('heading', { name: /Budget/ }))
    expect(lines()[0]).toBe('Comment')
    expect(db.rpc).toHaveBeenCalledWith('mkt_talk', { p_key: 'MIN-2612-006' })
  })
})

describe('photos and files', () => {
  const SHOOT = 'MIN-2612-003'
  const shots = () => [...section('Reference').querySelectorAll<HTMLElement>('[data-shot] > :first-child')].map(x => x.title)
  const add = async (from: 'Upload' | 'Library') => {
    await press(within(section('Reference')).getByRole('button', { name: 'Add photo to Reference' }))
    await press(screen.getByRole('menuitem', { name: from }))
  }

  it('from this computer: sent to the bucket, then the minutes’; taken off, and put back', async () => {
    draw(SHOOT)
    await add('Upload')
    const file = new File(['x'], 'Lamp.pdf', { type: 'application/pdf' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload'), { target: { files: [file] } }) })
    await pass(5000)
    expect(db.upload.mock.calls.map(c => c[0])).toEqual([expect.stringMatching(/^minutes\/[0-9a-f-]{36}\/Lamp\.pdf$/)])
    expect(shots()).toEqual(['Bedroom, evening light.jpg', 'Headboard close-up.jpg', 'Lamp.pdf'])
    await press(screen.getByRole('button', { name: 'Remove Bedroom, evening light.jpg' }))
    await pass(0)
    expect([shots(), said()]).toEqual([['Headboard close-up.jpg', 'Lamp.pdf'], 'RemovedUndo'])
    await undo()
    await pass(0)
    expect((((rows as Row).vals as Row).Reference as Row[]).map(x => x.name)).toEqual(['Bedroom, evening light.jpg', 'Headboard close-up.jpg', 'Lamp.pdf'])
  })

  it('or the Library’s, named where they stand and never sent again; one that has not arrived is said', async () => {
    draw(SHOOT)
    await add('Library')
    await pass(0)
    expect([library.asked?.co, library.asked?.kinds]).toEqual(['co-HK', ['photo', 'video']])
    const one = { id: 'l1', path: 'library/a/logo.png', name: 'Logo.png', size: 9, mime: 'image/png', preview: 'library/a/logo~.webp' }
    await act(async () => { library.asked?.onDone([one, { ...one, id: 'l2', path: null }], [], []) })
    await pass(0)
    expect((((rows as Row).vals as Row).Reference as Row[]).at(-1)).toEqual({ path: 'library/a/logo.png', name: 'Logo.png', size: 9, mime: 'image/png', look: 'library/a/logo~.webp' })
    expect([shots().at(-1), db.upload.mock.calls.length, screen.queryByRole('dialog', { name: 'Library' })]).toEqual(['Logo.png', 0, null])
    // Picked again it is there once.
    await add('Library')
    await act(async () => { library.asked?.onDone([one], [], ['Van.jpg']) })
    expect([shots().length, said()]).toEqual([3, 'Van.jpg is not on the minutes, it has not arrived yet'])
  })

  it('let go anywhere on the page: a photo or a film goes where photos do', async () => {
    draw(SHOOT)
    const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [new File(['x'], 'Rug.mp4', { type: 'video/mp4' })] } })
    await act(async () => { document.body.dispatchEvent(drop) })
    // Its small picture is waited for so long, and no longer.
    await pass(5000)
    expect([shots().at(-1), drop.defaultPrevented]).toEqual(['Rug.mp4', true])
  })
})
