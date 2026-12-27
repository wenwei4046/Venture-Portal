import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TalkAnswer, TalkWrite } from '@/lib/marketing/talk-actions'

// 2026-12-27 — Marketing View v2, comments (note 07): on any part of a page by a right click; the mark stays where it was
// written; what is said stands there at once and is sent once; what is typed and not sent waits with its part; nothing is ever
// marked read but by the person's own move; viewing as somebody it is all only read.

const db = vi.hoisted(() => ({ rpc: vi.fn() }))
const write = vi.hoisted(() => vi.fn<(w: TalkWrite) => Promise<TalkAnswer>>())
const push = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc }) }))
vi.mock('@/lib/marketing/talk-actions', () => ({ writeMktTalk: write }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

import { fieldPart, filePart, talkFromRow } from '@/lib/marketing/talk'
import { back, said } from '@/test/mkt-pulse'
import { DropHost, useMenu, type DropList } from '../frame/Drop'
import { original } from '../frame/saved'
import { forgetDrafts } from './drafts'
import { Marks, openTalk, Pins, SeeTalk, TalkAll, TalkCount, useTalk } from './index'
import { forgetTalks } from './store'
import Talk from './Talk'

const id = (n: number) => `0b5f1c3e-0000-4000-8000-${String(n).padStart(12, '0')}`
const [T1, T2, T3] = [id(1), id(2), id(3)]
const ART = fieldPart(0, 0, 'Artwork')
const SHOT = filePart(ART, `stage/${id(77)}/poster.jpg`)
const say = (n: number, who: string, body: string, more: object = {}) => ({ id: id(100 + n), by: who.toLowerCase(), who, mine: who === 'Rachel', body, names: [], at: `2026-12-24T08:${10 + n}:00Z`, ...more })
const row = (threads: object[], more: object = {}) => ({
  doc: { kind: 'task', id: id(9), code: 'TSK-CAR-2612-014', name: 'CNY banner' }, user: 'u-rachel', me: 'rachel',
  people: [['ali', 'Ali', true], ['mei', 'Mei', false], ['rachel', 'Rachel', true], ['siti', 'Siti', true]].map(([i, first, login]) => ({ id: i, first, full: first, login })), threads, ...more,
})
const t1 = (more: object = {}) => ({ id: T1, part: SHOT, name: 'Artwork', x: 0.62, y: 0.5, quote: null, gone: null, doneAt: null, doneBy: null, fresh: true, says: [say(1, 'Siti', 'Sofa moved left. OK?')], ...more })
const t2 = (more: object = {}) => ({ id: T2, part: fieldPart(0, 1, 'Copy'), name: 'Copy', x: null, y: null, quote: 'Old sofa out', gone: null, doneAt: '2026-12-24T09:00:00Z', doneBy: 'Rachel', fresh: false, says: [say(2, 'Rachel', 'Add the last day.'), say(3, 'Ali', 'Added.')], ...more })

/** What the database would answer, changed by what is written. */
let page: ReturnType<typeof row>
const answers = (w: TalkWrite): TalkAnswer => {
  const all = page.threads as ReturnType<typeof t1>[]
  if (w.do === 'say') {
    const mine = say(50, 'Rachel', w.body, { id: w.say, names: w.names, at: new Date().toISOString() })
    const was = all.find(t => t.id === w.thread)
    page = row(was ? all.map(t => (t === was ? { ...t, doneAt: null, says: [...t.says, mine] } : t)) : [{ id: w.thread, ...w.at, name: w.at?.name ?? '', gone: null, doneAt: null, doneBy: null, fresh: false, says: [mine] }, ...all])
  } else if (w.do === 'done') page = row(all.map(t => (t.id === w.thread ? { ...t, doneAt: w.on ? '2026-12-24T10:00:00Z' : null } : t)))
  else if (w.do === 'read') {
    // As far as each of these goes: what was said after it is still new.
    page = row(all.map(t => (w.says.includes(t.says[t.says.length - 1].id) ? { ...t, fresh: false } : t)))
    return { ok: true, talk: null }
  }
  return { ok: true, talk: talkFromRow(page) }
}

const own = vi.fn()
const OWN: DropList = { label: 'Task', items: [{ name: 'Delete', icon: 'trash', do: own }] }
function Page() {
  const talk = useTalk()
  const hands = useMenu((el, at) => talk.menu(el, at, { el, list: OWN }), { words: true })
  return (
    <article {...hands} data-testid="page" data-part="top">
      <header><TalkAll /></header>
      <h2>CNY banner<Marks part="top" /></h2>
      <section data-part="s:0" data-name="Design" data-to="Siti">
        <h3>Design<Marks part="s:0" /></h3>
        <div data-part={ART} data-name="Artwork" data-testid="field"><span>Artwork</span><Marks part={ART} />
          <span data-shot="cover" data-part={SHOT} data-name="Artwork" data-testid="shot"><a href="/x" target="_blank" rel="noreferrer"><img src="/poster.jpg" alt="poster" /></a><Pins part={SHOT} /></span>
        </div>
        <p data-part={fieldPart(0, 1, 'Copy')} data-name="Copy" data-testid="copy">Old sofa out, new sofa in.<Marks part={fieldPart(0, 1, 'Copy')} /></p>
        <label>Name of it<textarea aria-label="Note" defaultValue="" /></label>
        <span {...original('/files/marketing/stage/k/plan.png', 'Plan A/B.png')} data-testid="file">Plan</span>
      </section>
    </article>
  )
}
const draw = async (first: object[] = [t1(), t2()]) => {
  page = row(first)
  render(<DropHost><Talk page="TSK-CAR-2612-014"><Page /></Talk></DropHost>)
  await act(async () => { await Promise.resolve() })
}
const right = (el: Element, at: object = {}) => {
  fireEvent.pointerDown(el, { button: 2, pointerType: 'mouse' })
  fireEvent.contextMenu(el, { button: 2, clientX: 10, clientY: 10, ...at })
}
const window_ = (name = 'Comment') => screen.getByRole('dialog', { name })
const type = (words: string, at = words.length) => {
  const box = screen.getByRole('textbox', { name: /Reply|Comment/ })
  fireEvent.change(box, { target: { value: words, selectionStart: at } })
  return box
}
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  forgetDrafts()
  forgetTalks()
  document.cookie = 'vp-viewing-as=; max-age=0'
  window.history.replaceState(null, '', '/marketing/projects/TSK-CAR-2612-014')
  db.rpc.mockImplementation(async (fn: string) => (fn === 'mkt_talk' ? { data: page, error: null } : { data: { rows: [{ doc: id(9), n: 1, fresh: true, one: T1 }] }, error: null }))
  write.mockImplementation(async w => answers(w))
})
afterEach(cleanup)

