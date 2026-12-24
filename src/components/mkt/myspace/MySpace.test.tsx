import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_LAYOUT, DEFAULT_THEME, KINDS, spaceFromRow, withoutTaskTiles, type LobbyMate, type Space } from '@/lib/marketing/space'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { chatListFromRow } from '@/lib/marketing/chat'

// 2026-10-23 — ⑦-1: My Space's own side (`My Space Bento.dc.html`): the board laid out by its owner (Edit layout — the
// drawer, a tile added or taken off, dragged by its face, moved by the arrow keys), the look, the cover, the avatar,
// the status, Notes and Photo — each saved as it changes, only that part; a refusal said and put back; what a viewer
// who may not change it sees. The reckoning is lib/marketing/space.test.ts's; the database's
// tests/member-sql/validate-marketing-spaces.mjs.

const actions = vi.hoisted(() => ({ saveMktSpace: vi.fn(), acceptMktStage: vi.fn(), saveMktBuddy: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const bucket = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => bucket } }) }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/components/hrv/toast', () => ({ flash }))

import { BuddiesHere } from '../buddy/here'
import MySpace, { type MySpaceProps } from './MySpace'

const props = (over: Partial<MySpaceProps> = {}): MySpaceProps => ({
  name: 'Mei Ling', role: 'Videographer', letter: 'M', avatarBg: 'var(--mk-team-content-bg)', greeting: 'Good morning', first: 'Mei',
  plateLine: 'your plate is clear',
  tasks: { mine: [], assigned: [], pending: [] },
  week: [], plans: [], canEdit: true, space: spaceFromRow(null), trophies: null,
  buddy: buddyFromRow({ set: { on: true, who: ['tiger', 'pig'], names: { pig: 'Bao' } }, first: 'MEI', tasks: [] }), lobby: [], me: null, chat: chatListFromRow(null), chatWith: null, chatTasks: [], ...over,
})
/** What the database answers a save: the space with what was sent. */
const answer = (patch: Record<string, unknown>, base: Space = spaceFromRow(null)) =>
  ({ ok: true, space: { ...base, ...patch, saved: true } })
const tile = (id: string) => document.querySelector<HTMLElement>(`[data-tile="${id}"]`)
const root = () => document.querySelector<HTMLElement>('[data-bg]')

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  actions.saveMktSpace.mockImplementation(async (patch: Record<string, unknown>) => answer(patch))
  bucket.upload.mockResolvedValue({ data: { path: 'x' }, error: null })
  bucket.remove.mockResolvedValue({ data: [], error: null })
})
afterEach(() => vi.restoreAllMocks())

describe('My Space as its owner left it', () => {
  it('before the first save: the board as the page stood, the look its keys — each tile 12 px within its place', () => {
    render(<MySpace {...props()} />)
    expect([root()?.dataset.bg, root()?.dataset.accent, root()?.dataset.corners]).toEqual(['linen', 'orange', 'soft'])
    expect(['room', 'turn', 'waiting', 'delegated', 'week'].map(id => !!tile(id))).toEqual([true, false, false, false, true])
    expect(screen.getByRole('region', { name: 'Tasks' })).toBeTruthy()
    // The trophies and This week moved up into My turn's room beside the room.
    const trophies = tile('trophies') as HTMLElement
    expect([trophies.style.left, trophies.style.top, trophies.style.width, trophies.style.height]).toEqual(['50.000%', '0px', 'calc(25.000% - 12px)', '170px'])
    expect(tile('week')?.style.top).toBe('182px')
    expect(screen.getByText(/Good morning, Mei/)).toBeTruthy()
    expect(screen.queryByRole('complementary', { name: 'Edit layout' })).toBeNull()
  })

  it('a page drawn again by the server never takes back what was changed', () => {
    const { rerender } = render(<MySpace {...props()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Status' }), { target: { value: 'Shooting all day' } })
    rerender(<MySpace {...props({ space: spaceFromRow({ layout: [], status: 'Old words' }) })} />)
    expect((screen.getByRole('textbox', { name: 'Status' }) as HTMLInputElement).value).toBe('Shooting all day')
  })
})

describe('the words', () => {
  it('the status: saved once they stop typing — only it', async () => {
    render(<MySpace {...props()} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Status' }), { target: { value: 'Shoot' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Status' }), { target: { value: 'Shooting all day' } })
    expect(actions.saveMktSpace).not.toHaveBeenCalled()
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledWith({ status: 'Shooting all day' }), { timeout: 2000 })
    expect(actions.saveMktSpace).toHaveBeenCalledTimes(1)
  })

  it('notes: saved at once as they leave the box', async () => {
    render(<MySpace {...props({ space: spaceFromRow({ layout: [...DEFAULT_LAYOUT, { id: 'notes', x: 0, y: 364, w: 0.25, h: 182 }] }) })} />)
    const box = screen.getByRole('textbox', { name: 'Notes' })
    fireEvent.change(box, { target: { value: 'Call the Carres PIC' } })
    fireEvent.blur(box)
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledWith({ notes: 'Call the Carres PIC' }))
  })
})

