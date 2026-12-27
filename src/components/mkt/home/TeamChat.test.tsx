import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { chatListFromRow, chatMessageFromRow, chatThreadFromRow, type ChatList, type ChatMessage } from '@/lib/marketing/chat'
import { homesOf } from '@/lib/marketing/home/room'
import { thingsFromRows } from '@/lib/marketing/things'
import { said as news } from '@/test/mkt-pulse'
import { sampleStaff } from '@/test/mkt-sample'
import { sampleChats, sampleHomes, sampleTalk } from '@/test/mkt-sample-home'

// 2026-12-27 — the team chat on the wall of the buddies' Home (Marketing View v2, note 03; ⑦-3): the team's thread, stickers,
// photos and notes, what one sends, one's direct messages and the review, by its title. Kept for good, marked read only by the
// person's own move, as before (24 Oct 2026).

const actions = vi.hoisted(() => ({ sendMktChat: vi.fn(), readMktChat: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const now = vi.hoisted(() => ({ readChatThread: vi.fn(), readChatListNow: vi.fn() }))
vi.mock('@/lib/marketing/chat-read', () => now)
const find = vi.hoisted(() => vi.fn())
vi.mock('@/lib/marketing/things-read', () => ({ findThings: find }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/components/hrv/toast', () => ({ flash }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))

import { DropHost } from '../frame/Drop'
import { onWord } from '../shell/pulse'
import TeamChat from './TeamChat'
import { forgetUnsent } from './unsent'
import { useTalk } from './useTalk'

const id = (name: string) => sampleStaff(name) as string
const people = homesOf(sampleHomes()).people
const PHOTO = 'space/00000000-0000-4000-8000-0000000000aa/photo.webp'
const heard = { onHide: vi.fn(), onSay: vi.fn(), onStick: vi.fn(), onPhoto: vi.fn() }
const said = (n: number, from: string, body: string, data: unknown = null): ChatMessage => chatMessageFromRow({ id: n, from: id(from), first: from, body, project: null, data, at: `2026-12-27T01:${String(n % 60).padStart(2, '0')}:00Z` })!

function Chat({ list = chatListFromRow(sampleChats()), more = [], canSpeak = true, openWith = null, seen }: { list?: ChatList; more?: ChatMessage[]; canSpeak?: boolean; openWith?: string | null; seen?: boolean }) {
  const talk = useTalk({ list, talk: { ...chatThreadFromRow(sampleTalk())!, messages: [...chatThreadFromRow(sampleTalk())!.messages, ...more] }, canSpeak, openWith, seen })
  return <TeamChat talk={talk} who={{ first: 'RACHEL', people, nameOf: (kind, who) => (who === id('Rachel') ? `my ${kind}` : kind), own: 'rabbit' }} phone={false} {...heard} />
}
const draw = (p: Parameters<typeof Chat>[0] = {}) => render(<DropHost><Chat {...p} /></DropHost>)
const box = () => screen.getByRole('textbox') as HTMLInputElement
const lines = () => [...screen.getByRole('log').querySelectorAll('p')].map(p => p.textContent)
const type = (text: string, key: object = { key: 'Enter' }) => { fireEvent.change(box(), { target: { value: text } }); fireEvent.keyDown(box(), key) }
const later = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
/** The ids of its own under which each was sent. */
const ids = () => actions.sendMktChat.mock.calls.map(c => c[3] as string)
const UUID = expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)

beforeEach(() => {
  for (const f of [...Object.values(actions), ...Object.values(now), ...Object.values(heard), flash]) f.mockReset()
  sessionStorage.clear()
  forgetUnsent()
  now.readChatThread.mockResolvedValue(null)
  now.readChatListNow.mockResolvedValue(null)
  actions.readMktChat.mockResolvedValue({ ok: true })
  let n = 50
  actions.sendMktChat.mockImplementation(async (_to: string, body: string) => ({ ok: true, message: said(n++, 'Rachel', body) }))
})
afterEach(cleanup)

describe('the team’s thread', () => {
  it('by the faces and names of its people; a snack given is a line in the middle', () => {
    draw()
    expect(lines()).toContain('Year end reel is approved!! Snacks for everyone')
    expect(lines()).toContain('Siti fed my rabbit an ice cream')
    expect(actions.readMktChat).not.toHaveBeenCalled()
  })
  it('a sticker is a picture that says its word, a photo opens larger, a heart is said to whom', () => {
    draw({ more: [said(20, 'Mei', 'Hi', { stick: 'wave', pet: 'snake' }), said(21, 'Ali', 'A photo of my home', { photo: PHOTO, w: 864, h: 622, of: id('Ali') }), said(22, 'Mei', 'likes', { liked: id('Rachel') }), said(23, 'Rachel', 'likes', { liked: id('Mei') })] })
    expect(screen.getByRole('img', { name: 'Hi' })).toBeInTheDocument()
    const photo = screen.getByRole('button', { name: 'A photo of my home' })
    expect(photo.querySelector('img')).toHaveAttribute('src', `/files/marketing/${PHOTO}`)
    fireEvent.click(photo)
    expect(heard.onPhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 21 }))
    expect(lines().slice(-2)).toEqual(['Mei likes your home', 'You like Mei’s home'])
  })
})

// 28 Dec 2026, the user (6): "可以加回来。它可以 hashtag 那个 task 或 hashtag 那个 campaign 跟 minutes … 也可以 attach 出来，包括 library 里面的东西都可以，还有 product，所有一切的 folder 都可以".
describe('what goes with a message', () => {
  const own = (n: number) => `00000000-0000-4000-8000-0000000007${n}`
  const ROWS = [
    { k: 'task', id: own(11), name: 'CNY banner', code: 'TSK-CAR-2612-014', co: 'Carres', is: 'active' }, { k: 'task', id: own(12), name: 'CNY banner', code: 'TSK-CAR-2612-015', co: 'Carres', is: 'done' },
    { k: 'file', id: own(13), name: 'cny-hero.jpg', co: 'Carres', pic: 'library/x/small.webp' },
  ]
  const [BANNER, OTHER, HERO] = ROWS.map(r => `#[${r.k}:${r.id}]`)
  const write = (text: string) => fireEvent.change(box(), { target: { value: text, selectionStart: text.length } })
  const options = () => screen.queryAllByRole('option').map(o => o.textContent)
  beforeEach(() => { find.mockReset().mockImplementation(async (q: string) => thingsFromRows(ROWS.filter(r => r.name.toLowerCase().includes(q)))) })

  it('after #: what fits is offered, taken it is its name in the field, and which one it is in the message', async () => {
    actions.sendMktChat.mockImplementation(async (_: string, body: string) => ({ ok: true, message: chatMessageFromRow({ id: 60, from: id('Rachel'), first: 'Rachel', body, project: null, data: null, things: ROWS, at: '2026-12-27T01:50:00Z' }) }))
    draw()
    write('See #cny ')
    await waitFor(() => expect(options()).toEqual(['CNY bannerCarres · TSK-CAR-2612-014', 'CNY bannerCarres · TSK-CAR-2612-015 · Done', 'cny-hero.jpgCarres']))
    expect(find.mock.lastCall).toEqual(['cny', null])
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect([box().value, options()]).toEqual(['See #CNY banner ', []])
    // Another of that name goes by its ID as well.
    write('See #CNY banner and #cny')
    await waitFor(() => expect(options()).toHaveLength(3))
    fireEvent.click(screen.getAllByRole('option')[1])
    expect(box().value).toBe('See #CNY banner and #CNY banner TSK-CAR-2612-015 ')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect([lines().at(-1), heard.onSay.mock.lastCall]).toEqual(['See #CNY banner and #CNY banner TSK-CAR-2612-015', ['See #CNY banner and #CNY banner TSK-CAR-2612-015']])
    await later()
    expect(actions.sendMktChat.mock.lastCall?.[1]).toBe(`See ${BANNER} and ${OTHER}`)
    // Read again: among the words a name, at their end a card of it.
    const said = screen.getAllByRole('link', { name: /CNY banner/ })
    expect(said.map(a => [a.textContent, a.getAttribute('href')])).toEqual([['CNY banner', '/marketing/projects/TSK-CAR-2612-014'], ['CNY bannerCarres · TSK-CAR-2612-015 · Done', '/marketing/projects/TSK-CAR-2612-015']])
  })
  // Seen on the drawn page: with eight of them the lower ones stood out of sight, and the arrows went on there.
  it('the line one walks to with the arrows is brought into view', async () => {
    const seen: string[] = []
    const was = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element, o?: unknown) { seen.push(`${this.textContent} ${(o as { block: string }).block}`) }
    draw()
    write('#cny')
    await waitFor(() => expect(options()).toHaveLength(3))
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    Element.prototype.scrollIntoView = was
    expect([seen.at(-1), screen.getByRole('option', { selected: true }).textContent, box().getAttribute('aria-activedescendant')]).toEqual(['cny-hero.jpgCarres nearest', 'cny-hero.jpgCarres', screen.getAllByRole('option')[2].id])
  })
  it('by the paperclip: one kind, the newest of it at once; sent without a word', async () => {
    draw()
    write('Look')
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    expect(within(screen.getByRole('menu', { name: 'Attach' })).getAllByRole('menuitem').map(x => x.textContent)).toEqual(['Task', 'Campaign', 'Minutes', 'Product', 'File', 'Folder', 'Company'])
    find.mockImplementation(async () => thingsFromRows([ROWS[2]]))
    fireEvent.click(screen.getByRole('menuitem', { name: 'File' }))
    expect(box().value).toBe('Look #')
    await waitFor(() => expect(options()).toEqual(['cny-hero.jpgCarres']))
    expect(find.mock.lastCall).toEqual(['', 'file'])
    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute('src', '/files/marketing/library/x/small.webp')
    fireEvent.click(screen.getByRole('option'))
    write('#cny-hero.jpg ')
    fireEvent.keyDown(box(), { key: 'Enter' })
    await later()
    expect(actions.sendMktChat.mock.lastCall?.[1]).toBe(HERO)
  })
  it('a slow answer is no answer to what is typed by then; Esc puts the list away, and Enter sends', async () => {
    let slow = (_: unknown) => {}
    find.mockImplementationOnce(() => new Promise(r => { slow = r }))
    draw()
    write('#cn')
    await waitFor(() => expect(find).toHaveBeenCalledOnce())
    write('#hero')
    await act(async () => slow(thingsFromRows(ROWS.slice(0, 2))))
    expect(options()).toEqual([])
    write('#cny')
    await waitFor(() => expect(options()).toHaveLength(3))
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(options()).toEqual([])
    fireEvent.keyDown(box(), { key: 'Enter' })
    await later()
    expect(actions.sendMktChat.mock.lastCall?.[1]).toBe('#cny')
  })
  it('one that was deleted says so, and leads nowhere', () => {
    draw({ more: [chatMessageFromRow({ id: 30, from: id('Mei'), first: 'Mei', body: `${BANNER} was ${HERO}`, project: null, data: null, things: [{ k: 'task', id: own(11), gone: true }, ROWS[2]], at: '2026-12-27T01:30:00Z' })!] })
    expect(screen.getByText('Deleted task').closest('a')).toBeNull()
    expect(screen.getByRole('link', { name: /cny-hero/ })).toHaveAttribute('href', `/marketing/library?file=${own(13)}`)
  })
  it('more than a message holds is not cut in the middle of one', async () => {
    draw()
    write('#cny')
    await waitFor(() => expect(options()).toHaveLength(3))
    fireEvent.click(screen.getAllByRole('option')[0])
    write(`${'x'.repeat(960)} #CNY banner`)
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect([actions.sendMktChat.mock.calls.length, flash.mock.lastCall, box().value.length]).toEqual([0, ['That is too much for one message. Send it in two.'], 972])
  })
})

describe('what one says', () => {
  it('goes tidied, stands there at once, and one’s buddy says it out loud', async () => {
    draw()
    type('  Lunch   at one? ')
    expect([box().value, lines().at(-1), heard.onSay.mock.calls]).toEqual(['', 'Lunch at one?', [['Lunch   at one?']]])
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith('lobby', 'Lunch at one?', [], UUID)
    expect(lines().filter(l => l === 'Lunch at one?')).toHaveLength(1)
  })
  // The review of 27 Dec 2026: refused while the next one was being typed, the first was gone; its answer lost, it was sent twice.
  it('refused, it is said why and stands there unsent, whatever is typed meanwhile — sent again it is the same message', async () => {
    let answer = (_: unknown) => {}
    actions.sendMktChat.mockImplementationOnce(() => new Promise(r => { answer = r }))
    draw()
    type('@Mei hello')
    fireEvent.change(box(), { target: { value: 'Something else' } })
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull()
    await act(async () => { answer({ ok: false, reason: 'No connection.' }) })
    expect([flash.mock.calls, box().value, lines().at(-1)]).toEqual([[['No connection.']], 'Something else', '@Mei hello'])
    // Another one may be sent meanwhile; the first waits below it.
    type('Something else')
    await later()
    expect(lines().slice(-2)).toEqual(['Something else', '@Mei hello'])
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull()
    await later()
    const [first, second, again] = actions.sendMktChat.mock.calls
    expect([again, second[3] === first[3], new Set(ids()).size]).toEqual([first, false, 2])
    expect([first[2], lines().filter(l => l === '@Mei hello')]).toEqual([[id('Mei')], ['@Mei hello']])
  })
  it('one that will never go through is let go of', async () => {
    actions.sendMktChat.mockRejectedValue(new Error('offline'))
    draw()
    type('Hello')
    await later()
    expect([flash.mock.calls.length, lines().at(-1)]).toEqual([1, 'Hello'])
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(lines()).not.toContain('Hello')
    expect(actions.sendMktChat).toHaveBeenCalledTimes(1)
  })
  // The second look at #1381: it stood there only while the Home was open.
  it('unsent, it is there when one comes back to the Home, and when the page is loaded again; sent then, it is the same message', async () => {
    actions.sendMktChat.mockRejectedValueOnce(new Error('offline'))
    const { unmount } = draw()
    type('@Mei hello')
    await later()
    unmount()
    const again = draw()
    expect([lines().at(-1), screen.getByRole('button', { name: 'Send again' })]).toEqual(['@Mei hello', expect.anything()])
    again.unmount()
    forgetUnsent()
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
    await later()
    const [first, second] = actions.sendMktChat.mock.calls
    expect([second, lines().filter(l => l === '@Mei hello').length, screen.queryByRole('button', { name: 'Send again' }), sessionStorage.length]).toEqual([first, 1, null, 0])
  })
  it('refused after one has left the Home: it is there all the same; let go of, it is gone for good', async () => {
    let answer = (_: unknown) => {}
    actions.sendMktChat.mockImplementationOnce(() => new Promise(r => { answer = r }))
    const { unmount } = draw()
    type('Hello')
    unmount()
    await act(async () => { answer({ ok: false, reason: 'No connection.' }) })
    const again = draw()
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    again.unmount()
    forgetUnsent()
    draw()
    expect(lines()).not.toContain('Hello')
  })
  it('it had arrived after all, and the page comes with it: not unsent; and another login on this computer sees nobody else’s', async () => {
    actions.sendMktChat.mockRejectedValue(new Error('offline'))
    const { unmount } = draw()
    type('Hello')
    await later()
    unmount()
    const theirs = draw({ list: chatListFromRow(sampleChats('Mei')) })
    expect(lines()).not.toContain('Hello')
    theirs.unmount()
    draw({ more: [said(60, 'Rachel', 'Hello', { once: ids()[0] })] })
    expect([lines().filter(l => l === 'Hello').length, screen.queryByRole('button', { name: 'Send again' })]).toEqual([1, null])
  })
  it('its answer lost though it arrived: read in the thread it stands there once, and nothing says that it failed', async () => {
    let answer = (_: unknown) => {}
    actions.sendMktChat.mockImplementation(() => new Promise(r => { answer = r }))
    draw()
    type('Hello')
    const there = () => chatThreadFromRow({ with: 'lobby', messages: [{ id: 60, from: id('Rachel'), first: 'Rachel', body: 'Hello', data: { once: ids().at(-1) }, at: '2026-12-27T02:00:00Z' }], more: false })
    now.readChatThread.mockImplementation(async () => there())
    await news('chat', 'lobby')
    expect(lines().filter(l => l === 'Hello')).toHaveLength(1)
    await act(async () => { answer({ ok: false, reason: 'No connection.' }) })
    expect([flash.mock.calls, screen.queryByRole('button', { name: 'Send again' })]).toEqual([[], null])
    // …and one that was held until then is no longer.
    now.readChatThread.mockResolvedValue(null)
    type('Bye')
    await act(async () => { answer({ ok: false, reason: 'No connection.' }) })
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument()
    now.readChatThread.mockImplementation(async () => chatThreadFromRow({ with: 'lobby', messages: [{ id: 61, from: id('Rachel'), first: 'Rachel', body: 'Bye', data: { once: ids().at(-1) }, at: '2026-12-27T02:01:00Z' }], more: false }))
    await news('chat', 'lobby')
    expect([lines().filter(l => l === 'Bye').length, screen.queryByRole('button', { name: 'Send again' })]).toEqual([1, null])
  })
  it('an Enter that ends a Chinese word sends nothing; blank neither', () => {
    draw()
    type('你好', { key: 'Enter', isComposing: true })
    type('你好', { key: 'Enter', keyCode: 229 })
    type('   ')
    expect(actions.sendMktChat).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })
  it('stickers are one’s own buddy’s movements; Esc closes them', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Stickers' }))
    expect(within(screen.getByRole('group', { name: 'Stickers' })).getAllByRole('button')).toHaveLength(8)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Stickers' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stickers' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yay' }))
    expect(heard.onStick).toHaveBeenCalledExactlyOnceWith('cheer')
  })
})

