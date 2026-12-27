import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { setName } from '@/lib/marketing/flow-doc'
import { flowPeople, flowsFromRow } from '@/lib/marketing/flows'
import { sampleBoard, sampleStaff, SAMPLE_TODAY } from '@/test/mkt-sample'
import { sampleFlowId, sampleWorkflows } from '@/test/mkt-sample-newtask'

// 2026-12-27 — Builder › Workflow (Marketing View v2, note 08), drawn with the handoff's nine workflows: a card each, one open with
// its stages at the left and what each person will see at the right; a draft until Save, and nothing lost on the way there.

const actions = vi.hoisted(() => ({ saveMktFlow: vi.fn(), copyMktFlow: vi.fn(), undoMktFlow: vi.fn(), deleteMktFlow: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
/** The address, as Next's own history keeps it: what is pushed is read back by useSearchParams. */
const url = vi.hoisted(() => ({
  q: '', heard: new Set<() => void>(), push: vi.fn(),
  /** Next draws a page for its new address a moment after it is pushed. */
  late: false,
  set(to: string) {
    const go = () => { this.q = to.split('?')[1] ?? ''; for (const f of this.heard) f() }
    if (this.late) setTimeout(go, 20)
    else go()
  },
}))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useRouter: () => ({ push: url.push }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(f => { url.heard.add(f); return () => { url.heard.delete(f) } }, () => url.q, () => url.q)),
  }
})

import { DropHost } from '../frame/Drop'
import WorkflowPage from './WorkflowPage'

const PEOPLE = flowPeople(boardFromRow(sampleBoard()))
const [RACHEL, SITI] = ['Rachel', 'Siti'].map(n => sampleStaff(n) as string)
const REELS = sampleFlowId('Reels video')
const BANNER = sampleFlowId('Banner')
const flows = () => flowsFromRow(sampleWorkflows())
const page = (sent = flows(), edit = true) => <DropHost><WorkflowPage flows={sent} people={PEOPLE} today={SAMPLE_TODAY} lists={{}} edit={edit} /></DropHost>
const draw = (sent = flows(), edit = true) => render(page(sent, edit))
const press = async (el: Element, more = {}) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1, ...more }) }) }
const key = async (el: Element, k: string, more = {}) => { await act(async () => { fireEvent.keyDown(el, { key: k, ...more }) }) }
const write = async (el: Element, value: string) => { await act(async () => { fireEvent.change(el, { target: { value } }) }) }
const wait = async (ms = 800) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const cards = () => screen.queryAllByRole('article').filter(a => a.dataset.card).map(a => a.getAttribute('aria-label'))
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const open = async (name: string) => { await press(button(name)) }
const left = () => within(screen.getByRole('region', { name: 'Stages' }))
const right = () => within(screen.getByRole('region', { name: 'What the person sees' }))
const sent = () => actions.saveMktFlow.mock.calls
/** The id a new one is known by, from its first moment. */
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/
const here = () => url.q.replace('w=', '')
const back = () => screen.getByRole('link', { name: 'Back to all workflows' })
const dots = () => button('Rename, duplicate, delete')
const names = () => left().getAllByRole('button', { pressed: undefined }).filter(b => b.hasAttribute('aria-pressed')).map(b => b.textContent)

