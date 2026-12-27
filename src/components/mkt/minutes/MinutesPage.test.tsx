import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow, shortDay } from '@/lib/marketing/board'
import { taskPicks } from '@/lib/marketing/campaigns'
import { minutesFromDoc, newMinutes, picksFromRow, signedOf, type MinDoc, type MinPatch } from '@/lib/marketing/minutes-doc'
import type { TaskViewer } from '@/lib/marketing/task'
import { mktMates } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleBoard, sampleStaff, SAMPLE_TODAY } from '@/test/mkt-sample'
import { sampleNote, samplePicks } from '@/test/mkt-sample-minutes'

// 2026-12-27 — meeting minutes on a page of their own (Marketing View v2, note 09), drawn with the handoff's: kept as typed, and
// nothing lost by two people at once, by an answer that never came, by a refusal; Done, and what it still waits for; signed by
// everybody who was there, each for themselves; changed after it, done and signed still, and who changed what; the tasks they are
// linked to and the ones made of them. What the database does with it: validate-marketing-minutes-v3.mjs, -signed.mjs.

const acts = vi.hoisted(() => ({ writeMktMinutes: vi.fn(), finishMktMinutes: vi.fn(), signMktMinutes: vi.fn(), linkMktMinutes: vi.fn(), taskFromMinutes: vi.fn(), removeMktMinutes: vi.fn(), restoreMktMinutes: vi.fn() }))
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
const partsOf = ({ vals, ...rest }: MinPatch) => [...Object.keys(rest).filter(k => ['title', 'on', 'writer', 'people'].includes(k)), ...Object.keys(vals ?? {}).map(k => `v:${k}`)]
const stands = () => { const r = rows as Row; return { ok: true as const, code: String(r.code), rev: r.rev as number, status: String(r.status) } }
/** …and who signed them, as Done and Sign answer. */
const signedNow = () => ({ ...stands(), signed: signedOf((rows as Row).signed) })
const BEHIND = { ok: false as const, reason: 'Siti changed these minutes since you opened them.', behind: true }
/** Somebody, here or elsewhere, wrote this: once they are done they stay so, and who changed them last is known. */
const lay = (patch: MinPatch, by = 'Siti') => {
  const { vals, ...rest } = patch
  const was = rows as Row
  const rev = (was.rev as number) + 1
  rows = { ...was, ...rest, vals: { ...(was.vals as Row), ...vals }, rev, ...(was.status === 'draft' ? {} : { edited: { by, staff: id(by), at: `2026-12-24T17:${20 + rev}:00+08:00` } }) }
  for (const k of partsOf(patch)) touched[k] = rev
  return stands()
}
/** `mkt_minutes_write`: refused only when that very part was written since it was read. */
const write = async (key: string, rev: number | null, patch: MinPatch & { tasks?: string[] }) => {
  if (rev === null && !rows) {
    rows = { ...sampleNote(KICK), id: key, code: 'MIN-2612-006', rev: 0, status: 'draft', signed: {}, vals: {}, links: [], template: samplePicks()[1] as Row }
    return lay({ title: patch.title, on: patch.on, writer: patch.writer, people: patch.people, vals: patch.vals }, 'Mei')
  }
  if (rev !== null && !partsOf(patch).length) return stands()
  if (partsOf(patch).some(k => (touched[k] ?? 0) > (rev ?? 1))) return BEHIND
  // Done, what has to be filled in stays so.
  const { status, template } = rows as Row
  const none = (v: unknown) => !(v && typeof v === 'object' ? (v as { rows: string[][] }).rows.some(r => r.some(c => c.trim())) : String(v ?? '').trim())
  const out = status === 'draft' ? [] : [...(none(patch.title ?? 'x') ? ['Title'] : []), ...(template as { fields: Row[] }).fields.filter(f => f.req && f.name as string in (patch.vals ?? {}) && none(patch.vals?.[f.name as string])).map(f => f.name)]
  if (out.length) return { ok: false as const, reason: `The minutes are done: ${out.join(', ')} cannot be left empty.`, bad: true }
  return lay(patch, 'Mei')
}
/** Siti pressed Done, somewhere else — or `by`. */
const siti = (by: Row = { name: 'Siti', staff: id('Siti') }) => {
  const rev = ((rows as Row).rev as number) + 1
  rows = { ...(rows as Row), rev, status: 'completed', signed: { by: { ...by, at: `2026-12-24T17:${10 + rev}:00+08:00` } } }
}
/** The words sent, save by save. */
const sent = () => acts.writeMktMinutes.mock.calls.map(c => c[2])

