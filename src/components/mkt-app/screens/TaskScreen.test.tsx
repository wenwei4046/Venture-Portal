import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { taskFromRow, type MktTaskPage } from '@/lib/marketing/task'

// The Marketing app's task page since accept, then start (Marketing View v2, 2026-12-26): a task and a sub-task taken from
// Assigned to sent on the phone, each step the desktop page's own action. What it says is lib/mkt-app/task-view.test.ts.

const read = vi.hoisted(() => ({ readTaskNow: vi.fn(), readOptionListsNow: vi.fn(async () => null) }))
vi.mock('@/lib/mkt-app/read', () => read)

import TaskScreen, { type TaskActions } from './TaskScreen'

const [SITI, RACHEL] = ['s-siti', 's-rachel']
type Row = Record<string, unknown>
const page = (me: string, stage: Row = {}, subtasks: Row[] = []) => taskFromRow({
  today: '2026-12-24', me, events: [], holidays: [], subtasks,
  team: [{ id: SITI, user: 'u1', full: 'SITI', first: 'Siti' }, { id: RACHEL, user: 'u2', full: 'RACHEL', first: 'Rachel' }],
  sub: { id: 'sub', code: 'CAR', name: 'Carres' },
  project: { id: 'p1', trackId: 'TSK-CAR-2612-001', kind: 'quick', sub: 'sub', title: 'Price tag', status: 'active', owner: RACHEL, cur: 0, startsOn: '2026-12-22', dueOn: '2026-12-30' },
  stages: [{ project: 'p1', idx: 0, name: 'Design', owner: SITI, sla: 2, levels: [{ ids: [RACHEL], rule: 'any' }], spec: { form: [{ label: 'Caption', type: 'Text' }, { label: 'Checked', type: 'Checkbox' }] }, work: {}, dueOn: '2026-12-30', status: 'todo', ...stage }],
}) as MktTaskPage

const ok = (next: MktTaskPage | null = null) => ({ ok: true as const, page: next })
const actions = { take: vi.fn(), saveWork: vi.fn(), submit: vi.fn(), deliver: vi.fn(), decide: vi.fn(), review: vi.fn(), nudge: vi.fn() }
const [say, onDone, refresh] = [vi.fn(), vi.fn(), vi.fn()]
const open = async (key: string) => {
  render(<TaskScreen taskKey={key} may={{ create: true, edit: true, decide: true, manage: false, space: true }} actions={actions as unknown as TaskActions} say={say} onDone={onDone} refresh={refresh}
    onBack={vi.fn()} askReason={vi.fn()} askPick={vi.fn()} />)
  await act(async () => undefined)
}
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => {
  for (const f of [...Object.values(actions), say, onDone, refresh, read.readTaskNow]) f.mockReset()
  actions.saveWork.mockResolvedValue({ ok: true })
})
afterEach(cleanup)

it('a stage: accepted and begun on its page, filled in — No kept as an answer — then submitted', async () => {
  read.readTaskNow.mockResolvedValue(page(SITI))
  actions.take.mockResolvedValueOnce(ok(page(SITI, { status: 'accepted' }))).mockResolvedValueOnce(ok(page(SITI, { status: 'accepted', startedAt: '2026-12-24T01:00:00Z' })))
  actions.submit.mockResolvedValue(ok())
  await open('TSK-CAR-2612-001')
  expect(screen.queryByRole('textbox')).toBeNull()
  await press('Accept')
  expect(actions.take).toHaveBeenLastCalledWith('p1', null, false)
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  await press('Start')
  expect(actions.take).toHaveBeenLastCalledWith('p1', null, true)
  // It stays on the task; the lists behind it read again.
  expect([refresh.mock.calls.length, onDone.mock.calls.length]).toEqual([2, 0])
  await press('Submit for approval')
  expect([say.mock.calls.at(-1), actions.submit.mock.calls.length]).toEqual([['Fill in Caption, Checked'], 0])
  await press('No')
  expect(actions.saveWork).toHaveBeenLastCalledWith('p1', 0, { vals: { Checked: false } })
  const caption = screen.getByRole('textbox', { name: 'Caption' })
  fireEvent.change(caption, { target: { value: 'New price' } })
  await act(async () => { fireEvent.blur(caption) })
  expect(actions.saveWork).toHaveBeenLastCalledWith('p1', 0, { vals: { Caption: 'New price' } })
  await press('Submit for approval')
  expect([actions.submit.mock.calls, onDone.mock.calls.length]).toEqual([[['p1', null]], 1])
})