beforeEach(() => {
  vi.useFakeTimers()
  url.q = ''
  url.late = false
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'back').mockImplementation(() => url.set(''))
  for (const f of [...Object.values(actions), db.rpc, url.push]) f.mockReset()
  actions.saveMktFlow.mockImplementation(async (id: string, rev: number | null, patch: { name?: string }, publish: boolean) => ({ ok: true, id, rev: (rev ?? 0) + 1, version: publish ? 2 : 1, name: patch.name ?? flows().find(w => w.id === id)?.name ?? 'New workflow' }))
  actions.copyMktFlow.mockImplementation(async (id: string, to: string) => { const f = flows().find(w => w.id === id)!; return { ok: true, flow: { ...f, id: to, name: `${f.name} copy`, rev: 2, version: 0, edited: true, inUse: false } } })
  actions.deleteMktFlow.mockResolvedValue({ ok: true })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('the cards', () => {
  it('one a workflow, by name; a search looks through its stages and its people too', async () => {
    draw()
    expect(cards()).toEqual(['Banner', 'Design photo', 'Fair booth', 'Landing page', 'Media buying', 'Product photos', 'Reels video', 'Social media poster', 'Weekly post'])
    expect(screen.getByRole('article', { name: 'Reels video' })).toHaveTextContent('5 stages · 8d')
    const find = screen.getAllByRole('searchbox')[0]
    await write(find, 'retouch')
    expect(cards()).toEqual(['Product photos'])
    await write(find, 'wei lun')
    expect(cards()).toEqual(['Landing page', 'Media buying'])
    await write(find, 'nothing like it')
    expect(screen.getByText('No results')).toBeInTheDocument()
  })
  it('a press opens one, at its own address; the way back leads to the cards as they were left', async () => {
    draw()
    await press(screen.getByRole('article', { name: 'Reels video' }).querySelector('ol')!)
    expect(url.q).toBe(`w=${REELS}`)
    expect(names()).toEqual(['Script', 'Shoot', 'Edit', 'Caption', 'Post'])
    await press(back())
    expect([url.q, cards().length]).toEqual(['', 9])
    // Looked at only: nothing is sent.
    await wait(5000)
    expect(sent()).toHaveLength(0)
  })
  it('the keys go into the one opened, and back to its card', async () => {
    draw()
    const card = () => button('Reels video')
    card().focus()
    await press(card())
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reels video' }))
    expect(document.activeElement).toHaveAttribute('aria-haspopup', 'listbox')
    back().focus()
    await press(back())
    expect(document.activeElement).toBe(card())
    expect(card().closest('article')).toHaveAttribute('aria-label', 'Reels video')
  })
  it('its dots: a new task with it, edit, duplicate, delete — in use it stays', async () => {
    draw()
    await press(button('Reels video, more'))
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, (m as HTMLButtonElement).disabled])).toEqual([['New Task', false], ['Edit', false], ['Duplicate', false], ['DeleteIn use', true]])
    await press(screen.getByRole('menuitem', { name: 'New Task' }))
    expect(url.push).toHaveBeenCalledExactlyOnceWith(`/marketing/new?flow=${REELS}`)
    await press(button('Banner, more'))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: 'Keep' }))
    expect(actions.deleteMktFlow).not.toHaveBeenCalled()
    await press(button('Banner, more'))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: 'Delete Banner' }))
    expect(actions.deleteMktFlow).toHaveBeenCalledExactlyOnceWith(BANNER, 1)
    expect(cards()).not.toContain('Banner')
  })
  it('a right click opens the same', async () => {
    draw()
    await act(async () => { fireEvent.contextMenu(screen.getByRole('article', { name: 'Banner' }), { clientX: 5, clientY: 5 }) })
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument()
    await key(document.activeElement!, 'Escape')
    expect(document.activeElement).toBe(button('Banner'))
  })
  it('viewing as somebody: read, nothing to change', async () => {
    draw(flows(), false)
    expect(screen.queryByRole('button', { name: /New Workflow/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reels video, more' })).toBeNull()
    await open('Reels video')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(left().queryByRole('button', { name: 'Stage' })).toBeNull()
    expect(right().queryByRole('textbox', { name: 'To do' })).toBeNull()
    expect(right().getByText('Hook')).toBeInTheDocument()
  })
})

describe('a new one', () => {
  it('asks for its name first; left as it was, it is kept nowhere', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Workflow' })[0])
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Workflow name' }))
    expect(here()).toMatch(ID)
    await press(back())
    await wait()
    expect([sent().length, cards().length]).toEqual([0, 9])
  })
  // Found walking it in a browser: the name was asked for before the page of the new one stood there.
  it('…also when the page comes a moment after its address', async () => {
    url.late = true
    draw()
    await press(screen.getAllByRole('button', { name: 'New Workflow' })[0])
    expect(screen.queryByRole('textbox', { name: 'Workflow name' })).toBeNull()
    await wait(30)
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Workflow name' }))
  })
  it('named, it is a draft; saved without a name, it is asked for one, and saved with it', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Workflow' })[0])
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Escape')
    await press(left().getByRole('button', { name: /^Choose, assignee of Stage 1/ }))
    await press(screen.getByRole('option', { name: /Siti/ }))
    await wait()
    const id = here()
    expect(sent()[0]).toMatchObject([id, null, { stages: [{ who: { mode: 'assign', cands: [SITI] } }] }, false, expect.stringMatching(ID)])
    await press(button('Save'))
    const name = screen.getByRole('textbox', { name: 'Workflow name' })
    expect(document.activeElement).toBe(name)
    await write(name, 'Standee')
    await key(name, 'Enter')
    await wait(0)
    expect(sent().at(-1)).toMatchObject([id, 1, { name: 'Standee' }, true, expect.stringMatching(ID)])
    expect([here(), sent()[0][4] === sent().at(-1)![4]]).toEqual([id, false])
    expect(button('Saved')).toBeDisabled()
  })
  it('a copy is one of its own, called so, with the same stages', async () => {
    draw()
    await open('Reels video')
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Duplicate' }))
    await wait(0)
    expect(screen.getByRole('textbox', { name: 'Workflow name' })).toHaveValue('Reels video copy')
    // The database copies it, with the lock, the promise and the rules no page shows; nothing is left to send but its name.
    expect(actions.copyMktFlow).toHaveBeenCalledExactlyOnceWith(REELS, here())
    expect(sent()).toHaveLength(0)
    expect(names()).toEqual(['Script', 'Shoot', 'Edit', 'Caption', 'Post'])
    await write(screen.getByRole('textbox', { name: 'Workflow name' }), 'Reels short')
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Enter')
    await wait()
    expect(sent().map(c => c.slice(0, 4))).toEqual([[here(), 2, { name: 'Reels short' }, false]])
  })
  it('…of what was typed a moment ago; a second copy of that name is called what the database called it', async () => {
    draw()
    await open('Reels video')
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it')
    actions.copyMktFlow.mockImplementationOnce(async (id: string, to: string) => { const f = flows().find(w => w.id === id)!; return { ok: true, flow: { ...f, id: to, name: 'Reels video copy 2', rev: 2, version: 0, edited: true, doc: setName(f.doc, 0, 'Script it') } } })
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Duplicate' }))
    await wait(0)
    expect(sent().map(c => [c[0], (c[2] as { stages: { name: string }[] }).stages[0].name])).toEqual([[REELS, 'Script it']])
    expect(sent()[0][0]).not.toBe(here())
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Escape')
    expect(names()[0]).toBe('Script it')
  })
  it('…of one that was never kept: it is made of what stands here', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Workflow' })[0])
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Escape')
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Duplicate' }))
    await wait()
    expect(actions.copyMktFlow).not.toHaveBeenCalled()
    expect(sent().map(c => c.slice(0, 4))).toMatchObject([[here(), null, { name: 'New workflow copy' }, false]])
  })
})