const Toast = () => <p data-testid="toast">{useCurrentToast()?.message}</p>
const Fresh = () => <p data-testid="fresh">{useFresh()}</p>
const drawn = (doc: MinDoc, can: TaskViewer, write_ = false, me: { id: string; name: string } | null = null, signs = true, cos: Parameters<typeof MinutesPage>[0]['subs'] = subs) => (
  <DropHost><MinutesPage key={doc.id} initial={doc} write={write_} picks={picks} mates={mates} me={me} subs={cos} can={can} signs={signs} at={SAMPLE_NOW.toISOString()} /></DropHost>
)
/** One of the sample's, being written unless `over` says otherwise. */
const draw = (code = KICK, over: Row = { status: 'draft', signed: {} }, can = ALL, write_ = false, signs = true) => {
  rows = { ...sampleNote(code, over), id: `min-${n}` }
  return render(drawn(minutesFromDoc(rows) as MinDoc, can, write_, null, signs))
}
const NEW = { me: id('Mei'), team: mates.map(m => m.id), today: SAMPLE_TODAY, links: [], camps: [] }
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
/** Who signed, or did not, and when. */
const signs = () => within(section('Signatures')).getAllByRole('listitem').map(x => x.textContent)
/** The line that says who changed them last. */
const edited = () => screen.queryByRole('button', { name: /^Edited by/ })
const more = async (item: string) => {
  await press(screen.getByRole('button', { name: 'More' }))
  await press(screen.getByRole('menuitem', { name: item }))
}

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
  acts.finishMktMinutes.mockImplementation(async (_id: string, rev: number) => {
    const was = rows as Row
    // Done already: they stay as they are, signed by whoever was first.
    if (was.status !== 'draft') return signedNow()
    if (rev !== was.rev) return BEHIND
    rows = { ...was, rev: rev + 1, status: 'completed', signed: { by: { name: 'Mei', staff: id('Mei'), at: '2026-12-24T17:05:00+08:00' } } }
    return signedNow()
  })
  acts.signMktMinutes.mockImplementation(async (_id: string, rev: number) => {
    const was = rows as Row
    const { by, also } = signedOf(was.signed)
    // Signed already, by a press nobody answered: it is the signature that is there.
    if ([by, ...also].some(x => x?.staff === id('Mei'))) return signedNow()
    if (rev !== was.rev) return BEHIND
    rows = { ...was, signed: { by, also: [...also, { name: 'Mei', staff: id('Mei'), at: '2026-12-24T18:10:00+08:00' }] } }
    return signedNow()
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
    siti()
    field('Objective').focus()
    await pass(15_000)
    expect([said(), !!screen.queryByRole('textbox', { name: 'Objective' })]).toEqual(['Siti finished these minutes', true])
    cleanup()
    n += 1
    draw()
    siti()
    await pass(15_000)
    expect([said(), screen.queryByRole('textbox', { name: 'Objective' })]).toEqual(['Siti finished these minutes', null])
  })

  it('finished in another window of the same login: said all the same, and they are read — a login several share is no other', async () => {
    for (const [by, me, name] of [[{ name: 'Mei', staff: id('Mei') }, id('Mei'), 'Mei'], [{ name: 'MARKETING' }, null, 'Marketing']] as const) {
      const over = { status: 'draft', signed: {}, me }
      draw(KICK, over)
      siti(by)
      await pass(15_000)
      expect([said(), screen.queryByRole('textbox'), !!screen.getByText('Done')]).toEqual([`${name} finished these minutes`, null, true])
      cleanup()
      n += 1
      // …but a word being written stays on the screen.
      draw(KICK, over)
      field('Objective').focus()
      siti(by)
      await pass(15_000)
      expect([said(), !!screen.queryByRole('textbox', { name: 'Objective' })]).toEqual([`${name} finished these minutes`, true])
      cleanup()
      n += 1
    }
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

  /** Mei's word arrived, its answer did not. */
  const arrivedUnheard = async () => {
    acts.writeMktMinutes.mockImplementationOnce(async (...a: Parameters<typeof write>) => { await write(...a); throw new Error('Failed to fetch') })
    type(field('Objective'), `mine ${field('Objective').value}`)
  }
  const objective = () => String(((rows as Row).vals as Row).Objective)
  const once = (word: string) => objective().split(word).length - 1

  it('left before it was known that it had arrived, written on by somebody else, and opened again as it was read then: it stands there once', async () => {
    const { unmount } = draw()
    const before = minutesFromDoc(rows) as MinDoc
    await arrivedUnheard()
    unmount()
    await pass(0)
    lay({ vals: { Objective: `siti ${objective()}` } })
    render(drawn(before, ALL))
    type(field('Objective'), `more ${field('Objective').value}`)
    await pass(7000)
    expect([once('mine'), once('siti'), once('more'), field('Objective').value]).toEqual([1, 1, 1, objective()])
  })

  it('the page drawn again meanwhile, with what somebody else wrote: it stands there once', async () => {
    const { rerender } = draw()
    await arrivedUnheard()
    await pass(900)
    lay({ vals: { Objective: `siti ${objective()}` } })
    type(field('Objective'), `more ${field('Objective').value}`)
    rerender(drawn(minutesFromDoc(rows) as MinDoc, ALL))
    await pass(7000)
    expect([once('mine'), once('siti'), once('more'), field('Objective').value]).toEqual([1, 1, 1, objective()])
  })

  it('left like that, opened again and signed at once, written on by somebody else: it stands there once', async () => {
    const { unmount } = draw(KICK, { signed: { by: { name: 'Siti', staff: id('Siti'), at: '2026-12-24T17:10:00+08:00' } }, status: 'completed' })
    await more('Edit')
    const before = minutesFromDoc(rows) as MinDoc
    await arrivedUnheard()
    await pass(900)
    type(field('Objective'), `more ${field('Objective').value}`)
    db.rpc.mockRejectedValueOnce(new Error('Failed to fetch'))
    unmount()
    await pass(0)
    lay({ vals: { Objective: `siti ${objective()}` } })
    render(drawn(before, ALL))
    await press(screen.getAllByRole('button', { name: 'Sign' })[0])
    await pass(7000)
    // Not as she had read them: she is told to look again.
    expect([signedOf((rows as Row).signed).also.length, once('mine'), once('siti'), once('more')]).toEqual([0, 1, 1, 1])
  })

  // The second look at #1377: she signed the old text, and her own words were written after it.
  describe('signs what stands on the screen, never another text', () => {
    /** Each signature given, and what the database said then. */
    const given = () => {
      const on: string[] = []
      const does = acts.signMktMinutes.getMockImplementation() as (...a: unknown[]) => Promise<{ ok: boolean }>
      acts.signMktMinutes.mockImplementation(async (...a: unknown[]) => { const [text, r] = [objective(), await does(...a)]; if (r.ok) on.push(text); return r })
      return on
    }
    const DONE = { signed: { by: { name: 'Siti', staff: id('Siti'), at: '2026-12-24T17:10:00+08:00' } }, status: 'completed' }
    const sign = () => press(screen.getAllByRole('button', { name: 'Sign' })[0])
    /** Finished ones with a word of hers that could not be kept, opened again. */
    const unkept = async () => {
      const { unmount } = draw(KICK, DONE)
      await more('Edit')
      acts.writeMktMinutes.mockRejectedValue(new Error('Failed to fetch'))
      type(field('Objective'), 'Mei words')
      await pass(900)
      unmount()
      await pass(0)
      drawAgain()
      expect(within(section('Objective')).getByText('Mei words')).toBeTruthy()
    }

    it('her own words that could not be kept go first', async () => {
      const on = given()
      await unkept()
      acts.writeMktMinutes.mockImplementation(write)
      await sign()
      expect([on, objective(), said()]).toEqual([['Mei words'], 'Mei words', 'Signed'])
    })

    it('…still not kept, or not taken: nothing is signed, it is said, and they stand', async () => {
      const on = given()
      await unkept()
      await sign()
      expect([on, said(), !!within(section('Objective')).getByText('Mei words')]).toEqual([[], 'It could not be saved. Please try again.', true])
      acts.writeMktMinutes.mockResolvedValue({ ok: false, reason: 'That is too long.', bad: true })
      await sign()
      expect([on, said(), !!within(section('Objective')).getByText('Mei words')]).toEqual([[], 'That is too long.', true])
    })

    it('Siti pressed Done while her last word was on its way: it lands, then she signs', async () => {
      const on = given()
      draw()
      type(field('Objective'), 'Mei words')
      siti()
      acts.writeMktMinutes.mockImplementation(async (...a: Parameters<typeof write>) => { await new Promise(r => setTimeout(r, 2000)); return write(...a) })
      window.dispatchEvent(new Event('focus'))
      await pass(50)
      await sign()
      expect(on).toEqual([])
      await pass(9000)
      expect([on, objective()]).toEqual([['Mei words'], 'Mei words'])
    })

    it('what somebody else wrote comes in as hers goes: she reads it first', async () => {
      const on = given()
      await unkept()
      acts.writeMktMinutes.mockImplementation(write)
      lay({ vals: { Budget: 'RM 9,000' } })
      await sign()
      expect([on, said(), !!screen.getByText('RM 9,000')]).toEqual([[], 'Somebody else wrote in them meanwhile. Look again, then sign.', true])
      await pass(1000)
      await sign()
      expect([on, objective()]).toEqual([['Mei words'], 'Mei words'])
    })
  })

  it('Done signs as well: not on what somebody else wrote and she has not read', async () => {
    draw()
    type(field('Objective'), 'Mei words')
    lay({ vals: { Objective: 'Siti words' } })
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([acts.finishMktMinutes.mock.calls.length, said(), field('Objective').value]).toEqual([0, 'Somebody else wrote in them meanwhile. Look again, then Done.', objective()])
    expect([once('Mei words'), once('Siti words')]).toEqual([1, 1])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect((rows as Row).status).toBe('completed')
  })

  it('Done found them done, with words of somebody else’s that could not be read: neither signed nor written over', async () => {
    draw()
    lay({ vals: { Objective: 'Siti words' } })
    siti()
    db.rpc.mockRejectedValueOnce(new Error('Failed to fetch'))
    await press(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText('Siti words')).toBeNull()
    await press(screen.getAllByRole('button', { name: 'Sign' })[0])
    expect([signedOf((rows as Row).signed).also, said()]).toEqual([[], 'Somebody else wrote in them meanwhile. Look again, then sign.'])
    expect(screen.getByText('Siti words')).toBeTruthy()
    await press(screen.getAllByRole('button', { name: 'Sign' })[0])
    expect(signedOf((rows as Row).signed).also.length).toBe(1)
  })

  it('left, kept all the same, and opened again: what others write still comes in', async () => {
    const { unmount } = draw()
    await arrivedUnheard()
    unmount()
    await pass(0)
    drawAgain()
    lay({ vals: { Budget: 'RM 9,000' } })
    await pass(20_000)
    expect([once('mine'), field('Budget').value]).toEqual([1, 'RM 9,000'])
  })
})