describe('what stands on a page', () => {
  it('the mark of an open conversation on its part — who spoke last, blue while unread —, its number in the head; a closed one is off the page', async () => {
    await draw()
    const mark = screen.getByRole('button', { name: 'Siti: Sofa moved left. OK?' })
    expect(screen.getByTestId('shot')).toContainElement(mark)
    expect(mark.className).toMatch(/new/)
    expect(screen.queryByRole('button', { name: /Added/ })).toBeNull()
    expect(screen.getByRole('button', { name: '1 comment' })).toHaveTextContent('1')
  })
  it('one whose photo is gone stands on its field, one whose field is gone on its stage, else on the page', async () => {
    await draw([t1({ part: filePart(ART, `stage/${id(78)}/old.jpg`) }), t1({ id: T2, part: fieldPart(0, 9, 'Gone'), says: [say(4, 'Ali', 'On the stage')] }), t1({ id: T3, part: 'offer:o1', says: [say(5, 'Mei', 'Nowhere')] })])
    expect(screen.getByTestId('field')).toContainElement(screen.getByRole('button', { name: /Sofa moved/ }))
    expect(screen.getByRole('heading', { name: /Design/ })).toContainElement(screen.getByRole('button', { name: /On the stage/ }))
    expect(screen.getByRole('heading', { name: /CNY banner/ })).toContainElement(screen.getByRole('button', { name: /Nowhere/ }))
  })
})

describe('many on one part', () => {
  it('the latest five stand there, the rest are a number that opens the list of all', async () => {
    await draw(Array.from({ length: 9 }, (_, i) => t1({ id: id(20 + i), part: ART, x: null, y: null, says: [say(i, 'Siti', `Comment ${i}`)] })))
    const field = within(screen.getByTestId('field'))
    expect(field.getAllByRole('button', { name: /^Siti: / }).map(b => b.getAttribute('aria-label'))).toEqual([4, 5, 6, 7, 8].map(i => `Siti: Comment ${i}`))
    fireEvent.click(field.getByRole('button', { name: '4 more' }))
    expect(within(window_('Comments')).getAllByText(/^Comment \d$/)).toHaveLength(9)
  })
})