describe('a draft until Save', () => {
  it('what is changed is kept a moment later, only that, on the count it was read at; Save publishes it', async () => {
    draw()
    await open('Reels video')
    expect(button('Saved')).toBeDisabled()
    await press(left().getByRole('button', { name: '2d for Script' }))
    await press(screen.getByRole('option', { name: '3 days' }))
    expect(button('Save')).toBeEnabled()
    await wait()
    expect(sent()).toHaveLength(1)
    expect(sent()[0]).toMatchObject([REELS, 1, { stages: [{ sla: 3 }, {}, {}, {}, {}] }, false, expect.stringMatching(ID)])
    expect(sent()[0][2]).not.toHaveProperty('canvas')
    // Kept is not saved: New Task still offers what was saved before.
    await press(button('Save'))
    await wait(0)
    expect(sent().at(-1)).toEqual([REELS, 2, {}, true, expect.stringMatching(ID)])
    expect(button('Saved')).toBeDisabled()
  })
  it('Ctrl S saves; two at once are one', async () => {
    draw()
    await open('Reels video')
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it')
    let done: (v: unknown) => void = () => undefined
    actions.saveMktFlow.mockReturnValueOnce(new Promise(r => { done = r }))
    await key(document.body, 's', { ctrlKey: true })
    await key(document.body, 's', { ctrlKey: true })
    await act(async () => { done({ ok: true, id: REELS, rev: 2, version: 2, name: 'Reels video' }) })
    await wait(0)
    expect(sent().filter(c => c[3])).toHaveLength(1)
    expect(sent()[0][2]).toMatchObject({ stages: [{ name: 'Script it' }, {}, {}, {}, {}] })
  })
  // The user's own test, 27 Dec 2026 (10): it stood still once as a person was chosen, while production's database did. The page goes on by itself; a
  // Save without an answer greyed every other workflow's as well.
  it('while a save has no answer, people are chosen still and another workflow is saved', async () => {
    draw()
    const who = async (of: RegExp, name: RegExp) => { await press(left().getAllByRole('button', { name: of })[0]); await press(screen.getByRole('option', { name })) }
    await open('Reels video')
    actions.saveMktFlow.mockReturnValueOnce(new Promise(() => undefined))
    await who(/assignee of Script/, /^Hafiz/)
    await press(button('Save'))
    expect(button('Save')).toBeDisabled()
    await who(/assignee of Shoot/, /^Aina/)
    await wait(3000)
    expect([left().getByRole('button', { name: 'Hafiz, assignee of Script' }), left().getByRole('button', { name: 'Aina, assignee of Shoot' }), sent().length]).toEqual([expect.anything(), expect.anything(), 1])
    await press(back())
    await open('Banner')
    await who(/assignee of Copy/, /^Hafiz/)
    expect(button('Save')).toBeEnabled()
    await press(button('Save'))
    await wait(0)
    expect(sent().filter(c => c[3]).map(c => c[0])).toEqual([REELS, BANNER])
    expect(button('Saved')).toBeDisabled()
  })
  it('somebody else changed it since: said, nothing more is sent, Reload reads theirs', async () => {
    draw()
    await open('Reels video')
    actions.saveMktFlow.mockResolvedValue({ ok: false, reason: 'MEI changed this workflow since you opened it. Reload to see it.' })
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Mine')
    await wait()
    expect(screen.getByRole('status')).toHaveTextContent('MEI changed this workflow since you opened it')
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Mine too')
    await wait(3000)
    expect(sent()).toHaveLength(1)
    const theirs = sampleWorkflows() as { workflows: { id: string; rev: number; draft: { name: string }[] }[] }
    const row = theirs.workflows.find(w => w.id === REELS)!
    row.rev = 5
    row.draft[0].name = 'Theirs'
    db.rpc.mockResolvedValue({ data: theirs, error: null })
    await press(button('Reload'))
    expect(names()[0]).toBe('Theirs')
    expect(button('Saved')).toBeDisabled()
  })
  // 27 Dec 2026: one answer lost on the way, and the next save was refused: only Reload was left, which threw the words away.
  it('no answer: the same save is asked again, and what was typed since follows on the count it left', async () => {
    draw()
    await open('Reels video')
    actions.saveMktFlow.mockRejectedValueOnce(new Error('network'))
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it')
    await wait()
    expect(sent()).toHaveLength(2)
    expect(sent()[1]).toEqual(sent()[0])
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it well')
    await wait()
    expect(sent()[2].slice(0, 4)).toMatchObject([REELS, 2, { stages: [{ name: 'Script it well' }, {}, {}, {}, {}] }, false])
    expect([screen.queryByRole('status'), screen.queryByRole('button', { name: 'Reload' })]).toEqual([null, null])
  })
  it('none for a while: said once, asked again until there is one, never as another save; not a word is lost', async () => {
    draw()
    await open('Reels video')
    const works = actions.saveMktFlow.getMockImplementation()!
    actions.saveMktFlow.mockRejectedValue(new Error('network'))
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it')
    await wait()
    expect(screen.getByRole('status')).toHaveTextContent('It could not be saved')
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it well')
    await wait(20_000)
    expect(screen.queryByRole('status')).toBeNull()
    expect(sent().length).toBeGreaterThan(6)
    expect(new Set(sent().map(c => JSON.stringify(c))).size).toBe(1)
    actions.saveMktFlow.mockImplementation(works)
    const before = sent().length
    await wait(5000)
    // First the one nobody answered, then what was typed since.
    expect(sent().slice(before).map(c => [c[1], (c[2] as { stages: { name: string }[] }).stages[0].name])).toEqual([[1, 'Script it'], [2, 'Script it well']])
    expect(names()[0]).toBe('Script it well')
    expect(button('Save')).toBeEnabled()
  })
  it('a new one whose answer was lost is asked for by the same id, and stands on the shelf once', async () => {
    const view = draw()
    await press(screen.getAllByRole('button', { name: 'New Workflow' })[0])
    actions.saveMktFlow.mockRejectedValue(new Error('network'))
    await write(screen.getByRole('textbox', { name: 'Workflow name' }), 'Standee')
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Enter')
    await wait()
    const id = here()
    expect(sent().every(c => c[0] === id && c[1] === null && c[4] === sent()[0][4])).toBe(true)
    // It was made after all: the page read again brings it.
    await act(async () => { view.rerender(page([...flows(), { ...flows()[0], id, name: 'Standee', version: 0, edited: true, inUse: false }])) })
    await press(back())
    expect(cards().filter(n => n === 'Standee')).toHaveLength(1)
  })
  it('taken back, or deleted, and no answer: what the database holds says which it was', async () => {
    const edited = flows().map(w => (w.id === BANNER ? { ...w, edited: true, icon: 'store', doc: { ...w.doc, stages: w.doc.stages.slice(0, 2) } } : w))
    draw(edited)
    await open('Banner')
    actions.undoMktFlow.mockRejectedValue(new Error('network'))
    const row = (rev: number) => { const x = sampleWorkflows() as { workflows: { id: string; rev: number; icon: string | null }[] }; const w = x.workflows.find(y => y.id === BANNER)!; w.rev = rev; w.icon = null; return x }
    const undo = async () => { await press(dots()); await press(screen.getByRole('menuitem', { name: 'Undo changes' })); await wait(0) }
    db.rpc.mockResolvedValueOnce({ data: row(1), error: null })
    await undo()
    expect(screen.getByRole('status')).toHaveTextContent('It could not be taken back')
    expect(names()).toHaveLength(2)
    db.rpc.mockResolvedValueOnce({ data: row(2), error: null })
    await undo()
    expect([names().length, screen.getByRole('status').textContent]).toEqual([4, 'Changes taken backUndo'])
    // Its icon went back to none: what its name says.
    expect(button('Banner').querySelector('[data-icon]')).toHaveAttribute('data-icon', 'flag')
    actions.deleteMktFlow.mockRejectedValue(new Error('network'))
    const gone = async () => { await press(dots()); await press(screen.getByRole('menuitem', { name: 'Delete' })); await press(screen.getByRole('menuitem', { name: 'Delete Banner' })); await wait(0) }
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    await gone()
    expect(screen.getByRole('status')).toHaveTextContent('It could not be deleted')
    db.rpc.mockResolvedValueOnce({ data: { workflows: [] }, error: null })
    await gone()
    expect(cards()).not.toContain('Banner')
  })
  it('leaving it keeps what was typed at once; the page read again never takes it away', async () => {
    const view = draw()
    await open('Reels video')
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Script it')
    await act(async () => { view.rerender(page(flows())) })
    expect(names()[0]).toBe('Script it')
    await press(back())
    await wait(0)
    expect(sent()).toHaveLength(1)
    expect(screen.getByRole('article', { name: 'Reels video' })).toHaveTextContent('Edited · 5 stages · 8d')
  })
  it('its changes taken back to what was last saved — and given back while that is said', async () => {
    const edited = flows().map(w => (w.id === REELS ? { ...w, edited: true, doc: { ...w.doc, stages: w.doc.stages.slice(0, 2) } } : w))
    actions.undoMktFlow.mockResolvedValue({ ok: true, flow: { ...flows().find(w => w.id === REELS)!, rev: 2 } })
    draw(edited)
    await open('Reels video')
    expect(names()).toEqual(['Script', 'Shoot'])
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Undo changes' }))
    await wait(0)
    expect(actions.undoMktFlow).toHaveBeenCalledExactlyOnceWith(REELS, 1)
    expect(names()).toHaveLength(5)
    await press(button('Undo'))
    expect(names()).toEqual(['Script', 'Shoot'])
  })
  it('its icon, its name: behind the dots', async () => {
    draw()
    await open('Banner')
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Icon' }))
    await press(screen.getByRole('option', { name: 'Shop' }))
    await press(dots())
    await press(screen.getByRole('menuitem', { name: 'Rename' }))
    await write(screen.getByRole('textbox', { name: 'Workflow name' }), 'Bunting')
    await key(screen.getByRole('textbox', { name: 'Workflow name' }), 'Enter')
    // Another has the name: it is called what the database made of it.
    actions.saveMktFlow.mockResolvedValueOnce({ ok: true, id: BANNER, rev: 2, version: 1, name: 'Bunting 2' })
    await wait()
    expect(sent()[0]).toEqual([BANNER, 1, { icon: 'store', name: 'Bunting' }, false, expect.stringMatching(ID)])
    expect(button(/^Bunting 2/)).toBeInTheDocument()
  })
})

