import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { chatListFromRow, chatThreadFromRow } from '@/lib/marketing/chat'
import { homesOf, patched, type HomeModel, type Room, type RoomPatch } from '@/lib/marketing/home/room'
import { sampleStaff } from '@/test/mkt-sample'
import { sampleBuddy, sampleChats, sampleHomes, sampleTalk } from '@/test/mkt-sample-home'

// 2026-12-27 — the buddies' Home of Marketing View v2 (note 03), drawn with the handoff's sample homes and with less motion, so
// that nobody walks away: whose home the address opens, one's own decorated by hand and by the keys, the windows of the
// house, the team chat, and what somebody sees who may only look. How they live is lib/marketing/home/*.test.ts.

const actions = vi.hoisted(() => ({ saveMktHome: vi.fn(), addMktHomeModel: vi.fn(), dropMktHomeModel: vi.fn(), likeMktHome: vi.fn(), sayMktHome: vi.fn() }))
vi.mock('@/lib/marketing/home-actions', () => actions)
const chat = vi.hoisted(() => ({ sendMktChat: vi.fn(), readMktChat: vi.fn(), saveMktBuddy: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => chat)
const now = vi.hoisted(() => ({ readChatThread: vi.fn(), readChatListNow: vi.fn() }))
vi.mock('@/lib/marketing/chat-read', () => now)
const read = vi.hoisted(() => ({ readHomesNow: vi.fn() }))
vi.mock('@/lib/marketing/home/read', () => read)
const pics = vi.hoisted(() => ({ bitmap: vi.fn(), blobOf: vi.fn(), put: vi.fn(), takeBack: vi.fn() }))
vi.mock('./pictures', async real => ({ ...(await real<typeof import('./pictures')>()), ...pics }))
const store = vi.hoisted(() => ({ data: null as unknown, ate: vi.fn(), read: vi.fn() }))
vi.mock('@/components/mkt/buddy/store', () => ({ useBuddies: () => store.data, buddies: () => store.data, readBuddies: store.read, ateSnack: store.ate }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/components/hrv/toast', () => ({ flash }))
vi.mock('./Model', () => ({ default: () => <div role="dialog" aria-label="Your 3D model" /> }))
// The address, as Next hands it on after a pushState.
const address = vi.hoisted(() => ({ q: '', heard: new Set<() => void>() }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(f => { address.heard.add(f); return () => { address.heard.delete(f) } }, () => address.q, () => address.q)) }
})

import { LOBBY } from '@/lib/marketing/chat'
import { DropHost } from '../frame/Drop'
import Home, { type HomeProps } from './Home'
import { openChat } from './open-chat'

const id = (name: string) => sampleStaff(name) as string
const homes = homesOf(sampleHomes())
const props = (more: Partial<HomeProps> = {}): HomeProps => ({
  homes, chat: chatListFromRow(sampleChats()), talk: chatThreadFromRow(sampleTalk()), chatWith: null, buddy: buddyFromRow(sampleBuddy()), edit: true, ...more,
})
const go = (q: string) => { address.q = q; for (const f of address.heard) f() }
const draw = (more: Partial<HomeProps> = {}, q = 'home=1') => {
  address.q = q
  return render(<DropHost><Home {...props(more)} /></DropHost>)
}
const at = () => document.querySelector<HTMLElement>('[data-home]')?.dataset.home
const piece = (k: string) => document.querySelector<HTMLElement>(`[data-piece="${k}"]`)
/** A button by its name: the bar's faces are there twice, for a wide page and a phone. */
const btn = (name: string | RegExp) => screen.getAllByRole('button', { name })[0]
const tray = () => screen.queryByRole('group', { name: 'Decorate' })
const play = () => within(screen.getByRole('group', { name: 'Play' })).getAllByRole('button').map(b => b.querySelector('span')?.textContent)
const settle = (ms = 600) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
let kept: Room

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }))
  // Every buddy's pictures are there at once: one nobody can see yet does nothing.
  vi.stubGlobal('Image', class { complete = true })
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => go(String(url).split('?')[1] ?? ''))
  for (const f of [...Object.values(actions), ...Object.values(chat), ...Object.values(now), ...Object.values(pics), read.readHomesNow, store.ate, store.read, flash]) f.mockReset()
  read.readHomesNow.mockResolvedValue(null)
  pics.bitmap.mockResolvedValue(null)
  store.data = null
  localStorage.clear()
  kept = homes.me.room as Room
  actions.saveMktHome.mockImplementation(async (p: RoomPatch) => { kept = patched(kept, p); return { ok: true, room: kept } })
  actions.sayMktHome.mockResolvedValue({ ok: false, reason: 'x' })
  now.readChatThread.mockResolvedValue(null)
  now.readChatListNow.mockResolvedValue(null)
  chat.readMktChat.mockResolvedValue({ ok: true })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('whose home', () => {
  it('one’s own: its pieces, the plate, the ball, Decorate; nothing is written by looking', () => {
    draw()
    expect(at()).toBe('me')
    expect(['sofa', 'bed', 'lamp', 'ledge', 'frame', 'window'].every(piece)).toBe(true)
    expect(play()).toEqual(['Snacks', 'Ball', 'Decorate'])
    expect([actions, chat].flatMap(x => Object.values(x)).some(f => f.mock.calls.length)).toBe(false)
  })
  it('the park for somebody who is not on the roster (the shared login, a director), its face first; theirs stands beside it', () => {
    draw({ homes: { ...homes, me: { ...homes.me, staff: null, room: null } } })
    expect(at()).toBe('park')
    expect(within(screen.getAllByRole('group', { name: 'Whose home' })[0]).getAllByRole('button').slice(0, 3).map(b => b.title)).toEqual(['The park, with everybody', 'Your home', `${homes.people[0].first}’s home`])
    fireEvent.click(btn('Your home'))
    expect([at(), address.q]).toEqual(['me', 'home=mine'])
    fireEvent.click(btn('The park, with everybody'))
    expect([at(), address.q]).toEqual(['park', 'home=1'])
  })

  it('a colleague’s by a face in the bar: the address says so, a heart instead of the tray; back is home', async () => {
    draw()
    fireEvent.click(btn('Mei’s home'))
    expect([at(), address.q]).toEqual([id('Mei'), `visit=${id('Mei')}`])
    expect(play()).toEqual(['Snacks', 'Ball', 'Like'])
    actions.likeMktHome.mockResolvedValue({ ok: true, likes: 2, message: null })
    fireEvent.click(btn('Like'))
    await settle(0)
    expect(actions.likeMktHome).toHaveBeenCalledExactlyOnceWith(id('Mei'), true)
    expect(btn('Like')).toHaveAttribute('aria-pressed', 'true')
    act(() => go('home=1'))
    expect(at()).toBe('me')
  })
  it('the park, with neither; somebody unknown in the address is one’s own', () => {
    draw({}, 'home=park')
    expect([at(), play(), !!piece('tree')]).toEqual(['park', ['Snacks', 'Ball'], true])
    act(() => go('visit=00000000-0000-4000-8000-0000000000ff'))
    expect(at()).toBe('me')
  })
})