describe('a conversation', () => {
  it('opens beside its mark: what was said, whom it names told apart; pressing it is reading it, once', async () => {
    await draw([t1({ says: [say(1, 'Siti', '@Rachel bigger price?', { names: ['rachel'] })] })])
    fireEvent.click(screen.getByRole('button', { name: /bigger price/ }))
    const box = window_()
    expect(within(box).getByText('@Rachel').className).toMatch(/at/)
    expect(within(box).getByText('Artwork')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Reply' }))
    await flush()
    expect(write).toHaveBeenCalledExactlyOnceWith({ do: 'read', says: [id(101)] })
    expect(screen.getByRole('button', { name: /^Siti: @Rachel/ }).className).not.toMatch(/new/)
    // Its part is lit while it stands open; Esc closes it and gives the focus back.
    expect(screen.getByTestId('shot')).toHaveAttribute('data-lit')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('shot')).not.toHaveAttribute('data-lit')
  })
  it('a reply stands there at once, is sent once however often one presses, and the mark takes its writer’s face', async () => {
    await draw()
    let answer: (a: TalkAnswer) => void = () => undefined
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    await flush()
    write.mockImplementationOnce(w => new Promise(r => { answer = () => r(answers(w)) }))
    const box = type('@Siti yes.')
    fireEvent.keyDown(box, { key: 'Enter' })
    fireEvent.keyDown(box, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(box).toHaveValue('')
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(2)
    expect(write.mock.calls.filter(([w]) => w.do === 'say')).toEqual([[expect.objectContaining({ do: 'say', thread: T1, body: '@Siti yes.', names: ['siti'] })]])
    await act(async () => { answer({ ok: true, talk: null }); await Promise.resolve() })
    await flush()
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Rachel: @Siti yes.' })).toHaveTextContent('2')
  })
  it('Shift and Enter begin a line; the Enter that ends a word being put together sends nothing', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    const box = type('价钱')
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })
    expect(write.mock.calls.filter(([w]) => w.do === 'say')).toEqual([])
    expect(box).toHaveValue('价钱')
  })
  it('refused, its words stand where they were typed, and why is said', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    await flush()
    write.mockResolvedValueOnce({ ok: false, reason: 'That page is not there any more.' })
    fireEvent.keyDown(type('Bigger'), { key: 'Enter' })
    await flush()
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue('Bigger')
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('That page is not there any more.')
  })
  it('resolved it goes from the page, and Undo brings it back', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /Sofa moved/ })).toBeNull()
    await flush()
    expect(write).toHaveBeenCalledWith({ do: 'done', thread: T1, on: true })
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await flush()
    expect(write).toHaveBeenLastCalledWith({ do: 'done', thread: T1, on: false })
    expect(screen.getByRole('button', { name: /Sofa moved/ })).toBeInTheDocument()
  })
  it('one’s own words are taken back alone; nobody else’s', async () => {
    await draw([t1({ says: [say(1, 'Rachel', 'Oops'), say(2, 'Siti', 'What?'), say(3, 'Rachel', 'Never mind')] })])
    fireEvent.click(screen.getByRole('button', { name: /Never mind/ }))
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    const cuts = screen.getAllByRole('button', { name: 'Delete this comment' })
    expect(cuts).toHaveLength(2)
    fireEvent.click(cuts[0])
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(2)
    await flush()
    expect(write).toHaveBeenLastCalledWith({ do: 'cut', say: id(101), on: true })
  })
  // 2026-12-27 — the user's 4: a manager may delete anybody's.
  it('a manager deletes anybody’s, and Undo puts it back; whose it was says so nowhere else', async () => {
    await draw()
    page = row([t1({ says: [say(1, 'Siti', 'Wrong page'), say(2, 'Ali', 'Oops')] })], { manage: true })
    await back()
    fireEvent.click(screen.getByRole('button', { name: /Oops/ }))
    const cuts = within(window_()).getAllByRole('button', { name: 'Delete this comment' })
    expect(cuts).toHaveLength(2)
    page = row([t1({ says: [say(2, 'Ali', 'Oops')] })], { manage: true })
    fireEvent.click(cuts[0])
    expect(within(window_()).queryByText('Wrong page')).toBeNull()
    await flush()
    expect(write).toHaveBeenLastCalledWith({ do: 'cut', say: id(101), on: true })
    // The last words left: the bin stands in the head, and the conversation goes with them.
    fireEvent.click(within(window_()).getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await flush()
    expect(write).toHaveBeenLastCalledWith({ do: 'cut', say: id(102), on: false })
  })
  // 2026-12-27, the review: a reply that came in while one looked was marked read before anybody saw it.
  it('is read as far as it was shown: what is said while it stands open, when it is left', async () => {
    await draw()
    const more = (n: number, words: string) => { page = row([t1({ says: [...(page.threads[0] as ReturnType<typeof t1>).says, say(n, 'Siti', words)] })]) }
    const reads = () => write.mock.calls.flatMap(([w]) => (w.do === 'read' ? [w.says] : []))
    // Said since the page was read: opened, it is read again, and that one stands in it as new.
    more(4, 'And the price?')
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    expect(reads()).toEqual([[id(101)]])
    await flush()
    expect(within(window_()).getByText('And the price?')).toBeInTheDocument()
    expect(reads()).toEqual([[id(101)]])
    more(5, 'RM 500?')
    await said('notice')
    expect(within(window_()).getByText('RM 500?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siti: RM 500?' }).className).toMatch(/new/)
    fireEvent.keyDown(window, { key: 'Escape' })
    await flush()
    expect(reads()).toEqual([[id(101)], [id(105)]])
    expect(screen.getByRole('button', { name: 'Siti: RM 500?' }).className).not.toMatch(/new/)
  })
  it('all of it taken back by somebody else while one answers: the window stays, with what is typed; sent, it stands again', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    type('Yes, and the')
    page = row([])
    await back()
    expect(within(window_()).getByText('This comment was deleted')).toBeInTheDocument()
    expect(within(window_()).getByText('Artwork')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue('Yes, and the')
    page = row([t1({ says: [], fresh: false })])
    fireEvent.keyDown(type('Yes, and the price'), { key: 'Enter' })
    // On its way too it is on its photo, which is lit; not on the page as a whole.
    const lit = () => [...document.querySelectorAll('[data-lit]')].map(x => x.getAttribute('data-testid'))
    expect([lit(), screen.getByTestId('shot').contains(screen.getByRole('button', { name: 'Rachel: Yes, and the price' }))]).toEqual([['shot'], true])
    await flush()
    expect(lit()).toEqual(['shot'])
    expect(write).toHaveBeenLastCalledWith(expect.objectContaining({ do: 'say', thread: T1, body: 'Yes, and the price' }))
    expect(screen.queryByText('This comment was deleted')).toBeNull()
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(1)
  })
  it('deleted by a manager while it stands open: it says by whom', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    page = row([], { cut: { [T1]: 'JOSIAH' } })
    await back()
    expect(within(window_()).getByRole('status')).toHaveTextContent('Deleted by Josiah')
    expect(screen.queryByText('This comment was deleted')).toBeNull()
  })
  it('over 600 characters nothing is cut and nothing is sent: how many there are is said', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    await flush()
    write.mockClear()
    const long = `${'👍'.repeat(600)}!`
    expect(screen.getByRole('textbox', { name: 'Reply' })).not.toHaveAttribute('maxlength')
    fireEvent.keyDown(type(long), { key: 'Enter' })
    expect([screen.getByRole('status').textContent, write.mock.calls]).toEqual(['601 characters. At most 600.', []])
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue(long)
    fireEvent.keyDown(type(long.slice(0, -1)), { key: 'Enter' })
    expect(write).toHaveBeenCalledTimes(1)
  })
  it('the only words of a conversation: it goes with them', async () => {
    await draw([t1({ says: [say(1, 'Rachel', 'Oops')] })])
    fireEvent.click(screen.getByRole('button', { name: /Oops/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /Oops/ })).toBeNull()
  })
})