describe('its stages', () => {
  it('+ Stage opens it, its name to be written; who does it may be left to be chosen', async () => {
    draw()
    await open('Banner')
    await press(left().getByRole('button', { name: 'Stage' }))
    const name = right().getByRole('textbox', { name: 'Stage name' })
    expect(document.activeElement).toBe(name)
    await write(name, 'Report')
    expect(names().at(-1)).toBe('Report')
    await press(left().getByRole('button', { name: /^Choose, assignee of Report/ }))
    await press(screen.getByRole('option', { name: /Mei/ }))
    await press(left().getByRole('button', { name: 'Mei, assignee of Report' }))
    await press(screen.getByRole('option', { name: 'Choose later' }))
    await wait()
    expect((sent().at(-1)![2] as { stages: { name: string; who: { cands: string[] } }[] }).stages.at(-1)).toMatchObject({ name: 'Report', who: { cands: [] } })
  })
  it('three may say yes, each in their turn, one of them left to be chosen', async () => {
    draw()
    await open('Reels video')
    const add = () => left().queryByRole('button', { name: 'Add approval, Script' })
    await press(add()!)
    expect(screen.queryByRole('option', { name: /Rachel/ })).toBeNull()
    await press(screen.getByRole('option', { name: 'PIC' }))
    await press(add()!)
    await press(screen.getByRole('option', { name: 'Choose later' }))
    expect(add()).toBeNull()
    await wait()
    expect((sent().at(-1)![2] as { stages: { appr: unknown }[] }).stages[0].appr).toEqual([{ ids: [RACHEL], rule: 'any' }, { ids: ['pic'], rule: 'any' }, { ids: ['assign'], rule: 'any' }])
    await press(left().getByRole('button', { name: 'PIC approves Script' }))
    await press(screen.getByRole('option', { name: 'No approval' }))
    expect(left().getAllByRole('button', { name: /approves Script$/ }).map(b => b.textContent)).toEqual(['Rachel', 'Choose later'])
  })
  it('moved, copied and taken out behind its dots', async () => {
    draw()
    await open('Reels video')
    const does = async (stage: string, what: string) => { await press(left().getAllByRole('button', { name: `${stage}, more` })[0]); await press(screen.getByRole('menuitem', { name: what })) }
    await does('Shoot', 'Move up')
    expect(names()).toEqual(['Shoot', 'Script', 'Edit', 'Caption', 'Post'])
    await does('Script', 'Duplicate')
    expect(names()).toEqual(['Shoot', 'Script', 'Script', 'Edit', 'Caption', 'Post'])
    await does('Post', 'Delete')
    expect(names()).toEqual(['Shoot', 'Script', 'Script', 'Edit', 'Caption'])
    // What it asked for went with it, and the stage before is the one shown.
    expect(right().getByRole('textbox', { name: 'Stage name' })).toHaveValue('Caption')
    // It comes back with all it asked for; what was typed since stays.
    await write(right().getByRole('textbox', { name: 'Stage name' }), 'Caption it')
    expect(screen.getByRole('status')).toHaveTextContent('Removed')
    await press(button('Undo'))
    expect(names()).toEqual(['Shoot', 'Script', 'Script', 'Edit', 'Caption it', 'Post'])
    await press(left().getByRole('button', { name: 'Post' }))
    expect(right().getAllByRole('textbox', { name: 'To do' }).map(x => (x as HTMLInputElement).value)).toEqual(['Post link'])
  })
})