describe('decorated', () => {
  it('by the keys: a piece moves, only what changed is sent, once', async () => {
    draw()
    fireEvent.click(btn('Decorate'))
    expect(tray()).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Team chat' })).toBeNull()
    const [x, z] = kept.has.sofa
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) fireEvent.keyDown(piece('sofa') as HTMLElement, { key })
    await settle()
    expect(actions.saveMktHome).toHaveBeenCalledTimes(1)
    const sent = actions.saveMktHome.mock.calls[0][0] as RoomPatch
    expect(Object.keys(sent)).toEqual(['put'])
    expect(sent.put?.sofa.slice(0, 2).map(n => Math.round(n * 1000) / 1000)).toEqual([x + 1, z + 0.04])
  })
  it('brought in from the tray, turned, dyed and put away', async () => {
    draw()
    fireEvent.click(btn('Decorate'))
    expect(piece('bean')).toBeNull()
    fireEvent.click(within(tray() as HTMLElement).getByRole('button', { name: 'Bean bag' }))
    expect(piece('bean')).toBeInTheDocument()
    fireEvent.click(btn('Turn around'))
    fireEvent.click(btn('Colour'))
    await settle()
    expect((actions.saveMktHome.mock.calls[0][0] as RoomPatch).put?.bean.slice(2)).toEqual([1, 1])
    fireEvent.keyDown(piece('bean') as HTMLElement, { key: 'Delete' })
    expect(piece('bean')).toBeNull()
    await settle()
    expect(actions.saveMktHome.mock.calls.at(-1)?.[0]).toEqual({ off: ['bean'] })
  })
  it('a wall and a floor; a refusal is said over the tray and put back', async () => {
    draw()
    fireEvent.click(btn('Decorate'))
    fireEvent.click(btn('Colours'))
    actions.saveMktHome.mockResolvedValueOnce({ ok: false, reason: 'Decorating is not open to you.' })
    fireEvent.click(btn('Sage'))
    expect(btn('Sage')).toHaveAttribute('aria-pressed', 'true')
    await settle()
    expect(screen.getByRole('status')).toHaveTextContent('Decorating is not open to you.')
    expect(btn('Sage')).toHaveAttribute('aria-pressed', 'false')
  })
  it('Esc lets go of the piece first, then ends it', () => {
    draw()
    fireEvent.click(btn('Decorate'))
    fireEvent.keyDown(piece('sofa') as HTMLElement, { key: 'Enter' })
    expect(screen.getByRole('group', { name: 'Sofa' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect([screen.queryByRole('group', { name: 'Sofa' }), !!tray()]).toEqual([null, true])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(tray()).toBeNull()
  })
  it('a piece used while one decorates does nothing but let itself be picked', () => {
    draw()
    fireEvent.click(btn('Decorate'))
    fireEvent.click(piece('ledge') as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('the windows of the house', () => {
  it('the shelf: each trophy with how it is won and how far; Esc gives the focus back', () => {
    draw()
    const shelf = piece('ledge') as HTMLElement
    shelf.focus()
    fireEvent.click(shelf)
    const card = screen.getByRole('dialog', { name: 'Your trophies' })
    expect(card.contains(document.activeElement)).toBe(true)
    expect(within(card).getAllByRole('listitem').map(li => li.textContent?.replace(/\s+/g, ' '))).toEqual([
      'On timeStages finished by the due day14', 'First tryApproved with no changes14', 'Team playerStages done for other people5', 'Early birdFinished a day early0 / 3', 'Reel makerVideos finished0 / 2',
      'Big ideasCopy and scripts finished0 / 2',
    ])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect([screen.queryByRole('dialog'), document.activeElement]).toEqual([null, shelf])
  })
  it('one’s own picture is drawn on, a colleague’s looked at', () => {
    draw()
    fireEvent.click(piece('frame') as HTMLElement)
    expect(within(screen.getByRole('dialog', { name: 'Your picture' })).getByRole('button', { name: 'Hang it up' })).toBeInTheDocument()
    fireEvent.click(btn('Close'))
    act(() => go(`visit=${id('Mei')}`))
    fireEvent.click(piece('frame') as HTMLElement)
    expect(within(screen.getByRole('dialog', { name: 'Mei’s picture' })).queryByRole('button', { name: 'Hang it up' })).toBeNull()
  })
  it('the lamp: evening, remembered for one’s own home', () => {
    draw()
    fireEvent.click(piece('lamp') as HTMLElement)
    expect(JSON.parse(localStorage.getItem('mkt-home') ?? '{}')).toMatchObject({ night: true })
    cleanup()
    draw()
    fireEvent.click(piece('lamp') as HTMLElement)
    expect(JSON.parse(localStorage.getItem('mkt-home') ?? '{}')).toMatchObject({ night: false })
  })
  it('a file dropped on one’s own home opens the studio; on a colleague’s nothing', async () => {
    const drop = () => fireEvent.drop(document.querySelector('[data-home]') as HTMLElement, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'a.glb')] } })
    draw({}, `visit=${id('Mei')}`)
    drop()
    await settle(0)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => go('home=1'))
    drop()
    await vi.waitFor(() => expect(screen.getByRole('dialog', { name: 'Your 3D model' })).toBeInTheDocument())
  })
})

describe('a model of one’s own', () => {
  const drop = () => fireEvent.drop(document.querySelector('[data-home]') as HTMLElement, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'a.glb')] } })
  it('that would be refused in the end is refused before the studio opens, not after 60 MB are sent', async () => {
    const model: HomeModel = { id: 'm', name: 'Rocket', sheet: 'space/1/r.webp', shots: { w: 1200, h: 640, sides: Array.from({ length: 8 }, () => ({ at: [0, 0, 300, 320], box: [-1, 2, 2, 2], foot: [1, 1] })) }, file: null, size: 9 }
    draw({ homes: { ...homes, models: Array.from({ length: 24 }, (_, i) => ({ ...model, id: `m${i}` })) } })
    fireEvent.click(btn('Decorate'))
    fireEvent.click(btn('Upload 3D'))
    await settle(0)
    expect([screen.queryByRole('dialog'), screen.getByRole('status').textContent]).toEqual([null, 'You have 24 models — delete one first.'])
    cleanup()
    const room = homes.me.room as Room
    draw({ homes: { ...homes, me: { ...homes.me, room: { ...room, has: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`m:${i}`, [0, 0.5, 0, 0]])) as Room['has'] } } } })
    drop()
    await settle(0)
    expect([screen.queryByRole('dialog'), screen.getByRole('status').textContent]).toEqual([null, 'The room is full — put something away first.'])
  })
})

