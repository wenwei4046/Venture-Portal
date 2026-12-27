import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { formsFromRow, type Form } from '@/lib/marketing/minutes-form'
import { mktMates } from '@/lib/marketing/work-list'
import { sampleBoard, sampleStaff, SAMPLE_TODAY } from '@/test/mkt-sample'
import { sampleForms } from '@/test/mkt-sample-minutes'

// 2026-12-27 — Builder › Minutes (Marketing View v2, note 09), drawn with the handoff's five: a card each, one open with its sections
// at the left and the page at the right, where what is written is there each time new minutes start; a draft until Save, and nothing
// lost on the way there.

const actions = vi.hoisted(() => ({ saveMktForm: vi.fn(), copyMktForm: vi.fn(), undoMktForm: vi.fn(), deleteMktForm: vi.fn() }))
vi.mock('@/lib/marketing/minutes-actions', () => actions)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
/** The address, as Next's own history keeps it: what is pushed is read back by useSearchParams. */
const url = vi.hoisted(() => ({ q: '', heard: new Set<() => void>(), push: vi.fn(), set(to: string) { this.q = to.split('?')[1] ?? ''; for (const f of this.heard) f() } }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useRouter: () => ({ push: url.push }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(f => { url.heard.add(f); return () => { url.heard.delete(f) } }, () => url.q, () => url.q)),
  }
})

import { DropHost } from '../frame/Drop'
import FormPage from './FormPage'

const MATES = mktMates(boardFromRow(sampleBoard()))
const id = (name: string) => sampleStaff(name) as string
const forms = () => formsFromRow(sampleForms())
const page = (sent: Form[] = forms(), edit = true) => <DropHost><FormPage forms={sent} mates={MATES} today={SAMPLE_TODAY} edit={edit} /></DropHost>
const draw = (sent?: Form[], edit = true) => render(page(sent, edit))
const press = async (el: Element, more = {}) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1, ...more }) }) }
const key = async (el: Element, k: string, more = {}) => { await act(async () => { fireEvent.keyDown(el, { key: k, ...more }) }) }
const write = async (el: Element, value: string) => { await act(async () => { fireEvent.change(el, { target: { value } }) }) }
const wait = async (ms = 800) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const cards = () => screen.queryAllByRole('article').filter(a => a.dataset.card).map(a => a.getAttribute('aria-label'))
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const pick = (name: string | RegExp, role = 'menuitem') => press(screen.getByRole(role, { name }))
const open = async (name: string) => { await press(button(name)) }
const left = () => within(screen.getByRole('region', { name: 'Sections' }))
const right = () => within(screen.getByRole('region', { name: 'The template' }))
const names = () => left().getAllByRole('textbox', { name: 'Section' }).map(x => (x as HTMLInputElement).value || (x as HTMLInputElement).placeholder)
const sent = () => actions.saveMktForm.mock.calls
const dots = () => button('Rename, duplicate, delete')
const back = () => screen.getByRole('link', { name: 'Back to all templates' })
const said = () => screen.queryByRole('status')?.textContent
/** The fields of the last save, by their names. */
const fields = () => Object.fromEntries((sent().at(-1)?.[2].fields as { name: string }[]).map(f => [f.name, f])) as Record<string, Record<string, unknown>>
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/