describe('Edit layout', () => {
  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: /Edit layout/ }))
    return screen.getByRole('complementary', { name: 'Edit layout' })
  }

  it('the drawer: a tile added under the rest — saved with every kind the board has offered', async () => {
    render(<MySpace {...props()} />)
    const drawer = open()
    expect(screen.getByRole('button', { name: /Edit layout/ }).getAttribute('aria-pressed')).toBe('true')
    expect(within(drawer).getAllByRole('button').slice(0, 2).map(b => b.textContent)).toEqual(['📝Notes', '🖼️Photo'])
    fireEvent.click(within(drawer).getByRole('button', { name: /Notes/ }))
    expect(tile('notes')?.style.top).toBe('728px')
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    const sent = actions.saveMktSpace.mock.calls[0][0]
    expect(sent.layout.map((t: { id: string }) => t.id)).toEqual(['room', 'turn', 'pet', 'chat', 'waiting', 'delegated', 'trophies', 'lobby', 'week', 'notes'])
    expect(sent.tilesKnown).toEqual([...KINDS].sort())
  })

  it('✕ takes a tile off; the task tiles stay in what is saved (the database asks for them)', async () => {
    render(<MySpace {...props()} />)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Remove This week' }))
    expect(tile('week')).toBeNull()
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    expect(actions.saveMktSpace.mock.calls[0][0].layout.map((t: { id: string }) => t.id)).toEqual(['room', 'turn', 'pet', 'chat', 'waiting', 'delegated', 'trophies', 'lobby'])
  })

  it('dragged by its face: moved, drawn over the rest, saved when let go', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 500, top: 0, left: 0, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
    render(<MySpace {...props()} />)
    open()
    const face = screen.getByRole('button', { name: /^Trophies: move/ })
    fireEvent.pointerDown(face, { button: 0, clientX: 100, clientY: 100 })
    expect(tile('trophies')?.style.zIndex).toBe('500')
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: 140 })) })
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', {})) })
    expect([tile('trophies')?.style.left, tile('trophies')?.style.top]).toEqual(['60.000%', '40px'])
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    const sent = actions.saveMktSpace.mock.calls[0][0].layout
    expect(sent.at(-1)).toEqual({ id: 'trophies', x: 0.6, y: 40, w: 0.25, h: 182 })
    expect(sent.map((t: { id: string }) => t.id)).toEqual(['room', 'turn', 'pet', 'chat', 'waiting', 'delegated', 'lobby', 'week', 'trophies'])
  })

  it('the arrow keys move a tile; with Shift they size it', async () => {
    render(<MySpace {...props()} />)
    open()
    const face = screen.getByRole('button', { name: /^This week: move/ })
    fireEvent.keyDown(face, { key: 'ArrowLeft' })
    fireEvent.keyDown(face, { key: 'ArrowDown', shiftKey: true })
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    const week = actions.saveMktSpace.mock.calls[0][0].layout.find((t: { id: string }) => t.id === 'week')
    expect(week).toEqual({ id: 'week', x: 0.49, y: 182, w: 0.25, h: 194 })
  })

  it('the look — background, accent, corners — saved as keys at once; Reset puts back the board and the look', async () => {
    render(<MySpace {...props()} />)
    const drawer = open()
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Mint' }))
    expect(root()?.dataset.bg).toBe('mint')
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledWith({ theme: { bg: 'mint', accent: 'orange', corners: 'soft' } }))
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Blue' }))
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Round' }))
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenLastCalledWith({ theme: { bg: 'mint', accent: 'blue', corners: 'round' } }))
    expect([root()?.dataset.accent, root()?.dataset.corners]).toEqual(['blue', 'round'])
    fireEvent.click(within(drawer).getByRole('button', { name: 'Reset layout and theme' }))
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenLastCalledWith({ layout: withoutTaskTiles(DEFAULT_LAYOUT), theme: DEFAULT_THEME, tilesKnown: [...KINDS].sort() }))
    expect(root()?.dataset.bg).toBe('linen')
    fireEvent.click(within(drawer).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('complementary', { name: 'Edit layout' })).toBeNull()
  })

  it('a refused save is said, and what it changed put back', async () => {
    actions.saveMktSpace.mockResolvedValueOnce({ ok: false, reason: 'Changing your space is not open to your account.' })
    render(<MySpace {...props()} />)
    fireEvent.click(within(open()).getByRole('radio', { name: 'Sand' }))
    expect(root()?.dataset.bg).toBe('sand')
    await waitFor(() => expect(flash).toHaveBeenCalledWith('Changing your space is not open to your account.'))
    await waitFor(() => expect(root()?.dataset.bg).toBe('linen'))
  })
})

