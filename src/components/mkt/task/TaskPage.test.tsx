import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { taskFromRow, type MktTaskPage, type TaskViewer } from '@/lib/marketing/task'
import type { LibFile, TaskFile } from '@/lib/marketing/library'
import type { MktMate } from '@/lib/marketing/work-list'

// 2026-12-26 — the task page of Marketing View v2 (note 06), walked as each hand it passes through: accept, then start; what
// a stage asks for, kept as it is typed; passed on, approved or sent back; a name and a day changed; a part given to somebody
// else and its own page; what stands behind the dots. What each button does in the database: tests/member-sql/
// validate-marketing-accept-start.mjs; what the page shows of whom: lib/marketing/task-doc.test.ts.

const actions = vi.hoisted(() => Object.fromEntries([
  'acceptMktStage', 'startMktStage', 'saveMktWork', 'saveMktStageFiles', 'submitMktStage', 'decideMktStage', 'addMktSubtask', 'takeMktSubtask', 'saveMktSubtask', 'deliverMktSubtask',
  'reviewMktSubtask', 'changeMktSubtask', 'removeMktSubtask', 'nudgeMkt', 'setMktSeries', 'markMktPost', 'unmarkMktPost', 'deleteMktProject', 'detachMktTaskFile', 'addMktOption', 'pressMktFor',
].map(n => [n, vi.fn()])))
/** What each save says to have stood there: beside what changed, which is all the other tests ask about. */
const stood = vi.hoisted(() => [] as unknown[])
vi.mock('@/lib/marketing/actions', () => {
  const bare = (name: string) => (project: string, of: unknown, { was, ...work }: { was?: unknown }) => {
    stood.push(was)
    return actions[name](project, of, work)
  }
  const files = (project: string, of: unknown, list: unknown, was: unknown) => {
    stood.push({ files: was })
    return actions.saveMktStageFiles(project, of, list)
  }
  return { ...actions, saveMktWork: bare('saveMktWork'), saveMktSubtask: bare('saveMktSubtask'), saveMktStageFiles: files }
})
const taskActions = vi.hoisted(() => ({ markMktWork: vi.fn(), reassignMktStage: vi.fn(), reassignMktApprover: vi.fn(), setMktTaskNotify: vi.fn(), setMktInCharge: vi.fn(), addMktStageOption: vi.fn() }))
vi.mock('@/lib/marketing/task-actions', () => taskActions)
const moves = vi.hoisted(() => ({ moveMktStage: vi.fn(), undoMktMove: vi.fn() }))
vi.mock('@/lib/marketing/calendar-actions', () => moves)
const bucket = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }))
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => bucket } }) }))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
// Where the bytes go is asked of the server; the small pictures are the browser's (library/send.ts, looks.ts).
const prepare = vi.hoisted(() => vi.fn())
vi.mock('@/lib/marketing/library-actions', () => ({ prepareMktFiles: prepare }))
vi.mock('../library/looks', () => ({ looksOf: async () => ({ preview: null, look: null, read: null, shape: null, cut: false }) }))
// The Library's window has a test of its own (library/Pick.test.tsx): here, what it gives back.
const library = vi.hoisted(() => ({ asked: null as { co: string | null; several?: boolean; taken?: readonly string[]; onDone: (add: unknown[], off: string[], late: string[]) => void } | null }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))
vi.mock('../audit/read', () => ({ readProjectLog: vi.fn(async () => ({ log: null })) }))
const campActions = vi.hoisted(() => ({ linkMktCampaign: vi.fn(), saveMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => campActions)
const camp = vi.hoisted(() => ({ openNewCampaign: vi.fn() }))
vi.mock('../campaign/open-new', () => camp)
const minActions = vi.hoisted(() => ({ linkMktMinutes: vi.fn() }))
vi.mock('@/lib/marketing/minutes-actions', () => minActions)
const billActions = vi.hoisted(() => ({ linkMktBill: vi.fn() }))
vi.mock('@/lib/marketing/bill-actions', () => billActions)
const newMin = vi.hoisted(() => ({ openNewMinutes: vi.fn() }))
vi.mock('../minutes/open-new', () => newMin)

import type { TaskBill } from '@/lib/marketing/bill-ties'
import { campaignsFromRow, type CampRow } from '@/lib/marketing/campaigns'
import { minutesListFromRow, minutesPicks, type MinutesPick } from '@/lib/marketing/minutes-list'
import { fieldPart, filePart } from '@/lib/marketing/talk'
import { forgetReads, markRead } from '@/lib/route-freshen'
import { back } from '@/test/mkt-pulse'
import { sampleMinutes } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { DropHost } from '../frame/Drop'
import look from './page.module.css'
import TaskPage from './TaskPage'

const [RACHEL, ALI, MEI] = ['s-rachel', 's-ali', 's-mei']
const TEAM = [[RACHEL, 'Rachel'], [ALI, 'Ali'], [MEI, 'Mei']].map(([id, first]) => ({ id, user: `u-${id}`, full: first, first, title: null, capacity: 5 }))
const MATES: MktMate[] = [{ id: ALI, name: 'Ali', hue: 1, load: 2, login: true }, { id: MEI, name: 'Mei', hue: 2, load: 0, login: true }, { id: RACHEL, name: 'Rachel', hue: 3, load: 1, login: true }]
const FORM = [{ label: 'Draft video', type: 'File' }, { label: 'Edit notes', type: 'Text' }, { label: 'Music licensed', type: 'Checkbox' }]
const FULL = { vals: { 'Edit notes': '28 s cut', 'Music licensed': false }, files: [{ path: 'stage/k/cut.mp4', name: 'cut.mp4', size: 9, mime: 'video/mp4', field: 'Draft video' }] }
type Row = Record<string, unknown>
let made = 0

/** Script (Mei, done) → Edit (Ali's; Rachel says yes) → Post (Mei). */
function page(me: string, edit: Row = {}, more: { project?: Row; subtasks?: Row[]; events?: Row[]; series?: Row; stages?: Row[] } = {}): MktTaskPage {
  const base = { project: 'p1', sla: 1, spec: { form: [] }, work: {} }
  return taskFromRow({
    today: '2026-12-24', me, manages: me === RACHEL, team: TEAM, holidays: [], events: more.events ?? [], subtasks: more.subtasks ?? [], series: more.series ?? null, minutes: null,
    sub: { id: 'sub', code: 'CAR', name: 'Carres', client: false, pic: 'Kelvin' },
    project: { id: 'p1', trackId: 'TSK-CAR-2612-014', kind: 'quick', sub: 'sub', title: 'CNY reels', status: 'active', qType: 'social', brief: 'A family swaps its sofa.', owner: MEI, cur: 1,
      createdAt: `2026-12-15T0${made++ % 10}:00:00Z`, startsOn: '2026-12-15', dueOn: '2026-12-29', ...more.project },
    stages: more.stages ?? [
      { ...base, idx: 0, name: 'Script', owner: MEI, status: 'done', ver: 1, dueOn: '2026-12-16', doneAt: '2026-12-16T08:00:00Z', work: { vals: { Hook: 'Old sofa out' } }, spec: { form: [{ label: 'Hook', type: 'Text' }] } },
      { ...base, idx: 1, name: 'Edit', owner: ALI, status: 'accepted', startedAt: '2026-12-23T01:00:00Z', enteredAt: '2026-12-23T01:00:00Z', ver: 0, apprIdx: 0, dueOn: '2026-12-28', levels: [{ ids: [RACHEL], rule: 'any' }], spec: { form: FORM }, ...edit },
      { ...base, idx: 2, name: 'Post', owner: MEI, status: 'planned', dueOn: '2026-12-29' },
    ],
  }) as MktTaskPage
}
const MANAGER: TaskViewer = { edit: true, approve: true, manage: true, create: true }
const STAFF: TaskViewer = { edit: true, approve: true, manage: false, create: true }
/** The server's clock: ten seconds on at every read and every save — the whole file stays before six in the evening of that day. */
let ticks = 0
const clock = () => new Date(Date.UTC(2026, 11, 24, 8, 0, 10 * ticks++)).toISOString()
const draw = (initial: MktTaskPage, can: TaskViewer, more: Partial<Parameters<typeof TaskPage>[0]> = {}) =>
  render(<DropHost><TaskPage initial={initial} can={can} at={clock()} mates={MATES} files={[]} lists={{}} ads={null} contents={[]} {...more} /></DropHost>)
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const stage = (name: string) => screen.getByRole('region', { name })
/** Why a button is grey, written beside it: nothing is pointed at on a phone (Loo, 28 Dec 2026). */
const grey = (name: string) => document.getElementById(button(name).getAttribute('aria-describedby') ?? '')?.textContent ?? ''
/** The page's look, where what matters cannot be seen without a browser. */
const css = postcss.parse(readFileSync('src/components/mkt/task/page.module.css', 'utf8'))
const rule = (name: string) => {
  const said: Record<string, string> = {}
  css.walkRules(r => { if (r.selector === name && r.parent?.type === 'root') r.walkDecls(d => { said[d.prop] = d.value }) })
  return said
}
/** What was last said: over the page, a band may say whom one works for. */
const said = () => screen.getAllByRole('status').at(-1)?.textContent
/** The stage a step is for: the one the page shows. */
const meant = (ver = 0, stage = 1) => ({ stage, ver, level: 0 })
const wait = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)) })

beforeEach(() => {
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(moves), ...Object.values(router), ...Object.values(campActions), camp.openNewCampaign, minActions.linkMktMinutes, newMin.openNewMinutes, bucket.upload, bucket.remove]) f.mockReset()
  campActions.linkMktCampaign.mockResolvedValue({ ok: true })
  minActions.linkMktMinutes.mockResolvedValue({ ok: true })
  billActions.linkMktBill.mockReset().mockResolvedValue({ ok: true })
  talk.writeMktTalk.mockReset().mockResolvedValue({ ok: true, talk: null })
  db.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  for (const f of [...Object.values(actions), ...Object.values(taskActions)]) f.mockImplementation(async () => ({ ok: true, page: null, missing: [], at: clock() }))
  prepare.mockReset().mockImplementation(async (list: unknown[]) => ({ ok: true, plans: list.map(() => ({ ok: true, backend: 'supabase' })) }))
  library.asked = null
  bucket.upload.mockResolvedValue({ data: { path: 'x' }, error: null })
  bucket.remove.mockResolvedValue({ data: [], error: null })
  sessionStorage.clear()
  stood.length = 0
  window.history.replaceState(null, '', '/marketing/projects/TSK-CAR-2612-014')
})
afterEach(cleanup)

describe('from one state to the next', () => {
  it('Assigned: Accept or Start; accepted, only Start; nobody else has either', async () => {
    const fresh = { status: 'todo', startedAt: null }
    const { unmount } = draw(page(ALI, fresh), STAFF)
    actions.acceptMktStage.mockResolvedValue({ ok: true, page: page(ALI, { startedAt: null }) })
    await press(button('Accept'))
    expect(actions.acceptMktStage).toHaveBeenCalledExactlyOnceWith('p1', meant())
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
    await press(button('Start'))
    expect(actions.startMktStage).toHaveBeenCalledExactlyOnceWith('p1', meant())
    unmount()
    draw(page(MEI, fresh), STAFF)
    expect([screen.queryByRole('button', { name: 'Accept' }), screen.queryByRole('button', { name: 'Start' })]).toEqual([null, null])
  })

  it('on the way: what it asks for is kept as it is typed, and it goes on once everything is in', async () => {
    draw(page(ALI), STAFF)
    const on = button('Send to Rachel')
    expect([on.disabled, on.title, grey('Send to Rachel')]).toEqual([true, '', 'Fill in Draft video, Edit notes, Music licensed'])
    const notes = screen.getByRole('textbox', { name: 'Edit notes' })
    fireEvent.change(notes, { target: { value: '28 s' } })
    fireEvent.change(notes, { target: { value: '28 s cut ' } })
    expect(actions.saveMktWork).not.toHaveBeenCalled()
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenCalledExactlyOnceWith('p1', 1, { vals: { 'Edit notes': '28 s cut' } }), { timeout: 2000 })
    // No is an answer, kept at once.
    await press(within(screen.getByRole('group', { name: 'Music licensed' })).getByRole('button', { name: 'No' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { 'Music licensed': false } }))
    expect(grey('Send to Rachel')).toBe('Fill in Draft video')
  })

  it('sent: what is still typed is saved first; refused, it is said and nothing is lost', async () => {
    draw(page(ALI, { work: FULL }), STAFF)
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit notes' }), { target: { value: 'Two endings' } })
    actions.saveMktWork.mockResolvedValueOnce({ ok: false, reason: 'It is with its approver now.' })
    await press(button('Send to Rachel'))
    expect([said(), actions.submitMktStage.mock.calls.length]).toEqual(['It is with its approver now.', 0])
    expect((screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement).value).toBe('Two endings')
    actions.submitMktStage.mockResolvedValue({ ok: true, page: page(ALI, { status: 'review', ver: 1, work: FULL }) })
    await press(button('Send to Rachel'))
    expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { 'Edit notes': 'Two endings' } })
    expect(actions.submitMktStage).toHaveBeenCalledExactlyOnceWith('p1', null, meant())
    expect(screen.getByText('Approval')).toBeInTheDocument()
    // It waits: read, no longer filled in.
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(within(stage('Edit')).getByText('28 s cut')).toBeInTheDocument()
  })

  it('a stage handed on meanwhile: said, and the page is read again — when the window comes back too; what is typed stays', async () => {
    const { rerender } = draw(page(ALI, { work: FULL }), STAFF)
    actions.submitMktStage.mockResolvedValue({ ok: false, reason: 'That stage was handed on. Look at it again.' })
    await press(button('Send to Rachel'))
    expect([said(), router.refresh.mock.calls.length]).toEqual(['That stage was handed on. Look at it again.', 1])
    const notes = () => screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement
    fireEvent.change(notes(), { target: { value: 'Two endings' } })
    // Looked at again within a minute, it is as it was.
    markRead(window.location.pathname, performance.now())
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(1)
    forgetReads('/elsewhere', performance.now())
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(2)
    rerender(<DropHost><TaskPage initial={page(ALI, { work: FULL })} can={STAFF} at={clock()} mates={MATES} files={[]} lists={{}} ads={null} contents={[]} /></DropHost>)
    expect(notes().value).toBe('Two endings')
  })

  it('opened again within five minutes, the page the router kept shows what was typed since it was read', async () => {
    const kept = page(ALI)
    const at = clock()
    const { unmount } = draw(kept, STAFF, { at })
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit notes' }), { target: { value: 'Two endings' } })
    fireEvent.blur(screen.getByRole('textbox', { name: 'Edit notes' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenCalledOnce())
    unmount()
    const again = draw(kept, STAFF, { at })
    expect((screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement).value).toBe('Two endings')
    again.unmount()
    // Read since: what the server says.
    draw(kept, STAFF)
    expect((screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement).value).toBe('')
  })

  it('approval: yes, or back with what should change — the words are asked for', async () => {
    const wait = { status: 'review', ver: 1, work: FULL, submittedAt: '2026-12-24T07:00:00Z' }
    const { unmount } = draw(page(RACHEL, wait), STAFF)
    await press(button('Approve'))
    expect(actions.decideMktStage).toHaveBeenCalledExactlyOnceWith('p1', true, undefined, meant(1))
    await press(button('Ask for changes'))
    const why = screen.getByRole('textbox', { name: 'What should change?' })
    expect(document.activeElement).toBe(why)
    expect(button('Send back').disabled).toBe(true)
    fireEvent.change(why, { target: { value: ' Music is too loud ' } })
    await press(button('Send back'))
    expect(actions.decideMktStage).toHaveBeenLastCalledWith('p1', false, 'Music is too loud', meant(1))
    await press(button('Cancel'))
    expect(screen.queryByRole('textbox', { name: 'What should change?' })).toBeNull()
    unmount()
    // Its own person only waits.
    draw(page(ALI, wait), STAFF)
    expect([screen.queryByRole('button', { name: 'Approve' }), screen.queryByRole('button', { name: 'Ask for changes' })]).toEqual([null, null])
  })

  it('a manager nudges whoever it waits for; viewing as somebody, nothing can be pressed', async () => {
    actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'ALI', already: false })
    const { unmount } = draw(page(RACHEL), MANAGER)
    await press(button('Nudge'))
    expect([actions.nudgeMkt.mock.calls, said()]).toEqual([[['p1']], 'Nudged Ali'])
    unmount()
    // Nobody to nudge: its day has not come, or the stage has nobody yet.
    for (const [edit, project] of [[{ status: 'todo', startedAt: null }, { startsOn: '2027-01-06' }], [{ owner: null, status: 'todo', startedAt: null }, {}]] as [Row, Row][]) {
      const none = draw(page(RACHEL, edit, { project }), MANAGER)
      expect(screen.queryByRole('button', { name: 'Nudge' })).toBeNull()
      none.unmount()
    }
    draw(page(ALI), { edit: false, approve: false, manage: false, create: false })
    expect(within(stage('Edit')).queryAllByRole('button')).toEqual([])
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  // 2026-12-27 (note 02): Nudge is for whoever waits, not a manager's alone.
  it('whoever waits for it nudges too — a stage or a yes of theirs is still to come; nobody else', async () => {
    actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'Ali', already: true })
    const { unmount } = draw(page(MEI, {}, { project: { owner: RACHEL } }), STAFF)
    await press(button('Nudge'))
    expect(actions.nudgeMkt.mock.calls).toEqual([['p1']])
    unmount()
    const yes = draw(page(RACHEL), STAFF)
    expect(button('Nudge')).toBeEnabled()
    yes.unmount()
    // Her yes is not asked for any more, and nothing else of it is hers.
    draw(page(RACHEL, { levels: [] }), STAFF)
    expect(screen.queryByRole('button', { name: 'Nudge' })).toBeNull()
  })
})