// 2026-12-27, the review: Send pressed again after a lost answer sent it twice.
describe('its answer lost on the way', () => {
  const says = () => write.mock.calls.flatMap(([w]) => (w.do === 'say' ? [w] : []))
  const reply = () => screen.getByRole('textbox', { name: 'Reply' }) as HTMLTextAreaElement
  const begin = async (words: string) => {
    await draw([])
    right(screen.getByTestId('copy'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    fireEvent.keyDown(type(words), { key: 'Enter' })
    await flush()
  }
  it('it had come: the page says so, and nobody hears of it', async () => {
    write.mockImplementationOnce(async w => { answers(w); throw new Error('Failed to fetch') })
    await begin('First month only?')
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(1)
    expect([reply().value, screen.queryByRole('status')]).toEqual(['', null])
  })
  it('it had not: the words are back, and go under the ids they had, however they were changed since', async () => {
    write.mockRejectedValueOnce(new Error('Failed to fetch'))
    await begin('First month only?')
    expect(screen.getByRole('status')).toHaveTextContent('It could not be sent. Please try again.')
    const box = screen.getByRole('textbox', { name: 'Comment to Siti' })
    expect(box).toHaveValue('First month only?')
    fireEvent.keyDown(type('First month only, or all three?'), { key: 'Enter' })
    await flush()
    const [one, two] = says()
    expect([two.thread, two.say, two.body]).toEqual([one.thread, one.say, 'First month only, or all three?'])
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(1)
    // What is said next is another one.
    fireEvent.keyDown(type('Please'), { key: 'Enter' })
    await flush()
    expect([says()[2].thread, says()[2].say === one.say]).toEqual([one.thread, false])
  })
  it('it had come and could not be read back, and the words were changed since: those that came stand, the others wait under them', async () => {
    db.rpc.mockImplementation(async (fn: string) => (fn === 'mkt_talk' ? { data: null, error: { message: 'x' } } : { data: null, error: null }))
    write.mockImplementationOnce(async w => { answers(w); throw new Error('Failed to fetch') })
    page = row([])
    render(<DropHost><Talk page="TSK-CAR-2612-014" first={talkFromRow(page)}><Page /></Talk></DropHost>)
    await flush()
    right(screen.getByTestId('copy'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    fireEvent.keyDown(type('First month only?'), { key: 'Enter' })
    await flush()
    expect(screen.getByRole('textbox', { name: 'Comment to Siti' })).toHaveValue('First month only?')
    // The database has it already, under that id: nothing is written over it.
    write.mockImplementationOnce(async () => ({ ok: true, talk: talkFromRow(page), first: true }))
    fireEvent.keyDown(type('First month only, or all three?'), { key: 'Enter' })
    await flush()
    expect(screen.getByRole('status')).toHaveTextContent('It was sent before you changed it')
    expect(within(window_()).getAllByRole('listitem').map(x => x.textContent)).toEqual([expect.stringContaining('First month only?')])
    expect(reply()).toHaveValue('First month only, or all three?')
    fireEvent.keyDown(reply(), { key: 'Enter' })
    await flush()
    expect(says()[2].say).not.toBe(says()[0].say)
    expect(within(window_()).getAllByRole('listitem')).toHaveLength(2)
  })
})

describe('a right click', () => {
  it('Comment comes first, then what else can be done there; it stands on the part, for whoever has it', async () => {
    await draw([])
    right(screen.getByText('Old sofa out, new sofa in.'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'Delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    expect(within(window_()).getByText('Copy')).toBeInTheDocument()
    fireEvent.keyDown(type('First month only?'), { key: 'Enter' })
    await flush()
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ do: 'say', page: 'TSK-CAR-2612-014', body: 'First month only?', at: { part: 'f:0:1:Copy', name: 'Copy', x: null, y: null, quote: null } }))
    expect(screen.getByTestId('copy')).toContainElement(screen.getByRole('button', { name: 'Rachel: First month only?' }))
  })
  it('on a photo: on the very spot of it, as it was shot; a press on it there moves the spot', async () => {
    await draw([])
    const img = screen.getByAltText('poster')
    // A poster 1080 × 1350 in a tile 72 × 48.
    Object.defineProperties(img, { naturalWidth: { value: 1080 }, naturalHeight: { value: 1350 } })
    img.getBoundingClientRect = () => ({ left: 100, top: 200, width: 72, height: 48, right: 172, bottom: 248, x: 100, y: 200, toJSON: () => ({}) })
    right(img, { clientX: 136, clientY: 200 })
    // Its own list, not the browser's for a picture; its link can be copied.
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'Delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    fireEvent.keyDown(type('Here'), { key: 'Enter' })
    await flush()
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ at: { part: SHOT, name: 'Artwork', x: 0.5, y: 0.2333, quote: null } }))
  })
  it('words that were selected are kept as a quote, or copied; nothing else is offered', async () => {
    await draw([])
    const p = screen.getByTestId('copy')
    const sel = { toString: () => 'new  sofa\nin', anchorNode: p.firstChild, focusNode: p.firstChild, removeAllRanges: vi.fn() } as unknown as Selection
    const get = vi.spyOn(window, 'getSelection').mockReturnValue(sel)
    vi.stubGlobal('getSelection', () => sel)
    right(p)
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment', 'Copy'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    get.mockRestore()
    vi.unstubAllGlobals()
    expect(within(window_()).getByText('new sofa in')).toBeInTheDocument()
  })
  // 2026-12-27, the review: in a field not clicked into yet, Paste was gone.
  it('a field one may write in keeps the browser’s own list, for its paste — clicked into or not, or a finger held on it; *Comment* is on its name, and in one that is only read', async () => {
    await draw([])
    const box = screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement
    const asked = (el: Element) => {
      fireEvent.pointerDown(el, { button: 2, pointerType: 'mouse' })
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
      act(() => { el.dispatchEvent(e) })
      const ours = !!screen.queryByRole('menuitem', { name: 'Comment' })
      fireEvent.keyDown(window, { key: 'Escape' })
      return [e.defaultPrevented, ours]
    }
    expect(asked(box)).toEqual([false, false])
    act(() => box.focus())
    expect(asked(box)).toEqual([false, false])
    expect(asked(screen.getByText('Name of it'))).toEqual([true, true])
    box.readOnly = true
    expect(asked(box)).toEqual([true, true])
    box.readOnly = false
    vi.useFakeTimers()
    try {
      for (const [el, ours] of [[box, false], [screen.getByText('Name of it'), true]] as const) {
        fireEvent.pointerDown(el, { pointerType: 'touch' })
        act(() => { vi.advanceTimersByTime(700) })
        fireEvent.pointerUp(el, { pointerType: 'touch' })
        expect(!!screen.queryByRole('menuitem', { name: 'Comment' })).toBe(ours)
      }
    } finally {
      vi.useRealTimers()
    }
  })
  // 2026-12-27, the review: the browser's list saved a photo; this page's took its place and did not.
  it('on what shows a file: its original, opened beside the page or saved under its own name', async () => {
    await draw([])
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const saved: string[][] = []
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push([this.getAttribute('href') ?? '', this.download]) })
    const lines = () => screen.getAllByRole('menuitem').map(x => x.textContent)
    right(screen.getByTestId('file'))
    expect(lines()).toEqual(['Comment', 'Open original', 'Download', 'Delete'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open original' }), { detail: 1 })
    expect(open).toHaveBeenCalledExactlyOnceWith('/files/marketing/stage/k/plan.png', '_blank', 'noopener')
    right(screen.getByTestId('file'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download' }), { detail: 1 })
    expect(saved).toEqual([['/files/marketing/stage/k/plan.png?download=Plan%20A%2FB.png', 'Plan A/B.png']])
    open.mockRestore()
    click.mockRestore()
  })
})

describe('a photo opened large', () => {
  // 2026-12-27, the review: one still on its way up has no name on its page yet, so a comment made there lost its photo.
  it('takes a comment on its spot; one that is not on its page yet has the browser’s own list', async () => {
    page = row([])
    const shown = (part?: string) => (
      <DropHost><Talk page="TSK-CAR-2612-014"><SeeTalk list={[{ key: 'k', name: 'poster.jpg', src: '/poster.jpg', part, of: 'Artwork' }]} at={0} onAt={() => undefined} onClose={() => undefined} /></Talk></DropHost>
    )
    const { rerender } = render(shown())
    await flush()
    right(screen.getByAltText('poster.jpg'))
    expect(screen.queryByRole('menu')).toBeNull()
    rerender(shown(SHOT))
    right(screen.getByAltText('poster.jpg'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Comment'])
  })
})

// 28 Dec 2026 — the same # as in the team's chat (home/TeamChat.test.tsx has the list itself).
describe('# and what it means', () => {
  const POSTER = { k: 'file', id: id(301), name: 'poster.jpg', co: 'Carres' }
  const TOKEN = `#[file:${id(301)}]`
  const taken = async (words: string) => {
    db.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'mkt_talk' ? page : fn === 'mkt_find' ? [POSTER] : { rows: [] }, error: null }))
    const box = type(words)
    await waitFor(() => expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['poster.jpgCarres']))
    fireEvent.keyDown(box, { key: 'Enter' })
    return box as HTMLTextAreaElement
  }
  it('a file goes with a comment: its name while it is typed, which one it is as it is sent; read again, it leads there', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: 'Siti: Sofa moved left. OK?' }))
    const box = await taken('Like #pos')
    expect(box.value).toBe('Like #poster.jpg ')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(write.mock.calls.map(c => c[0]).filter(w => w.do === 'say')).toEqual([expect.objectContaining({ body: `Like ${TOKEN}` })])
    // Before its answer and after it, by its name.
    expect(within(window_()).getByRole('link', { name: /poster\.jpg/ })).toHaveAttribute('href', `/marketing/library?file=${id(301)}`)
    page = { ...page, things: [POSTER] } as typeof page
    await flush()
    await back()
    expect(within(window_()).getByRole('link', { name: /poster\.jpg/ })).toBeInTheDocument()
  })
  it('not sent, it stands there as it was typed; in the mark and the list it is a word', async () => {
    await draw([t1({ says: [say(1, 'Siti', `See ${TOKEN}`)] })])
    expect(screen.getByRole('button', { name: 'Siti: See #deleted file' })).toBeInTheDocument()
    page = { ...page, things: [POSTER] } as typeof page
    await back()
    const mark = await screen.findByRole('button', { name: 'Siti: See #poster.jpg' })
    fireEvent.click(mark)
    write.mockImplementation(async w => (w.do === 'say' ? { ok: false, reason: 'No.' } : answers(w)))
    const box = await taken('#pos')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    fireEvent.keyDown(box, { key: 'Enter' })
    await flush()
    expect((screen.getByRole('textbox', { name: /Reply/ }) as HTMLTextAreaElement).value).toBe('#poster.jpg')
  })
})