beforeEach(() => {
  vi.useFakeTimers()
  url.q = ''
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { f(0); return 0 })
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'back').mockImplementation(() => url.set(''))
  for (const f of [...Object.values(actions), db.rpc, url.push]) f.mockReset()
  actions.saveMktForm.mockImplementation(async (key_: string, rev: number | null, patch: { name?: string }, publish: boolean) => ({ ok: true, id: key_, rev: (rev ?? 0) + 1, version: publish ? 2 : 1, name: patch.name ?? forms().find(f => f.id === key_)?.name ?? 'New template' }))
  actions.copyMktForm.mockImplementation(async (of: string, to: string) => { const f = forms().find(x => x.id === of) as Form; return { ok: true, form: { ...f, id: to, rev: 1, version: 0, edited: true, name: `${f.name} copy` } } })
  actions.deleteMktForm.mockResolvedValue({ ok: true })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('the cards', () => {
  it('one a template, by name; a search looks through its sections too', async () => {
    draw()
    expect(cards()).toEqual(['Fair briefing', 'Kickoff', 'Monthly review', 'Photo shoot', 'Weekly meeting'])
    expect(screen.getByRole('article', { name: 'Kickoff' })).toHaveTextContent('Kickoff8 sections')
    const find = screen.getAllByRole('searchbox')[0]
    await write(find, 'floor plan')
    expect(cards()).toEqual(['Fair briefing'])
    await write(find, 'nothing like it')
    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('a press opens one, at its own address; the way back leads to the cards, and nothing was sent', async () => {
    draw()
    button('Kickoff').focus()
    await open('Kickoff')
    expect([url.q, names()]).toEqual(['t=form-kickoff', ['Objective', 'Deliverables', 'Discussion', 'Decisions', 'Budget', 'Action items', 'Next meeting', 'Signatures']])
    await press(back())
    expect([url.q, cards().length]).toEqual(['', 5])
    expect(document.activeElement).toBe(button('Kickoff'))
    await wait(5000)
    expect(sent()).toHaveLength(0)
  })

  it('its dots, and a right click: new minutes of it, edit, duplicate, delete — in use it stays', async () => {
    const used = forms().map(f => ({ ...f, inUse: f.name === 'Kickoff' }))
    draw(used)
    await press(button('Kickoff, more'))
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, (m as HTMLButtonElement).disabled])).toEqual([['New Minutes', false], ['Edit', false], ['Duplicate', false], ['DeleteIn use', true]])
    await pick('New Minutes')
    expect(url.push.mock.calls).toEqual([[expect.stringMatching(/^\/marketing\/meeting-minutes\/[0-9a-f-]{36}\?template=form-kickoff$/)]])
    await act(async () => { fireEvent.contextMenu(screen.getByRole('article', { name: 'Photo shoot' }), { clientX: 5, clientY: 5 }) })
    await pick('Delete')
    await pick('Delete Photo shoot')
    expect(actions.deleteMktForm).toHaveBeenCalledExactlyOnceWith('form-shoot', 1)
    expect(cards()).not.toContain('Photo shoot')
  })

  it('viewing as somebody: read, nothing to change', async () => {
    draw(undefined, false)
    expect([screen.queryByRole('button', { name: /New Template/ }), screen.queryByRole('button', { name: 'Kickoff, more' })]).toEqual([null, null])
    await open('Kickoff')
    expect([screen.queryByRole('button', { name: 'Save' }), left().queryByRole('button', { name: 'Section' }), left().queryByRole('button', { name: 'Budget, more' })]).toEqual([null, null, null])
    expect((left().getAllByRole('textbox', { name: 'Section' })[0] as HTMLInputElement).readOnly).toBe(true)
  })
})

describe('a new one', () => {
  it('asks for its name first; left as it was, it is kept nowhere', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Template' })[0])
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Template name' }))
    expect(names()).toEqual(['Discussion', 'Decisions', 'Action items', 'Next meeting'])
    await press(back())
    await wait(3000)
    expect([cards().length, sent().length]).toEqual([5, 0])
  })

  it('named, it is a draft; Save without a name asks for one, and saves with it', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Template' })[0])
    await key(document.activeElement as Element, 'Enter')
    await press(left().getByRole('button', { name: 'Discussion: has to be filled in' }))
    await wait()
    const [made, rev, patch, publish] = sent()[0]
    expect([made, rev, patch.name, publish]).toEqual([expect.stringMatching(ID), null, undefined, false])
    await press(button('Save'))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Template name' }))
    await write(document.activeElement as Element, 'Supplier call')
    await key(document.activeElement as Element, 'Enter')
    await wait()
    expect(sent().at(-1)?.slice(0, 4)).toEqual([made, expect.any(Number), expect.objectContaining({ name: 'Supplier call' }), true])
    expect(button('Saved')).toBeDisabled()
  })

  it('a copy is the database’s, of everything the one it is made of holds', async () => {
    draw()
    await press(button('Kickoff, more'))
    await pick('Duplicate')
    await wait()
    expect(actions.copyMktForm).toHaveBeenCalledExactlyOnceWith('form-kickoff', url.q.replace('t=', ''))
    expect((screen.getByRole('textbox', { name: 'Template name' }) as HTMLInputElement).value).toBe('Kickoff copy')
    expect(names()).toHaveLength(8)
    // It is what stands here already: nothing is sent for it.
    await key(document.activeElement as Element, 'Enter')
    await wait(3000)
    expect(sent()).toHaveLength(0)
  })

  // Its sections had keys of their own here and others there: what was changed meanwhile replaced them all, the locked ones too.
  it('what is changed on a copy before the database made it is found there again', async () => {
    const make = actions.copyMktForm.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    let answer = () => {}
    actions.copyMktForm.mockImplementation((...a: unknown[]) => new Promise(done => { answer = () => done(make(...a)) }))
    draw()
    await press(button('Kickoff, more'))
    await pick('Duplicate')
    await write(left().getAllByRole('textbox', { name: 'Section' })[4], 'Costs')
    await wait(2000)
    expect(sent()).toHaveLength(0)
    await act(async () => { answer() })
    await wait()
    expect(sent().map(c => [c[0], c[1], Object.keys(c[2]), c[3]])).toEqual([[url.q.replace('t=', ''), 1, ['fields'], false]])
    const was = (sampleForms().templates as { id: string; fields: Record<string, unknown>[] }[]).find(t => t.id === 'form-kickoff')?.fields
    expect((sent()[0][2].fields as { id: string }[]).map(f => f.id)).toEqual(was?.map(f => f.id))
    expect([fields().Costs.id, names()[4]]).toEqual(['e', 'Costs'])
  })

  it('the only one stays, and says why', async () => {
    draw(forms().slice(1, 2))
    await press(button('Kickoff, more'))
    expect(screen.getAllByRole('menuitem').at(-1)?.textContent).toBe('DeleteThe only one')
    expect(screen.getAllByRole('menuitem').at(-1)).toBeDisabled()
  })
})