describe('what a stage asks for', () => {
  it('a file goes to the Library’s place, then is kept with the work; refused, it is taken back', async () => {
    draw(page(ALI), STAFF)
    const file = new File(['x'], 'cut.mp4', { type: 'video/mp4' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Draft video'), { target: { files: [file] } }) })
    await waitFor(() => expect(actions.saveMktStageFiles).toHaveBeenCalled())
    const [path, sent] = bucket.upload.mock.calls[0]
    expect([/^library\/[0-9a-f-]{36}\/cut\.mp4$/.test(path), sent]).toEqual([true, file])
    expect(prepare).toHaveBeenCalledExactlyOnceWith([{ path, size: 1, type: 'video/mp4' }])
    expect(actions.saveMktStageFiles).toHaveBeenCalledWith('p1', 1, [expect.objectContaining({ path, name: 'cut.mp4', field: 'Draft video' })])
    expect(bucket.remove).not.toHaveBeenCalled()
    actions.saveMktStageFiles.mockResolvedValueOnce({ ok: false, reason: 'At most 20 files.' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Draft video'), { target: { files: [file] } }) })
    await waitFor(() => expect(bucket.remove).toHaveBeenCalledWith([bucket.upload.mock.calls[1][0]]))
    expect(said()).toBe('At most 20 files.')
  })

  it('or from the Library, opened on the task’s own company: what is picked is the answer, as it lies there', async () => {
    const one = { id: 'f-1', name: 'Makoto', path: 'library/k/makoto.webp', url: null } as LibFile
    const kept = { path: 'library/k/old.mp4', name: 'old.mp4', size: 9, mime: 'video/mp4', field: 'Draft video', lib: 'f-0' }
    draw(page(ALI, { work: { vals: {}, files: [kept] } }), STAFF)
    await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
    await press(screen.getByRole('menuitem', { name: 'Library' }))
    // Where a video is asked for it lists films, and links, which may be one (Loo, 28 Dec 2026: the photos stood there too).
    expect(library.asked).toMatchObject({ co: 'sub', several: true, taken: ['f-0'], kinds: ['video', 'link'] })
    // One more, and the one there taken off: one save of the whole list, nothing sent up again.
    await act(async () => library.asked!.onDone([one], ['f-0'], []))
    await waitFor(() => expect(actions.saveMktStageFiles).toHaveBeenCalledExactlyOnceWith('p1', 1, [{ path: 'library/k/makoto.webp', name: 'Makoto', field: 'Draft video' }]))
    expect([bucket.upload.mock.calls.length, screen.queryByRole('dialog', { name: 'Library' })]).toEqual([0, null])
    // A link kept in the Library answers as a link.
    await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
    await press(screen.getByRole('menuitem', { name: 'Library' }))
    await act(async () => library.asked!.onDone([{ id: 'f-2', name: 'Footage', path: null, url: 'https://drive.google.com/footage' } as LibFile], [], []))
    await waitFor(() => expect(JSON.stringify(actions.saveMktWork.mock.lastCall)).toContain('https://drive.google.com/footage'))
    // Closed as it was opened: nothing is saved.
    const saves = actions.saveMktStageFiles.mock.calls.length
    await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
    await press(screen.getByRole('menuitem', { name: 'Library' }))
    await act(async () => library.asked!.onDone([], [], []))
    expect(actions.saveMktStageFiles.mock.calls.length).toBe(saves)
    // …and one sent up in it that had not arrived as it was closed is said to be missing.
    await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
    await press(screen.getByRole('menuitem', { name: 'Library' }))
    await act(async () => library.asked!.onDone([], [], ['Lobby']))
    expect([said(), actions.saveMktStageFiles.mock.calls.length]).toEqual(['Lobby is not on the task, it has not arrived yet', saves])
  })

  // 2026-12-27, found by the review: the second field of a stage was not given the file, and nothing said so.
  it('one file of the Library may answer two fields, and be taken off one of them', async () => {
    const form = [{ label: 'Poster', type: 'File' }, { label: 'Story', type: 'File' }]
    const kept = { path: 'library/k/makoto.webp', name: 'Makoto', size: 9, mime: 'image/webp', field: 'Poster', lib: 'f-1' }
    const both = [{ path: kept.path, name: 'Makoto', field: 'Poster' }, { path: kept.path, name: 'Makoto', field: 'Story' }]
    draw(page(ALI, { spec: { form }, work: { vals: {}, files: [kept] } }), STAFF)
    actions.saveMktStageFiles.mockImplementation(async (_: string, __: number, list: Row[]) => ({ ok: true, at: clock(), page: page(ALI, { spec: { form }, work: { vals: {}, files: list.map(f => ({ ...kept, ...f })) } }) }))
    await press(within(stage('Edit')).getAllByRole('button', { name: /^Add / }).at(-1)!)
    await press(screen.getByRole('menuitem', { name: 'Library' }))
    // It is on the other field: here it is not picked yet.
    expect(library.asked!.taken).toEqual([])
    await act(async () => library.asked!.onDone([{ id: 'f-1', name: 'Makoto', path: kept.path, url: null } as LibFile], [], []))
    await waitFor(() => expect(actions.saveMktStageFiles).toHaveBeenCalledExactlyOnceWith('p1', 1, both))
    const crosses = () => within(stage('Edit')).queryAllByRole('button', { name: 'Remove Makoto' })
    await waitFor(() => expect(crosses().length).toBe(2))
    await press(crosses()[0])
    expect(actions.saveMktStageFiles).toHaveBeenLastCalledWith('p1', 1, [both[1]])
    await waitFor(() => expect(crosses().length).toBe(1))
  })

  // 2026-12-27, found by the review: after an answer that was lost the page took back a file the save had kept.
  it('an answer lost on the way is asked for once more; the file is taken back only where the save was refused', async () => {
    const file = new File(['x'], 'cut.mp4', { type: 'video/mp4' })
    const upload = () => act(async () => { fireEvent.change(screen.getByLabelText('Upload Draft video'), { target: { files: [file] } }) })
    draw(page(ALI), STAFF)
    actions.saveMktStageFiles.mockRejectedValueOnce(new Error('Failed to fetch'))
    await upload()
    await waitFor(() => expect(actions.saveMktStageFiles).toHaveBeenCalledTimes(2), { timeout: 4000 })
    // The same whole list, so whichever of the two was kept, it is kept once.
    expect(actions.saveMktStageFiles.mock.calls[1]).toEqual(actions.saveMktStageFiles.mock.calls[0])
    await waitFor(() => expect(button('Remove cut.mp4')).toBeInTheDocument())
    expect([bucket.remove.mock.calls.length, screen.queryByRole('status')]).toEqual([0, null])
    // Nothing comes back at all: it may well be there, so it stays, and that is said.
    actions.saveMktStageFiles.mockRejectedValue(new Error('Failed to fetch'))
    await upload()
    await waitFor(() => expect(said()).toBe('It could not be saved. Please try again.'), { timeout: 4000 })
    expect([actions.saveMktStageFiles.mock.calls.length, bucket.remove.mock.calls.length]).toEqual([4, 0])
  })

  it('or a link; one there is taken off with ×', async () => {
    draw(page(ALI, { work: FULL }), STAFF)
    await press(button(/^Remove cut.mp4/))
    expect(actions.saveMktStageFiles).toHaveBeenCalledWith('p1', 1, [])
    await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
    await press(screen.getByRole('menuitem', { name: 'Paste link' }))
    const link = screen.getByRole('textbox', { name: 'Paste link' })
    fireEvent.change(link, { target: { value: 'not a link' } })
    expect(button('Add').disabled).toBe(true)
    fireEvent.change(link, { target: { value: 'https://drive.google.com/cut' } })
    await press(button('Add'))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenCalledWith('p1', 1, { vals: { 'Draft video': 'https://drive.google.com/cut' } }))
  })

  // 2026-12-27 — the user's own test, point 14: what was typed is not lost when one goes on without pressing for it.
  it('a link pasted and gone on from is there; half a link, or one left with Esc, is not', async () => {
    draw(page(ALI, { work: FULL }), STAFF)
    await press(button(/^Remove cut.mp4/))
    const paste = async (value: string) => {
      await press(within(stage('Edit')).getByRole('button', { name: 'Add video or link' }))
      await press(screen.getByRole('menuitem', { name: 'Paste link' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'Paste link' }), { target: { value } })
    }
    await paste('drive.goo')
    await act(async () => { fireEvent.pointerDown(document.body) })
    await paste('https://drive.google.com/no')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(actions.saveMktWork).not.toHaveBeenCalled()
    await paste('https://drive.google.com/cut')
    await act(async () => { fireEvent.pointerDown(document.body) })
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenCalledExactlyOnceWith('p1', 1, { vals: { 'Draft video': 'https://drive.google.com/cut' } }))
  })

  it('a choice: ticked one after another, a missing one added on the spot; a shared list keeps it for everybody', async () => {
    const form = [{ label: 'Location', type: 'Multi-select', list: 'Locations' }, { label: 'Mood', type: 'Select', opts: ['Bright', 'Calm'] }]
    draw(page(ALI, { spec: { form } }), STAFF, { lists: { Locations: ['Showroom', 'LRT'] } })
    await press(button('Location'))
    await press(screen.getByRole('menuitemcheckbox', { name: 'LRT' }))
    await press(screen.getByRole('menuitemcheckbox', { name: 'Showroom' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { Location: ['Showroom', 'LRT'] } }))
    actions.addMktOption.mockResolvedValue({ ok: true, list: 'Locations', option: 'Studio A', opts: ['Showroom', 'LRT', 'Studio A'] })
    await press(screen.getByRole('menuitem', { name: 'Add an option' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Add an option' }), { target: { value: 'studio  a' } })
    await press(button('Add'))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { Location: ['Showroom', 'LRT', 'Studio A'] } }))
    expect(actions.addMktOption).toHaveBeenCalledWith('Locations', 'studio a')
    // Its own options: added to this task alone.
    taskActions.addMktStageOption.mockResolvedValue({ ok: true, option: 'Warm', page: null })
    await press(button('Mood'))
    await press(screen.getByRole('menuitem', { name: 'Add an option' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Add an option' }), { target: { value: 'Warm' } })
    await press(button('Add'))
    expect(taskActions.addMktStageOption).toHaveBeenCalledWith('p1', 1, 'Mood', 'Warm')
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { Mood: 'Warm' } }))
  })

  it('a table: its names and what the template wrote stand, a cell is typed, a row more is asked for', async () => {
    const form = [{ label: 'Shot list', type: 'Table', cols: [{ name: 'Part', type: 'Text' }, { name: 'Visual', type: 'Text' }, { name: 'OK', type: 'Checkbox' }], rows: [['Opening', 'Logo', ''], ['Ending', '', '']] }]
    draw(page(ALI, { spec: { form } }), STAFF)
    const table = screen.getByRole('table', { name: 'Shot list' })
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Visual', 'OK'])
    expect(within(table).queryByRole('textbox', { name: 'Opening, Visual' })).toBeNull()
    fireEvent.change(within(table).getByRole('textbox', { name: 'Ending, Visual' }), { target: { value: 'Price' } })
    await press(within(table).getByRole('button', { name: 'Ending, OK' }))
    await press(screen.getByRole('option', { name: 'No' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { 'Shot list': { rows: [['Opening', 'Logo', ''], ['Ending', 'Price', 'false']] } } }))
    await press(button('Row'))
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    // Which row, by the name its template gave it, and which cell.
    expect(grey('Send to Rachel')).toBe('Fill in Shot list (Opening, OK)')
  })
})

// 2026-12-27 — Loo: "manager 和 assistant manager 可以帮同事按"; "帮按也要对没有 login 的人有效"; "画面上清楚写着现在是在帮谁按". The same steps, through
// the one door the database has for it: tests/member-sql/validate-marketing-help.mjs.
describe('a manager works for whoever has it', () => {
  const HELPER = (over: Row = {}, more: Parameters<typeof page>[2] = {}, me = RACHEL) => {
    const p = page(me, over, more)
    return { ...p, approveFor: true }
  }
  const noLogin = (p: MktTaskPage) => ({ ...p, team: p.team.map(x => (x.id === ALI ? { ...x, user: null } : x)) })
  /** The buttons at the foot of a stage: whoever has it and its day are buttons too, over them. */
  const foot = (name = 'Edit') => [...stage(name).querySelectorAll('[class*="foot"] button')].map(b => b.textContent)
  const door = () => actions.pressMktFor.mock.calls
  const band = () => document.querySelector('[data-mv-help]')?.textContent ?? null
  const address = () => window.location.pathname + window.location.search

  it('she only looks, until she says so: whose it is, then the band, the address and every button say for whom', async () => {
    draw(noLogin(HELPER({ status: 'todo', startedAt: null })), MANAGER, { mates: MATES.map(m => (m.id === ALI ? { ...m, login: false } : m)) })
    // Nobody can ring somebody without a login.
    expect([within(stage('Edit')).getByText('Ali has no login'), foot(), band()]).toEqual([expect.anything(), ['Work for Ali'], null])
    await press(button('Work for Ali'))
    expect([band(), address(), foot()]).toEqual(['AYou are working for AliStop', '/marketing/projects/TSK-CAR-2612-014?for=s-ali', ['Accept for Ali', 'Start for Ali']])
    expect(within(stage('Edit')).queryByText('Ali has no login')).toBeNull()
    actions.pressMktFor.mockResolvedValue({ ok: true, page: HELPER({ startedAt: null }), at: clock(), option: '' })
    await press(button('Accept for Ali'))
    expect(door()).toEqual([[ALI, { step: 'accept', project: 'p1', at: meant() }]])
    expect(foot()).toEqual(['Start for Ali'])
    actions.pressMktFor.mockResolvedValue({ ok: true, page: HELPER(), at: clock(), option: '' })
    await press(button('Start for Ali'))
    expect(door()[1]).toEqual([ALI, { step: 'start', project: 'p1', at: meant() }])
    // The form is open as it is for him.
    expect([screen.getByRole('textbox', { name: 'Edit notes' }), button('Send to Rachel for Ali').disabled]).toEqual([expect.anything(), true])
    expect([actions.acceptMktStage, actions.startMktStage].map(f => f.mock.calls.length)).toEqual([0, 0])
    await press(button('Stop'))
    expect([band(), address(), screen.queryByRole('textbox'), foot()]).toEqual([null, '/marketing/projects/TSK-CAR-2612-014', null, ['Work for Ali']])
  })

  it('what is typed, picked, sent up and given out is his; an option of this task too', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    const form = [{ label: 'Edit notes', type: 'Text' }, { label: 'Mood', type: 'Select', opts: ['Bright', 'Calm'] }, { label: 'Clip', type: 'File' }]
    // A version of its own: this window remembers what it sent of each.
    draw(HELPER({ ver: 3, spec: { form }, work: { vals: { 'Edit notes': '28 s' } } }), MANAGER)
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit notes' }), { target: { value: '28 s cut' } })
    fireEvent.blur(screen.getByRole('textbox', { name: 'Edit notes' }))
    await waitFor(() => expect(door()).toEqual([[ALI, { step: 'save', project: 'p1', stage: 1, work: { vals: { 'Edit notes': '28 s cut' }, was: { vals: { 'Edit notes': ['28 s'] } } } }]]))
    actions.pressMktFor.mockResolvedValueOnce({ ok: true, page: null, at: clock(), option: 'Warm' })
    await press(button('Mood'))
    await press(screen.getByRole('menuitem', { name: 'Add an option' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Add an option' }), { target: { value: 'Warm' } })
    await press(button('Add'))
    expect(door()[1]).toEqual([ALI, { step: 'option', project: 'p1', stage: 1, field: 'Mood', option: 'Warm' }])
    await waitFor(() => expect(door()[2]).toEqual([ALI, { step: 'save', project: 'p1', stage: 1, work: { vals: { Mood: 'Warm' }, was: { vals: { Mood: [null] } } } }]))
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Clip'), { target: { files: [new File(['x'], 'cut.mp4', { type: 'video/mp4' })] } }) })
    await waitFor(() => expect(door()[3]).toEqual([ALI, { step: 'save', project: 'p1', stage: 1, work: { files: [expect.objectContaining({ name: 'cut.mp4', field: 'Clip' })], was: { files: [] } } }]))
    await press(within(stage('Edit')).getByRole('button', { name: 'Sub-task' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Sub-task' }), { target: { value: 'Thumbnail' } })
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(button('Create for Ali'))
    expect(door()[4]).toEqual([ALI, { step: 'sub_add', project: 'p1', stage: 1, title: 'Thumbnail', staff: MEI, due: '2026-12-28', field: null }])
    expect([actions.saveMktWork, actions.saveMktStageFiles, actions.addMktSubtask, taskActions.addMktStageOption].map(f => f.mock.calls.length)).toEqual([0, 0, 0, 0])
  })

  it('handed in for him, it is with its approver: her own yes is given as herself, anybody else’s for them', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    draw(HELPER({ work: FULL }), MANAGER)
    const sent = { status: 'review', ver: 1, work: FULL }
    actions.pressMktFor.mockResolvedValue({ ok: true, page: HELPER(sent), at: clock(), option: '' })
    await press(button('Send to Rachel for Ali'))
    expect(door()).toEqual([[ALI, { step: 'submit', project: 'p1', at: meant(), pick: null }]])
    expect([within(stage('Edit')).getByText('With Rachel to approve'), foot()]).toEqual([expect.anything(), ['Work as myself']])
    await press(button('Work as myself'))
    expect([band(), address()]).toEqual([null, '/marketing/projects/TSK-CAR-2612-014'])
    await press(button('Approve'))
    expect(actions.decideMktStage).toHaveBeenCalledExactlyOnceWith('p1', true, undefined, meant(1))
    cleanup()
    // The shared login, on nobody's record: it presses for Rachel too.
    window.history.replaceState(null, '', '/marketing/projects/TSK-CAR-2612-014')
    draw({ ...HELPER(sent), me: null }, MANAGER)
    await press(button('Work for Rachel'))
    actions.pressMktFor.mockReset().mockResolvedValue({ ok: true, page: { ...HELPER(sent), me: null }, at: clock(), option: '' })
    // For whom, on both of the buttons (Loo, 28 Dec 2026: only Approve said it).
    await press(button('Ask for changes for Rachel'))
    fireEvent.change(screen.getByRole('textbox', { name: 'What should change?' }), { target: { value: 'Louder' } })
    await press(button('Send back for Rachel'))
    expect(door()).toEqual([[RACHEL, { step: 'changes', project: 'p1', at: meant(1), reason: 'Louder' }]])
    await press(button('Cancel'))
    await press(button('Approve for Rachel'))
    expect(door()[1]).toEqual([RACHEL, { step: 'approve', project: 'p1', at: meant(1) }])
  })

  it('a yes is only offered where it may be given for them; several: she picks whose', async () => {
    const two = { status: 'review', ver: 1, work: FULL, levels: [{ ids: [MEI, ALI], rule: 'any' }], owner: RACHEL }
    const { unmount } = draw({ ...page(RACHEL, two), approveFor: false }, MANAGER)
    expect([within(stage('Edit')).getByText('With Mei or Ali to approve'), foot()]).toEqual([expect.anything(), ['Nudge']])
    unmount()
    draw({ ...page(RACHEL, two), approveFor: true }, MANAGER)
    await press(button('Work for …'))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([expect.stringContaining('Ali'), expect.stringContaining('Mei')])
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect([band(), foot()]).toEqual(['MYou are working for MeiStop', ['Ask for changes for Mei', 'Approve for Mei']])
  })

  it('a stage that is somebody else’s by now says whose, and offers that one; the address of nobody on the team is none', async () => {
    window.history.replaceState(null, '', '?for=s-mei')
    const { unmount } = draw(HELPER(), MANAGER)
    // Mei's comes after his.
    expect([band(), within(stage('Edit')).getByText('With Ali'), within(stage('Post')).getByText('Starts after Edit')].every(Boolean)).toBe(true)
    await press(button('Work for Ali'))
    expect([address(), band()]).toEqual(['/marketing/projects/TSK-CAR-2612-014?for=s-ali', 'AYou are working for AliStop'])
    unmount()
    window.history.replaceState(null, '', '?for=somebody')
    draw(HELPER(), MANAGER)
    expect(band()).toBeNull()
  })

  it('nobody but a manager: the address opens nothing, and nothing is offered; seen as somebody neither', () => {
    window.history.replaceState(null, '', '?for=s-ali')
    for (const [me, can] of [[MEI, STAFF], [null, { edit: false, approve: false, manage: false, as: { name: 'Ali', staff: ALI } }]] as [string | null, TaskViewer][]) {
      const { unmount } = draw({ ...HELPER(), me }, can)
      expect([band(), screen.queryByRole('textbox'), screen.queryByRole('button', { name: /^Work for/ })]).toEqual([null, null, null])
      expect(within(stage('Edit')).getByText(can.as ? 'Viewing as Ali' : 'With Ali')).toBeInTheDocument()
      unmount()
    }
  })

  it('a sub-task: from its task and back in the same hands, its steps his, its review whoever gave it', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    const sub = (over: Row = {}) => ({ id: 't1', code: 'TSK-CAR-2612-014-S1', project: 'p1', stage: 1, title: 'Thumbnail', assignee: MEI, status: 'todo', dueOn: '2026-12-28', ...over })
    const { unmount } = draw(HELPER({}, { subtasks: [sub()] }), MANAGER)
    expect(within(stage('Edit')).getByRole('link', { name: /Thumbnail/ })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-014-S1?for=s-ali')
    unmount()
    draw(HELPER({}, { subtasks: [sub()] }), MANAGER, { part: 'TSK-CAR-2612-014-S1' })
    expect(within(stage('Delivery')).getByText('Waiting for Mei to accept')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'CNY reels' })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-014?for=s-ali')
    await press(button('Work for Mei'))
    expect(screen.getByRole('link', { name: 'CNY reels' })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-014?for=s-mei')
    actions.pressMktFor.mockResolvedValue({ ok: true, page: HELPER({}, { subtasks: [sub({ status: 'working', startedAt: '2026-12-24T01:00:00Z' })] }), at: clock(), option: '' })
    await press(button('Start for Mei'))
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Two sizes' } })
    actions.pressMktFor.mockResolvedValueOnce({ ok: true, page: null, at: clock(), option: '' }).mockResolvedValue({ ok: true, page: HELPER({}, { subtasks: [sub({ status: 'ready', delivery: { v: 1 } })] }), at: clock(), option: '' })
    await press(button('Pass to Ali for Mei'))
    expect(door().map(([who, p]) => [who, p.step, p.subtask])).toEqual([[MEI, 'sub_start', 't1'], [MEI, 'sub_save', 't1'], [MEI, 'sub_send', 't1']])
    expect(door()[1][1].work).toEqual({ vals: {}, notes: 'Two sizes', was: { vals: {}, notes: [''] } })
    // Ali gave it: the review is his.
    await press(button('Work for Ali'))
    await press(button('Approve for Ali'))
    // …of the one that was looked at: sent again since, it is refused (the review of #1386, 4).
    expect(door()[3]).toEqual([ALI, { step: 'sub_approve', project: 'p1', subtask: 't1', v: 1 }])
  })

  it('refused — passed on a second ago: said, and the page is read again', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    draw(HELPER({ status: 'todo', startedAt: null }), MANAGER)
    actions.pressMktFor.mockResolvedValue({ ok: false, reason: 'It is Mei’s now. Look at it again.' })
    await press(button('Accept for Ali'))
    expect([said(), router.refresh.mock.calls.length]).toEqual(['It is Mei’s now. Look at it again.', 1])
  })

  it('open on another page, it opens on its own', async () => {
    draw(HELPER(), MANAGER, { inside: { scroller: { current: null }, onPage: () => undefined, again: () => undefined } })
    await press(button('Work for Ali'))
    expect([router.push.mock.calls, band()]).toEqual([[['/marketing/projects/TSK-CAR-2612-014?for=s-ali']], null])
  })
})

// 2026-12-27 — its person and a manager who works for them, or one person in two windows. The database's side — what is refused, what is put
// together — is tests/member-sql/validate-marketing-help.mjs. Each on a version of its own: this window remembers what it sent of each.
describe('two people in one form', () => {
  const FIELDS = [{ label: 'Hook', type: 'Text' }, { label: 'Mood', type: 'Text' }, { label: 'Shots', type: 'Table', cols: [{ name: 'Part', type: 'Text' }, { name: 'Visual', type: 'Text' }] }, { label: 'When', type: 'Date' }]
  const open = (ver: number, work: Row = { vals: { Hook: 'Old sofa out' } }) => draw(page(ALI, { ver, spec: { form: FIELDS }, work }), STAFF)
  const box = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement
  const type = (name: string, value: string) => { fireEvent.change(box(name), { target: { value } }) }
  const leave = (name: string) => act(async () => { fireEvent.blur(box(name)) })
  const refused = (clash: Row) => ({ ok: false, reason: `${Object.keys(clash).join(', ')}: changed meanwhile.`, clash })
  const sent = () => actions.saveMktWork.mock.calls.map(c => c[2])

  it('says what stood there as it was typed over; its own saves are known to it, and one whose answer never came', async () => {
    open(11)
    type('Hook', 'New sofa in')
    await leave('Hook')
    type('Hook', 'New sofa in, old one out')
    actions.saveMktWork.mockRejectedValueOnce(new Error('Failed to fetch'))
    await leave('Hook')
    expect(said()).toBe('It could not be saved. Please try again.')
    type('Hook', 'In, out')
    await leave('Hook')
    expect(stood).toEqual([{ vals: { Hook: ['Old sofa out'] } }, { vals: { Hook: ['New sofa in', 'New sofa in'] } }, { vals: { Hook: ['New sofa in', 'New sofa in', 'New sofa in, old one out'] } }])
  })

  it('written in by somebody else meanwhile: theirs beside one’s own, the rest is kept, and nothing is handed in until one is chosen', async () => {
    open(12)
    type('Hook', 'Mine')
    type('Mood', 'Warm')
    actions.saveMktWork.mockResolvedValueOnce(refused({ Hook: 'Hers' }))
    await leave('Mood')
    // Both went, one was refused, and the other went again by itself.
    expect(sent()).toEqual([{ vals: { Hook: 'Mine', Mood: 'Warm' } }, { vals: { Mood: 'Warm' } }])
    const beside = screen.getByRole('alert', { name: 'Hook: changed meanwhile' })
    expect([said(), box('Hook').value, beside.textContent, grey('Send to Rachel')]).toEqual(['Hook: changed meanwhile.', 'Mine', 'Changed meanwhileHersUse thisKeep mine', 'Hook: changed meanwhile'])
    // Typed on there, it waits; the page read again takes nothing away.
    type('Hook', 'Mine, better')
    await leave('Hook')
    expect([sent().length, screen.getByRole('alert')]).toEqual([2, beside])
    // Mine, knowing hers.
    await press(button('Keep mine'))
    await waitFor(() => expect(sent().at(-1)).toEqual({ vals: { Hook: 'Mine, better' } }))
    expect([(stood.at(-1) as { vals: Row }).vals.Hook, screen.queryByRole('alert'), box('Hook').value]).toEqual([['Hers'], null, 'Mine, better'])
  })

  it('or theirs: it stands in the field, and nothing is sent for it', async () => {
    open(13)
    type('Hook', 'Mine')
    actions.saveMktWork.mockResolvedValueOnce(refused({ Hook: 'Hers' }))
    await leave('Hook')
    await press(button('Use this'))
    expect([box('Hook').value, screen.queryByRole('alert'), sent().length]).toEqual(['Hers', null, 1])
    type('Hook', 'Hers, shorter')
    await leave('Hook')
    expect(stood.at(-1)).toEqual({ vals: { Hook: ['Hers'] } })
  })

  it('a table, a day, one they emptied: in words', async () => {
    open(14, { vals: { Shots: { rows: [['Opening', 'Logo']] }, When: '2026-12-28', Hook: 'Old sofa out' } })
    fireEvent.change(within(screen.getByRole('table', { name: 'Shots' })).getByRole('textbox', { name: /Visual/ }), { target: { value: 'Sofa' } })
    type('Hook', 'Mine')
    actions.saveMktWork.mockResolvedValueOnce(refused({ Shots: { rows: [['Opening', 'Logo, larger'], ['Ending', 'Price']] }, Hook: null }))
    await leave('Hook')
    expect(screen.getAllByRole('alert').map(a => a.querySelector('p')?.textContent)).toEqual(['Emptied', 'Opening · Logo, larger\nEnding · Price'])
    expect((stood[0] as { vals: Row }).vals).toEqual({ Hook: ['Old sofa out'], Shots: [{ rows: [['Opening', 'Logo']] }] })
    await press(screen.getAllByRole('button', { name: 'Use this' })[1])
    expect(within(screen.getByRole('table', { name: 'Shots' })).getAllByRole('row')).toHaveLength(3)
  })

  it('a stage that asks for nothing by name: its note the same way, and its links from the list they were made from', async () => {
    draw(page(ALI, { ver: 15, spec: { form: [] }, work: { notes: 'Old', links: [{ url: 'https://a.co/1', label: '' }] } }), STAFF)
    type('Note', 'Mine')
    actions.saveMktWork.mockResolvedValueOnce(refused({ '': 'Hers' }))
    await leave('Note')
    expect([stood[0], screen.getByRole('alert', { name: 'Note: changed meanwhile' }).querySelector('p')?.textContent, grey('Send to Rachel')]).toEqual([{ vals: {}, notes: ['Old'] }, 'Hers', 'Note: changed meanwhile'])
    await press(button('Use this'))
    expect(box('Note').value).toBe('Hers')
    await press(button('Remove a.co/1'))
    await waitFor(() => expect([sent().at(-1), stood.at(-1)]).toEqual([{ links: [] }, { links: [{ url: 'https://a.co/1', label: '' }] }]))
  })

  it('a manager stops working for somebody only once what was typed is kept, or looked at', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    draw({ ...page(RACHEL, { ver: 16, spec: { form: FIELDS }, work: { vals: { Hook: 'Old sofa out' } } }), approveFor: true }, MANAGER)
    const band = () => document.querySelector('[data-mv-help]')
    type('Hook', 'Mine')
    actions.pressMktFor.mockResolvedValueOnce(refused({ Hook: 'Hers' }))
    await press(button('Stop'))
    expect([!!band(), said()]).toEqual([true, 'Hook: changed meanwhile.'])
    await press(button('Stop'))
    expect([!!band(), said()]).toEqual([true, 'Hook: changed meanwhile'])
    await press(button('Use this'))
    type('Mood', 'Warm')
    await press(button('Stop'))
    expect([band(), actions.pressMktFor.mock.lastCall?.[0], actions.pressMktFor.mock.lastCall?.[1].work.vals, actions.saveMktWork.mock.calls.length]).toEqual([null, ALI, { Mood: 'Warm' }, 0])
  })

  // The review of #1386, 5: the old words stood on the page as kept, theirs in the database — and were handed in unseen.
  it('typed and taken back, where somebody else wrote meanwhile: theirs stand in the field, as they are kept', async () => {
    open(18, { vals: { Hook: 'Old sofa out' }, notes: '' })
    type('Hook', 'Old sofa out!')
    type('Hook', 'Old sofa out')
    actions.saveMktWork.mockResolvedValueOnce({ ok: true, missing: [], at: clock(), theirs: { Hook: 'Hers' } })
    await leave('Hook')
    expect([box('Hook').value, screen.queryByRole('alert'), sent()]).toEqual(['Hers', null, [{ vals: { Hook: 'Old sofa out' } }]])
    type('Hook', 'Hers, shorter')
    await leave('Hook')
    expect((stood.at(-1) as { vals: Record<string, string[]> }).vals.Hook[0]).toBe('Hers')
  })
  it('…and found so on the way to handing in, it is said, and nothing goes until it was seen', async () => {
    draw(page(ALI, { ver: 21, spec: { form: [{ label: 'Hook', type: 'Text' }] }, work: { vals: { Hook: 'Old sofa out' } } }), STAFF)
    type('Hook', 'Old sofa out!')
    type('Hook', 'Old sofa out')
    actions.saveMktWork.mockResolvedValueOnce({ ok: true, missing: [], at: clock(), theirs: { Hook: 'Hers' } })
    await press(button('Send to Rachel'))
    expect([said(), box('Hook').value, actions.submitMktStage.mock.calls.length]).toEqual(['Hook: changed meanwhile.', 'Hers', 0])
    await press(button('Send to Rachel'))
    expect(actions.submitMktStage).toHaveBeenCalledOnce()
  })

  // …6: ‹ or a row of the menu took what was typed along, without a word.
  it('left with theirs and one’s own still side by side: both are there when the page is', async () => {
    const first = open(19)
    type('Hook', 'Mine')
    actions.saveMktWork.mockResolvedValueOnce(refused({ Hook: 'Hers' }))
    await leave('Hook')
    type('Hook', 'Mine, better')
    first.unmount()
    const again = open(19)
    expect([box('Hook').value, screen.getByRole('alert', { name: 'Hook: changed meanwhile' }).textContent, grey('Send to Rachel')]).toEqual(['Mine, better', 'Changed meanwhileHersUse thisKeep mine', 'Hook: changed meanwhile'])
    await press(button('Keep mine'))
    await waitFor(() => expect(sent().at(-1)).toEqual({ vals: { Hook: 'Mine, better' } }))
    expect((stood.at(-1) as { vals: Row }).vals.Hook).toEqual(['Hers'])
    again.unmount()
    open(19)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  // …2: it went in the manager's own hands, was refused, and the file was thrown away.
  it('a file on its way up when she stops working for him: it is his all the same', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    let arrive: () => void = () => undefined
    bucket.upload.mockImplementation(() => new Promise(r => { arrive = () => r({ data: { path: 'x' }, error: null }) }))
    draw({ ...page(RACHEL, { ver: 20, spec: { form: [{ label: 'Clip', type: 'File' }] } }), approveFor: true }, MANAGER)
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Clip'), { target: { files: [new File(['x'], 'cut.mp4', { type: 'video/mp4' })] } }) })
    await press(button('Stop'))
    await act(async () => arrive())
    await waitFor(() => expect(actions.pressMktFor).toHaveBeenCalledOnce())
    expect(actions.pressMktFor.mock.lastCall).toEqual([ALI, { step: 'save', project: 'p1', stage: 1, work: { files: [expect.objectContaining({ name: 'cut.mp4', field: 'Clip' })], was: { files: [] } } }])
    expect([actions.saveMktStageFiles.mock.calls.length, bucket.remove.mock.calls.length]).toEqual([0, 0])
  })

  it('left by the browser’s Back with a word still on its way: it goes in the hands it was typed in', async () => {
    window.history.replaceState(null, '', '?for=s-ali')
    draw({ ...page(RACHEL, { ver: 17, spec: { form: FIELDS } }), approveFor: true }, MANAGER)
    type('Hook', 'Mine')
    await act(async () => { window.history.replaceState(null, '', '/marketing/projects/TSK-CAR-2612-014') })
    await waitFor(() => expect(actions.pressMktFor).toHaveBeenCalledOnce(), { timeout: 2000 })
    expect([actions.pressMktFor.mock.lastCall?.[0], actions.saveMktWork.mock.calls.length]).toEqual([ALI, 0])
  })
})

// 2026-12-27, found by the review: files and links are saved as whole lists, and two made at once took each other back.
describe('changes made at once', () => {
  const PNG = (name: string, field: string | null = 'Photos') => ({ path: `stage/${name}/${name}.png`, name: `${name}.png`, size: 9, mime: 'image/png', field })
  /** The database as mkt_stage_save keeps a stage, and one Server Action after another, as Next sends them. */
  const keeper = (edit: Row, files: Row[] = []) => {
    const work: { files: Row[]; links: Row[] } = { files, links: [] }
    const arrived = new Set(files.map(f => f.path))
    let line: Promise<unknown> = Promise.resolve()
    const next = <T,>(ms: number, run: () => T): Promise<T> => {
      const p = line.then(() => new Promise(r => setTimeout(r, ms))).then(run)
      line = p
      return p
    }
    actions.saveMktStageFiles.mockImplementation((_: string, __: number, list: Row[]) => next(60, () => {
      if (list.some(f => !arrived.has(f.path))) return { ok: false, reason: 'That file has not arrived — upload it again.' }
      for (const f of work.files) if (!list.some(x => x.path === f.path)) arrived.delete(f.path)
      work.files = list.map(f => work.files.find(x => x.path === f.path) ?? { ...f, size: 1, mime: 'image/png' })
      return { ok: true, at: clock(), page: page(ALI, { ...edit, work: { ...work } }) }
    }))
    actions.saveMktWork.mockImplementation((_: string, __: number, w: { links?: Row[] }) => next(30, () => {
      if (w.links) work.links = w.links
      return { ok: true, missing: [], at: clock() }
    }))
    return { work, arrived, names: () => work.files.map(f => f.name) }
  }
  const removes = () => screen.queryAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label'))

  it('a file in each of two fields, the second up before the first is kept: both stay', async () => {
    const edit = { spec: { form: [{ label: 'Photos', type: 'File' }, { label: 'Clip', type: 'File' }] } }
    const db = keeper(edit)
    bucket.upload.mockImplementation(async (path: string, f: File) => {
      await new Promise(r => setTimeout(r, f.name === 'one.png' ? 5 : 30))
      db.arrived.add(path)
      return { data: { path }, error: null }
    })
    draw(page(ALI, edit), STAFF)
    const file = (n: string) => new File(['x'], n, { type: 'image/png' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Photos'), { target: { files: [file('one.png')] } }) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Clip'), { target: { files: [file('two.png')] } }) })
    // While one is on its way the stage is not handed on without it.
    expect([button('Send to Rachel').disabled, screen.getAllByText('Uploading').length]).toEqual([true, 2])
    await waitFor(() => expect(db.names()).toEqual(['one.png', 'two.png']))
    await waitFor(() => expect(removes()).toEqual(['Remove one.png', 'Remove two.png']))
    expect([bucket.remove.mock.calls.length, screen.queryByRole('status')]).toEqual([0, null])
  })

  it('two taken off one after the other: both go, the third stays; one pressed twice is asked for once', async () => {
    const edit = { spec: { form: [{ label: 'Photos', type: 'File' }] } }
    const files = [PNG('a'), PNG('b'), PNG('c')]
    const db = keeper(edit, files)
    draw(page(ALI, { ...edit, work: { files } }), STAFF)
    await press(button('Remove a.png'))
    await press(button('Remove a.png'))
    await press(button('Remove b.png'))
    await waitFor(() => expect(db.names()).toEqual(['c.png']))
    await waitFor(() => expect(removes()).toEqual(['Remove c.png']))
    expect([actions.saveMktStageFiles.mock.calls.length, screen.queryByRole('status')]).toEqual([2, null])
  })

  it('a link pasted while a file is being taken off stays, and the next one does not drop it', async () => {
    const files = [PNG('a', null)]
    const db = keeper({ spec: { form: [] } }, files)
    draw(page(ALI, { spec: { form: [] }, work: { files } }), STAFF)
    const paste = async (url: string) => {
      await press(button('Add file'))
      await press(screen.getByRole('menuitem', { name: 'Paste link' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'Paste link' }), { target: { value: url } })
      await press(button('Add'))
    }
    await press(button('Remove a.png'))
    await paste('https://drive.google.com/one')
    await wait(130)
    expect([db.names(), db.work.links.map(l => l.url), removes()]).toEqual([[], ['https://drive.google.com/one'], ['Remove drive.google.com/one']])
    await paste('https://drive.google.com/two')
    await waitFor(() => expect(db.work.links.map(l => l.url)).toEqual(['https://drive.google.com/one', 'https://drive.google.com/two']))
  })

  it('handed on once, however often it is pressed while the last words are being kept', async () => {
    const own = (idx: number, name: string, status: string) => ({ project: 'p1', idx, name, owner: ALI, sla: 1, ver: 0, status, startedAt: status === 'accepted' ? '2026-12-24T01:00:00Z' : null, dueOn: `2026-12-2${7 + idx}`, spec: { form: [] }, work: {} })
    const at = (cur: number) => page(ALI, {}, { project: { cur }, stages: [own(0, 'Shoot', cur ? 'done' : 'accepted'), own(1, 'Edit', cur ? 'accepted' : 'planned')] })
    let kept = () => {}
    actions.saveMktWork.mockImplementation(() => new Promise(r => { kept = () => r({ ok: true, missing: [], at: clock() }) }))
    actions.submitMktStage.mockResolvedValue({ ok: true, page: at(1) })
    draw(at(0), STAFF)
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'All raw files are in the drive' } })
    await press(button('Next'))
    expect(button('Next').disabled).toBe(true)
    await press(button('Next'))
    await act(async () => kept())
    expect([actions.saveMktWork.mock.calls, actions.submitMktStage.mock.calls]).toEqual([[['p1', 0, { vals: {}, notes: 'All raw files are in the drive' }]], [['p1', null, meant(0, 0)]]])
    // The next stage is asked for afresh: nothing of the last one stands in it.
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement).value).toBe('')
  })

  it('typed on while the words before are being kept: both are, and nothing is taken out of the box', async () => {
    const answers: (() => void)[] = []
    actions.saveMktWork.mockImplementation(() => new Promise(r => { answers.push(() => r({ ok: true, missing: [], at: clock() })) }))
    draw(page(ALI, { work: FULL }), STAFF)
    const notes = () => screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement
    fireEvent.change(notes(), { target: { value: 'Two' } })
    fireEvent.blur(notes())
    await wait(0)
    fireEvent.change(notes(), { target: { value: 'Two endings' } })
    await act(async () => answers[0]())
    expect(notes().value).toBe('Two endings')
    fireEvent.blur(notes())
    await waitFor(() => expect(answers.length).toBe(2))
    await act(async () => answers[1]())
    expect([actions.saveMktWork.mock.calls.map(c => c[2].vals['Edit notes']), notes().value]).toEqual([['Two', 'Two endings'], 'Two endings'])
  })

  it('a link refused is taken off again and said, and the words typed after it are kept', async () => {
    draw(page(ALI, { spec: { form: [] }, work: { notes: 'Ready' } }), STAFF)
    actions.saveMktWork.mockResolvedValueOnce({ ok: false, reason: 'At most 20 links.' })
    await press(button('Add file'))
    await press(screen.getByRole('menuitem', { name: 'Paste link' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste link' }), { target: { value: 'https://drive.google.com/one' } })
    await press(button('Add'))
    expect([said(), removes()]).toEqual(['At most 20 links.', []])
    const note = screen.getByRole('textbox', { name: 'Note' })
    fireEvent.change(note, { target: { value: 'Ready now' } })
    fireEvent.blur(note)
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: {}, notes: 'Ready now' }))
  })

  it('leaving the app is asked about while a file is on its way up, and not once it is kept', async () => {
    let arrive = () => {}
    bucket.upload.mockImplementation(() => new Promise(r => { arrive = () => r({ data: { path: 'x' }, error: null }) }))
    draw(page(ALI), STAFF)
    const leaves = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return !e.defaultPrevented }
    expect(leaves()).toBe(true)
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload Draft video'), { target: { files: [new File(['x'], 'cut.mp4', { type: 'video/mp4' })] } }) })
    expect(leaves()).toBe(false)
    await act(async () => arrive())
    await waitFor(() => expect(leaves()).toBe(true))
    expect(removes()).toEqual(['Remove cut.mp4'])
  })

  it('a table: a row left empty asks for nothing, though it stays on the page', async () => {
    const form = [{ id: 'f1', label: 'Shot list', type: 'Table', req: true, cols: [{ id: 'c1', name: 'Visual', type: 'Text', req: true }, { id: 'c2', name: 'Voice', type: 'Text' }] }]
    draw(page(ALI, { spec: { form } }), STAFF)
    const table = screen.getByRole('table', { name: 'Shot list' })
    expect(grey('Send to Rachel')).toBe('Fill in Shot list')
    fireEvent.change(within(table).getByRole('textbox', { name: 'Row 1, Visual' }), { target: { value: 'Logo' } })
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { 'Shot list': { rows: [['Logo', '']] } } }), { timeout: 2000 })
    expect([button('Send to Rachel').disabled, within(table).getAllByRole('row').length]).toEqual([false, 4])
    await press(button('Row'))
    expect([button('Send to Rachel').disabled, within(table).getAllByRole('row').length]).toEqual([false, 5])
  })
})