describe('the drawing in the frame', () => {
  const SENT = ['space/1/picture.webp', 'space/2/picture.webp'], OTHER = 'space/9/picture.webp'
  const before = (homes.me.room as Room).art
  const pad = () => screen.queryByRole('dialog', { name: 'Your picture' })
  /** Opened, its picture there, one stroke drawn. */
  const openPad = async () => { fireEvent.click(piece('frame') as HTMLElement); await settle(0) }
  const stroke = () => {
    const page = within(pad() as HTMLElement).getByLabelText('Your picture')
    fireEvent.pointerDown(page, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(page)
  }
  const hang = async () => { fireEvent.click(btn('Hang it up')); await settle(0) }
  const strokes = () => (screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled ? 0 : 1
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 700, 540))
    pics.bitmap.mockResolvedValue({ width: 700, height: 540 })
    pics.blobOf.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }))
    pics.put.mockResolvedValueOnce({ path: SENT[0] }).mockResolvedValueOnce({ path: SENT[1] })
    pics.takeBack.mockResolvedValue(undefined)
  })
  it('not kept: said, its strokes stay on the page and its file is taken back; kept, it hangs and the page closes', async () => {
    draw()
    await openPad()
    stroke()
    actions.saveMktHome.mockResolvedValueOnce({ ok: false, reason: 'Your home could not be saved. Please try again.' })
    await hang()
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Your home could not be saved. Please try again.')
    expect([!!pad(), strokes(), pics.takeBack.mock.calls]).toEqual([true, 1, [[[SENT[0]]]]])
    await hang()
    expect([pad(), kept.art, pics.takeBack.mock.calls.length]).toEqual([null, SENT[1], 1])
    // Hung: the next time one opens it nothing is on it but itself.
    await openPad()
    expect([strokes(), pics.bitmap.mock.calls.at(-1)?.[0]]).toEqual([0, `/files/marketing/${SENT[1]}`])
  })
  it('never in the place of one hung meanwhile from another computer: shown first, then asked again', async () => {
    draw()
    await openPad()
    stroke()
    kept = { ...kept, art: OTHER }
    read.readHomesNow.mockResolvedValue({ ...homes, me: { ...homes.me, room: kept } })
    actions.saveMktHome.mockResolvedValueOnce({ ok: false, reason: 'Another picture hangs there now, from another computer. Hang yours up again to replace it.' })
    await hang()
    expect(piece('frame')?.innerHTML).toContain(OTHER)
    expect([!!pad(), strokes()]).toEqual([true, 1])
    await hang()
    expect(actions.saveMktHome.mock.calls.map(c => [c[0].art, c[0].over])).toEqual([[SENT[0], before], [SENT[1], OTHER]])
    expect([pad(), kept.art]).toEqual([null, SENT[1]])
  })
  it('kept, but its answer lost on the way: it hangs, nothing is said and nothing taken back', async () => {
    draw()
    await openPad()
    stroke()
    actions.saveMktHome.mockImplementationOnce(async (p: RoomPatch) => { kept = patched(kept, p); throw new Error('offline') })
    read.readHomesNow.mockImplementation(async () => ({ ...homes, me: { ...homes.me, room: kept } }))
    await hang()
    expect([pad(), piece('frame')?.innerHTML.includes(SENT[0]), pics.takeBack.mock.calls.length]).toEqual([null, true, 0])
    expect(screen.queryAllByRole('status').map(x => x.textContent).join('')).not.toContain('could not')
  })
  it('that cannot be opened is read again: hung from another computer, that one is on the page', async () => {
    pics.bitmap.mockImplementation(async (src: string) => (src.includes(OTHER) ? { width: 700, height: 540 } : null))
    read.readHomesNow.mockResolvedValue({ ...homes, me: { ...homes.me, room: { ...kept, art: OTHER } } })
    draw()
    await openPad()
    await settle(0)
    expect(within(pad() as HTMLElement).queryByRole('alert')).toBeNull()
    stroke()
    await hang()
    expect(actions.saveMktHome.mock.calls.map(c => c[0].over)).toEqual([OTHER])
  })
  it('half drawn, it is there again after another page or a reload — until another picture hangs', async () => {
    draw()
    await openPad()
    stroke()
    cleanup()
    draw()
    await openPad()
    expect(strokes()).toBe(1)
    cleanup()
    draw({ homes: { ...homes, me: { ...homes.me, room: { ...kept, art: OTHER } } } })
    await openPad()
    expect(strokes()).toBe(0)
  })
})