// 2026-12-27, found by the review: without a signal the step was never answered, and every button stayed off.
it('no signal: it is said and the buttons come back; pressed twice it is handed on once, and never without the last words', async () => {
  read.readTaskNow.mockResolvedValue(page(SITI))
  actions.take.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok(page(SITI, { status: 'accepted', startedAt: '2026-12-24T01:00:00Z', work: { vals: { Checked: true } } })))
  await open('TSK-CAR-2612-001')
  await press('Start')
  expect([say.mock.calls, (screen.getByRole('button', { name: 'Start' }) as HTMLButtonElement).disabled]).toEqual([[['It could not be sent. Check the connection and try again.']], false])
  await press('Start')
  fireEvent.change(screen.getByRole('textbox', { name: 'Caption' }), { target: { value: 'New price' } })
  actions.saveWork.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await press('Submit for approval')
  expect([say.mock.calls.length, actions.submit.mock.calls.length]).toEqual([2, 0])
  let kept = () => {}
  actions.saveWork.mockImplementationOnce(() => new Promise(r => { kept = () => r({ ok: true }) }))
  actions.submit.mockResolvedValue(ok())
  await press('Submit for approval')
  await press('Submit for approval')
  await act(async () => kept())
  expect(actions.submit.mock.calls).toEqual([['p1', null]])
})

it('a sub-task by its own ID: accepted, a note, sent to whoever gave it — who approves it', async () => {
  const part = (more: Row = {}) => [{ id: 't1', code: 'TSK-CAR-2612-001-S1', project: 'p1', stage: 0, title: 'Thumbnail', assignee: RACHEL, dueOn: '2026-12-28', status: 'todo', work: {}, ...more }]
  const begun = { status: 'accepted', startedAt: '2026-12-23T01:00:00Z' }
  read.readTaskNow.mockResolvedValue(page(RACHEL, begun, part()))
  actions.take.mockResolvedValue(ok(page(RACHEL, begun, part({ status: 'working', startedAt: '2026-12-24T01:00:00Z' }))))
  actions.deliver.mockResolvedValue(ok())
  await open('TSK-CAR-2612-001-S1')
  expect(read.readTaskNow).toHaveBeenCalledWith('TSK-CAR-2612-001')
  await press('Start')
  expect(actions.take).toHaveBeenCalledExactlyOnceWith('p1', 't1', true)
  const note = screen.getByRole('textbox', { name: 'Note' })
  fireEvent.change(note, { target: { value: 'Two sizes' } })
  await press('Send to Siti')
  expect(actions.saveWork).toHaveBeenCalledExactlyOnceWith('p1', 't1', { notes: 'Two sizes' })
  expect([actions.deliver.mock.calls, say.mock.calls.at(-1)]).toEqual([[['p1', 't1']], ['Sent · Siti is told']])
  cleanup()
  read.readTaskNow.mockResolvedValue(page(SITI, begun, part({ status: 'ready', v: 1, work: { notes: 'Two sizes' } })))
  actions.review.mockResolvedValue(ok())
  await open('TSK-CAR-2612-001-S1')
  await press('Approve')
  expect(actions.review).toHaveBeenCalledExactlyOnceWith('p1', 't1', true, undefined)
})