describe('an answer taken back', () => {
  it('a choice, a day, a person: picked, then Clear — which stands only where there is one', async () => {
    const form = [{ label: 'Mood', type: 'Select', opts: ['Bright', 'Calm'] }, { label: 'Goes up', type: 'Date' }, { label: 'Model', type: 'Person' }]
    draw(page(ALI, { spec: { form }, work: { vals: { Mood: 'Calm', 'Goes up': '2026-12-30' } } }), STAFF)
    await press(button('Mood'))
    await press(screen.getByRole('menuitem', { name: 'Clear' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { Mood: null } }))
    await press(button('Goes up'))
    await press(within(screen.getByRole('dialog', { name: 'Goes up' })).getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { 'Goes up': null } }))
    expect(button('Goes up').textContent).toBe('Choose date')
    await press(button('Model'))
    expect(screen.queryByRole('option', { name: 'Clear' })).toBeNull()
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(button('Model'))
    await press(screen.getByRole('option', { name: 'Clear' }))
    await waitFor(() => expect(actions.saveMktWork).toHaveBeenLastCalledWith('p1', 1, { vals: { Model: null } }))
    expect(grey('Send to Rachel')).toBe('Fill in Mood, Goes up, Model')
  })
})

describe('who, and by when', () => {
  it('a manager passes a stage on and changes who says yes; its own person passes on what is theirs, and changes no approver', async () => {
    const { unmount } = draw(page(RACHEL), MANAGER)
    await press(within(stage('Edit')).getByRole('button', { name: 'Ali' }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['AAli2 tasks', 'MMeiFree', 'RRachel1 task'])
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect([taskActions.reassignMktStage.mock.calls, said()]).toEqual([[['p1', 1, MEI]], 'Edit → Mei'])
    await press(within(stage('Edit')).getByRole('button', { name: 'Rachel to approve' }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect([taskActions.reassignMktApprover.mock.calls, said()]).toEqual([[['p1', 1, 0, RACHEL, MEI]], 'Edit: Mei approves'])
    unmount()
    draw(page(ALI), STAFF)
    expect([!!within(stage('Edit')).queryByRole('button', { name: 'Ali' }), within(stage('Post')).queryByRole('button', { name: 'Mei' })]).toEqual([true, null])
    expect([within(stage('Edit')).queryByRole('button', { name: /Rachel to approve/ }), !!within(stage('Edit')).getByText('Rachel to approve')]).toEqual([null, true])
  })

  // The user, 27 Dec 2026, of his live test: "选人名单：没有 login 的人写 No login，现在只写 Free".
  it('somebody without a login is said to have none wherever one is chosen, and can be chosen all the same', async () => {
    const mates = MATES.map(m => (m.id === ALI ? m : { ...m, login: false }))
    const offered = (role = 'option') => screen.getAllByRole(role).map(o => o.textContent)
    const ALL = ['AAli2 tasks', 'MMeiNo login', 'RRachel1 task · No login']
    const { unmount } = draw(page(RACHEL), MANAGER, { mates })
    await press(within(stage('Edit')).getByRole('button', { name: 'Rachel to approve' }))
    expect(offered()).toEqual(ALL)
    fireEvent.keyDown(window, { key: 'Escape' })
    await press(within(stage('Edit')).getByRole('button', { name: 'Ali' }))
    expect(offered()).toEqual(ALL)
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('p1', 1, MEI)
    unmount()
    draw(page(ALI, { work: FULL }), STAFF, { mates })
    await press(button('Sub-task'))
    expect(offered()).toEqual(ALL)
    cleanup()
    draw(page(MEI), STAFF, { mates })
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Notify when done' }))
    expect(offered('menuitemcheckbox')).toEqual(['AAli', 'MMeiNo login', 'RRachelNo login'])
  })

  it('a day is moved from the day the page showed, and Undo puts it back', async () => {
    moves.moveMktStage.mockResolvedValue({ ok: true, event: 77, later: 1 })
    moves.undoMktMove.mockResolvedValue({ ok: true })
    draw(page(MEI), STAFF)
    await press(within(stage('Edit')).getByRole('button', { name: '28 Dec' }))
    const days = screen.getByRole('dialog', { name: 'Due' })
    expect(within(days).getByRole('option', { name: '23 Dec' })).toBeDisabled()
    await press(within(days).getByRole('option', { name: '30 Dec' }))
    expect(moves.moveMktStage).toHaveBeenCalledExactlyOnceWith('p1', 1, '2026-12-30', '2026-12-28')
    expect(said()).toContain('Edit: due 30 Dec, 1 more moved')
    await press(button('Undo'))
    expect(moves.undoMktMove).toHaveBeenCalledExactlyOnceWith('p1', 77)
  })
})

const PART = (more: Row = {}): Row => ({ id: 't1', code: 'TSK-CAR-2612-014-S1', project: 'p1', stage: 1, title: 'Subtitles', assignee: MEI, by: `u-${ALI}`, createdAt: '2026-12-24T01:00:00Z', dueOn: '2026-12-28', status: 'todo', returns: 0, field: null, v: 0, work: {}, ...more })

// Loo, 27 Dec 2026: "前面的人迟到的话 … 这个 stage 的人就算 on time，但是他可以知道，按照整个 total task 的 timeline 来看，他自己的 stage 其实已经过时了".
describe('late is one’s own', () => {
  const day = (on: HTMLElement, words: string) => within(on).getByText(words)
  it('a stage that came late: its person’s own day, the plan’s beside it, and at the top how far the task is behind — nothing red', () => {
    draw(page(ALI, { dueOn: '2026-12-22', dayOn: '2026-12-28' }), STAFF)
    const on = stage('Edit')
    expect([day(on, 'Plan 22 Dec').title, 'over' in day(on, 'Plan 22 Dec').dataset]).toEqual(['2 days behind the plan', true])
    expect(on.querySelector('time')?.textContent).toBe('28 Dec')
    expect(screen.getByText('2 days behind').title).toBe('2 days behind the plan')
    expect(screen.queryByText(/late$/)).toBeNull()
    // The others are as they were planned.
    expect(['Script', 'Post'].map(n => within(stage(n)).queryByText(/^Plan /))).toEqual([null, null])
  })

  it('the plan’s day still to come: said in grey, and the task is behind nothing', () => {
    draw(page(ALI, { dueOn: '2026-12-24', dayOn: '2026-12-28' }), STAFF)
    expect([day(stage('Edit'), 'Plan 24 Dec').title, 'over' in day(stage('Edit'), 'Plan 24 Dec').dataset]).toEqual(['Still in time for the plan', false])
    expect(screen.queryByText(/behind$/)).toBeNull()
  })

  it('past one’s own day it is late, by that day', () => {
    draw(page(ALI, { dueOn: '2026-12-21', dayOn: '2026-12-23' }), STAFF)
    expect(screen.getAllByText('1 day late').length).toBe(2)
    expect([day(stage('Edit'), '1 day late').className.includes('isLate'), day(stage('Edit'), 'Plan 21 Dec').title]).toEqual([true, '3 days behind the plan'])
  })

  it('a part of it: its own day too, and it is moved within the day its stage has', async () => {
    const part = { id: 'u1', code: 'TSK-CAR-2612-014-S1', project: 'p1', stage: 1, title: 'Subtitles', assignee: MEI, status: 'working', startedAt: '2026-12-23T02:00:00Z', dueOn: '2026-12-22', dayOn: '2026-12-28', field: null, createdAt: '2026-12-20T02:00:00Z', createdBy: 'Ali' }
    draw(page(ALI, { dueOn: '2026-12-22', dayOn: '2026-12-29' }, { subtasks: [part] }), STAFF)
    const line = within(stage('Edit')).getByRole('link', { name: /Subtitles/ })
    expect([day(line, 'Plan 22 Dec').title, line.querySelector('time')?.textContent, line.querySelector('time')?.className.includes('isLate')]).toEqual(['2 days behind the plan', '28 Dec', false])
  })
})

// 2026-12-31 — the user: "when add sub task for other member … need to able to view the full task detail … he or she may not understand the whole flow working";
// "select the single task or the whole sub task to assign other people to do".
describe('a sub-task, and the whole of its task', () => {
  const part = PART({ title: 'Subtitles', assignee: MEI, status: 'working', startedAt: '2026-12-24T02:00:00Z' })
  const open = (me: string, can: TaskViewer) => draw(page(me, { work: FULL }, { subtasks: [part] }), can, { part: 'TSK-CAR-2612-014-S1', files: [{ id: 'l1', name: 'Logo.png', path: 'library/x/Logo.png', url: null, folder: 'Brand', size: 1, mime: 'image/png', by: '', at: null } as unknown as TaskFile] })

  it('its person sees every stage of the task under it: what was handed in, what stands in the one in hand, what comes, and which part is theirs', () => {
    open(MEI, STAFF)
    expect([...document.querySelectorAll('h2')].map(x => x.textContent)).toEqual(['Subtitles', 'CNY reels'])
    expect(screen.getAllByRole('region').map(x => x.getAttribute('aria-label'))).toEqual(['Delivery', 'Review', 'Script', 'Edit', 'Post'])
    expect(screen.getByText('A family swaps its sofa.')).toBeInTheDocument()
    expect(stage('Script')).toHaveTextContent('Old sofa out')
    expect(stage('Edit')).toHaveTextContent('28 s cut')
    expect(screen.getByRole('link', { name: 'Logo.png' })).toBeInTheDocument()
    expect(within(stage('Edit')).getByRole('link', { name: /Subtitles/ }).getAttribute('aria-current')).toBe('page')
  })
  it('what came along with it is seen before it is accepted', () => {
    draw(page(MEI, {}, { subtasks: [PART({ title: 'Edit notes', field: 'Edit notes', ask: FORM[1], assignee: MEI, work: { vals: { 'Edit notes': 'Start with the logo' } } })] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(stage('Delivery')).toHaveTextContent('Start with the logo')
    expect(button('Accept')).toBeInTheDocument()
  })
  it('to be read: nothing of the task is pressed there, whoever looks', () => {
    open(RACHEL, MANAGER)
    for (const name of ['Script', 'Edit', 'Post']) expect(within(stage(name)).queryAllByRole('button').filter(b => /Assign|Nudge|Work for|Approve|Start|Send/.test(b.textContent + (b.getAttribute('aria-label') ?? '')))).toEqual([])
  })
})

describe('given to somebody', () => {
  const BARE = { spec: { form: [] }, work: { notes: 'Blue one' } }
  it('all of a stage: by the sign beside its name, or a right click on it — a manager’s', async () => {
    draw(page(RACHEL), MANAGER)
    await press(within(stage('Post')).getByRole('button', { name: 'Assign Post' }))
    await press(screen.getByRole('option', { name: /Ali/ }))
    expect(taskActions.reassignMktStage).toHaveBeenLastCalledWith('p1', 2, ALI)
    fireEvent.contextMenu(within(stage('Post')).getByRole('heading'))
    await press(screen.getByRole('menuitem', { name: 'Assign stage' }))
    await press(screen.getByRole('option', { name: /Rachel/ }))
    expect(taskActions.reassignMktStage).toHaveBeenLastCalledWith('p1', 2, RACHEL)
  })
  // The user, the same day: "yes, let everyone assign the whole stage too".
  it('all of one’s own stage by its person, a manager or not; a colleague’s is not theirs to give', async () => {
    draw(page(ALI), STAFF)
    for (const name of ['Script', 'Post']) expect(within(stage(name)).queryByRole('button', { name: `Assign ${name}` })).toBeNull()
    await press(within(stage('Edit')).getByRole('button', { name: 'Assign Edit' }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect(taskActions.reassignMktStage).toHaveBeenLastCalledWith('p1', 1, MEI)
    cleanup()
    draw(page(ALI, { status: 'review', ver: 1, work: FULL }), STAFF)
    expect(within(stage('Edit')).queryByRole('button', { name: 'Assign Edit' })).toBeNull()
  })
  it('the note alone, or the files, of a stage that asks for nothing by name', async () => {
    draw(page(ALI, BARE), STAFF)
    await press(button('Assign File'))
    expect(screen.getByRole('dialog', { name: 'Create sub-task' })).toHaveTextContent('File')
    fireEvent.contextMenu(screen.getByText('Note'))
    await press(screen.getByRole('menuitem', { name: 'Assign Note' }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(button('Create'))
    expect(actions.addMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 'Note', MEI, '2026-12-28', 'Note')
  })
  it('its line stands in the place of the note until it is back, and nowhere else', () => {
    draw(page(ALI, BARE, { subtasks: [PART({ title: 'Note', field: 'Note', assignee: MEI, status: 'todo' })] }), STAFF)
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Assign Note' })).toBeNull()
    expect(screen.getAllByRole('link', { name: /Mei/ })).toHaveLength(1)
  })
  it('one thing of a colleague’s stage, by a manager, for them', async () => {
    draw(page(RACHEL), MANAGER)
    fireEvent.contextMenu(within(stage('Edit')).getByText('Edit notes'))
    await press(screen.getByRole('menuitem', { name: 'Assign Edit notes' }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(button('Create'))
    expect(actions.pressMktFor).toHaveBeenCalledExactlyOnceWith(ALI, { step: 'sub_add', project: 'p1', stage: 1, title: 'Edit notes', staff: MEI, due: '2026-12-28', field: 'Edit notes' })
  })
  it('a sub-task to somebody else, by a right click on its line', async () => {
    draw(page(ALI, {}, { subtasks: [PART({ title: 'Subtitles', assignee: MEI, status: 'working' })] }), STAFF)
    fireEvent.contextMenu(screen.getByRole('link', { name: /Subtitles/ }))
    await press(screen.getByRole('menuitem', { name: 'Assign sub-task' }))
    await press(screen.getByRole('option', { name: /Rachel/ }))
    expect(actions.changeMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 't1', { staff: RACHEL })
  })
})

// 2026-12-31 — the user, of the Note: "i need here to have a function put @ can tag people or can select file from library".
describe('@ in what one writes', () => {
  const FILE = { k: 'file', id: 'f1', name: 'Raya poster.jpg', co: 'Carres' }
  const type = async (v: string) => {
    const box = screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement
    await act(async () => { box.focus(); fireEvent.change(box, { target: { value: v, selectionStart: v.length } }) })
    await wait(200)
    return box
  }
  beforeEach(() => {
    db.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'mkt_find' ? [FILE] : null, error: null }))
    taskActions.markMktWork.mockImplementation(async (_p, _s, _i, _f, marks) => ({ ok: true, marks }))
  })
  it('offers the team, the Library’s files and the Library; whoever is named is told once one has left the field, and once', async () => {
    draw(page(ALI), STAFF)
    let box = await type('Ask @')
    expect(within(screen.getByRole('listbox', { name: 'People and files' })).getAllByRole('option').map(x => x.textContent)).toEqual(['AAli', 'MMei', 'RRachel', 'Library', 'Raya poster.jpgCarres'])
    box = await type('Ask @me')
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) })
    expect(box.value).toBe('Ask @Mei ')
    box = await type('Ask @Mei for @ra')
    await press(screen.getByRole('option', { name: /Raya poster/ }))
    expect(box.value).toBe('Ask @Mei for @Raya poster.jpg ')
    expect(taskActions.markMktWork).not.toHaveBeenCalled()
    await act(async () => { box.blur() })
    await wait(0)
    const [mei, file] = [{ k: 'person', id: MEI, as: 'Mei' }, { k: 'file', id: 'f1', as: 'Raya poster.jpg' }]
    expect(taskActions.markMktWork).toHaveBeenCalledExactlyOnceWith('p1', null, 1, 'Edit notes', [mei, file])
    // The words were kept before anybody heard of them.
    expect(actions.saveMktWork.mock.invocationCallOrder[0]).toBeLessThan(taskActions.markMktWork.mock.invocationCallOrder[0])
    expect(screen.getByRole('link', { name: 'Raya poster.jpg' }).getAttribute('href')).toBe('/marketing/library?file=f1')
    await act(async () => { box.focus(); box.blur() })
    await wait(0)
    expect(taskActions.markMktWork).toHaveBeenCalledTimes(1)
  })
  it('the Library opens on the task’s company; what is picked stands where the @ was, and nothing picked takes the @ away', async () => {
    draw(page(ALI), STAFF)
    let box = await type('Use @')
    await press(screen.getByRole('option', { name: 'Library' }))
    expect(library.asked?.co).toBe('sub')
    await act(async () => { library.asked?.onDone([{ id: 'f1', name: 'a.jpg' }, { id: 'f2', name: 'a.jpg' }], [], []) })
    expect(box.value).toBe('Use @a.jpg @a.jpg 2 ')
    box = await type('Use @')
    await press(screen.getByRole('option', { name: 'Library' }))
    await act(async () => { library.asked?.onDone([], [], []) })
    expect(box.value).toBe('Use ')
  })
  it('an address is none; words that are read lead to the file', async () => {
    db.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'mkt_work_marks_of' ? [{ k: 'file', id: 'f1', as: 'Raya poster.jpg' }, { k: 'person', id: MEI, as: 'Mei' }] : null, error: null }))
    draw(page(ALI), STAFF)
    await type('mail me@')
    expect(screen.queryByRole('listbox', { name: 'People and files' })).toBeNull()
    cleanup()
    draw(page(RACHEL, { status: 'review', ver: 1, work: { ...FULL, vals: { ...FULL.vals, 'Edit notes': '@Mei, as in @Raya poster.jpg' } } }), MANAGER)
    await wait(0)
    expect(stage('Edit')).toHaveTextContent('@Mei, as in @Raya poster.jpg')
    expect(screen.getByRole('link', { name: '@Raya poster.jpg' }).getAttribute('href')).toBe('/marketing/library?file=f1')
  })
})

describe('a part for somebody else', () => {
  it('+ Sub-task: what, who, by when — in one small window, the days in it too', async () => {
    draw(page(ALI, { work: FULL }), STAFF)
    await press(button('Sub-task'))
    const win = screen.getByRole('dialog', { name: 'Create sub-task' })
    // Somebody else: not whose stage it is.
    expect(within(win).getByRole('option', { name: /Ali/ })).toBeDisabled()
    fireEvent.change(within(win).getByRole('textbox', { name: 'Sub-task' }), { target: { value: 'Subtitles' } })
    expect(button('Create').disabled).toBe(true)
    await press(within(win).getByRole('option', { name: /Mei/ }))
    await press(within(win).getByRole('button', { name: '28 Dec' }))
    await press(within(screen.getByRole('dialog', { name: 'Due' })).getByRole('option', { name: '27 Dec' }))
    // Back in the window, with what was picked before.
    expect((screen.getByRole('textbox', { name: 'Sub-task' }) as HTMLInputElement).value).toBe('Subtitles')
    await press(button('Create'))
    expect(actions.addMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 'Subtitles', MEI, '2026-12-27', null)
    expect(said()).toBe('Subtitles → Mei')
  })

  it('one thing the stage asks for: by its sign or a right click; what was typed is kept first', async () => {
    draw(page(ALI), STAFF)
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit notes' }), { target: { value: 'Start with the logo' } })
    fireEvent.contextMenu(screen.getByText('Edit notes'))
    await press(screen.getByRole('menuitem', { name: 'Assign Edit notes' }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(button('Create'))
    expect(actions.saveMktWork).toHaveBeenCalledWith('p1', 1, { vals: { 'Edit notes': 'Start with the logo' } })
    expect(actions.addMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 'Edit notes', MEI, '2026-12-28', 'Edit notes')
    await press(button('Assign Draft video'))
    expect(screen.getByRole('dialog', { name: 'Create sub-task' })).toHaveTextContent('Draft video')
  })

  it('given away, its line stands in the field and the stage waits for it; approved, the answer is there', () => {
    const { unmount } = draw(page(ALI, { work: FULL }, { subtasks: [PART({ title: 'Edit notes', field: 'Edit notes', status: 'working', startedAt: '2026-12-24T02:00:00Z' })] }), STAFF)
    expect(screen.queryByRole('textbox', { name: 'Edit notes' })).toBeNull()
    expect(screen.getByRole('link', { name: /Mei/ }).getAttribute('href')).toBe('/marketing/projects/TSK-CAR-2612-014-S1')
    expect([button('Send to Rachel').disabled, grey('Send to Rachel')]).toEqual([true, 'Edit notes: not back yet'])
    unmount()
    draw(page(ALI, { work: FULL }, { subtasks: [PART({ title: 'Edit notes', field: 'Edit notes', status: 'approved' })] }), STAFF)
    expect((screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement).value).toBe('28 s cut')
    expect(button('Send to Rachel').disabled).toBe(false)
  })

  it('its own page: Accept, Start, what is typed, then to whoever gave it', async () => {
    const at = (more: Row) => page(MEI, {}, { subtasks: [PART(more)] })
    const { unmount } = draw(at({}), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(screen.getByRole('link', { name: 'CNY reels' }).getAttribute('href')).toBe('/marketing/projects/TSK-CAR-2612-014')
    await press(button('Accept'))
    expect(actions.takeMktSubtask).toHaveBeenLastCalledWith('p1', 't1', false)
    await press(button('Start'))
    expect(actions.takeMktSubtask).toHaveBeenLastCalledWith('p1', 't1', true)
    unmount()
    draw(at({ status: 'working', startedAt: '2026-12-24T02:00:00Z' }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'BM and EN' } })
    await press(button('Pass to Ali'))
    expect(actions.saveMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 't1', { vals: {}, notes: 'BM and EN' })
    expect(actions.deliverMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 't1')
  })

  it('whoever gave it says yes or sends it back, passes it on, moves its day, takes it back', async () => {
    const at = page(ALI, {}, { subtasks: [PART({ status: 'ready', v: 1, sentAt: '2026-12-24T04:00:00Z', work: { notes: 'BM and EN' }, delivery: { v: 1, note: 'BM and EN', files: [], links: [], at: '2026-12-24T04:00:00Z' } })] })
    const { unmount } = draw(at, STAFF, { part: 'TSK-CAR-2612-014-S1' })
    await press(button('Approve'))
    expect(actions.reviewMktSubtask).toHaveBeenLastCalledWith('p1', 't1', true)
    await press(button('Ask for changes'))
    fireEvent.change(screen.getByRole('textbox', { name: 'What should change?' }), { target: { value: 'Add Chinese' } })
    await press(button('Send back'))
    expect(actions.reviewMktSubtask).toHaveBeenLastCalledWith('p1', 't1', false, 'Add Chinese')
    unmount()
    draw(page(ALI, {}, { subtasks: [PART()] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    await press(within(stage('Delivery')).getByRole('button', { name: 'Mei' }))
    // Never to whoever gave it.
    expect(screen.getByRole('option', { name: /Ali/ })).toBeDisabled()
    await press(screen.getByRole('option', { name: /Rachel/ }))
    expect(actions.changeMktSubtask).toHaveBeenLastCalledWith('p1', 't1', { staff: RACHEL })
    await press(within(stage('Delivery')).getByRole('button', { name: '28 Dec' }))
    const days = screen.getByRole('dialog', { name: 'Due' })
    // On or before its stage's own day.
    expect(within(days).getByRole('option', { name: '29 Dec' })).toBeDisabled()
    await press(within(days).getByRole('option', { name: '26 Dec' }))
    expect(actions.changeMktSubtask).toHaveBeenLastCalledWith('p1', 't1', { day: '2026-12-26', was: '2026-12-28' })
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Take back' }))
    expect(actions.removeMktSubtask).not.toHaveBeenCalled()
    await press(screen.getByRole('menuitem', { name: 'Take back Subtitles' }))
    expect(actions.removeMktSubtask).toHaveBeenCalledExactlyOnceWith('p1', 't1')
    expect(router.replace).toHaveBeenCalledWith('/marketing/projects/TSK-CAR-2612-014')
  })

  it('is nudged by itself: its person by whoever gave it; once it is sent, whoever gave it by its person', async () => {
    actions.nudgeMkt.mockResolvedValue({ ok: true, who: 'Mei', already: false })
    const { unmount } = draw(page(ALI, {}, { subtasks: [PART()] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    await press(button('Nudge'))
    expect([actions.nudgeMkt.mock.calls, said()]).toEqual([[['p1', 't1']], 'Nudged Mei'])
    unmount()
    const sent = draw(page(MEI, {}, { subtasks: [PART({ status: 'ready', v: 1, sentAt: '2026-12-24T04:00:00Z' })] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(button('Nudge')).toBeEnabled()
    sent.unmount()
    // In her own hands, there is nobody to nudge.
    draw(page(MEI, {}, { subtasks: [PART()] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(screen.queryByRole('button', { name: 'Nudge' })).toBeNull()
  })
})

// 2026-12-27: the Workflow Builder's Celebration was played by the page this one replaced, and by nothing since.
describe('the last stage finished', () => {
  const last = (more: Row, project: Row = {}) => page(ALI, {}, {
    project: { cur: 0, ...project },
    stages: [{ project: 'p1', idx: 0, name: 'Post', owner: ALI, sla: 1, ver: 0, status: 'accepted', startedAt: '2026-12-24T01:00:00Z', dueOn: '2026-12-28', spec: { form: [] }, work: { notes: 'Up' }, ...more }],
  })
  it('what its workflow plays then, until it is pressed; a task made on the spot ends quietly', async () => {
    const wf = { wf: { category: 'Reels', tname: 'Standard', version: 1 }, finish: { notify: [], celebration: 'confetti', gifPath: null, picText: '', close: true } }
    const done = { status: 'done', ver: 1, doneAt: '2026-12-24T09:00:00Z' }
    actions.submitMktStage.mockResolvedValue({ ok: true, page: last(done, { ...wf, status: 'done', doneAt: '2026-12-24T09:00:00Z' }) })
    const { unmount } = draw(last({}, wf), STAFF)
    expect(screen.queryByTestId('tf-celebration')).toBeNull()
    await press(button('Finish'))
    expect(screen.getByTestId('tf-celebration')).toHaveTextContent('CNY reels is done. Ali each get +60 XP.')
    await press(button('Close the celebration'))
    expect(screen.queryByTestId('tf-celebration')).toBeNull()
    unmount()
    actions.submitMktStage.mockResolvedValue({ ok: true, page: last(done, { status: 'done', doneAt: '2026-12-24T09:00:00Z' }) })
    draw(last({}), STAFF)
    await press(button('Finish'))
    expect([screen.queryByTestId('tf-celebration'), screen.queryByRole('button', { name: 'Finish' })]).toEqual([null, null])
  })
})

describe('a recurring task’s own page', () => {
  it('its rule, its runs — eight of them, then all — and its stages, which are nobody’s to do; a manager pauses it', async () => {
    const run = (n: number, status = 'done') => ({
      id: `r${n}`, run: n, trackId: `RCR-CAR-2612-002-R${String(n).padStart(2, '0')}`, status, startsOn: `2026-12-${String(n).padStart(2, '0')}`, dueOn: null, cur: 0,
      now: { status: status === 'done' ? 'done' : 'todo', enteredAt: '2026-12-24T01:00:00Z', dueOn: '2026-12-28' },
    })
    draw(page(RACHEL, {}, {
      project: { kind: 'recurring', series: null, trackId: 'RCR-CAR-2612-002', title: 'Daily post', brief: null, cur: 0 },
      stages: [{ project: 'p1', idx: 0, name: 'Edit', owner: ALI, sla: 2, status: 'planned', dueOn: '2026-12-05', spec: { form: FORM }, work: {} }],
      series: { id: 'p1', trackId: 'RCR-CAR-2612-002', title: 'Daily post', status: 'active', recur: { rule: { freq: 'weekly', days: [4], every: 1, start: '2026-12-03', endMode: 'never' }, status: 'active' },
        runs: [...Array.from({ length: 9 }, (_, i) => run(i + 1)), run(24, 'active')] },
    }), MANAGER)
    expect(screen.getByText('Opens every week on Thursday · from 3 Dec 2026 · no end date')).toBeTruthy()
    expect(screen.queryByTitle('Due')).toBeNull()
    const runs = () => within(screen.getByRole('list', { name: 'Runs' })).getAllByRole('link')
    expect(runs().map(a => a.textContent)).toEqual(['Run 24Opened Thu 24 DecNot accepted', ...[9, 8, 7, 6, 5, 4, 3].map(n => expect.stringMatching(new RegExp(`^Run ${n}.*Done$`)))])
    expect(runs()[0].getAttribute('href')).toBe('/marketing/projects/RCR-CAR-2612-002-R24')
    await press(button('All 10'))
    expect([runs().length, screen.queryByRole('button', { name: 'All 10' })]).toEqual([10, null])
    expect(within(stage('Edit')).queryAllByRole('button')).toEqual([])
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Pause' }))
    expect(actions.setMktSeries).toHaveBeenCalledExactlyOnceWith('p1', 'pause', 'p1')
  })

  // The user's own test, 27 Dec 2026 (7): "every Monday" over a list of Fridays. "Opens 和 due 都写".
  const rule = { freq: 'weekly', days: [1], every: 1, start: '2026-12-24', endMode: 'never', first: '2027-01-04', lead: 1 }
  const runs = [['2027-01-01', '2027-01-04'], ['2027-01-08', '2027-01-11']].map(([startsOn, dueOn], i) => ({
    id: `r${i + 1}`, run: i + 1, trackId: `RCR-CAR-2612-003-R0${i + 1}`, status: 'active', startsOn, dueOn, cur: 0, now: { status: 'todo', enteredAt: '2026-12-31T16:00:00Z', dueOn },
  }))
  const series = { id: 's9', trackId: 'RCR-CAR-2612-003', title: 'Weekly numbers', status: 'active', recur: { rule, status: 'active' }, runs }

  it('says the day a run opens and the day it is due: in its rule, and on every run', () => {
    draw(page(RACHEL, {}, {
      project: { kind: 'recurring', series: null, trackId: 'RCR-CAR-2612-003', title: 'Weekly numbers', brief: null, cur: 0 },
      stages: [{ project: 'p1', idx: 0, name: 'Edit', owner: ALI, sla: 1, status: 'planned', dueOn: null, spec: { form: FORM }, work: {} }], series,
    }), MANAGER)
    expect(screen.getByText('Due every week on Monday · from 4 Jan 2027 · no end date')).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'Runs' })).getAllByRole('link').map(a => [...a.children].map(x => x.textContent))).toEqual([
      ['Run 1', 'Opens Fri 1 Jan', 'Due Mon 4 Jan', 'Scheduled'], ['Run 2', 'Opens Fri 8 Jan', 'Due Mon 11 Jan', 'Scheduled'],
    ])
  })

  it('a run before its day says both under its name, and that it is scheduled; once it is open, its due day as any task', () => {
    const one = (startsOn: string) => page(ALI, {}, {
      project: { kind: 'recurring', series: 's9', run: 1, trackId: 'RCR-CAR-2612-003-R01', title: 'Weekly numbers', cur: 0, startsOn, dueOn: '2027-01-04' }, series,
      stages: [{ project: 'p1', idx: 0, name: 'Edit', owner: ALI, sla: 1, status: 'todo', dueOn: '2027-01-04', spec: { form: FORM }, work: {} }],
    })
    const { unmount } = draw(one('2027-01-01'), STAFF)
    expect(screen.getByText('Opens Fri 1 Jan · Due Mon 4 Jan')).toBeTruthy()
    expect([screen.queryByTitle('Due'), screen.queryByRole('button', { name: 'Start' }), screen.getAllByText('Scheduled').length]).toEqual([null, null, 1])
    expect(screen.getByRole('link', { name: 'Due every week on Monday' })).toHaveAttribute('href', '/marketing/projects/RCR-CAR-2612-003')
    unmount()
    draw(one('2026-12-24'), STAFF)
    expect([screen.queryByText(/^Opens /), screen.getByTitle('Due').textContent]).toEqual([null, '4 Jan'])
  })
})

// 2026-12-27 — note 10: a task made for a campaign says so, and is linked to one here.
describe('the campaign it is for', () => {
  const CAMPS = campaignsFromRow(sampleCampaigns()).rows
  const for_ = (id: string): CampRow[] => CAMPS.map(c => ({ ...c, tasks: c.id === id ? ['p1'] : [] }))
  const linked = () => screen.queryByRole('link', { name: 'CNY sofa subscription' })

  it('stands as a capsule under its name, and leads there; nobody is asked to link another', () => {
    draw(page(MEI), STAFF, { camps: for_('CMP-CAR-2612-001') })
    expect(linked()).toHaveAttribute('href', '/marketing/campaigns/CMP-CAR-2612-001')
    expect(linked()).toHaveAttribute('title', 'Festive, CMP-CAR-2612-001')
    expect(screen.queryByRole('button', { name: 'Link campaign' })).toBeNull()
  })

  it('+ Campaign links one: drawn at once, Undo beside it; refused, it is gone again', async () => {
    draw(page(MEI), STAFF, { camps: for_('') })
    await press(button('Link campaign'))
    const list = screen.getByRole('menu', { name: 'Link a campaign' })
    // 2026-12-27 — the user's own test, point 14: its own company's alone.
    expect(within(list).getAllByRole('menuitemcheckbox').map(x => x.querySelector('span')?.textContent)).toEqual(['CNY sofa subscription'])
    await press(within(list).getByRole('menuitemcheckbox', { name: /CNY sofa/ }))
    expect(campActions.linkMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-CAR-2612-001', 'task', 'p1', true)
    expect(linked()).toBeTruthy()
    campActions.linkMktCampaign.mockResolvedValueOnce({ ok: false, reason: 'Linking is not open to you.' })
    await press(button('Undo'))
    expect(campActions.linkMktCampaign).toHaveBeenLastCalledWith('CMP-CAR-2612-001', 'task', 'p1', false)
    expect([said(), !!linked()]).toEqual(['Linking is not open to you.', true])
  })

  it('one of another company, linked before, stays: whose it is beside its name, and it can be taken off', async () => {
    draw(page(MEI), STAFF, { camps: for_('CMP-2990-2612-003') })
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Link campaign' }))
    const rows = within(screen.getByRole('menu', { name: 'Link a campaign' })).getAllByRole('menuitemcheckbox')
    expect(rows.map(x => [x.querySelector('span')?.textContent, x.getAttribute('aria-checked'), x.querySelector('small')?.textContent])).toEqual([['New year, new home', 'true', '2990 Home'], ['CNY sofa subscription', 'false', expect.stringMatching(/Dec/)]])
    await press(rows[0])
    expect(campActions.linkMktCampaign).toHaveBeenCalledExactlyOnceWith('CMP-2990-2612-003', 'task', 'p1', false)
  })

  it('no campaign of its company: nothing to link for somebody who may make none — but one linked is there to take off', async () => {
    const others = (id: string) => ({ camps: for_(id).filter(c => c.co.code !== 'CAR') })
    const may = { ...STAFF, create: false }
    const { unmount } = draw(page(MEI), may, others(''))
    expect(screen.queryByRole('button', { name: 'Link campaign' })).toBeNull()
    unmount()
    draw(page(MEI), may, others('CMP-2990-2612-003'))
    await press(button('More'))
    expect(screen.getByRole('menuitem', { name: 'Link campaign' })).toBeInTheDocument()
  })

  it('a new one is made for this task; whoever may only look links nothing', async () => {
    const { unmount } = draw(page(MEI), STAFF)
    await press(button('Link campaign'))
    await press(screen.getByRole('menuitem', { name: 'New Campaign' }))
    expect(camp.openNewCampaign).toHaveBeenCalledExactlyOnceWith({ sub: 'sub', task: 'p1' })
    unmount()
    draw(page(MEI), { edit: false, approve: false, manage: false, create: false }, { camps: for_('') })
    expect(screen.queryByRole('button', { name: 'Link campaign' })).toBeNull()
  })
})

// 2026-12-27 — the user, on his live test: "Task page 要有 bill 的 link，已有的 task 也能连去 bill line".
describe('the line of the billing it is for', () => {
  const LINES: TaskBill['lines'] = [
    { id: 'l-ads', name: 'Monthly ads', note: 'Dealers', kind: 'recurring', first: '2026-10', end: null }, { id: 'l-fair', name: 'Fair package', note: '', kind: 'one', first: '2027-01', end: '2027-01' }]
  const bill = (on: string | null, lines = LINES): TaskBill => ({ now: '2026-12', on, lines })
  const linked = (name: string) => screen.queryByRole('link', { name })
  const pickLine = async (name: RegExp) => press(within(screen.getByRole('menu', { name: 'Link to a bill' })).getByRole('menuitemcheckbox', { name }))

  it('stands as a capsule that opens it on Billing, in a month it is billed in', () => {
    const { unmount } = draw(page(RACHEL), MANAGER, { bill: bill('l-ads') })
    expect(linked('Monthly ads, Dealers')).toHaveAttribute('href', '/marketing/billing?co=CAR&line=l-ads')
    expect(linked('Monthly ads, Dealers')).toHaveAttribute('title', 'Billing, since Oct 2026')
    expect(screen.queryByRole('button', { name: 'Link to a bill' })).toBeNull()
    unmount()
    draw(page(RACHEL), MANAGER, { bill: bill('l-fair') })
    expect(linked('Fair package')).toHaveAttribute('href', '/marketing/billing?co=CAR&m=2027-01&line=l-fair')
  })

  it('+ Bill links one: drawn at once; Undo takes it off, and Undo of that puts it back', async () => {
    draw(page(RACHEL), MANAGER, { bill: bill(null) })
    await press(button('Link to a bill'))
    await pickLine(/Monthly ads, Dealers/)
    expect(billActions.linkMktBill).toHaveBeenCalledExactlyOnceWith('p1', 'l-ads')
    expect([!!linked('Monthly ads, Dealers'), said()]).toEqual([true, expect.stringContaining('Linked to Monthly ads, Dealers')])
    await press(button('Undo'))
    expect(billActions.linkMktBill).toHaveBeenLastCalledWith('p1', null)
    expect([linked('Monthly ads, Dealers'), said()]).toEqual([null, expect.stringContaining('Taken off Monthly ads, Dealers')])
    await press(button('Undo'))
    expect(billActions.linkMktBill).toHaveBeenLastCalledWith('p1', 'l-ads')
    expect(!!linked('Monthly ads, Dealers')).toBe(true)
  })

  it('behind the dots, for another line — refused, the one it had is back — or, pressed once more, for none', async () => {
    draw(page(RACHEL), MANAGER, { bill: bill('l-ads') })
    const open = async () => { await press(button('More')); await press(screen.getByRole('menuitem', { name: 'Link to a bill' })) }
    billActions.linkMktBill.mockResolvedValueOnce({ ok: false, reason: 'That line is not on this company’s bill any more.' })
    await open()
    await pickLine(/Fair package/)
    expect(billActions.linkMktBill).toHaveBeenLastCalledWith('p1', 'l-fair')
    expect([said(), !!linked('Monthly ads, Dealers'), linked('Fair package')]).toEqual(['That line is not on this company’s bill any more.', true, null])
    await open()
    await pickLine(/Monthly ads/)
    expect(billActions.linkMktBill).toHaveBeenLastCalledWith('p1', null)
    expect(button('Link to a bill')).toBeInTheDocument()
  })

  it('read again, what the database says stands — but for what is on its way', async () => {
    const at = clock()
    const drawn = (b: TaskBill) => <DropHost><TaskPage initial={page_} can={MANAGER} at={at} mates={MATES} files={[]} lists={{}} ads={null} contents={[]} bill={b} /></DropHost>
    const page_ = page(RACHEL)
    const { rerender } = render(drawn(bill(null)))
    rerender(drawn(bill('l-fair')))
    expect(!!linked('Fair package')).toBe(true)
    let done: (r: { ok: true }) => void = () => undefined
    billActions.linkMktBill.mockReturnValueOnce(new Promise(r => { done = r }))
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Link to a bill' }))
    await pickLine(/Monthly ads/)
    rerender(drawn(bill('l-fair')))
    expect(!!linked('Monthly ads, Dealers')).toBe(true)
    await act(async () => done({ ok: true }))
    rerender(drawn(bill('l-ads')))
    expect(!!linked('Monthly ads, Dealers')).toBe(true)
  })

  it('not a word of it for whoever does not manage, where nothing is sold to the company, or on another page', () => {
    for (const more of [{ bill: null }, { bill: bill(null, []) }, { bill: bill('l-ads'), inside: { scroller: { current: null }, onPage: () => undefined, again: () => undefined } }]) {
      draw(page(RACHEL), MANAGER, more)
      expect([linked('Monthly ads, Dealers'), screen.queryByRole('button', { name: 'Link to a bill' })]).toEqual([null, null])
      cleanup()
    }
  })
})

// 2026-12-27 — note 09: minutes stand on their own; a task is linked to none, one or many of them.
describe('the minutes it is linked to', () => {
  const ALL = minutesPicks(minutesListFromRow(sampleMinutes()).rows)
  const [WEEK, FAIR] = ['MIN-2612-005', 'MIN-2612-004'].map(c => ALL.find(m => m.code === c) as MinutesPick)
  const of = (...codes: string[]): MinutesPick[] => ALL.map(m => ({ ...m, tasks: codes.includes(m.code) ? ['p1', 'other'] : [] }))
  const caps = () => within(screen.getByRole('group', { name: 'Linked' })).queryAllByRole('link').map(a => [a.textContent, a.getAttribute('href')])

  it('each stands under its name and leads to its own page; + links one more, or new ones for this task', async () => {
    draw(page(MEI), STAFF, { mins: of('MIN-2612-005') })
    expect(caps()).toEqual([[WEEK.title, '/marketing/meeting-minutes/MIN-2612-005']])
    await press(button('Link minutes'))
    const list = () => screen.getByRole('menu', { name: 'Link minutes' })
    expect(within(list()).getAllByRole('menuitemcheckbox')[0]).toHaveAttribute('aria-checked', 'true')
    await press(within(list()).getByRole('menuitemcheckbox', { name: new RegExp(FAIR.title) }))
    expect(minActions.linkMktMinutes).toHaveBeenCalledExactlyOnceWith(FAIR.id, 'p1', true)
    expect(caps()).toHaveLength(2)
    await press(button('Link minutes'))
    await press(within(list()).getByRole('menuitem', { name: 'New Minutes' }))
    expect(newMin.openNewMinutes).toHaveBeenCalledExactlyOnceWith({ task: { id: 'p1', name: 'CNY reels' } })
  })

  it('let go of here — the other task keeps them —, with Undo; refused, they are there again', async () => {
    draw(page(MEI), STAFF, { mins: of('MIN-2612-005', 'MIN-2612-004') })
    const toggle = async (m: MinutesPick) => { await press(button('Link minutes')); await press(within(screen.getByRole('menu', { name: 'Link minutes' })).getByRole('menuitemcheckbox', { name: new RegExp(m.title) })) }
    await toggle(FAIR)
    expect([minActions.linkMktMinutes.mock.lastCall, caps().map(c => c[0]), said()]).toEqual([[FAIR.id, 'p1', false], [WEEK.title], `Taken off ${FAIR.title}Undo`])
    await press(button('Undo'))
    expect([minActions.linkMktMinutes.mock.lastCall, caps().length]).toEqual([[FAIR.id, 'p1', true], 2])
    minActions.linkMktMinutes.mockResolvedValueOnce({ ok: false, reason: 'Not open to your account.' })
    await toggle(WEEK)
    expect([said(), caps().length]).toEqual(['Not open to your account.', 2])
  })

  it('those it started from stay with it; whoever may only look links nothing', async () => {
    const own = ALL.map(m => (m.code === 'MIN-2612-005' ? { ...m, of: 'p1', tasks: ['p1'] } : { ...m, tasks: [] }))
    const { unmount } = draw(page(MEI), STAFF, { mins: own })
    expect(screen.queryByRole('link', { name: WEEK.title })).toBeNull()
    await press(button('Link minutes'))
    expect(within(screen.getByRole('menu', { name: 'Link minutes' })).getByRole('menuitemcheckbox', { name: new RegExp(WEEK.title) })).toBeDisabled()
    unmount()
    draw(page(MEI), { edit: false, approve: false, manage: false, create: false }, { mins: of('MIN-2612-005') })
    expect([caps().length, screen.queryByRole('button', { name: 'Link minutes' })]).toEqual([1, null])
  })
})

// Loo, 28 Dec 2026 (B2, B4, B7): *Create for Yee Mun* lost its end at 1440px; the numbers of a table took as much room as a name, and its third column had to be pulled into
// sight; and the box for what should change stuck to the film over it. Measured in a browser as well.
describe('its measures', () => {
  it('a long button of the small window goes under the day; it is never wider than the window', () => {
    expect([rule('.giveFoot')['flex-wrap'], rule('.giveFoot > button:last-child')['max-width']]).toEqual(['wrap', '100%'])
  })
  it('a table whose rows are only numbered gives the room to its columns; one with names keeps it for them', () => {
    const table = (rows: string[][]) => [{ label: 'Shot list', type: 'Table', req: true, rows, cols: [{ name: 'Part', type: 'Text' }, { name: 'Visual', type: 'Text' }] }]
    const { unmount } = draw(page(ALI, { spec: { form: table([['', ''], ['', '']]) } }), STAFF)
    const grid = () => screen.getByRole('table', { name: 'Shot list' })
    expect([grid().classList.contains(look.gridNo), grid().style.getPropertyValue('--cols')]).toEqual([true, '2'])
    unmount()
    draw(page(ALI, { spec: { form: table([['Opening', ''], ['Ending', '']]) } }), STAFF)
    expect([grid().classList.contains(look.gridNo), grid().style.getPropertyValue('--cols')]).toEqual([false, '1'])
    expect([rule('.gridNo')['--first'], rule('.grid tr > :first-child').width]).toEqual(['30px', 'var(--first)'])
    // Three of them side by side on a phone 390px wide, whose table has 290.
    const phone: string[] = []
    css.walkAtRules('container', a => { if (a.params === 'mvtask (max-width: 560px)') a.walkRules('.grid', r => r.walkDecls('--cell', d => { phone.push(d.value) })) })
    expect(phone.map(c => 30 + 3 * parseInt(c, 10) <= 290)).toEqual([true])
  })
  it('the box for what should change stands clear of what is over it', () => expect(rule('.why')['margin-top']).toBe('12px'))
})

// Loo, 28 Dec 2026 (A3, A4, B1): with "TEST not a link" as its Post link a task was Done; a sub-task's table went through with empty cells, and its stage
// stood still, nobody knew at which; and why a button was grey was only to be seen by pointing at it.
describe('what is still missing', () => {
  const LINK = [{ label: 'Post link', type: 'Text', ask: 'link', req: true }]
  const col = (name: string) => ({ name, type: 'Text', req: true, stage: 's-edit' })
  const TABLE = { label: 'Shot list', type: 'Table', req: true, rows: [['', ''], ['', ''], ['', '']], cols: [col('Shot'), col('Time')] }

  it('a link is a link: words, or http, keep the button grey, and why stands beside it', () => {
    draw(page(ALI, { spec: { form: LINK } }), STAFF)
    const put = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Post link' }), { target: { value } })
    const now = () => [button('Send to Rachel').disabled, grey('Send to Rachel')]
    expect(now()).toEqual([true, 'Fill in Post link'])
    for (const words of ['TEST not a link', 'http://xhslink.com/a/b', 'www.instagram.com/p/abc']) {
      put(words)
      expect(now()).toEqual([true, 'Fill in Post link (a link, starting with https://)'])
    }
    put('https://www.instagram.com/p/abc/')
    expect(now()).toEqual([false, ''])
  })

  it('a sub-task is held to what its stage asks for: which row, which cell, when it is handed in', () => {
    const work = { vals: { 'Shot list': { rows: [['Wide shot', '5s'], ['Close-up', ''], ['', '']] } } }
    const sub = PART({ title: 'Shot list', field: 'Shot list', status: 'working', startedAt: '2026-12-24T02:00:00Z', ask: TABLE, work })
    draw(page(MEI, { spec: { sid: 's-edit', form: [TABLE] } }, { subtasks: [sub] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect([button('Pass to Ali').disabled, grey('Pass to Ali')]).toEqual([true, 'Fill in Shot list (row 2, Time and 2 more)'])
    const cell = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
    cell('Row 2, Time', '3s')
    cell('Row 3, Shot', 'Logo')
    expect(grey('Pass to Ali')).toBe('Fill in Shot list (row 3, Time)')
    cell('Row 3, Time', '2s')
    expect([button('Pass to Ali').disabled, grey('Pass to Ali')]).toEqual([false, ''])
  })

  it('what should change has to be said before it goes back', async () => {
    draw(page(RACHEL, { status: 'review', ver: 1, work: FULL }), MANAGER)
    await press(button('Ask for changes'))
    expect([button('Send back').disabled, grey('Send back')]).toEqual([true, 'Say what should change'])
    fireEvent.change(screen.getByRole('textbox', { name: 'What should change?' }), { target: { value: 'Louder' } })
    expect([button('Send back').disabled, grey('Send back')]).toEqual([false, ''])
    await press(button('Cancel'))
    expect([button('Approve').disabled, grey('Approve')]).toEqual([false, ''])
  })
})

// 2026-12-27 — note 10: opened under its line on a campaign's page, the task is worked on there.
describe('open on a campaign’s page', () => {
  // Found with Loo's A1, 28 Dec 2026: the page round it came new, the task itself was read by the browser and went on saying the day before.
  it('a day moved on it is read again there, and taken back too', async () => {
    const again = vi.fn()
    moves.moveMktStage.mockResolvedValue({ ok: true, event: 77, later: 0 })
    moves.undoMktMove.mockResolvedValue({ ok: true })
    draw(page(MEI), STAFF, { inside: { scroller: { current: null }, onPage: vi.fn(), again } })
    await press(within(stage('Edit')).getByRole('button', { name: '28 Dec' }))
    await press(within(screen.getByRole('dialog', { name: 'Due' })).getByRole('option', { name: '30 Dec' }))
    expect(again).toHaveBeenCalledTimes(1)
    await press(button('Undo'))
    expect(again).toHaveBeenCalledTimes(2)
    // Refused, nothing moved: it is only said.
    moves.moveMktStage.mockResolvedValue({ ok: false, reason: 'Edit was moved to 2 Jan meanwhile. Look at it again.' })
    await press(within(stage('Edit')).getByRole('button', { name: '28 Dec' }))
    await press(within(screen.getByRole('dialog', { name: 'Due' })).getByRole('option', { name: '30 Dec' }))
    expect([again.mock.calls.length, said()]).toEqual([2, 'Edit was moved to 2 Jan meanwhile. Look at it again.'])
  })
  it('brings no bar of its own, no name, no dots; what is done to it is told', async () => {
    const [onPage, again] = [vi.fn(), vi.fn()]
    draw(page(ALI, { status: 'todo', startedAt: null }), MANAGER, { inside: { scroller: { current: null }, onPage, again } })
    expect([screen.queryByRole('heading', { level: 1 }), screen.queryByRole('heading', { name: 'CNY reels' }), screen.queryByRole('button', { name: 'More' }), screen.queryByRole('button', { name: 'Link campaign' })]).toEqual([null, null, null, null])
    expect(screen.getByRole('link', { name: 'Full page' })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-014')
    const next = page(ALI, { startedAt: null })
    // Refused, it is read again by itself: the page round it is the campaign's.
    actions.acceptMktStage.mockResolvedValue({ ok: false, reason: 'That stage was handed on. Look at it again.' })
    await press(button('Accept'))
    expect([again.mock.calls.length, router.refresh.mock.calls.length, onPage.mock.calls.length]).toEqual([1, 0, 0])
    actions.acceptMktStage.mockResolvedValue({ ok: true, page: next })
    await press(button('Accept'))
    expect(onPage).toHaveBeenCalledExactlyOnceWith(next)
    // A right click in it is about the task: a comment on that part, nothing of what stands behind its dots.
    fireEvent.contextMenu(screen.getByText('A family swaps its sofa.'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment'])
  })
})

// Loo, 28 Dec 2026 (A2): a reel and a poster lost their top and their foot where he was asked to approve them.
describe('what is approved is seen whole', () => {
  const files = [
    { path: 'stage/k/reel.mp4', name: 'reel.mp4', size: 9, mime: 'video/mp4', field: 'Draft video' }, { path: 'stage/k/poster.jpg', name: 'poster.jpg', size: 9, mime: 'image/jpeg', field: 'Draft video' },
  ]
  /** The film and the picture: how each is laid in its box, and whether its stage shows them at the size they are judged at. */
  const seen = (on: HTMLElement) => ({
    laid: [within(on).getByRole(/reel/.test(on.innerHTML) && within(on).queryByRole('button', { name: 'Play reel.mp4' }) ? 'button' : 'link', { name: /reel.mp4/ }), within(on).getByRole('img', { name: 'poster.jpg' })]
      .map(x => x.closest<HTMLElement>('[data-shot]')?.dataset.shot),
    big: on.classList.contains(look.big),
  })

  it('a stage that waits for a yes: whole and large; once it is approved, small tiles again', () => {
    const { unmount } = draw(page(RACHEL, { status: 'review', ver: 1, work: { ...FULL, files } }), MANAGER)
    expect(seen(stage('Edit'))).toEqual({ laid: ['contain', 'contain'], big: true })
    unmount()
    draw(page(RACHEL, { status: 'done', ver: 1, doneAt: '2026-12-24T07:00:00Z', work: { ...FULL, files } }, { project: { cur: 2 } }), MANAGER)
    expect(seen(stage('Edit'))).toEqual({ laid: ['cover', 'cover'], big: false })
  })

  it('what a sub-task delivered too, though its yes is the step after it', () => {
    const work = { vals: {}, files: files.map(f => ({ ...f, field: null })) }
    const at = (more: Row) => page(ALI, {}, { subtasks: [PART({ v: 1, sentAt: '2026-12-24T04:00:00Z', work, delivery: { v: 1, files: work.files, links: [], at: '2026-12-24T04:00:00Z' }, ...more })] })
    const { unmount } = draw(at({ status: 'ready' }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(seen(stage('Delivery'))).toEqual({ laid: ['contain', 'contain'], big: true })
    expect(stage('Review').classList.contains(look.big)).toBe(false)
    unmount()
    draw(at({ status: 'approved' }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    expect(seen(stage('Delivery'))).toEqual({ laid: ['cover', 'cover'], big: false })
  })

  it('its look cuts nothing: each is as high as it is, on a computer and a phone alike', () => {
    for (const media of ['.big .shot > img', '.big .film > video']) expect(rule(media)).toMatchObject({ height: 'auto', 'object-fit': 'contain' })
    expect([rule('.big .shot').height, rule('.big .film')['aspect-ratio'], rule('.big .film > video').position]).toEqual(['auto', 'auto', 'static'])
    // Nowhere, at any width, is it cropped again.
    css.walkRules(/\.big\b/, r => r.walkDecls('object-fit', d => expect(d.value).toBe('contain')))
    css.walkRules(/\.ask .*(shot|film|gave)/, r => { throw new Error(`${r.selector}: a sub-task's delivery would not have it`) })
  })
})

// 2026-12-27 — note 07: on any part of it by a right click; the mark stays where it was written.
describe('its comments', () => {
  const PHOTO = { path: 'stage/0b5f1c3e-0000-4000-8000-000000000077/poster.jpg', name: 'poster.jpg', size: 9, mime: 'image/jpeg', field: 'Draft video' }
  const given = { vals: { 'Edit notes': '28 s cut, two endings', 'Music licensed': true }, files: [PHOTO] }
  const DRAFT = fieldPart(1, 0, 'Draft video')
  const thread = (n: number, part: string, who: string, body: string, more: Row = {}) => ({
    id: `0b5f1c3e-0000-4000-8000-00000000000${n}`, part, name: 'Draft video', x: null, y: null, quote: null, gone: null, doneAt: null, doneBy: null, fresh: false,
    says: [{ id: `0b5f1c3e-0000-4000-8000-00000000010${n}`, by: who.toLowerCase(), who, mine: false, body, names: [], at: '2026-12-24T07:40:00Z' }], ...more,
  })
  const reads = (threads: Row[]) => db.rpc.mockImplementation(async (fn: string, a?: { p_key?: string }) => ({
    data: fn === 'mkt_talk' ? { doc: { kind: 'task', id: 'p1', code: a?.p_key, name: 'CNY reels' }, user: 'u-rachel', me: RACHEL, people: [], threads } : null, error: null,
  }))
  const settle = () => act(async () => { await Promise.resolve() })
  const lines = () => screen.getAllByRole('menuitem').map(x => x.textContent)

  it('stand on what they are about: a photo’s on its spot, an answer’s at its end, a stage’s beside its name, the rest on the title', async () => {
    reads([
      thread(1, filePart(DRAFT, PHOTO.path), 'Mei', 'The logo comes in late', { x: 0.72, y: 0.42 }), thread(2, fieldPart(1, 1, 'Edit notes'), 'Ali', 'Two endings'),
      thread(3, 's:2', 'Siti', 'When does it go up'), thread(4, 'offer:gone', 'Jason', 'About nothing here'),
    ])
    draw(page(RACHEL, { status: 'review', ver: 1, work: given }), MANAGER)
    await settle()
    const on = (words: RegExp) => screen.getByRole('button', { name: words }).closest('[data-part]')?.getAttribute('data-part')
    expect([on(/^Mei: /), on(/^Ali: /), on(/^Siti: /), on(/^Jason: /)]).toEqual([filePart(DRAFT, PHOTO.path), fieldPart(1, 1, 'Edit notes'), 's:2', 'top'])
    expect(screen.getByRole('button', { name: '4 comments' })).toBeInTheDocument()
    // Pressed, the photo opens large on the page, with the mark on it.
    await press(screen.getByRole('link', { name: 'poster.jpg' }))
    const large = screen.getByRole('dialog', { name: 'poster.jpg' })
    expect(within(large).getByRole('button', { name: /^Mei: / })).toBeInTheDocument()
    // 2026-12-27, the review: it is opened and saved from here, for the browser's own list no longer does.
    expect(['Open original', 'Download'].map(name => within(large).getByRole('link', { name }).getAttribute('href'))).toEqual([`/files/marketing/${PHOTO.path}`, `/files/marketing/${PHOTO.path}?download=poster.jpg`])
    fireEvent.contextMenu(within(large).getByRole('img', { name: 'poster.jpg' }))
    expect(lines()).toEqual(['Comment', 'Open original', 'Download'])
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.contextMenu(screen.getByRole('link', { name: 'poster.jpg' }))
    expect(lines().slice(0, 3)).toEqual(['Comment', 'Open original', 'Download'])
  })

  it('a right click on what is asked for: a comment first, whose it is; then what may be done with it', async () => {
    reads([])
    draw(page(ALI), STAFF)
    await settle()
    const asked = document.querySelector(`[data-part="${CSS.escape(fieldPart(1, 1, 'Edit notes'))}"]`) as HTMLElement
    fireEvent.contextMenu(asked)
    expect(lines()).toEqual(['Comment', 'Assign Edit notes', 'Assign stage'])
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect(within(box).getByText('Edit notes')).toBeInTheDocument()
    fireEvent.change(within(box).getByRole('textbox', { name: 'Comment to Ali' }), { target: { value: 'Shorter?' } })
    await act(async () => { fireEvent.keyDown(within(box).getByRole('textbox'), { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      do: 'say', page: 'TSK-CAR-2612-014', body: 'Shorter?', at: { part: fieldPart(1, 1, 'Edit notes'), name: 'Edit notes', x: null, y: null, quote: null },
    }))
  })

  // 2026-12-31 — the user, of the box one writes in: "can be right click as well, then option for comment can be select, so that can comment in the particular place".
  it('a field one is writing in: a comment on the words selected in it, cut and paste, and it may be given away; a finger keeps the phone’s own list', async () => {
    reads([])
    draw(page(ALI, { work: FULL }), STAFF)
    await settle()
    const notes = screen.getByRole('textbox', { name: 'Edit notes' }) as HTMLTextAreaElement
    const ask = async (pointerType: string) => {
      notes.focus()
      notes.setSelectionRange(5, 8)
      fireEvent.pointerDown(notes, { button: 2, pointerType })
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
      await act(async () => { notes.dispatchEvent(e) })
      return e.defaultPrevented
    }
    expect([await ask('touch'), screen.queryByRole('menu')]).toEqual([false, null])
    expect(await ask('mouse')).toBe(true)
    expect(lines()).toEqual(['Comment', 'Copy', 'Cut', 'Paste', 'Assign Edit notes', 'Assign stage'])
    await press(screen.getByRole('menuitem', { name: 'Comment' }))
    const box = screen.getByRole('dialog', { name: 'Comment' })
    expect(within(box).getByText('cut')).toBeInTheDocument()
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'Which one?' } })
    await act(async () => { fireEvent.keyDown(within(box).getByRole('textbox'), { key: 'Enter' }) })
    expect(talk.writeMktTalk).toHaveBeenCalledWith(expect.objectContaining({ do: 'say', at: { part: fieldPart(1, 1, 'Edit notes'), name: 'Edit notes', x: null, y: null, quote: 'cut' } }))
  })

  it('a sub-task has its own; those of its task are on the task, under it', async () => {
    reads([])
    draw(page(ALI, {}, { subtasks: [{ id: 'u1', code: 'TSK-CAR-2612-014-S1', project: 'p1', stage: 1, title: 'Subtitles', assignee: MEI, by: 'u-s-ali', createdAt: '2026-12-23T01:00:00Z', dueOn: '2026-12-28', status: 'working', returns: 0, acceptedAt: null, startedAt: null, work: {}, v: 0 }] }), STAFF, { part: 'TSK-CAR-2612-014-S1' })
    await settle()
    expect(db.rpc).toHaveBeenCalledWith('mkt_talk', { p_key: 'TSK-CAR-2612-014-S1' })
    expect(db.rpc).toHaveBeenCalledWith('mkt_talk', { p_key: 'TSK-CAR-2612-014' })
  })

  it('the stage in hand is where a notice about the task leads; not on a campaign’s page, which has many', () => {
    const { unmount } = draw(page(ALI), STAFF)
    expect(document.getElementById('now')).toBe(stage('Edit'))
    unmount()
    draw(page(ALI), STAFF, { inside: { scroller: { current: null }, onPage: vi.fn(), again: vi.fn() } })
    expect(document.getElementById('now')).toBeNull()
  })
})

// 2026-12-31 — Loo: "for every task. i need to have a setting for me to set task pic, then the pic can be more than one".
describe('in charge', () => {
  const its = () => screen.getByRole('group', { name: 'Linked' })
  const ticks = () => screen.getAllByRole('menuitemcheckbox').map(o => `${o.textContent?.slice(1)}${o.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`)

  it('whoever opened it says who is, with a stage of it or without; more than one, the list staying open', async () => {
    draw(page(MEI), STAFF)
    await press(within(its()).getByRole('button', { name: 'In charge' }))
    expect(ticks()).toEqual(['Ali', 'Mei', 'Rachel'])
    taskActions.setMktInCharge.mockImplementation(async (_: string, to: string[]) => ({ ok: true, page: page(MEI, {}, { project: { inCharge: to } }) }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    expect(taskActions.setMktInCharge).toHaveBeenLastCalledWith('p1', [RACHEL])
    await press(screen.getByRole('menuitemcheckbox', { name: /Ali/ }))
    expect([taskActions.setMktInCharge.mock.lastCall, ticks()]).toEqual([['p1', [RACHEL, ALI]], ['Ali ✓', 'Mei', 'Rachel ✓']])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(within(its()).getByRole('button', { name: 'In charge Rachel, Ali' })).toBeInTheDocument()
  })

  it('anybody else reads it; with nobody in charge they see nothing of it; a manager may on any, not once it is done', () => {
    const led = { project: { inCharge: [ALI] } }
    const { unmount } = draw(page(ALI, {}, led), STAFF)
    expect([its().textContent?.includes('In chargeAli'), within(its()).queryByRole('button', { name: /In charge/ })]).toEqual([true, null])
    unmount()
    const none = draw(page(ALI), STAFF)
    expect(screen.queryByText('In charge')).toBeNull()
    none.unmount()
    const boss = draw(page(RACHEL, {}, led), MANAGER)
    expect(within(its()).getByRole('button', { name: 'In charge Ali' })).toBeInTheDocument()
    boss.unmount()
    draw(page(RACHEL, {}, { project: { inCharge: [ALI], status: 'done' } }), MANAGER)
    expect([its().textContent?.includes('In chargeAli'), within(its()).queryByRole('button', { name: /In charge/ })]).toEqual([true, null])
  })

  it('of one run it is of every run, and that is said; whoever has left stands there by name', async () => {
    const jonas = { id: 's-jonas', user: 'u-jonas', full: 'Jonas', first: 'Jonas', title: null, capacity: 0, left: '2026-11-30' }
    const it_ = { ...page(RACHEL, {}, { project: { series: 'ser1', inCharge: ['s-jonas'] } }), gone: [jonas] }
    draw(it_, MANAGER)
    await press(within(its()).getByRole('button', { name: 'In charge Jonas (left)' }))
    expect(ticks()).toEqual(['Jonas ✓', 'Ali', 'Mei', 'Rachel'])
    await press(screen.getByRole('menuitemcheckbox', { name: /Ali/ }))
    expect([taskActions.setMktInCharge.mock.lastCall, said()]).toEqual([['p1', ['s-jonas', ALI]], 'In charge of every run'])
  })
})

describe('behind the dots', () => {
  const list = () => screen.getAllByRole('menuitem').map(x => x.textContent)
  it('whoever opened it: who is told, and Delete — asked once, said on the Work List', async () => {
    const { unmount } = draw(page(MEI), STAFF)
    await press(button('More'))
    expect(list()).toEqual(['New Task from this', 'Link minutes', 'Link campaign', 'Notify when done', 'Map', 'Audit trail', 'Delete'])
    await press(screen.getByRole('menuitem', { name: 'Notify when done' }))
    await press(screen.getByRole('menuitemcheckbox', { name: /Rachel/ }))
    expect(taskActions.setMktTaskNotify).toHaveBeenLastCalledWith('p1', [RACHEL])
    // It stays open for another.
    await press(screen.getByRole('menuitemcheckbox', { name: /Ali/ }))
    expect(taskActions.setMktTaskNotify).toHaveBeenLastCalledWith('p1', [RACHEL, ALI])
    fireEvent.keyDown(window, { key: 'Escape' })
    await press(button('More'))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(list()).toEqual(['Keep', 'Delete CNY reels'])
    actions.deleteMktProject.mockResolvedValue({ ok: true, batch: 'b1' })
    await press(screen.getByRole('menuitem', { name: 'Delete CNY reels' }))
    expect(actions.deleteMktProject).toHaveBeenCalledExactlyOnceWith('p1')
    expect(JSON.parse(sessionStorage.getItem('mkt-gone') ?? '{}')).toEqual({ batch: 'b1', name: 'CNY reels' })
    expect(router.replace).toHaveBeenCalledWith('/marketing/projects')
    unmount()
    draw(page(ALI), STAFF)
    await press(button('More'))
    expect(list()).toEqual(['New Task from this', 'Link minutes', 'Link campaign', 'Map', 'Audit trail'])
  })

  it('the PIC’s link stands there too, and on the line that waits for them', async () => {
    const copied = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: copied }, configurable: true })
    const code = 'a'.repeat(32)
    const waits = page(RACHEL, { status: 'review', ver: 1, work: FULL, levels: [{ ids: ['pic'], rule: 'any' }] },
      { project: { pic: 'Kelvin', whatsapp: '012-345 6789', picLink: { pic: 'Kelvin', whatsapp: '012-345 6789', pic2: '', whatsapp2: '', link: code, link2: null } } })
    draw(waits, MANAGER)
    await press(within(stage('Edit')).getByRole('button', { name: 'Kelvin (PIC) to approve' }))
    await press(screen.getByRole('menuitem', { name: 'Copy link' }))
    expect(copied).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/t/${code}$`)))
    expect(said()).toBe('Copied')
    // Nobody here to nudge: it waits for the PIC.
    expect(screen.queryByRole('button', { name: 'Nudge' })).toBeNull()
  })

  it('a right click on the page opens the same list; on a Library file, take it off the task', async () => {
    const file = { id: 'f1', name: 'Logo.png', path: 'library/x/Logo.png', folder: 'Brand', type: 'Brand', size: 1, mime: 'image/png', by: 'Mei', at: null } as unknown as TaskFile
    actions.detachMktTaskFile.mockResolvedValue({ ok: true, files: [] })
    draw(page(ALI), STAFF, { files: [file] })
    fireEvent.contextMenu(screen.getByText('CNY reels'))
    expect(list()).toEqual(['Comment', 'New Task from this', 'Link minutes', 'Link campaign', 'Map', 'Audit trail'])
    fireEvent.contextMenu(screen.getByRole('link', { name: 'Logo.png' }))
    expect(list()).toEqual(['Comment', 'Open original', 'Download', 'Copy link', 'Take off the task'])
    await press(screen.getByRole('menuitem', { name: 'Take off the task' }))
    expect(actions.detachMktTaskFile).toHaveBeenCalledExactlyOnceWith('p1', 'f1')
    expect(screen.queryByRole('link', { name: 'Logo.png' })).toBeNull()
  })

  it('a post’s day, once its task is done: marked posted with its link, and taken back', async () => {
    const stages = [{ project: 'p1', idx: 0, name: 'Post', owner: ALI, status: 'done', sla: 1, ver: 1, dueOn: '2026-12-22', doneAt: '2026-12-22T08:00:00Z', spec: { form: [{ label: 'Goes up', type: 'Date', cal: { kind: 'post', label: 'Post day', pic: true } }] }, work: { vals: { 'Goes up': '2026-12-23' } } }]
    const { unmount } = draw(page(ALI, {}, { stages, project: { status: 'done', cur: 0, doneAt: '2026-12-22T08:00:00Z' } }), STAFF)
    await press(button('Mark posted'))
    fireEvent.change(screen.getByRole('textbox', { name: 'Post link' }), { target: { value: 'https://instagram.com/p/abc' } })
    await press(button('Posted'))
    expect(actions.markMktPost).toHaveBeenCalledExactlyOnceWith('p1', 0, 'Goes up', 'https://instagram.com/p/abc')
    unmount()
    draw(page(ALI, {}, { stages, project: { status: 'done', cur: 0, posted: { '0:Goes up': { at: '2026-12-23T04:00:00Z', by: 'Ali', link: 'https://instagram.com/p/abc' } } } }), STAFF)
    expect(within(stage('Post')).getByRole('link', { name: /instagram/ }).getAttribute('href')).toBe('https://instagram.com/p/abc')
    await press(button('Not posted'))
    expect(actions.unmarkMktPost).toHaveBeenCalledExactlyOnceWith('p1', 0, 'Goes up')
  })
})