describe('direct messages, by its title', () => {
  const list = (reviewer = false) => {
    const l = chatListFromRow({ ...sampleChats(), reviewer })
    return { ...l, dms: l.dms.map(d => (d.staff === id('Mei') ? { ...d, last: said(30, 'Mei', 'Are you in?'), unread: true } : d)) }
  }
  it('the unread one first, with New; opened, it is read and marked; a word there is to them alone', async () => {
    now.readChatThread.mockResolvedValue({ with: id('Mei'), messages: [said(30, 'Mei', 'Are you in?')], more: false })
    draw({ list: list() })
    const title = screen.getByRole('button', { name: /Team chat.*New messages/ })
    fireEvent.click(title)
    const rows = screen.getAllByRole('option').map(o => o.textContent)
    expect([rows[0], rows[1]]).toEqual(['Team chat', expect.stringMatching(/Mei.*New/)])
    fireEvent.click(screen.getByRole('option', { name: /Mei/ }))
    await later()
    expect(now.readChatThread).toHaveBeenCalledExactlyOnceWith(id('Mei'))
    expect(actions.readMktChat).toHaveBeenCalledExactlyOnceWith(id('Mei'), 30)
    expect([screen.getByRole('heading').textContent, lines()]).toEqual(['Mei', ['Are you in?']])
    expect(screen.queryByRole('button', { name: 'Stickers' })).toBeNull()
    type('Yes')
    expect(heard.onSay).not.toHaveBeenCalled()
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith(id('Mei'), 'Yes', [], UUID)
  })
  /** Another chat, from the title. */
  const go = async (name: RegExp) => { fireEvent.click(screen.getByRole('button', { name: /^(Mei|Team chat)/ })); fireEvent.click(screen.getByRole('option', { name })); await later() }
  it('what is typed belongs to the chat it was typed in: words for one never stand in the team’s box', async () => {
    draw({ list: list() })
    await go(/Mei/)
    fireEvent.change(box(), { target: { value: 'Between us' } })
    await go(/Team chat/)
    expect([screen.getByRole('heading').textContent, box().value]).toEqual(['Team chat', ''])
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(actions.sendMktChat).not.toHaveBeenCalled()
    // They wait where they were written.
    await go(/Mei/)
    expect(box().value).toBe('Between us')
  })
  it('refused once another chat is open, they stand unsent in their own', async () => {
    let answer = (_: unknown) => {}
    actions.sendMktChat.mockImplementationOnce(() => new Promise(r => { answer = r }))
    draw({ list: list() })
    await go(/Mei/)
    type('Between us')
    await go(/Team chat/)
    await act(async () => { answer({ ok: false, reason: 'No connection.' }) })
    expect([flash.mock.calls, box().value, lines().includes('Between us')]).toEqual([[['No connection.']], '', false])
    await go(/Mei/)
    expect([box().value, lines().at(-1)]).toEqual(['', 'Between us'])
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
    expect(actions.sendMktChat).toHaveBeenLastCalledWith(id('Mei'), 'Between us', [], ids()[0])
  })
  it('seen as somebody, the list is never read again: it would be the login’s own', async () => {
    vi.useFakeTimers()
    try {
      now.readChatListNow.mockResolvedValue({ ...list(true), me: id('Rachel') })
      draw({ canSpeak: false, seen: true, list: { ...chatListFromRow(sampleChats(null)), dms: [] } })
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
      expect(now.readChatListNow).not.toHaveBeenCalled()
      expect([now.readChatThread.mock.calls.length > 0, screen.queryByRole('button', { name: /Team chat/ })]).toEqual([true, null])
      cleanup()
      draw({ list: list() })
      await act(async () => { await vi.advanceTimersByTimeAsync(31_000) })
      expect(now.readChatListNow).toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  // 2026-12-27 — production stood still, and half of what it was asked were open pages: they are told now, and by the clock hardly at all.
  it('read again as somebody writes in it; what is written in another chat, the list says', async () => {
    draw({ list: list() })
    await later()
    const asked = () => [now.readChatThread.mock.calls.map(c => c[0]), now.readChatListNow.mock.calls.length]
    expect(asked()).toEqual([[], 0])
    now.readChatThread.mockResolvedValue({ with: 'lobby', messages: [said(40, 'Mei', 'Lunch?')], more: true })
    await news('chat', 'lobby')
    expect([asked(), lines().at(-1)]).toEqual([[['lobby'], 0], 'Lunch?'])
    await news('chat', id('Ali'))
    expect(asked()).toEqual([['lobby'], 1])
    // Whose is not known — heard again after the line was lost: both.
    await news('chat')
    expect(asked()).toEqual([['lobby', 'lobby'], 2])
    // The bell’s lines are none of its business.
    await news('notice')
    expect(asked()).toEqual([['lobby', 'lobby'], 2])
  })
  it('what the thread brought and nobody read is new among the chats too, without asking for it', async () => {
    draw({ list: { ...list(), lobby: { last: null, unread: false } } })
    now.readChatThread.mockResolvedValue({ with: 'lobby', messages: [said(41, 'Mei', 'The poster is up')], more: true })
    await news('chat', 'lobby')
    now.readChatThread.mockResolvedValue({ with: id('Ali'), messages: [], more: false })
    await go(/Ali/)
    fireEvent.click(screen.getByRole('button', { name: /^Ali/ }))
    expect(screen.getByRole('option', { name: /Team chat/ })).toHaveTextContent('New')
    expect(now.readChatListNow).not.toHaveBeenCalled()
  })
  it('opened from the address, on a colleague — read, not marked by itself', async () => {
    now.readChatThread.mockResolvedValue({ with: id('Mei'), messages: [said(30, 'Mei', 'Are you in?')], more: false })
    draw({ list: list(), openWith: id('Mei') })
    await later()
    expect([screen.getByRole('heading').textContent, actions.readMktChat.mock.calls.length]).toEqual(['Mei', 0])
    fireEvent.focus(box())
    expect(actions.readMktChat).toHaveBeenCalledExactlyOnceWith(id('Mei'), 30)
  })
  it('the review of a chat is there for whoever may, and nobody else', () => {
    const { unmount } = draw({ list: list(true) })
    fireEvent.click(screen.getByRole('button', { name: /Team chat/ }))
    expect(document.querySelector('a[href="/marketing/chat-review"]')).toHaveTextContent('Review a chat')
    unmount()
    draw({ list: list() })
    fireEvent.click(screen.getByRole('button', { name: /Team chat/ }))
    expect(document.querySelector('a[href="/marketing/chat-review"]')).toBeNull()
  })
})

// 2026-12-27 — the user's 14: whoever is named in the team's chat is told, by a line in their bell and by the writer's own buddy.
describe('@ and a name, in the team’s chat', () => {
  /** What stands in the box, and where one is in it. */
  const write = (text: string, at = text.length) => { fireEvent.change(box(), { target: { value: text, selectionStart: at, selectionEnd: at } }); fireEvent.select(box()) }
  const offered = () => screen.queryAllByRole('option').map(o => o.querySelector('span')?.textContent)
  const press = (key: string, more: object = {}) => fireEvent.keyDown(box(), { key, ...more })
  it('offers the team, never oneself; the arrows walk, Enter writes the name — and sends nothing', async () => {
    draw()
    write('@')
    const all = offered()
    expect([all.length > 2, all.includes('Rachel'), all.includes('Mei')]).toEqual([true, false, true])
    write('Can you look @m')
    expect(offered()).toEqual(['Mei'])
    expect(box()).toHaveAttribute('aria-activedescendant', screen.getByRole('option').id)
    press('Enter')
    expect([box().value, box().selectionStart, offered(), actions.sendMktChat.mock.calls.length]).toEqual(['Can you look @Mei ', 18, [], 0])
    expect(document.activeElement).toBe(box())
    write('Can you look @Mei please')
    press('Enter')
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith('lobby', 'Can you look @Mei please', [id('Mei')], UUID)
  })
  it('↓ and ↑ go round; Tab takes too; Esc puts the list away, and nothing else', () => {
    draw()
    write('@')
    const on = () => screen.getAllByRole('option').findIndex(o => o.getAttribute('aria-selected') === 'true')
    const n = offered().length
    press('ArrowDown')
    expect(on()).toBe(1)
    press('ArrowUp')
    press('ArrowUp')
    expect(on()).toBe(n - 1)
    fireEvent.click(screen.getByRole('button', { name: 'Stickers' }))
    write('@a')
    press('Escape')
    expect([offered(), screen.queryByRole('group', { name: 'Stickers' }) !== null, box().value]).toEqual([[], true, '@a'])
    // Other words, another offer.
    write('@al')
    expect(offered()).toEqual(['Ali'])
    press('Tab')
    expect(box().value).toBe('@Ali ')
  })
  it('what one answers stays in view while the names stand there — unless one reads further up', () => {
    draw()
    const log = screen.getByRole('log')
    Object.defineProperty(log, 'scrollHeight', { value: 900, configurable: true })
    Object.defineProperty(log, 'clientHeight', { value: 300, configurable: true })
    log.scrollTop = 0
    write('@')
    expect(log.scrollTop).toBe(900)
    log.scrollTop = 0
    write('@a')
    expect(log.scrollTop).toBe(900)
    log.scrollTop = 100
    fireEvent.scroll(log)
    write('@')
    expect(log.scrollTop).toBe(100)
  })
  it('a word being put together is never taken as a choice; a name stands right behind Chinese', async () => {
    draw()
    write('这张图 你看@m')
    press('Enter', { keyCode: 229 })
    expect(box().value).toBe('这张图 你看@m')
    press('Enter')
    write(`${box().value}可以吗？`)
    press('Enter')
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith('lobby', '这张图 你看@Mei 可以吗？', [id('Mei')], UUID)
  })
  it('a name that is no longer in the words is not called; one’s own never', async () => {
    draw()
    write('@Mei @Rachel see this')
    write('@Rachel see this')
    press('Enter')
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith('lobby', '@Rachel see this', [], UUID)
  })
  it('those named stand out in what was said — a name nobody was told by stays words', () => {
    draw({ more: [{ ...said(20, 'Mei', '@Rachel 开会了 @Ali'), names: [id('Rachel')] }, said(21, 'Mei', '@Rachel again')] })
    expect([...screen.getByRole('log').querySelectorAll('p b')].map(b => b.textContent)).toEqual(['@Rachel'])
  })
  it('one’s name in what is read now: the bell counts again — not for a message without it, nor before it is kept', async () => {
    const heardBell = vi.fn()
    const off = onWord(['read'], heardBell)
    try {
      draw({ more: [said(20, 'Mei', 'Lunch?')] })
      fireEvent.pointerDown(screen.getByRole('log'))
      await later()
      expect([actions.readMktChat.mock.calls, heardBell.mock.calls.length]).toEqual([[['lobby', 20]], 0])
      cleanup()
      actions.readMktChat.mockClear()
      draw({ more: [{ ...said(20, 'Mei', '@Rachel lunch?'), names: [id('Rachel')] }] })
      fireEvent.pointerDown(screen.getByRole('log'))
      expect(heardBell).not.toHaveBeenCalled()
      await waitFor(() => expect(heardBell).toHaveBeenCalledTimes(1))
    } finally { off() }
  })
  it('in a chat of two there is nobody to call', async () => {
    now.readChatThread.mockResolvedValue({ with: id('Mei'), messages: [said(30, 'Mei', 'Are you in?')], more: false })
    draw({ openWith: id('Mei') })
    await later()
    write('@a')
    expect(offered()).toEqual([])
    press('Enter')
    await later()
    expect(actions.sendMktChat).toHaveBeenCalledExactlyOnceWith(id('Mei'), '@a', [], UUID)
  })
})

it('only read by who may not speak: no box, no stickers', () => {
  draw({ canSpeak: false, list: chatListFromRow(sampleChats(null)) })
  expect([screen.queryByRole('textbox'), screen.queryByRole('button', { name: 'Stickers' })]).toEqual([null, null])
  expect(screen.getByRole('heading')).toHaveTextContent('Team chat')
})