describe('@ and a name', () => {
  it('offers people, walks them with the arrows, writes the name; Esc closes that list first', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    const box = type('ask @')
    expect(screen.getAllByRole('option').map(x => x.textContent)).toEqual(['AAli', 'MMeiNo login', 'SSiti'])
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box).toHaveValue('ask @Siti ')
    expect(screen.queryByRole('listbox')).toBeNull()
    type('ask @a')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(window_()).toBeInTheDocument()
  })

  // 2026-12-27 — walked on a busy PC: what was typed straight after a name was picked came in front of itself ("aseple").
  it('one goes on right behind the name before the next key is heard, also in the middle of a line', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    const box = type('ask @si about it', 7) as HTMLTextAreaElement
    fireEvent.keyDown(box, { key: 'Enter' })
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(['ask @Siti about it', 10, 10])
    expect(box).toHaveFocus()
  })
})

describe('the list of all of them', () => {
  it('the open ones, then the resolved behind a press; a comment there is on the whole page', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: '1 comment' }))
    const box = window_('Comments')
    expect(within(box).getAllByRole('button', { name: /Artwork|Copy/ })).toHaveLength(1)
    fireEvent.click(within(box).getByRole('button', { name: '1 resolved' }))
    fireEvent.click(within(box).getByRole('button', { name: /Copy/ }))
    expect(within(window_()).getByText('Old sofa out')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open again' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '1 comment' }))
    const all = screen.getByRole('textbox', { name: 'Comment on the whole page' })
    fireEvent.change(all, { target: { value: 'Looks good' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await flush()
    expect(write).toHaveBeenLastCalledWith(expect.objectContaining({ do: 'say', at: { part: 'top', name: '', x: null, y: null, quote: null } }))
    expect(screen.getByRole('heading', { name: /CNY banner/ })).toContainElement(screen.getByRole('button', { name: 'Rachel: Looks good' }))
  })
  it('nothing yet: how one begins; pressed again it closes', async () => {
    await draw([])
    fireEvent.click(screen.getByRole('button', { name: 'Comments' }))
    expect(screen.getByText('Right click any part to comment on it')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Comments' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('what is typed and not sent', () => {
  it('waits with its part — another conversation, the list, a page loaded again', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    type('Half a')
    fireEvent.pointerDown(screen.getByRole('button', { name: '1 comment' }))
    fireEvent.click(screen.getByRole('button', { name: '1 comment' }))
    expect(screen.getByRole('textbox', { name: 'Comment on the whole page' })).toHaveValue('')
    // A press beside it closes it.
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
    forgetDrafts()
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveValue('Half a')
  })
})

describe('led there', () => {
  it('by its address: open on it, the address forgets it; read only once somebody does something in it', async () => {
    window.history.replaceState(null, '', `/marketing/projects/TSK-CAR-2612-014?x=1#talk-${T1}`)
    await draw()
    await waitFor(() => expect(window_()).toBeInTheDocument())
    expect(window.location.hash).toBe('')
    expect(window.location.search).toBe('?x=1')
    await flush()
    expect(write).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Reply' }), { key: 'o' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Reply' }), { key: 'k' })
    await flush()
    expect(write).toHaveBeenCalledExactlyOnceWith({ do: 'read', says: [id(101)] })
  })
  it('by its address while the page is open: read again first, for it may have been said since', async () => {
    await draw([t1()])
    page = row([t1({ id: T3, part: ART, x: null, y: null, says: [say(9, 'Ali', 'Said just now')] }), t1()])
    window.history.replaceState(null, '', `/marketing/projects/TSK-CAR-2612-014#talk-${T3}`)
    act(() => { window.dispatchEvent(new Event('hashchange')) })
    await flush()
    expect(within(window_()).getByText('Said just now')).toBeInTheDocument()
    expect([window.location.hash, screen.queryByRole('status')]).toEqual(['', null])
  })
  it('by the bell, on the page already; another page’s is not taken', async () => {
    await draw()
    act(() => { expect(openTalk('TSK-CAR-2612-099', T1)).toBe(false) })
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => { expect(openTalk('TSK-CAR-2612-014', T1)).toBe(true) })
    expect(window_()).toBeInTheDocument()
  })
  it('to one that is gone: says so', async () => {
    window.history.replaceState(null, '', `/marketing/projects/TSK-CAR-2612-014#talk-${T3}`)
    await draw()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('That comment is not there any more'))
  })
  it('to one a manager deleted: says by whom', async () => {
    window.history.replaceState(null, '', `/marketing/projects/TSK-CAR-2612-014#talk-${T3}`)
    page = row([t1()], { cut: { [T3]: 'Josiah' } })
    render(<DropHost><Talk page="TSK-CAR-2612-014"><Page /></Talk></DropHost>)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Deleted by Josiah'))
  })
})