describe('kept as it is changed, saved when it is pressed', () => {
  const budget = () => left().getAllByRole('textbox', { name: 'Section' })[4]

  it('a moment later, only what changed, on the count it was read at; Save offers it in New Minutes', async () => {
    draw()
    await open('Kickoff')
    await write(budget(), 'Costs')
    expect(sent()).toHaveLength(0)
    await wait()
    expect(sent().map(c => [c[0], c[1], Object.keys(c[2]), c[3]])).toEqual([['form-kickoff', 1, ['fields'], false]])
    expect(fields().Costs).toMatchObject({ id: 'e', type: 'Long text', pic: false })
    await key(document.body, 's', { ctrlKey: true })
    await wait(0)
    expect(sent().at(-1)?.slice(0, 4)).toEqual(['form-kickoff', 2, {}, true])
    expect(button('Saved')).toBeDisabled()
  })

  it('somebody else changed it since: said, nothing more is sent, Reload reads theirs', async () => {
    actions.saveMktForm.mockResolvedValueOnce({ ok: false, reason: 'Josiah changed this template since you opened it — reload to see it.' })
    draw()
    await open('Kickoff')
    await write(budget(), 'Costs')
    await wait()
    expect(said()).toContain('since you opened it')
    await write(budget(), 'Costs, all of them')
    await wait(3000)
    expect(sent()).toHaveLength(1)
    const theirs = sampleForms()
    const row = (theirs.templates as Record<string, unknown>[]).find(t => t.id === 'form-kickoff') as { fields: { name: string }[]; rev: number }
    row.rev = 5
    ;(row.fields.find(f => f.name === 'Budget') as { name: string }).name = 'Money'
    db.rpc.mockResolvedValue({ data: theirs, error: null })
    await press(button('Reload'))
    expect(names()[4]).toBe('Money')
  })

  it('no answer: the same save is asked again before anything else, and what was typed since follows', async () => {
    const really = actions.saveMktForm.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    actions.saveMktForm.mockRejectedValue(new Error('Failed to fetch'))
    draw()
    await open('Kickoff')
    await write(budget(), 'Costs')
    await wait()
    expect(said()).toBe('It could not be saved. Please try again.')
    await write(budget(), 'Costs in RM')
    actions.saveMktForm.mockImplementation(really)
    await wait(6000)
    const keys = sent().map(c => c[4])
    expect(new Set(keys.slice(0, -1)).size).toBe(1)
    expect([keys.at(-1) === keys[0], sent().at(-1)?.[1], !!fields()['Costs in RM']]).toEqual([false, 2, true])
  })

  it('its changes taken back to what was last saved — and given back while that is said', async () => {
    actions.undoMktForm.mockImplementation(async (key_: string) => ({ ok: true, form: { ...(forms().find(f => f.id === key_) as Form), rev: 9 } }))
    draw()
    await open('Kickoff')
    await write(budget(), 'Costs')
    await press(dots())
    await pick('Undo changes')
    await wait(0)
    expect([actions.undoMktForm.mock.calls, names()[4], said()]).toEqual([[['form-kickoff', 2]], 'Budget', 'Changes taken backUndo'])
    await press(button('Undo'))
    expect(names()[4]).toBe('Costs')
  })
})