describe('what the person sees', () => {
  it('its buttons lead on: to whoever says yes, back with why, to the next stage, to the end', async () => {
    draw()
    await open('Reels video')
    const eyes = () => within(right().getByRole('group', { name: 'What this person sees' })).getAllByRole('button').map(b => [b.textContent, b.getAttribute('aria-pressed')])
    expect(eyes()).toEqual([['Mei', 'true'], ['Rachel', 'false']])
    await press(right().getByRole('button', { name: 'Send to Rachel' }))
    expect(eyes()).toEqual([['Mei', 'false'], ['Rachel', 'true']])
    await press(right().getByRole('button', { name: 'Ask for changes' }))
    expect(right().getByRole('button', { name: 'Send back' })).toBeDisabled()
    await write(right().getByRole('textbox', { name: 'What should change?' }), 'Shorter')
    await press(right().getByRole('button', { name: 'Send back' }))
    expect(eyes()).toEqual([['Mei', 'true'], ['Rachel', 'false']])
    expect(right().getByText('Shorter')).toBeInTheDocument()
    await press(right().getByRole('button', { name: 'Send to Rachel' }))
    await press(right().getByRole('button', { name: 'Approve' }))
    expect(right().getByRole('textbox', { name: 'Stage name' })).toHaveValue('Shoot')
    for (const by of ['Next', 'Send to Rachel', 'Approve', 'Next', 'Finish']) await press(right().getByRole('button', { name: by }))
    await press(right().getByRole('button', { name: 'Start again' }))
    expect(right().getByRole('textbox', { name: 'Stage name' })).toHaveValue('Script')
    // All of it a look: nothing of it is kept.
    await wait(5000)
    expect(sent()).toHaveLength(0)
  })
  it('Full page: every stage; a press on one goes to it', async () => {
    draw()
    await open('Reels video')
    await press(right().getByRole('button', { name: 'Full page' }))
    await press(right().getByRole('heading', { name: 'Caption' }))
    expect(names()[3]).toBe('Caption')
    expect(left().getByRole('button', { name: 'Caption', pressed: true })).toBeInTheDocument()
  })
})