describe('the cover and the pictures', () => {
  const pick = (file: File) => fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [file] } })
  const png = (name: string) => new File(['png'], name, { type: 'image/png' })

  it('a preset cover: the four, the one shown ringed — chosen, the picture taken off', async () => {
    render(<MySpace {...props({ space: spaceFromRow({ layout: [], cover: 1, coverPath: 'space/00000000-0000-4000-8000-000000000001/beach.jpg' }) })} />)
    const cover = document.querySelector<HTMLElement>('[data-picture]') as HTMLElement
    expect(cover.style.backgroundImage).toContain('/files/marketing/space/00000000-0000-4000-8000-000000000001/beach.jpg')
    fireEvent.click(screen.getByRole('button', { name: /Change cover/ }))
    const dlg = screen.getByRole('dialog', { name: 'Change cover' })
    expect(within(dlg).getAllByRole('radio').map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false'])
    fireEvent.click(within(dlg).getByRole('radio', { name: 'Cover 3' }))
    expect(screen.queryByRole('dialog', { name: 'Change cover' })).toBeNull()
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledWith({ cover: 2, coverPath: null }))
    expect(document.querySelector('[data-cover="2"]')).toBeTruthy()
  })

  it('the avatar and the photo sent under space/ (a visitor sees the photo since ⑦-4) — each saved, then drawn', async () => {
    render(<MySpace {...props({ space: spaceFromRow({ layout: [...DEFAULT_LAYOUT, { id: 'photo', x: 0, y: 364, w: 0.25, h: 182 }] }) })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Change profile picture' }))
    pick(png('Me (1).PNG'))
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledTimes(1))
    const avatar = bucket.upload.mock.calls[0][0] as string
    expect(avatar).toMatch(/^space\/[0-9a-f-]{36}\/Me-1\.png$/)
    expect(actions.saveMktSpace).toHaveBeenCalledWith({ avatarPath: avatar })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change profile picture' }).querySelector('img')?.getAttribute('src')).toBe(`/files/marketing/${avatar}`))

    fireEvent.click(screen.getByRole('button', { name: 'Add a photo' }))
    pick(png('beach.png'))
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledTimes(2))
    const photo = bucket.upload.mock.calls[1][0] as string
    expect(photo).toMatch(/^space\/[0-9a-f-]{36}\/beach\.png$/)
    expect(actions.saveMktSpace).toHaveBeenLastCalledWith({ photoPath: photo })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change the photo' }).style.backgroundImage).toContain(`/files/marketing/${photo}`))
  })

  it('one picture at a time: while the avatar goes up, every button that picks one waits — never a click that does nothing', async () => {
    let arrive: (v: { data: { path: string }; error: null }) => void = () => {}
    bucket.upload.mockImplementationOnce(() => new Promise(res => { arrive = res }))
    render(<MySpace {...props({ space: spaceFromRow({ layout: [...DEFAULT_LAYOUT, { id: 'photo', x: 0, y: 364, w: 0.25, h: 182 }] }) })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Change profile picture' }))
    pick(png('me.png'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add a photo' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Add a photo' })).toHaveTextContent('Add a photo')
    expect(screen.getByRole('button', { name: /Change cover/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Change profile picture' })).toBeDisabled()

    arrive({ data: { path: 'x' }, error: null })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add a photo' })).toBeEnabled())
    expect(screen.getByRole('button', { name: /Change cover/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Change profile picture' })).toBeEnabled()
  })

  it('not an image: said, nothing sent; a save refused: the picture taken back out of the bucket', async () => {
    render(<MySpace {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Change profile picture' }))
    pick(new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' }))
    expect(flash).toHaveBeenCalledWith('A picture here is an image — PNG, JPG, WebP or GIF.')
    expect(bucket.upload).not.toHaveBeenCalled()

    actions.saveMktSpace.mockResolvedValueOnce({ ok: false, reason: 'That picture has not arrived — upload it again.' })
    fireEvent.click(screen.getByRole('button', { name: 'Change profile picture' }))
    pick(png('me.png'))
    await waitFor(() => expect(bucket.remove).toHaveBeenCalledWith([bucket.upload.mock.calls[0][0]]))
    expect(flash).toHaveBeenCalledWith('That picture has not arrived — upload it again.')
    expect(screen.getByRole('button', { name: 'Change profile picture' }).querySelector('img')).toBeNull()
  })
})

describe('someone who may only look', () => {
  it('no Edit layout, no box for the status (their words in quotes), no picture to change, notes read-only', () => {
    const space = spaceFromRow({ layout: [...DEFAULT_LAYOUT, { id: 'notes', x: 0, y: 364, w: 0.25, h: 182 }], status: 'Shooting all day', notes: 'Call PIC' })
    render(<MySpace {...props({ canEdit: false, space })} />)
    expect(screen.queryByRole('button', { name: /Edit layout/ })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Status' })).toBeNull()
    expect(screen.getByText('“Shooting all day”')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Change cover/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Change profile picture' })).toBeNull()
    expect((screen.getByRole('textbox', { name: 'Notes' }) as HTMLTextAreaElement).readOnly).toBe(true)
    expect(document.querySelector('input[type=file]')).toBeNull()
    expect(screen.queryByRole('button', { name: /Decorate/ })).toBeNull()
  })
})

// 2026-10-23 — ⑦-2: the room (its wall, its floor, its furniture), the pet's look and mood, the first visit's setup.
describe('the room', () => {
  const room = () => document.querySelector<HTMLElement>('[data-room]') as HTMLElement
  const decorate = () => {
    fireEvent.click(screen.getByRole('button', { name: /Decorate/ }))
    return screen.getByRole('complementary', { name: 'Edit layout' })
  }

  it('drawn on the board: the wall, the floor, the furniture, its name; 🎨 Decorate opens the drawer’s Room tab', () => {
    render(<MySpace {...props()} />)
    expect([room().dataset.wall, room().dataset.floor]).toEqual(['peach', 'oak'])
    expect(room().querySelectorAll('[title]').length).toBe(6)
    expect(screen.getByText('🏠 My room')).toBeTruthy()
    const drawer = decorate()
    expect(within(drawer).getByRole('tab', { name: '🎨 Room' }).getAttribute('aria-selected')).toBe('true')
    expect(within(drawer).queryByText('Your pet')).toBeNull()
    expect(screen.getByRole('button', { name: /Edit layout/ }).getAttribute('aria-pressed')).toBe('false')
  })

  it('a wall, a floor: drawn at once, kept once they settle — the room whole', async () => {
    render(<MySpace {...props()} />)
    const drawer = decorate()
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Night' }))
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Grass' }))
    expect([room().dataset.wall, room().dataset.floor]).toEqual(['night', 'grass'])
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    expect(actions.saveMktSpace).toHaveBeenCalledTimes(1)
    const sent = actions.saveMktSpace.mock.calls[0][0].room
    expect([sent.wall, sent.floor, sent.items.length]).toEqual(['night', 'grass', 6])
  })

  it('furniture added (picked), flipped, taken out', async () => {
    render(<MySpace {...props()} />)
    const drawer = decorate()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Add Sofa' }))
    expect(room().querySelectorAll('[title="Sofa"]').length).toBe(1)
    expect(within(drawer).getAllByText('Sofa')).toHaveLength(2) // the catalogue's, and the piece picked
    fireEvent.click(within(drawer).getByRole('button', { name: '⇋ Flip' }))
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    const sofa = actions.saveMktSpace.mock.calls[0][0].room.items.find((i: { k: string }) => i.k === 'sofa')
    expect(sofa.flip).toBe(-1)
    fireEvent.click(within(drawer).getByRole('button', { name: 'Remove' }))
    expect(room().querySelectorAll('[title="Sofa"]').length).toBe(0)
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(actions.saveMktSpace.mock.calls[1][0].room.items.some((i: { k: string }) => i.k === 'sofa')).toBe(false)
  })

  it('while decorating, a piece is dragged left or right — and kept when let go', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 400, top: 0, left: 0, right: 1000, bottom: 400, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
    render(<MySpace {...props()} />)
    decorate()
    const bed = room().querySelector<HTMLElement>('[title="Bed"]') as HTMLElement
    fireEvent.pointerDown(bed, { button: 0, clientX: 140 })
    act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 555 })) })
    act(() => { window.dispatchEvent(new MouseEvent('pointerup', {})) })
    expect(bed.style.left).toBe('56%')
    await waitFor(() => expect(actions.saveMktSpace).toHaveBeenCalled(), { timeout: 2000 })
    expect(actions.saveMktSpace.mock.calls[0][0].room.items.find((i: { k: string }) => i.k === 'bed').x).toBe(56)
  })
})

// 2026-12-23 — InHub's Working Buddies in the pet's place (user): their own tests are components/mkt/buddy's.
describe('the buddies and the trophies', () => {
  it('beside the avatar, in the room and on their own tile, by name; Choose opens their settings', () => {
    const opened = vi.fn()
    window.addEventListener('mkt:buddy-settings', opened)
    render(<MySpace {...props({ trophies: { trophyCount: 1, trophies: [{ track: 'TSK-CAR-2610-004', title: 'Price banner', at: '' }] } })} />)
    expect(screen.getByText('· with 大猫 · Bao')).toBeTruthy()
    expect([...(tile('room') as HTMLElement).querySelectorAll('img')].map(i => i.getAttribute('src'))).toEqual(['/buddies/tiger.webp', '/buddies/pig.webp'])
    const pet = within(tile('pet') as HTMLElement)
    expect(pet.getByText('大猫 · Bao')).toBeTruthy()
    expect(pet.getByText('The plate is empty')).toBeTruthy()
    fireEvent.click(pet.getByRole('button', { name: 'Choose' }))
    expect(opened).toHaveBeenCalledTimes(1)
    window.removeEventListener('mkt:buddy-settings', opened)
    expect(within(tile('trophies') as HTMLElement).getByRole('img', { name: 'TSK-CAR-2610-004 · Price banner' })).toBeTruthy()
  })

  it('no Choose where no buddies stand — another view’s shell, where nothing would open their settings (2026-12-24)', () => {
    render(<BuddiesHere.Provider value={false}><MySpace {...props()} /></BuddiesHere.Provider>)
    const pet = within(tile('pet') as HTMLElement)
    expect(pet.getByText('大猫 · Bao')).toBeTruthy()
    expect(pet.queryByRole('button', { name: 'Choose' })).toBeNull()
  })

  it('finished work counted on the plate; not shown: nobody in the room; someone who may only look cannot choose', () => {
    const work = [{ p: 'p1', i: 0, title: 'Reel', stage: 'Editing', due: null, days: 1, doneAt: new Date().toISOString(), mine: true }]
    const { unmount } = render(<MySpace {...props({ canEdit: false, buddy: buddyFromRow({ set: {}, tasks: work }) })} />)
    expect(within(tile('pet') as HTMLElement).getByText('🍰 1 snack on the plate')).toBeTruthy()
    expect(within(tile('pet') as HTMLElement).queryByRole('button')).toBeNull()
    unmount()
    render(<MySpace {...props({ buddy: buddyFromRow({ set: { on: false } }) })} />)
    expect(within(tile('pet') as HTMLElement).getByText('🐾 No buddies here')).toBeTruthy()
    expect((tile('room') as HTMLElement).querySelectorAll('img')).toHaveLength(0)
  })
})

describe('the lobby', () => {
  const MEI = '00000000-0000-4000-8000-000000000012', ALI = '00000000-0000-4000-8000-000000000013'
  const ali: LobbyMate = { staff: ALI, first: 'Ali', title: 'GRAPHIC DESIGNER', buddies: { who: ['rat'], names: { rat: 'Kopi' } } }
  const lobby = () => within(tile('lobby') as HTMLElement)

  it('the roster’s buddies by their owner’s name — one’s own as they are here, “(you)”, going nowhere; a teammate’s open their space', () => {
    render(<MySpace {...props({ me: MEI, first: 'Mei', lobby: [ali, { ...ali, staff: MEI, first: 'Mei', buddies: { who: ['ox'], names: {} } }] })} />)
    expect(lobby().getByText('🏛️ Lobby · 2')).toBeTruthy()
    expect(lobby().getAllByText(/^(Ali|Mei \(you\))$/).map(e => e.textContent)).toEqual(['Ali', 'Mei (you)'])
    expect(lobby().getByTitle('Kopi')).toBeTruthy()
    expect(lobby().getByTitle('大猫 · Bao')).toBeTruthy()
    expect(lobby().getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(["Visit Ali's space"])
    fireEvent.click(lobby().getByRole('button', { name: "Visit Ali's space" }))
    expect(router.push).toHaveBeenCalledWith(`/marketing?visit=${ALI}`)
  })

  it('somebody off the roster sees everybody else’s; an empty lobby says so', () => {
    const { unmount } = render(<MySpace {...props({ lobby: [ali] })} />)
    expect(lobby().getByText('🏛️ Lobby · 1')).toBeTruthy()
    expect(lobby().getByRole('button', { name: "Visit Ali's space" })).toBeTruthy()
    unmount()
    render(<MySpace {...props()} />)
    expect(lobby().getByText('Nobody here yet')).toBeTruthy()
  })
})

// 2026-10-24 — ⑦-3: the chat on one's own board, and the lobby's last message over its sender's buddies.
describe('the chat', () => {
  const MEI = '00000000-0000-4000-8000-000000000012', ALI = '00000000-0000-4000-8000-000000000013'
  const ali: LobbyMate = { staff: ALI, first: 'Ali', title: null, buddies: { who: ['rat'], names: {} } }
  const chat = chatListFromRow({ me: MEI, lobby: { last: { id: 4, from: ALI, first: 'Ali', body: 'Who has the moodboard?', at: '2026-10-24T01:12:00Z' }, unread: true },
    dms: [{ staff: ALI, first: 'Ali', title: 'GRAPHIC DESIGNER', last: null, unread: false }] })

  it('the chat tile — its tabs, the teammates to message; the lobby’s last word over its sender’s buddies', () => {
    render(<MySpace {...props({ me: MEI, chat, lobby: [ali] })} />)
    const tileChat = within(tile('chat') as HTMLElement)
    expect(tileChat.getAllByRole('tab').map(t => t.textContent)).toEqual(['💬 My chats', '🏛️ Lobby'])
    expect(tileChat.getByRole('button', { name: 'Ali' })).toBeTruthy()
    expect(within(tile('lobby') as HTMLElement).getByText('Who has the moodboard?')).toBeTruthy()
  })
})