describe('its sections', () => {
  it('+ offers the ten, adds one and asks for its name; one set of signatures is enough', async () => {
    draw()
    await open('Kickoff')
    await press(left().getByRole('button', { name: 'Section' }))
    expect(screen.getAllByRole('option').map(o => [o.textContent, (o as HTMLButtonElement).disabled])).toEqual([
      ['Text', false], ['Discussion', false], ['Decisions', false], ['Action items', false], ['Table', false], ['Date', false], ['Location', false], ['Photo', false], ['File', false], ['Signatures', true],
    ])
    await pick('Photo', 'option')
    expect([names().at(-1), document.activeElement === left().getAllByRole('textbox', { name: 'Section' }).at(-1)]).toEqual(['Photo', true])
    await wait()
    expect(fields().Photo).toMatchObject({ type: 'File', ask: 'photo', req: false, pic: true })
  })

  it('whether it has to be filled in, and whether the PIC sees it — which nobody asks where no PIC approves', async () => {
    draw()
    await open('Kickoff')
    await press(left().getByRole('button', { name: 'Budget: has to be filled in' }))
    await press(left().getByRole('button', { name: 'Budget: hidden from the PIC' }))
    await wait()
    expect(fields().Budget).toMatchObject({ req: true, pic: true })
    expect(right().queryByRole('img', { name: 'Hidden from the PIC' })).toBeNull()
    await press(left().getByTitle('Who approves the minutes'))
    await pick('No approval', 'option')
    expect(left().queryByRole('button', { name: /hidden from the PIC/ })).toBeNull()
    await wait()
    expect(sent().at(-1)?.[2]).toMatchObject({ rules: { pic: false } })
  })

  it('moved, copied; taken out, and put back where it was', async () => {
    draw()
    await open('Kickoff')
    const more = async (of: string, what: string) => { await press(left().getByRole('button', { name: `${of}, more` })); await pick(what) }
    await more('Budget', 'Move up')
    expect(names().slice(3, 5)).toEqual(['Budget', 'Decisions'])
    await more('Budget', 'Duplicate')
    expect(names().slice(3, 6)).toEqual(['Budget', 'Budget', 'Decisions'])
    await more('Deliverables', 'Delete')
    expect([names().includes('Deliverables'), said()]).toEqual([false, 'RemovedUndo'])
    await press(button('Undo'))
    expect(names().slice(0, 3)).toEqual(['Objective', 'Deliverables', 'Discussion'])
    // Two alike are told apart as it is saved.
    await press(button('Save'))
    await wait(0)
    expect(names().slice(3, 5)).toEqual(['Budget', 'Budget 2'])
  })

  it('another kind takes what was written along, with a way back', async () => {
    draw()
    await open('Weekly meeting')
    expect(right().getAllByRole('textbox', { name: /^Topic/ }).map(x => (x as HTMLInputElement).value)).toEqual(['Late tasks', 'This week', 'Leave'])
    await press(left().getByRole('button', { name: 'Discussion: Discussion' }))
    await pick('Text', 'option')
    expect([right().queryByRole('textbox', { name: /^Topic/ }), said()]).toEqual([null, 'Kind changedUndo'])
    await press(button('Undo'))
    expect(right().getAllByRole('textbox', { name: /^Topic/ })).toHaveLength(3)
  })
})