describe('what a stage asks for', () => {
  const asks = () => right().getAllByRole('textbox', { name: 'To do' }).map(x => (x as HTMLInputElement).value)
  const ask = (i: number) => right().getAllByRole('textbox', { name: 'To do' })[i]
  it('Enter makes the next, Backspace takes an empty one away, a pasted list is a line each', async () => {
    draw()
    await open('Reels video')
    expect(asks()).toEqual(['Hook', 'Shot list', 'Script doc'])
    await key(ask(0), 'Enter')
    expect(asks()).toEqual(['Hook', '', 'Shot list', 'Script doc'])
    expect(document.activeElement).toBe(ask(1))
    await key(ask(1), 'Backspace')
    expect(asks()).toEqual(['Hook', 'Shot list', 'Script doc'])
    await act(async () => { fireEvent.paste(ask(2), { clipboardData: { getData: () => 'Poster artwork\nPost link' } }) })
    expect(asks()).toEqual(['Hook', 'Shot list', 'Script doc', 'Poster artwork', 'Post link'])
    await wait()
    expect((sent().at(-1)![2] as { canvas: { sections: { fields: { label: string; type: string; ask?: string }[] }[] } }).canvas.sections[0].fields.slice(3).map(f => [f.label, f.type, f.ask])).toEqual([['Poster artwork', 'File', 'photo'], ['Post link', 'Text', 'link']])
  })
  // 27 Dec 2026: Backspace held down went through one thing to hand in after another, with no way back.
  it('Backspace held down empties a line and stops there; one that says anything goes with a way back', async () => {
    draw()
    await open('Reels video')
    await write(ask(1), '')
    ask(1).focus()
    for (let n = 0; n < 9; n++) await key(document.activeElement!, 'Backspace', { repeat: true })
    expect(document.activeElement).toBe(ask(1))
    expect(asks()).toEqual(['Hook', '', 'Script doc'])
    // A table without a word: it holds its columns and its rows.
    await key(ask(1), 'Backspace')
    expect([asks(), screen.getByRole('status').textContent]).toEqual([['Hook', 'Script doc'], 'RemovedUndo'])
    await write(ask(0), 'The hook')
    await press(button('Undo'))
    expect(asks()).toEqual(['The hook', '', 'Script doc'])
    expect((right().getByRole('textbox', { name: 'Column 1' }) as HTMLInputElement).value).toBe('Visual')
    await press(right().getByRole('button', { name: 'Remove Script doc' }))
    await press(button('Undo'))
    expect(asks()).toEqual(['The hook', '', 'Script doc'])
    // Saved, it is called by its kind.
    await press(button('Save'))
    await wait(0)
    expect(asks()).toEqual(['The hook', 'Table', 'Script doc'])
    // An empty line of text is not missed.
    await key(ask(0), 'Enter')
    await key(ask(1), 'Backspace')
    expect([asks().length, screen.queryByRole('button', { name: 'Undo' })]).toEqual([3, null])
  })
  it('what kind it is, its words say — until somebody picks one', async () => {
    draw()
    await open('Banner')
    await press(right().getByRole('button', { name: 'To do' }))
    const last = () => right().getAllByRole('textbox', { name: 'To do' }).at(-1)!
    const kind = () => last().closest('[data-ask]')!.querySelector('[data-icon]')!.getAttribute('data-icon')
    await write(last(), 'Final video')
    expect(kind()).toBe('video')
    await press(right().getByRole('button', { name: 'Type of Final video' }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Text', 'Table', 'File', 'Link', 'Photo', 'Video', 'Yes / No', 'Date', 'Location'])
    await press(screen.getByRole('option', { name: 'Date' }))
    expect(kind()).toBe('date')
    await write(last(), 'Final photo')
    expect(kind()).toBe('date')
  })
  // 27 Dec 2026 (PR 15): the phone's Back led from a person's page to the workflows, past the stages it was opened from.
  it('with the screen to itself what a person sees is a layer over the stages; beside them it is none', async () => {
    draw()
    await open('Reels video')
    const stages = screen.getByRole('region', { name: 'Stages' })
    const alone = () => !!document.querySelector('[data-looking]')
    await press(left().getAllByRole('button', { pressed: false })[0])
    expect(alone()).toBe(true)
    await key(document.body, 'Escape')
    expect(alone()).toBe(true)
    await press(right().getByRole('button', { name: 'Back to the stages' }))
    // As the stylesheet has it on a narrow screen.
    stages.style.display = 'none'
    await press(stages.querySelector('button[aria-pressed="false"]')!)
    expect(alone()).toBe(true)
    await key(document.body, 'Escape')
    expect([alone(), url.q]).toEqual([false, `w=${REELS}`])
  })
  // Loo, 28 Dec 2026 (B3): "Table 的 column 名是 Column 1、2、3。Builder 里要提醒写 column 名。"
  it('a column nobody named is said under the table until it has a name, saved or not', async () => {
    draw()
    await open('Reels video')
    const col = (n: number) => right().getByRole('textbox', { name: `Column ${n}` })
    const reminds = () => right().queryByRole('note')?.textContent ?? null
    expect(reminds()).toBeNull()
    await press(right().getByRole('button', { name: 'Column' }))
    expect(reminds()).toBe('Give Column 4 a name, so people know what to write.')
    await write(col(1), '')
    await write(col(2), ' ')
    expect(reminds()).toBe('Give Column 1, Column 2 and Column 4 a name, so people know what to write.')
    // Saved without one, it is called by its number: no name either.
    await write(col(4), 'Column 4')
    expect(reminds()).toBe('Give Column 1, Column 2 and Column 4 a name, so people know what to write.')
    for (const [n, name] of [[1, 'Visual'], [2, 'Voice'], [4, 'Shop']] as const) await write(col(n), name)
    expect(reminds()).toBeNull()
  })
  it('a table: its names where they stand, Enter to the next and one more after the last; the cells are only tried', async () => {
    draw()
    await open('Reels video')
    const col = (n: number) => right().getByRole('textbox', { name: `Column ${n}` })
    expect([1, 2, 3].map(n => (col(n) as HTMLInputElement).value)).toEqual(['Visual', 'Voice', 'Seconds'])
    await key(col(3), 'Enter')
    expect(document.activeElement).toBe(col(4))
    await write(col(4), 'Shop')
    await key(right().getByRole('textbox', { name: 'Row 1' }), 'Enter')
    expect(document.activeElement).toBe(right().getByRole('textbox', { name: 'Row 2' }))
    await press(right().getByRole('button', { name: 'Shop: Text' }))
    await press(screen.getByRole('option', { name: 'Yes / No' }))
    expect(right().getByRole('button', { name: 'Swap' })).toBeDisabled()
    await write(right().getByRole('textbox', { name: 'Opening, Visual' }), 'Old sofa')
    await wait()
    const table = (sent().at(-1)![2] as { canvas: { sections: { fields: { cols: { name: string; type: string }[]; rows: string[][] }[] }[] } }).canvas.sections[0].fields[1]
    expect(table.cols.map(c => [c.name, c.type])).toEqual([['Part', 'Text'], ['Visual', 'Text'], ['Voice', 'Text'], ['Seconds', 'Text'], ['Shop', 'Checkbox']])
    expect(table.rows[0]).toEqual(['Opening', '', '', '', ''])
    // What was tried in it is there for whoever says yes to look at.
    await press(right().getByRole('button', { name: 'Send to Rachel' }))
    expect(right().getByText('Old sofa')).toBeInTheDocument()
  })
})