// A word, or a photo, that came in after Done once waited until somebody said that it goes in: it would have undone the signatures. They
// stand now, whatever is written after them, so it goes in, and who wrote it is on record.
describe('finished while something was still on its way', () => {
  const signed = () => ((rows as Row).signed as { by?: { name: string } }).by?.name

  it('what was typed here goes in; Siti’s signature stands, and the page says who changed them since', async () => {
    draw()
    siti()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect([signed(), (rows as Row).status, ((rows as Row).vals as Row).Objective]).toEqual(['Siti', 'completed', 'Sell 150'])
    expect([said(), screen.queryByRole('textbox'), !!screen.getByText('Sell 150'), signs()[0], edited()?.textContent]).toEqual(['Siti finished these minutes', null, true, 'SSiti24 Dec, 5:15 pm', 'Edited by Mei · 24 Dec, 5:26 pm'])
  })

  it('…its answer lost, and more typed since: all of it is in them, once', async () => {
    draw()
    field('Objective').focus()
    siti()
    acts.writeMktMinutes.mockImplementationOnce(async (...a: Parameters<typeof write>) => { await write(...a); throw new Error('Failed to fetch') })
    type(field('Objective'), 'Sell 150')
    await pass(900)
    type(field('Objective'), 'Sell 150 by Sunday')
    await pass(20_000)
    expect([signed(), (rows as Row).status, ((rows as Row).vals as Row).Objective, field('Objective').value]).toEqual(['Siti', 'completed', 'Sell 150 by Sunday', 'Sell 150 by Sunday'])
    expect(sent()).toEqual([{ vals: { Objective: 'Sell 150' } }, { vals: { Objective: 'Sell 150 by Sunday' } }])
  })

  it('words that could not be kept, opened again once they are done: they go in beside what was written since, and wipe nothing', async () => {
    const { unmount } = draw()
    acts.writeMktMinutes.mockRejectedValue(new Error('Failed to fetch'))
    type(field('Objective'), 'Sell 150')
    await pass(900)
    unmount()
    await pass(0)
    acts.writeMktMinutes.mockImplementation(write)
    siti()
    lay({ vals: { Budget: 'RM 9,000' } })
    drawAgain()
    expect([screen.queryByRole('textbox'), !!screen.getByText('Sell 150')]).toEqual([null, true])
    await pass(7000)
    expect([(rows as Row).status, signed(), (rows as Row).vals]).toEqual(['completed', 'Siti', expect.objectContaining({ Objective: 'Sell 150', Budget: 'RM 9,000' })])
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
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5)
    await pass(20_000)
    expect([(rows as Row).status, edited()]).toEqual(['completed', null])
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

  it('one that lands once the page was left, on minutes finished since, is in them: they stay finished', async () => {
    const { unmount, land } = await picture()
    unmount()
    siti()
    await land()
    expect([(rows as Row).status, signed(), reference(), ((rows as Row).edited as Row).by]).toEqual(['completed', 'Siti', ['Bedroom, evening light.jpg', 'Headboard close-up.jpg', 'Lamp.pdf'], 'Mei'])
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
    // Every section that has to be filled in has its star.
    expect(screen.getAllByRole('img', { name: 'Has to be filled in' }).map(x => x.closest('section')?.dataset.name)).toEqual(['Objective', 'Deliverables', 'Decisions', 'Action items'])
  })

  it('signs them, asks nobody else, and goes into the list, on top; nobody signs before', async () => {
    draw()
    render(<Fresh />)
    expect([screen.queryByRole('region', { name: 'Signatures' }), screen.queryByRole('button', { name: 'Sign' })]).toEqual([null, null])
    type(field('Objective'), 'Sell 150')
    await done()
    // What was typed goes first; then they are signed on the count it left.
    expect(sent()).toEqual([{ vals: { Objective: 'Sell 150' } }])
    expect(acts.finishMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 5)
    expect([screen.queryByRole('textbox'), said(), router.push.mock.calls, screen.getByTestId('fresh').textContent]).toEqual([null, undefined, [['/marketing/projects']], `min-${n}`])
    expect(signs()).toEqual(['MMei24 Dec, 5:05 pm', 'AAli', 'JJason', 'RRachel'])
  })

  it('somebody else was first: that is said, they stay here, and one signs oneself', async () => {
    draw()
    siti()
    await done()
    expect([said(), router.push.mock.calls.length, screen.queryByRole('textbox'), signs()[0]]).toEqual(['Siti finished these minutes', 0, null, 'SSiti24 Dec, 5:15 pm'])
    expect(screen.getAllByRole('button', { name: 'Sign' })).toHaveLength(2)
  })

  it('signed, and what stands there could not be read just then: they are read as finished all the same', async () => {
    draw()
    const rpc = db.rpc.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    db.rpc.mockImplementation(async (fn: string, ...a: unknown[]) => (fn === 'mkt_minutes_whole' ? { data: null, error: { message: 'Failed to fetch' } } : rpc(fn, ...a)))
    await done()
    expect([screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'Done' }), !!screen.getByText('Done'), signs()[0]]).toEqual([null, null, true, 'MMei24 Dec, 5:05 pm'])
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

describe('signed by everybody who was there', () => {
  const [MEI, ALI, SITI] = ['Mei', 'Ali', 'Siti'].map(id)
  const at = (time: string) => `2026-12-14T${time}:00+08:00`
  const RACHEL = { name: 'Rachel', staff: id('Rachel'), at: at('16:10') }
  /** Done by Rachel: she, Mei, Ali and Siti were there. */
  const four = (over: Row = {}) => ({ people: [id('Rachel'), MEI, ALI, SITI], signed: { by: RACHEL }, ...over })
  const asked = () => screen.queryAllByRole('button', { name: 'Sign' })

  it('each for themselves, in one press; whoever has not stands there all the same', async () => {
    draw(KICK, four({ signed: { by: RACHEL, also: [{ name: 'Siti', staff: SITI, at: at('17:40') }] } }))
    expect(signs()).toEqual(['RRachel14 Dec, 4:10 pm', 'MMeiSign', 'AAli', 'SSiti14 Dec, 5:40 pm'])
    // On one's own line, and where the next step always stands.
    expect(asked()).toHaveLength(2)
    await press(asked()[0])
    expect(acts.signMktMinutes).toHaveBeenCalledExactlyOnceWith(`min-${n}`, 4)
    expect([said(), signs(), asked().length]).toEqual(['Signed', ['RRachel14 Dec, 4:10 pm', 'MMei24 Dec, 6:10 pm', 'AAli', 'SSiti14 Dec, 5:40 pm'], 0])
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
  })

  it('is asked of whoever was there and has not, and of nobody else; reading them is enough', () => {
    const ask = (over: Row, can = ALL, may = true) => {
      cleanup()
      n += 1
      draw(KICK, four(over), can, false, may)
      return asked().length
    }
    expect([ask({}), ask({}, NONE), ask({ people: [ALI, SITI] }), ask({ me: null }), ask({ me: id('Rachel') }), ask({ status: 'draft', signed: {} }), ask({}, ALL, false)]).toEqual([2, 2, 0, 0, 0, 0, 0])
  })

  it('signs what was read: changed meanwhile, that comes in and is looked at first', async () => {
    draw(KICK, four())
    lay({ vals: { Budget: 'RM 9,000' } })
    await press(asked()[0])
    expect([said(), !!screen.getByText('RM 9,000'), signs()[1]]).toEqual(['Somebody else wrote in them meanwhile. Look again, then sign.', true, 'MMeiSign'])
    await press(asked()[0])
    expect([acts.signMktMinutes.mock.lastCall, signs()[1]]).toEqual([[`min-${n}`, 5], 'MMei24 Dec, 6:10 pm'])
  })

  it('nobody answered: what stands there says whether they signed; refused, why', async () => {
    draw(KICK, four())
    acts.signMktMinutes.mockRejectedValueOnce(new Error('Failed to fetch'))
    await press(asked()[0])
    expect([said(), signs()[1]]).toEqual(['It could not be saved. Please try again.', 'MMeiSign'])
    acts.signMktMinutes.mockResolvedValueOnce({ ok: false, reason: 'Only whoever was there signs.', bad: true })
    await press(asked()[0])
    expect(said()).toBe('Only whoever was there signs.')
    const really = acts.signMktMinutes.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    acts.signMktMinutes.mockImplementationOnce(async (...a: unknown[]) => { await really(...a); throw new Error('Failed to fetch') })
    await press(asked()[0])
    expect([said(), signs()[1]]).toEqual(['Signed', 'MMei24 Dec, 6:10 pm'])
  })

  it('…nobody answered, and somebody took them off meanwhile: nothing says that they signed', async () => {
    draw(KICK, four())
    acts.signMktMinutes.mockImplementationOnce(async () => { lay({ people: [id('Rachel'), ALI] }); throw new Error('Failed to fetch') })
    await press(asked()[0])
    expect([said(), signs()]).toEqual(['It could not be saved. Please try again.', ['RRachel14 Dec, 4:10 pm', 'AAli']])
  })

  it('says who has no login to sign with: it is not on them', () => {
    draw(KICK, four({ noLogin: [ALI, SITI], signed: { by: RACHEL, also: [{ name: 'Siti', staff: SITI, at: at('17:40') }] } }))
    expect(signs()).toEqual(['RRachel14 Dec, 4:10 pm', 'MMeiSign', 'AAliNo login', 'SSiti14 Dec, 5:40 pm'])
  })

  it('somebody else’s comes in while they are open', async () => {
    draw(KICK, four())
    rows = { ...(rows as Row), signed: { by: RACHEL, also: [{ name: 'Ali', staff: ALI, at: at('17:45') }] } }
    await pass(15_000)
    expect(signs()).toEqual(['RRachel14 Dec, 4:10 pm', 'MMeiSign', 'AAli14 Dec, 5:45 pm', 'SSiti'])
  })

  it('stays where somebody is taken off after it, and says when it was given before a change', () => {
    draw(KICK, four({
      people: [id('Rachel'), MEI], signed: { by: RACHEL, also: [{ name: 'Siti', staff: SITI, at: at('17:40') }, { name: 'LIM SOO HAN', staff: 'gone-1', at: '2026-12-28T17:00:00+08:00' }] },
      edited: { by: 'Rachel', staff: id('Rachel'), at: '2026-12-28T15:10:00+08:00' },
    }))
    expect(signs()).toEqual(['RRachel14 Dec, 4:10 pm', 'MMeiSign', 'SSiti14 Dec, 5:40 pm', 'LLim Soo Han28 Dec, 5:00 pm'])
    expect([...section('Signatures').querySelectorAll('time')].map(x => x.title)).toEqual(['Signed before the change of 28 Dec', 'Signed before the change of 28 Dec', ''])
  })

  it('stands at the foot, wherever the template has a place for it', () => {
    const where = (over: Row) => {
      cleanup()
      n += 1
      draw(KICK, four(over))
      const all = screen.getAllByRole('region').map(x => x.getAttribute('aria-label'))
      return all[all.indexOf('Signatures') + 1] ?? 'the foot'
    }
    const t = sampleNote(KICK).template as { fields: Row[] }
    const signs_ = t.fields.find(x => x.type === 'Signature') as Row
    const rest = t.fields.filter(x => x !== signs_)
    expect([where({}), where({ template: { ...t, fields: rest } }), where({ template: { ...t, fields: [...rest.slice(0, 5), signs_, ...rest.slice(5)] } }), where({ template: { ...t, fields: [signs_, ...rest] } })]).toEqual(['the foot', 'the foot', 'the foot', 'the foot'])
  })
})

describe('finished', () => {
  const OBJECTIVE = 'Sell 120 sofa subscriptions before Chinese New Year.'

  it('they are read: only what was written, the words of it alone; Edit opens them, and they stay done and signed', async () => {
    draw(KICK, { vals: { ...(sampleNote(KICK).vals as Row), Budget: '' } })
    expect([screen.queryByRole('textbox'), screen.queryByRole('region', { name: 'Budget' }), screen.queryByRole('button', { name: 'Done' }), edited()]).toEqual([null, null, null, null])
    expect(within(section('Action items')).getAllByRole('row').map(x => x.textContent)).toEqual(['WhatWhoDue', 'ScriptMMei16 Dec', 'Shoot at the houseAAli17 Dec', 'Caption and postJJason29 Dec'])
    await more('Edit')
    expect(acts.writeMktMinutes).not.toHaveBeenCalled()
    type(field('Objective'), 'Sell 150')
    await pass(900)
    expect(sent()).toEqual([{ vals: { Objective: 'Sell 150' } }])
    // While they are written nobody signs them.
    expect([(rows as Row).status, signs()[0], screen.queryByRole('button', { name: 'Sign' })]).toEqual(['completed', 'RRachel14 Dec, 4:10 pm', null])
    // Done again: they stay here, signed as they were, and the page says who changed them.
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([acts.finishMktMinutes.mock.calls.length, router.push.mock.calls.length, screen.queryByRole('textbox'), signs()[0], edited()?.textContent]).toEqual([0, 0, null, 'RRachel14 Dec, 4:10 pm', 'Edited by Mei · 24 Dec, 5:25 pm'])
  })

  it('Edit, then Done with nothing changed: nothing is written, and nothing is said of it', async () => {
    draw(KICK, {})
    const was = rows
    await more('Edit')
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([acts.writeMktMinutes.mock.calls.length, acts.finishMktMinutes.mock.calls.length, rows === was, screen.queryByRole('textbox'), edited()]).toEqual([0, 0, true, null, null])
  })

  /** Whose box says that it has to be filled in. */
  const asks = () => screen.queryAllByText('Has to be filled in').map(x => x.closest('section')?.dataset.name ?? 'Title')

  it('what has to be filled in stays so: taken out, its box says it at once, it is never sent, and Done leads there', async () => {
    draw(KICK, {})
    await more('Edit')
    expect(asks()).toEqual([])
    type(field('Objective'), '')
    type(field('Budget'), '')
    await pass(900)
    expect([asks(), sent()]).toEqual([['Objective'], [{ vals: { Budget: null } }]])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([!!screen.getByRole('button', { name: 'Done' }), document.activeElement]).toEqual([true, field('Objective')])
    type(field('Title'), ' ')
    for (const x of within(section('Decisions')).getAllByRole('textbox')) type(x, '')
    await pass(900)
    expect([asks(), sent().length]).toEqual([['Title', 'Objective', 'Decisions'], 1])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([document.activeElement, screen.queryByRole('status')]).toEqual([field('Title'), null])
    // Written on again, it goes, and they are read.
    type(field('Title'), 'CNY kick-off')
    type(field('Objective'), 'Sell 150')
    type(field('Decision 1'), 'Reel on 28 Dec')
    expect(asks()).toEqual([])
    await press(screen.getByRole('button', { name: 'Done' }))
    expect([sent().slice(1), screen.queryByRole('textbox')]).toEqual([[{ title: 'CNY kick-off', vals: { Objective: 'Sell 150', Decisions: { rows: [['Reel on 28 Dec']], ids: ['d0'] } } }], null])
  })

  it('…who was there too, where the template asks it; before they are done nothing is said of either', async () => {
    const t = sampleNote(KICK).template as { fields: Row[] }
    const crew = { people: [id('Mei')], template: { ...t, fields: t.fields.map(x => (x.type === 'People' ? { ...x, req: true } : x)) } }
    const off = async () => {
      await press(within(section('People')).getByRole('button', { name: /Mei/ }))
      await press(screen.getByRole('menuitemcheckbox', { name: 'Mei' }))
      await pass(900)
    }
    draw(KICK, crew)
    await more('Edit')
    await off()
    expect([asks(), sent()]).toEqual([['People'], []])
    cleanup()
    n += 1
    draw(KICK, { ...crew, status: 'draft', signed: {} })
    await off()
    type(field('Objective'), '')
    await pass(900)
    expect([asks(), sent()]).toEqual([[], [{ people: [] }, { vals: { Objective: null } }]])
  })

  it('…left like that, nothing is sent and nothing waits: they read as they were', async () => {
    const { unmount } = draw(KICK, {})
    await more('Edit')
    type(field('Objective'), '')
    const leaving = createEvent('beforeunload', window, { cancelable: true })
    fireEvent(window, leaving)
    unmount()
    await pass(900)
    expect([leaving.defaultPrevented, acts.writeMktMinutes.mock.calls.length]).toEqual([false, 0])
    drawAgain()
    expect(!!screen.getByText(OBJECTIVE)).toBe(true)
  })

  it('…taken out before, and done by somebody else meanwhile: they read as they were signed, and Edit starts from there', async () => {
    draw()
    type(field('Objective'), '')
    siti()
    await pass(900)
    expect([said(), ((rows as Row).vals as Row).Objective]).toEqual(['The minutes are done: Objective cannot be left empty.', OBJECTIVE])
    await pass(15_000)
    expect([said(), !!screen.getByText(OBJECTIVE)]).toEqual(['Siti finished these minutes', true])
    await more('Edit')
    expect([field('Objective').value, asks()]).toEqual([OBJECTIVE, []])
  })

  it('one line says who changed them last; it opens what was changed — who, when, where, what it said and what it says since', async () => {
    draw(KICK, { edited: { by: 'Siti', staff: id('Siti'), at: '2026-12-28T15:10:00+08:00' } })
    const rpc = db.rpc.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    const row = (over: Row) => ({ id: 1, sitting: 's1', by: 'Siti', staff: id('Siti'), at: '2026-12-28T15:10:00+08:00', ...over })
    db.rpc.mockImplementation(async (fn: string, ...a: unknown[]) => (fn === 'mkt_minutes_changed' ? {
      data: {
        names: { [id('Ali')]: 'Ali', [id('Mei')]: 'Mei' },
        rows: [row({ sitting: 's0', part: 'v:Budget', was: null, now: 'RM 3,000', by: 'ALI HASSAN', staff: id('Ali'), at: '2026-12-27T09:00:00+08:00' }), row({ id: 2, part: 'v:Objective', was: OBJECTIVE, now: OBJECTIVE.replace('120', '150') }),
          row({ id: 4, part: 'on', was: '2026-12-14', now: '2026-12-15', at: '2026-12-27T23:55:00+08:00' }), row({ id: 5, part: 'title', was: 'Kickoff', now: 'Kick-off', at: '2026-12-28T15:10:40+08:00' }),
          row({ id: 3, at: '2026-12-28T14:02:00+08:00', part: 'v:Action items', was: { rows: [['Script', id('Mei'), '2026-12-16']], ids: ['f0'] }, now: { rows: [['Script', id('Ali'), '2026-12-16'], ['Van', '', '']], ids: ['f0', 'x1'] } })],
      }, error: null,
    } : rpc(fn, ...a)))
    expect(edited()?.textContent).toBe('Edited by Siti · 28 Dec, 3:10 pm')
    await press(edited() as Element)
    const list = screen.getByRole('dialog', { name: 'Edited' })
    expect(db.rpc).toHaveBeenLastCalledWith('mkt_minutes_changed', { p_id: `min-${n}` })
    const [first, second] = within(list).getAllByRole('listitem')
    // The last of it on top; a part that was changed at another time says so.
    expect([within(first).getByText('Siti').tagName, first.querySelector('time')?.textContent, [...first.querySelectorAll('dt')].map(x => x.textContent)]).toEqual(['B', '28 Dec, 3:10 pm', ['Objective', 'Date27 Dec, 11:55 pm', 'Title', 'Action items2:02 pm']])
    expect([...first.querySelectorAll('dd p')].map(x => x.textContent)).toEqual(['Sell 120150 sofa subscriptions before Chinese New Year.', '14 Dec15 Dec', 'KickoffKick-off', 'Script · MeiAli · 16 Dec', 'Van'])
    expect([[...first.querySelectorAll('del')].map(x => x.textContent), [...first.querySelectorAll('ins')].map(x => x.textContent)]).toEqual([['120', '14 Dec', 'Kickoff', 'Mei'], ['150', '15 Dec', 'Kick-off', 'Ali', 'Van']])
    expect(second.textContent).toBe('AAli Hassan27 Dec, 9:00 amBudgetRM 3,000')
    // It cannot be read just now: that is said, and it is asked for again the next time.
    fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape' })
    db.rpc.mockImplementation(async (fn: string, ...a: unknown[]) => (fn === 'mkt_minutes_changed' ? { data: null, error: { message: 'Failed to fetch' } } : rpc(fn, ...a)))
    await press(edited() as Element)
    expect(within(screen.getByRole('dialog', { name: 'Edited' })).getByText('It could not be read. Please open it again.')).toBeInTheDocument()
  })

  it('whoever may only look has no field and no list, and signs all the same', async () => {
    draw('MIN-2612-004', { people: [id('Aina'), id('Mei')] }, NONE)
    expect([screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'More' }), screen.queryByRole('button', { name: 'Link a task' }), screen.getAllByRole('button', { name: 'Sign' }).length]).toEqual([null, null, null, 2])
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
    const { unmount } = render(drawn(minutesFromDoc(rows) as MinDoc, ALL, false, null, true, shut('CONTS')))
    await press(within(section('Next month')).getByRole('button', { name: 'Row' }))
    type(field('What, row 3'), 'Call the printer')
    await press(item('Call the printer'))
    await press(within(screen.getByRole('menu', { name: 'Who' })).getByRole('menuitem', { name: /Hafiz/ }))
    const offered = within(screen.getByRole('menu', { name: 'Company' })).getAllByRole('menuitem').map(x => x.getAttribute('aria-label') ?? x.textContent)
    expect([offered.length, offered.some(x => /Conts/.test(x ?? ''))]).toEqual([subs.length - 1, false])
    unmount()
    acts.taskFromMinutes.mockResolvedValue(made)
    rows = { ...sampleNote(KICK, { status: 'draft', signed: {} }), id: `min-${n}-own` }
    render(drawn(minutesFromDoc(rows) as MinDoc, ALL, false, null, true, shut('CAR')))
    await press(item('Script'))
    expect(acts.taskFromMinutes.mock.calls.at(-1)?.[2]).toBe('co-CAR')
  })

  // Loo, 28 Dec 2026 (A1): his task said 30 Dec, its line in the minutes went on saying 29 Dec.
  it('is due when its task is: said here, changed there; what was typed at the meeting is kept as it was', async () => {
    const typed = () => ((rows as Row).vals as Record<string, { rows: string[][] }>)['Action items'].rows.map(r => r[2])
    const were = (() => { draw(KICK, { links: [{ id: 'p-new', trackId: 'TSK-CAR-2612-030', title: 'Script', sub: 'co-CAR', item: 'f0', due: '2027-01-15' }] }); return typed() })()
    const days = () => within(section('Action items')).getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell')[2].textContent)
    expect(were[0]).not.toBe('2027-01-15')
    expect([days()[0], days()[1]]).toEqual(['15 Jan', shortDay(were[1])])
    await more('Edit')
    expect(days()[0]).toBe('15 Jan')
    const pick = (row: number) => within(section('Action items')).queryByRole('button', { name: new RegExp(`^Due, row ${row}`) })
    expect([pick(1), !!pick(2)]).toEqual([null, true])
    type(field('What, row 1'), 'Write the script')
    await pass(2000)
    expect([((rows as Row).vals as Record<string, { rows: string[][] }>)['Action items'].rows[0][0], typed()]).toEqual(['Write the script', were])
  })
  it('made here, it stands on its task’s day at once', async () => {
    draw()
    acts.taskFromMinutes.mockResolvedValue({ ...made, due: '2027-01-15' })
    await press(item('Script'))
    expect(within(within(section('Action items')).getAllByRole('row')[1]).getAllByRole('cell')[2].textContent).toBe('15 Jan')
    await undo()
    expect(within(within(section('Action items')).getAllByRole('row')[1]).getAllByRole('cell')[2].textContent).not.toBe('15 Jan')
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