describe('the page at the right', () => {
  it('what is written on it is there each time: words, topics, who is always there, what they are called', async () => {
    draw()
    await open('Kickoff')
    await write(right().getByRole('textbox', { name: 'Objective' }), 'What do we want to sell?')
    await write(right().getByRole('textbox', { name: 'What new minutes are called' }), 'Kickoff of')
    await press(right().getByTitle('Who is always there'))
    await pick(/Mei/, 'menuitemcheckbox')
    await pick(/Rachel/, 'menuitemcheckbox')
    await wait()
    expect(sent().at(-1)?.[2].people).toEqual([id('Mei'), id('Rachel')])
    const all = sent().at(-1)?.[2].fields as { type: string; name: string; pre?: string }[]
    expect([all.find(f => f.name === 'Objective')?.pre, all.find(f => f.type === 'Title')?.name]).toEqual(['What do we want to sell?', 'Kickoff of'])
  })

  // 27 Dec 2026 (PR 15): the phone's Back led from the template to the cards, past its sections.
  it('with the screen to itself it is a layer over the sections; beside them it is none', async () => {
    draw()
    await open('Kickoff')
    const alone = () => !!document.querySelector('[data-looking]')
    await press(left().getByRole('button', { name: 'The template' }))
    await key(document.body, 'Escape')
    expect(alone()).toBe(true)
    await press(right().getByRole('button', { name: 'Back to the sections' }))
    // As the stylesheet has it on a narrow screen.
    screen.getByRole('region', { name: 'Sections' }).style.display = 'none'
    await press(document.querySelector('[data-look]')!)
    expect(alone()).toBe(true)
    await key(document.body, 'Escape')
    expect([alone(), !!screen.queryByRole('region', { name: 'The template' })]).toEqual([false, true])
  })

  // The list offered the team alone: one who had left stood there as Somebody, and could not be taken off.
  it('whoever is always there and has left since is named, and can be taken off', async () => {
    const row = sampleForms()
    const [weekly] = row.templates as Record<string, unknown>[]
    Object.assign(weekly, { people: ['gone-1', id('Mei')], names: { 'gone-1': 'LIM SOO HAN', [id('Mei')]: 'MEI' } })
    draw(formsFromRow(row))
    await open('Weekly meeting')
    const crew = () => right().getByTitle('Who is always there')
    expect(crew().textContent).toBe('LLim Soo HanMMei')
    await press(crew())
    expect(screen.getAllByRole('menuitemcheckbox').filter(x => x.getAttribute('aria-checked') === 'true').map(x => x.textContent)).toEqual([expect.stringContaining('Mei'), expect.stringContaining('Lim Soo Han')])
    await pick(/Lim Soo Han/, 'menuitemcheckbox')
    expect([crew().textContent, screen.queryByRole('menuitemcheckbox', { name: /Lim Soo Han/ })]).toEqual(['MMei', null])
    await wait()
    expect(sent().at(-1)?.[2]).toEqual({ people: [id('Mei')] })
  })

  it('a table’s columns: named and typed there, one more up to five, one taken off with a way back', async () => {
    draw()
    await open('Fair briefing')
    const cols = () => right().getAllByRole('textbox', { name: /^Column \d$/ }).map(x => (x as HTMLInputElement).value)
    expect(cols()).toEqual(['Area', 'What goes there', 'Who'])
    await press(right().getByRole('button', { name: 'Column' }))
    await write(right().getByRole('textbox', { name: 'Column 4' }), 'Budget')
    await press(right().getByRole('button', { name: 'Budget: Text' }))
    await pick('Number', 'option')
    await press(right().getByRole('button', { name: 'Column' }))
    expect(right().queryByRole('button', { name: 'Column' })).toBeNull()
    await press(right().getByRole('button', { name: 'Remove Area' }))
    expect([cols(), said()]).toEqual([['What goes there', 'Who', 'Budget', ''], 'RemovedUndo'])
    await press(button('Undo'))
    expect(cols()).toEqual(['Area', 'What goes there', 'Who', 'Budget', ''])
    await press(button('Save'))
    await wait(0)
    expect(fields().Booth).toMatchObject({ cols: [{ name: 'Area', type: 'Text' }, { name: 'What goes there', type: 'Text' }, { name: 'Who', type: 'Person' }, { name: 'Budget', type: 'Number' }, { name: 'Text', type: 'Text' }], rows: [['Back wall', '', '', '', ''], ['Front left', '', '', '', ''], ['Counter', '', '', '', '']] })
  })

  it('a press on a section there lights it up at the left', async () => {
    draw()
    await open('Kickoff')
    const row = () => left().getAllByRole('listitem').find(l => l.dataset.part === 'e') as HTMLElement
    const was = row().className
    await press(right().getByRole('region', { name: 'Budget' }))
    expect(row().className).not.toBe(was)
    // …and one on a line of its list, the section it is in.
    await press(right().getByRole('textbox', { name: 'Topic 1' }))
    expect(row().className).toBe(was)
    expect((left().getAllByRole('listitem').find(l => l.dataset.part === 'c') as HTMLElement).className).not.toBe(was)
  })
})