describe('a snack', () => {
  it('pressed, one of them eats it, and it is off the plate for good', async () => {
    draw()
    fireEvent.click(btn(/^Snacks/))
    const plate = within(screen.getByRole('group', { name: 'Snacks' })).getAllByRole('button')
    expect(plate.length).toBeGreaterThan(0)
    fireEvent.click(plate[0])
    expect(screen.queryByRole('group', { name: 'Snacks' })).toBeNull()
    expect(store.ate).toHaveBeenCalledTimes(1)
    await settle(8000)
    // One's own: nobody needs to hear of it.
    expect(actions.sayMktHome).not.toHaveBeenCalled()
  })
})

// 2026-12-27 (V3 — TAGS): the bell's line of one's name in the team's chat, and the buddy that brings it, lead to that chat.
describe('come for the chat', () => {
  const box = () => screen.queryByRole('complementary', { name: 'Team chat' })
  it('put away by oneself, it stands there for whoever comes for it by its address', () => {
    draw()
    fireEvent.click(btn('Hide the chat'))
    expect(box()).toBeNull()
    cleanup()
    draw()
    expect(box()).toBeNull()
    cleanup()
    draw({ chatWith: LOBBY })
    expect(box()).toBeInTheDocument()
    expect(chat.readMktChat).not.toHaveBeenCalled()
  })
  it('asked for where one is: decorating ends, it is there, on the team, and read; no Home on the screen has none', async () => {
    now.readChatThread.mockResolvedValue(chatThreadFromRow(sampleTalk()))
    draw()
    fireEvent.click(btn('Hide the chat'))
    fireEvent.click(btn('Decorate'))
    expect(tray()).not.toBeNull()
    act(() => { expect(openChat(LOBBY)).toBe(true) })
    expect([box() !== null, tray()]).toEqual([true, null])
    await settle(0)
    expect([now.readChatThread.mock.calls.at(-1), chat.readMktChat.mock.calls.length]).toEqual([[LOBBY], 1])
    cleanup()
    expect(openChat(LOBBY)).toBe(false)
  })
})

describe('only to look', () => {
  it('has no plate, no tray, no box to write in; the chat is read', () => {
    draw({ edit: false })
    expect(play()).toEqual(['Ball'])
    expect(screen.getByRole('complementary', { name: 'Team chat' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(piece('frame') as HTMLElement)
    expect(screen.queryByRole('button', { name: 'Hang it up' })).toBeNull()
  })
  it('seen as somebody, their buddies are the page’s — never the login’s own', () => {
    store.data = buddyFromRow({ ...sampleBuddy(), set: { ...sampleBuddy().set, who: ['pig'] } })
    draw({ edit: false, seen: true })
    expect(store.read).not.toHaveBeenCalled()
    cleanup()
    store.data = null
    draw()
    expect(store.read).toHaveBeenCalledTimes(1)
  })
  it('a login of nobody’s has a home all the same, without a trophy', () => {
    draw({ homes: homesOf(sampleHomes(null)), chat: chatListFromRow(sampleChats(null)) }, 'home=mine')
    expect(at()).toBe('me')
    fireEvent.click(piece('ledge') as HTMLElement)
    expect(within(screen.getByRole('dialog', { name: 'Your trophies' })).getAllByText('0 / 3')).toHaveLength(4)
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