describe('viewing as somebody', () => {
  it('is only reading: no Comment, no field, nothing marked', async () => {
    document.cookie = 'vp-viewing-as=1'
    await draw()
    right(screen.getByTestId('copy'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Delete'])
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Sofa moved/ }))
    expect(within(window_()).queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
    await flush()
    expect(write).not.toHaveBeenCalled()
  })
})

describe('in a list', () => {
  function Rows() {
    const talk = useTalk()
    const hands = useMenu((el, at) => ({ el, list: { label: 'CNY banner', items: [...talk.row(el, at, { code: 'TSK-CAR-2612-014', name: 'CNY banner' }), { name: 'Delete', gap: true }] } }))
    return <ul {...hands}><li data-testid="row">CNY banner <TalkCount id={id(9)} code="TSK-CAR-2612-014" /></li><li>Other <TalkCount id={id(8)} code="TSK-CAR-2612-015" /></li></ul>
  }
  it('a small bubble says how many are open and leads there, to the one when it is one', async () => {
    page = row([t1()])
    render(<DropHost><Talk><Rows /></Talk></DropHost>)
    await flush()
    const bubble = screen.getByRole('img', { name: '1 comment' })
    expect(bubble.className).toMatch(/nNew/)
    fireEvent.click(bubble)
    expect(push).toHaveBeenCalledExactlyOnceWith(`/marketing/projects/TSK-CAR-2612-014#talk-${T1}`)
  })
  it('a comment on a row is about the whole of it, under its name; its bubble counts it', async () => {
    page = row([])
    db.rpc.mockImplementation(async (fn: string) => (fn === 'mkt_talk' ? { data: page, error: null } : { data: { rows: [] }, error: null }))
    render(<DropHost><Talk><Rows /></Talk></DropHost>)
    await flush()
    right(screen.getByTestId('row'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    await flush()
    expect(within(window_()).getByText('CNY banner')).toBeInTheDocument()
    type('@')
    expect(screen.getAllByRole('option')).toHaveLength(3)
    db.rpc.mockImplementation(async (fn: string) => (fn === 'mkt_talk' ? { data: page, error: null } : { data: { rows: [{ doc: id(9), n: 1, fresh: false, one: T3 }] }, error: null }))
    fireEvent.keyDown(type('Urgent'), { key: 'Enter' })
    await flush()
    expect(write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ do: 'say', page: 'TSK-CAR-2612-014', at: { part: 'top', name: '', x: null, y: null, quote: null } }))
    expect(within(window_()).getByText('Urgent')).toBeInTheDocument()
    expect(within(window_()).getByText('CNY banner')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '1 comment' })).toBeInTheDocument()
  })

  // 2026-12-27, the review: whose it is comes with the page, a moment after the window; what waited for them did not come back.
  it('what was typed on a row and not sent stands there again, also in a page loaded again', async () => {
    page = row([])
    const about = async () => {
      render(<DropHost><Talk><Rows /></Talk></DropHost>)
      await flush()
      right(screen.getByTestId('row'))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
    }
    await about()
    type('Half a')
    await flush()
    cleanup()
    forgetDrafts()
    await about()
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('')
    await flush()
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('Half a')
    // What was begun in that moment is not written over.
    cleanup()
    forgetDrafts()
    await about()
    type('Another')
    await flush()
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('Another')
  })

  // 2026-12-27: the answer to the last one took the place of the row one was writing about, and closed its window as it was sent.
  it('the next row before the answer to the last one is in: each stays its own', async () => {
    const of = (code: string, threads: object[]) => row(threads, { doc: { kind: 'task', id: id(code === 'A' ? 9 : 8), code, name: code } })
    db.rpc.mockImplementation(async (fn: string, a?: { p_key: string }) => ({ data: fn === 'mkt_talk' ? of(a?.p_key ?? '', []) : { rows: [] }, error: null }))
    const answered: ((r: TalkAnswer) => void)[] = []
    write.mockImplementation(() => new Promise(r => { answered.push(r) }))
    const Two = () => {
      const talk = useTalk()
      const hands = useMenu((el, at) => { const li = el.closest('li') as HTMLElement; return { el: li, list: { label: li.id, items: talk.row(li, at, { code: li.id, name: `Task ${li.id}` }) } } })
      return <ul {...hands}><li id="A">one</li><li id="B">two</li></ul>
    }
    render(<DropHost><Talk><Two /></Talk></DropHost>)
    const about = async (word: string) => {
      right(screen.getByText(word))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Comment' }), { detail: 1 })
      await flush()
    }
    const answer = (n: number) => act(async () => {
      const w = write.mock.calls[n][0]
      if (w.do === 'say') answered[n]({ ok: true, talk: talkFromRow(of(w.page, [{ id: w.thread, part: 'top', name: '', says: [say(50, 'Rachel', w.body, { id: w.say })] }])) })
    })
    await about('one')
    fireEvent.keyDown(type('About one'), { key: 'Enter' })
    await about('two')
    type('About two')
    await answer(0)
    expect(within(window_()).getByText('Task B')).toBeInTheDocument()
    fireEvent.keyDown(type('About two'), { key: 'Enter' })
    await flush()
    expect(within(window_()).getByText('About two')).toBeInTheDocument()
    await answer(1)
    expect(within(window_()).getByText('About two')).toBeInTheDocument()
    expect(write.mock.calls.map(([w]) => (w.do === 'say' ? [w.page, w.body] : w.do))).toEqual([['A', 'About one'], ['B', 'About two']])
  })
})
