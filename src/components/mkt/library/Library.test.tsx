import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askOf, libAt, libIx, pageFromRow, treeFromRow, type LibAsk, type LibFile, type LibTree } from '@/lib/marketing/library'
import { sampleId, sampleLibList, sampleLibTree } from '@/test/mkt-sample-library'

// 2026-12-27 — the Library (Marketing View v2, note 14), walked on the handoff's own sample: company → folder → file, a
// file's window and what an AI reads in it, folders made, files moved, deleted and brought back, several at once, a
// company's page, what is deleted, and what each of them sends. What the database does with it:
// tests/member-sql/validate-marketing-library-folders.mjs; what is reckoned from the rows: lib/marketing/library.test.ts.

const act_ = vi.hoisted(() => Object.fromEntries([
  'prepareMktFiles', 'fileMktLib', 'readMktFile', 'newMktFolder', 'newMktFolders', 'usualMktFolders', 'editMktLib', 'moveMktLib', 'deleteMktLib', 'restoreMktLib', 'wipeMktLib', 'shareMktLib', 'stopMktLibShare',
  'saveMktCompany', 'newMktCompany', 'renameMktCompany', 'offerMktCompany', 'dropMktCompany',
].map(n => [n, vi.fn()])))
vi.mock('@/lib/marketing/library-actions', () => act_)
const attach = vi.hoisted(() => vi.fn())
vi.mock('@/lib/marketing/actions', () => ({ attachMktTaskFiles: attach }))
// The browser's own address, as Next hears it.
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  const ears = new Set<() => void>()
  const push = window.history.pushState.bind(window.history)
  window.history.pushState = (...a) => { push(...a); ears.forEach(f => f()) }
  window.addEventListener('popstate', () => ears.forEach(f => f()))
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(f => { ears.add(f); return () => { ears.delete(f) } }, () => window.location.search)) }
})
const read = vi.hoisted(() => ({ readList: vi.fn(), readTree: vi.fn(), readHistory: vi.fn() }))
vi.mock('./read', () => read)
const sent = vi.hoisted(() => ({ bring: vi.fn(), bringDress: vi.fn() }))
vi.mock('./send', () => ({ ...sent, LARGE: 40 * 1024 * 1024 }))
const zip = vi.hoisted(() => ({ saveFile: vi.fn(), saveZip: vi.fn() }))
vi.mock('./zip', () => zip)
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))

import { DropHost } from '../frame/Drop'
import Library from './Library'
import { letGo, useGoing } from './sending'
import { leaveWords, useUnsaved } from './unsaved'

const PHOTOS = sampleId('n2990.photo')
const [MAKOTO, FENRIR] = ['f057', 'f076'].map(sampleId)
const all = { edit: true, manage: true }
let gone: string[] = []
/** The page as the server sends it for an address; `as`: what the companies and folders are by then. */
function page(query = '', can = all, more: Partial<Parameters<typeof Library>[0]> = {}, as = (t: LibTree) => t) {
  const tree = as(treeFromRow(sampleLibTree({ gone })))
  const p = new URLSearchParams(query)
  const ix = libIx(tree)
  const ask = askOf(ix, libAt(ix, { co: p.get('co'), folder: p.get('folder'), bin: p.get('bin') }))
  const props = { sent: { tree, first: { ask, page: pageFromRow(sampleLibList(ask as never, { gone })) } }, can, list: false, first: '', open: null, ...more }
  return <DropHost><Library {...props} /></DropHost>
}
function draw(...[query = '', ...rest]: Parameters<typeof page>) {
  window.history.replaceState(null, '', `/marketing/library${query}`)
  return render(page(query, ...rest))
}
/** What the database has of its files by then. */
const now = (how: (f: LibFile) => LibFile) => read.readList.mockImplementation(async (ask: LibAsk) => {
  const p = pageFromRow(sampleLibList(ask as never, { gone }))
  return { ...p, files: p.files.map(how) }
})
/** A folder of 2990 Home's, as the database answers it. */
const MADE = { ok: true, folder: { id: 'd-cut', name: 'Cut-outs', color: 'oklch(0.62 0.13 20)', sub: 'co-2990', parent: null } }
const button = (name: string | RegExp, at: HTMLElement = document.body) => within(at).getByRole('button', { name })
const press = (el: HTMLElement) => act(async () => { fireEvent.click(el, { detail: 1 }) })
const key = (k: string, el: Element = document.activeElement ?? document.body) => act(async () => { fireEvent.keyDown(el, { key: k }) })
const said = () => screen.queryByRole('status')?.textContent ?? null
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-file]')]
const card = (name: string) => cards().find(c => within(c).queryByText(name))!
const dirs = () => [...document.querySelectorAll('[data-dir] b')].map(b => b.textContent)
const box = () => screen.getByRole('dialog')
const open = async (name: string) => { await press(card(name).querySelector<HTMLElement>('[data-do="open"]')!); return box() }
const pick = async (name: string | RegExp) => press(screen.queryByRole('menuitem', { name }) ?? screen.getByRole('option', { name }))
const written = (label: string) => (screen.queryByRole('textbox', { name: label }) as HTMLInputElement | null)?.value ?? null
/** What stands under words that were not saved. */
const nowThere = () => screen.queryByText('As it is now')?.nextElementSibling?.textContent ?? null
const type = async (label: string, v: string, end = 'Enter') => {
  const el = screen.getByRole('textbox', { name: label })
  await act(async () => { fireEvent.change(el, { target: { value: v } }) })
  await act(async () => { fireEvent.keyDown(el, { key: end }) })
}

beforeEach(() => {
  gone = []
  for (const f of [...Object.values(act_), attach, ...Object.values(sent), ...Object.values(zip)]) f.mockReset().mockResolvedValue({ ok: true })
  read.readList.mockReset().mockImplementation(async (ask: LibAsk) => pageFromRow(sampleLibList(ask as never, { gone })))
  read.readTree.mockReset().mockImplementation(async () => treeFromRow(sampleLibTree({ gone })))
  read.readHistory.mockReset().mockResolvedValue([{ id: 1, at: '20 Dec, 10:10', who: 'Mei', lines: ['Colour: Blue → Red'] }])
  act_.moveMktLib.mockResolvedValue({ ok: true, was: [{ id: MAKOTO, folder: PHOTOS, sub: null }] })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  // What stands beside the pages: words not saved, files on their way. One test's are not the next one's.
  const { result } = renderHook(() => ({ words: useUnsaved(), going: useGoing() }))
  act(() => {
    Object.keys(result.current.words).forEach(leaveWords)
    result.current.going.forEach(g => letGo(g.id))
  })
  cleanup()
})

describe('company, folder, file', () => {
  it('opens a company, then a folder, each at its address; back leads the same way', async () => {
    draw()
    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument()
    await press(button('Open 2990 Home, 46 files'))
    expect(window.location.search).toBe('?co=2990')
    expect(dirs()).toContain('Product photos')
    await press(button(/^Open Product photos/))
    expect(window.location.search).toBe(`?folder=${PHOTOS}`)
    await waitFor(() => expect(cards().length).toBe(23))
    await press(screen.getByRole('link', { name: 'Back to 2990 Home' }))
    expect(window.location.search).toBe('?co=2990')
    await press(button('Library'))
    expect([window.location.search, screen.getAllByRole('button', { name: /^Open .+ files$/ }).length > 6]).toEqual(['', true])
  })

  it('a search looks through all of it — the words on a picture too — and stays with the place it was made in', async () => {
    draw('?co=2990')
    const find = screen.getAllByRole('searchbox', { name: 'Search 2990 Home' })[0]
    await act(async () => { fireEvent.change(find, { target: { value: 'brand' } }) })
    await waitFor(() => expect(dirs()).toEqual(['Brand']))
    // Its folders are found on the page at once; the files are asked for once the typing rests.
    await waitFor(() => expect(read.readList).toHaveBeenLastCalledWith(expect.objectContaining({ in: 'find', q: 'brand', sub: 'co-2990' })))
    // What the other companies have of it is one press away.
    await waitFor(() => expect(button(/^In other companies/)).toBeInTheDocument())
    await press(button(/^Open Brand/))
    expect((screen.getAllByRole('searchbox')[0] as HTMLInputElement).value).toBe('')
    await act(async () => { window.history.back() })
    await waitFor(() => expect((screen.getAllByRole('searchbox')[0] as HTMLInputElement).value).toBe('brand'))
  })

  it('a folder of a thousand: two hundred of them, then the next as the end comes near — small pictures alone', async () => {
    const eyes: (() => void)[] = []
    vi.stubGlobal('IntersectionObserver', class { constructor(f: (x: { isIntersecting: boolean }[]) => void, o?: { rootMargin?: string }) { if (o?.rootMargin === '1200px') eyes.push(() => f([{ isIntersecting: true }])) } observe() {} unobserve() {} disconnect() {} })
    const some = pageFromRow(sampleLibList({ in: 'folder', folder: PHOTOS })).files
    const part = (from: number) => ({ total: 1000, others: 0, folders: [], files: Array.from({ length: 200 }, (_, i) => ({ ...some[i % some.length], id: `n${from + i}` })) })
    read.readList.mockImplementation(async (ask: LibAsk) => part(ask.from ?? 0))
    const tree = treeFromRow(sampleLibTree())
    draw(`?folder=${PHOTOS}`, all, { sent: { tree, first: { ask: askOf(libIx(tree), { t: 'dir', id: PHOTOS }), page: part(0) } } })
    expect(cards().length).toBe(200)
    await act(async () => eyes.at(-1)!())
    await waitFor(() => expect(cards().length).toBe(400))
    expect(read.readList).toHaveBeenLastCalledWith(expect.objectContaining({ in: 'folder', folder: PHOTOS, from: 200, take: 200 }))
    expect([...document.querySelectorAll('[data-file] img')].every(i => i.getAttribute('loading') === 'lazy')).toBe(true)
  })
})

describe('one file', () => {
  it('its window: the folder, who and when; Esc closes the list first, then the window, the focus back on the card', async () => {
    draw(`?folder=${PHOTOS}`)
    const w = await open('Makoto')
    expect(within(w).getByRole('heading', { name: 'Makoto' })).toBeInTheDocument()
    expect(within(w).getByText('Aina, 26 Nov · WEBP')).toBeInTheDocument()
    await press(button('Move', w))
    expect(screen.getByRole('listbox', { name: 'Move to' })).toBeInTheDocument()
    await key('Escape')
    expect([screen.queryByRole('listbox'), screen.queryByRole('dialog') !== null]).toEqual([null, true])
    await key('Escape')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Makoto, Photo')
  })

  it('a new name goes with the one it was read under; refused, it stands in its box again, to go over what is there now', async () => {
    draw(`?folder=${PHOTOS}`)
    const w = await open('Makoto')
    await press(within(w).getByRole('button', { name: 'Makoto' }))
    await type('Name', 'Makoto, clay')
    expect(act_.editMktLib).toHaveBeenCalledExactlyOnceWith(MAKOTO, { name: 'Makoto, clay' }, { name: 'Makoto' })
    expect(card('Makoto, clay')).toBeTruthy()
    // Esc leaves it as it was, and the window open.
    await press(within(box()).getByRole('button', { name: 'Makoto, clay' }))
    await type('Name', 'Never', 'Escape')
    expect([act_.editMktLib.mock.calls.length, screen.queryByRole('dialog') !== null]).toEqual([1, true])
    await press(button('Close', box()))
    await press(button('Fenrir', await open('Fenrir')))
    act_.editMktLib.mockResolvedValueOnce({ ok: false, reason: 'Mei changed this name just now.' })
    now(f => (f.id === FENRIR ? { ...f, name: 'Fenrir, oak' } : f))
    await type('Name', 'Mine')
    expect([said(), written('Name'), card('Mine')]).toEqual(['Mei changed this name just now.', 'Mine', undefined])
    await waitFor(() => expect(card('Fenrir, oak')).toBeTruthy())
    await type('Name', 'Mine')
    expect(act_.editMktLib).toHaveBeenLastCalledWith(FENRIR, { name: 'Mine' }, { name: 'Fenrir, oak' })
    expect([card('Mine') !== undefined, written('Name')]).toEqual([true, null])
  })

  it('moved: out of this folder at once, and Undo puts it back where the database says it was', async () => {
    draw(`?folder=${PHOTOS}`)
    await press(button('Move', await open('Makoto')))
    await pick('Brand')
    expect(act_.moveMktLib).toHaveBeenCalledExactlyOnceWith([{ id: MAKOTO, folder: sampleId('n2990.brand') }])
    expect([card('Makoto'), said()]).toEqual([undefined, 'Makoto is in Brand nowUndo'])
    await press(button('Undo'))
    await waitFor(() => expect(act_.moveMktLib).toHaveBeenLastCalledWith([{ id: MAKOTO, folder: PHOTOS, sub: null }]))
    expect(card('Makoto')).toBeTruthy()
  })

  it('deleted, and taken back; one an open task needs stays, and says which', async () => {
    draw(`?folder=${PHOTOS}`)
    await press(button('Delete', await open('Makoto')))
    expect(act_.deleteMktLib).toHaveBeenCalledExactlyOnceWith([MAKOTO])
    expect([card('Makoto'), said(), screen.queryByRole('dialog')]).toEqual([undefined, 'Makoto is deletedUndo', null])
    await press(button('Undo'))
    await waitFor(() => expect(act_.restoreMktLib).toHaveBeenCalledExactlyOnceWith([MAKOTO]))
    expect(card('Makoto')).toBeTruthy()
    const w = await open('AceCool')
    expect(within(w).getByRole('link', { name: 'Outlet year-end clearance banner' }).getAttribute('href')).toBe('/marketing/projects/TSK-2990-2612-009')
    await press(button('Delete', w))
    expect([act_.deleteMktLib.mock.calls.length, said(), card('AceCool') !== undefined]).toEqual([1, 'Still used in Outlet year-end clearance banner', true])
  })

  it('what an AI reads: green is what it has, a dashed place what it still needs, each corrected where it stands', async () => {
    draw(`?folder=${sampleId('n2990.video')}`)
    await press(button('What AI reads', await open('卷价格')))
    await waitFor(() => expect(within(box()).getByRole('heading', { name: 'AI sees only the cover' })).toBeInTheDocument())
    act_.editMktLib.mockResolvedValue({ ok: true, file: null })
    await press(within(box()).getByRole('button', { name: 'Add' }))
    await type('Script', 'Rolled price, one day only')
    expect(act_.editMktLib).toHaveBeenCalledExactlyOnceWith(expect.any(String), { script: 'Rolled price, one day only' }, { script: '' })
    expect(within(box()).getByRole('heading', { name: 'AI can read this' })).toBeInTheDocument()
    await press(within(box()).getByRole('button', { name: 'Back' }))
    expect(within(box()).getByRole('button', { name: 'Move' })).toBeInTheDocument()
  })

  // 2026-12-27, found by the review: a refusal, or a line that broke, threw away what was typed.
  describe('words a save did not take', () => {
    const ROLLED = 'Rolled price, one day only'
    const leaves = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    /** What an AI reads in a film that has no script yet, its box open. */
    const script = async () => {
      await press(button('What AI reads', await open('卷价格')))
      await waitFor(() => expect(within(box()).getByRole('heading', { name: 'AI sees only the cover' })).toBeInTheDocument())
      const add = within(box()).queryByRole('button', { name: 'Add' })
      if (add) await press(add)
    }
    const has = (words: string) => now(f => (f.name === '卷价格' && f.reads ? { ...f, reads: { ...f.reads, script: words }, known: !!words } : f))

    it('stand in their box again, beside what somebody else wrote; sent once more, they go over that', async () => {
      draw(`?folder=${sampleId('n2990.video')}`)
      await script()
      act_.editMktLib.mockResolvedValueOnce({ ok: false, reason: 'Mei changed this meanwhile.' })
      has('One day')
      await type('Script', ROLLED)
      expect([said(), written('Script')]).toEqual(['Mei changed this meanwhile.', ROLLED])
      await waitFor(() => expect(nowThere()).toBe('One day'))
      act_.editMktLib.mockResolvedValueOnce({ ok: true, file: null })
      await type('Script', ROLLED)
      expect(act_.editMktLib).toHaveBeenLastCalledWith(expect.any(String), { script: ROLLED }, { script: 'One day' })
      expect([written('Script'), within(box()).getByRole('button', { name: ROLLED }).title, nowThere()]).toEqual([null, 'Correct it', null])
    })

    it('the line broken: there again too — and in their place where only the answer was lost', async () => {
      draw(`?folder=${sampleId('n2990.video')}`)
      await script()
      act_.editMktLib.mockRejectedValue(new Error('Failed to fetch'))
      await type('Script', ROLLED)
      await waitFor(() => expect(written('Script')).toBe(ROLLED))
      expect([said(), nowThere()]).toEqual(['It could not be saved. Please try again.', null])
      has(ROLLED)
      await type('Script', ROLLED)
      await waitFor(() => expect(within(box()).getByRole('button', { name: ROLLED })).toBeInTheDocument())
      expect([said(), written('Script'), leaves()]).toEqual(['It is saved', null, true])
    })

    it('are found again after the window was closed over them, or the page left; leaving the portal asks first, Esc leaves them', async () => {
      const { unmount } = draw(`?folder=${sampleId('n2990.video')}`)
      await script()
      act_.editMktLib.mockResolvedValue({ ok: false, reason: 'It could not be saved. Please try again.' })
      await type('Script', ROLLED)
      expect(leaves()).toBe(false)
      await press(button('Close', box()))
      expect(screen.queryByRole('dialog')).toBeNull()
      unmount()
      draw(`?folder=${sampleId('n2990.video')}`)
      await script()
      expect(written('Script')).toBe(ROLLED)
      await key('Escape', screen.getByRole('textbox', { name: 'Script' }))
      expect([written('Script'), leaves(), act_.editMktLib.mock.calls.length, screen.queryByRole('dialog') !== null]).toEqual([null, true, 1, true])
    })

    it('a box nobody wrote in saves nothing: what an AI put there meanwhile stays', async () => {
      draw(`?folder=${sampleId('n2990.video')}`)
      await script()
      const film = pageFromRow(sampleLibList({ in: 'folder', folder: sampleId('n2990.video') })).files.find(f => f.name === '卷价格')!
      act_.readMktFile.mockResolvedValue({ ok: true, file: { ...film, known: true, asked: true, reads: { script: 'Three mattresses, rolled' } } })
      await press(button('Let AI read it', box()))
      expect(written('Script')).toBe('')
      await act(async () => { fireEvent.blur(screen.getByRole('textbox', { name: 'Script' })) })
      expect([act_.editMktLib.mock.calls.length, within(box()).getByRole('button', { name: 'Three mattresses, rolled' }).title]).toEqual([0, 'Correct it'])
    })
  })

  it('on a task: the open ones, its own company’s first', async () => {
    draw(`?folder=${PHOTOS}`)
    await press(button('Attach', await open('Makoto')))
    const options = screen.getAllByRole('option')
    expect(options[0].textContent).toContain('Outlet year-end clearance banner')
    await press(options[0])
    expect(attach).toHaveBeenCalledExactlyOnceWith('TSK-2990-2612-009', [MAKOTO])
    expect(said()).toBe('Makoto → Outlet year-end clearance banner')
    expect(within(box()).getByRole('link', { name: 'Outlet year-end clearance banner' })).toBeInTheDocument()
  })

  it('a guest’s link: how long it works, and the address on the clipboard', async () => {
    const copied = vi.fn()
    vi.stubGlobal('ClipboardItem', undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (w: string) => copied(w) } })
    act_.shareMktLib.mockResolvedValue({ ok: true, share: { kind: 'file', id: MAKOTO, code: 'a'.repeat(32), download: true, expiry: '7d', expires: '2026-12-31T01:00:00Z' } })
    draw(`?folder=${PHOTOS}`)
    await press(button('Share a link', await open('Makoto')))
    await pick('7 days')
    expect(act_.shareMktLib).toHaveBeenCalledExactlyOnceWith('file', MAKOTO, '7d', true)
    await waitFor(() => expect(said()).toBe('Link copied, it works for 7 days'))
    expect(copied.mock.lastCall![0]).toMatch(new RegExp(`/l/${'a'.repeat(32)}$`))
    // Live now: it can be stopped, and its downloads too.
    await press(button('Share a link', box()))
    await pick('Stop the link')
    expect(act_.stopMktLibShare).toHaveBeenCalledExactlyOnceWith('file', MAKOTO)
  })
})

// The user's own test, 27 Dec 2026 (9): a company that has stopped was still there to choose.
describe('a company that is closed', () => {
  const shut = (code: string) => (t: LibTree): LibTree => ({ ...t, subs: t.subs.map(c => (c.code === code ? { ...c, closed: true } : c)) })
  const offered = () => ['option', 'menuitem'].flatMap(r => screen.queryAllByRole(r)).map(x => x.getAttribute('aria-label') ?? x.textContent)
  it('has its page as before; a new folder, and what is saved from elsewhere, is not offered it', async () => {
    draw('', all, {}, shut('CAR'))
    expect(screen.getByRole('button', { name: /^Open Carres/ })).toBeInTheDocument()
    await press(button('New'))
    await pick('New folder')
    expect([offered().includes('Carres'), offered().includes('2990 Home')]).toEqual([false, true])
  })
  it('what lies in it still moves from folder to folder there, and out of it', async () => {
    draw(`?folder=${PHOTOS}`, all, {}, shut('2990'))
    await press(button('Move', await open('Makoto')))
    expect(offered()).toContain('Brand')
    // Found by its name too.
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'brand' } }) })
    expect(offered().some(x => /Brand/.test(x ?? ''))).toBe(true)
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: '' } }) })
    await pick('2990 Home')
    expect([offered().includes('2990 Home'), offered().includes('Carres')]).toEqual([false, true])
  })
})

describe('folders and several at once', () => {
  it('a new folder stands where the page is and asks its name; not made, what was typed stands there again', async () => {
    draw('?co=2990')
    await press(button('New'))
    await pick('New folder')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Folder name')
    act_.newMktFolder.mockResolvedValueOnce({ ok: false, reason: 'That folder is there already.' })
    await type('Folder name', 'Cut-outs')
    expect([said(), written('Folder name'), document.activeElement?.getAttribute('aria-label')]).toEqual(['That folder is there already.', 'Cut-outs', 'Folder name'])
    // Pressed into the search, it is tried once more; not made, it does not take them out of the search again.
    act_.newMktFolder.mockResolvedValueOnce({ ok: false, reason: 'That folder is there already.' })
    const find = screen.getAllByRole('searchbox')[0]
    await act(async () => find.focus())
    expect([act_.newMktFolder.mock.calls.length, written('Folder name'), document.activeElement === find]).toEqual([2, 'Cut-outs', true])
    act_.newMktFolder.mockResolvedValueOnce(MADE)
    await type('Folder name', 'Cut-outs')
    expect(act_.newMktFolder).toHaveBeenLastCalledWith('co-2990', null, 'Cut-outs')
    expect(dirs().filter(d => d === 'Cut-outs')).toEqual(['Cut-outs'])
  })

  it('a folder’s new name, refused, stands in its line of the list as it was typed', async () => {
    draw('?co=2990', all, { list: true })
    await press(button('More for Campaign'))
    await pick('Rename')
    act_.editMktLib.mockResolvedValueOnce({ ok: false, reason: 'That folder is there already.' })
    await type('Folder name', 'Brand')
    expect([said(), written('Folder name')]).toEqual(['That folder is there already.', 'Brand'])
    await type('Folder name', 'Brand days')
    expect(act_.editMktLib).toHaveBeenLastCalledWith(sampleId('n2990.camp'), { name: 'Brand days' }, { name: 'Campaign' })
    expect([written('Folder name'), screen.queryByRole('button', { name: 'Brand days' }) !== null]).toEqual([null, true])
  })

  it('a company without folders is offered the usual ones, and they can be taken back', async () => {
    act_.usualMktFolders.mockResolvedValue({ ok: true, ids: ['u1', 'u2'] })
    draw('?co=LUME')
    await press(button('Usual folders'))
    expect(dirs()).toEqual(['Character', 'Brand', 'Product photos', 'Ads & posters', 'Video', 'Storyboard', 'Campaign'])
    expect(said()).toBe('7 folders are addedUndo')
    await press(button('Undo'))
    await waitFor(() => expect(act_.usualMktFolders).toHaveBeenLastCalledWith('co-LUME', ['u1', 'u2']))
    expect(dirs()).toEqual([])
  })

  it('ticked, they go together; Esc takes the ticks back', async () => {
    draw(`?folder=${PHOTOS}`)
    for (const n of ['Fenrir', 'Aria']) await press(screen.getByRole('checkbox', { name: `Select ${n}` }))
    // While some are ticked, a press on another one ticks it.
    await press(button('Cody, Photo'))
    const bar = screen.getByRole('toolbar')
    expect(within(bar).getByText('3 selected')).toBeInTheDocument()
    await press(within(bar).getByRole('button', { name: 'Delete' }))
    expect(act_.deleteMktLib.mock.calls[0][0]).toHaveLength(3)
    expect([said(), cards().length]).toEqual(['3 files are deletedUndo', 20])
    await press(screen.getByRole('checkbox', { name: 'Select Trion' }))
    await key('Escape', document.body)
    expect(screen.queryByRole('toolbar')).toBeNull()
  })

  // 2026-12-27, found by the review: Undo put Tasks back as a folder like the others, and the next task made a second one.
  it('Tasks moved away and brought back is the folder of the tasks again', async () => {
    const TASKS = sampleId('n2990.camp')
    const was = [{ id: TASKS, folder: null, sub: 'co-2990', tasks: true }]
    act_.moveMktLib.mockResolvedValue({ ok: true, was })
    draw('?co=2990', all, {}, t => ({ ...t, folders: t.folders.map(d => (d.id === TASKS ? { ...d, name: 'Tasks', tasks: true } : d)) }))
    await press(button('More for Tasks'))
    await pick('Move')
    await pick('Brand')
    expect(act_.moveMktLib).toHaveBeenCalledExactlyOnceWith([{ id: TASKS, folder: sampleId('n2990.brand'), sub: 'co-2990' }])
    await press(button('Undo'))
    await waitFor(() => expect(act_.moveMktLib).toHaveBeenLastCalledWith(was))
    expect(dirs()).toContain('Tasks')
  })

  it('dragged onto a folder, it moves there', async () => {
    draw('?co=2990')
    const from = cards()[0]
    const to = [...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText('Campaign'))!
    const dataTransfer = { types: ['text/plain'], items: [], files: [], setData: vi.fn(), effectAllowed: '' }
    await act(async () => { fireEvent.dragStart(from, { dataTransfer }) })
    await act(async () => { fireEvent.dragOver(to, { dataTransfer }) })
    expect(to.dataset.into).toBeDefined()
    await act(async () => { fireEvent.drop(to, { dataTransfer }) })
    await act(async () => { fireEvent.dragEnd(from) })
    expect(act_.moveMktLib).toHaveBeenCalledExactlyOnceWith([{ id: from.dataset.file, folder: to.dataset.dir }])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // 27 Dec 2026: past four pixels a press is a drag to the browser, and no click comes.
  it('pressed by a hand that moves a little, a folder opens, and so does a file', async () => {
    draw('?co=2990')
    const dataTransfer = { types: ['text/plain'], items: [], files: [], setData: vi.fn(), effectAllowed: '' }
    const nudge = async (el: HTMLElement) => {
      document.elementFromPoint = () => el.querySelector('[data-do="open"]')
      await act(async () => { fireEvent.dragStart(el, { dataTransfer }) })
      await act(async () => { fireEvent.dragOver(el, { dataTransfer }) })
      await act(async () => { fireEvent.dragEnd(el, { dataTransfer }) })
    }
    await nudge([...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText('Product photos'))!)
    expect(window.location.search).toBe(`?folder=${PHOTOS}`)
    await waitFor(() => expect(cards().length).toBe(23))
    await nudge(card('Makoto'))
    expect(box()).toBeInTheDocument()
    expect(act_.moveMktLib).not.toHaveBeenCalled()
  })
})

const png = (n: string) => new File(['x'], n, { type: 'image/png' })

// 31 Dec 2026, the user, who had not found that a folder may stand in another: "this need to do like file in file, like google
// drive", "set in library can right click to have option to open new folder".
describe('something new, by a right click', () => {
  const EMPTY = { ...MADE.folder, tasks: false, n: 0, last: '', faces: [] }
  const withEmpty = (t: LibTree): LibTree => ({ ...t, folders: [...t.folders, EMPTY] })
  const right = (el: Element) => act(async () => { fireEvent.contextMenu(el, { button: 2, clientX: 40, clientY: 40 }) })
  const beside = () => document.querySelector('[data-mv-scroll]')!
  const lines = () => screen.queryAllByRole('menuitem').map(x => x.textContent)
  const dir = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText(name))!
  const at = () => [window.location.search, screen.getByRole('heading', { level: 1 }).textContent]
  beforeEach(() => { act_.newMktFolder.mockImplementation(async (sub: string, parent: string | null, name: string) => ({ ok: true, folder: { ...MADE.folder, id: `d-${name}`, name, sub, parent } })) })

  it.each([['its cards', false], ['the list', true]])('beside what is there, in %s: a new folder in this one, its name to be written', async (_, list) => {
    draw(`?folder=${PHOTOS}`, all, { list })
    await right(beside())
    expect(lines()).toEqual(['New folder', 'Upload files', 'Add a link'])
    await pick('New folder')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Folder name')
    await type('Folder name', 'Cut-outs')
    expect(act_.newMktFolder).toHaveBeenCalledExactlyOnceWith('co-2990', PHOTOS, 'Cut-outs')
    expect(dir('Cut-outs').dataset.dir).toBe('d-Cut-outs')
  })

  it('on a company’s page, at its top; over all of them it asks whose', async () => {
    draw('?co=2990')
    await right(beside())
    await pick('New folder')
    await type('Folder name', 'Cut-outs')
    expect(act_.newMktFolder).toHaveBeenLastCalledWith('co-2990', null, 'Cut-outs')
    cleanup()
    draw()
    await right(beside())
    await pick('New folder')
    await pick('Carres')
    expect(window.location.search).toBe('?co=CAR')
    await type('Folder name', 'Raya')
    expect(act_.newMktFolder).toHaveBeenLastCalledWith('co-CAR', null, 'Raya')
  })

  it('on a folder: one inside it, and the page goes there; on a company, at its top', async () => {
    draw('?co=2990')
    await right(dir('Brand'))
    expect(lines()[0]).toBe('New folder inside')
    await pick('New folder inside')
    expect([at()[1], written('Folder name')]).toEqual(['Brand', 'New folder'])
    await type('Folder name', 'Logos')
    expect(act_.newMktFolder).toHaveBeenCalledExactlyOnceWith('co-2990', sampleId('n2990.brand'), 'Logos')
    cleanup()
    draw()
    await right(document.querySelector('[data-co="co-CAR"]')!)
    await pick('New folder')
    expect([window.location.search, written('Folder name')]).toEqual(['?co=CAR', 'New folder'])
  })

  it('inside one that is still being made: it opens once it is there, the name to be written', async () => {
    let says: (r: unknown) => void = () => undefined
    act_.newMktFolder.mockImplementationOnce(() => new Promise(r => { says = r }))
    draw('?co=2990')
    await press(button('New folder'))
    await type('Folder name', 'Cut-outs')
    await right(dir('Cut-outs'))
    await pick('New folder inside')
    expect([at()[0], written('Folder name')]).toEqual(['?co=2990', null])
    await act(async () => says(MADE))
    expect([at(), written('Folder name')]).toEqual([['?folder=d-cut', 'Cut-outs'], 'New folder'])
    await type('Folder name', 'Clay')
    expect(act_.newMktFolder).toHaveBeenLastCalledWith('co-2990', 'd-cut', 'Clay')
  })

  it('a folder with nothing in it has a place for both: a new folder, and files', async () => {
    draw('?folder=d-cut', all, {}, withEmpty)
    await waitFor(() => expect(button(/^Upload/)).toBeInTheDocument())
    await press(button('New folder'))
    await type('Folder name', 'Clay')
    expect(act_.newMktFolder).toHaveBeenCalledExactlyOnceWith('co-2990', 'd-cut', 'Clay')
    // One with files of its own as well, and one with folders alone.
    cleanup()
    draw(`?folder=${PHOTOS}`)
    expect([button('New folder'), button('Upload')]).toHaveLength(2)
    cleanup()
    draw('?folder=d-cut', all, {}, t => ({ ...t, folders: [...t.folders, EMPTY, { ...EMPTY, id: 'd-clay', name: 'Clay', parent: 'd-cut' }] }))
    expect([dirs(), [button('New folder'), button('Upload')].length]).toEqual([['Clay'], 2])
  })

  it('the bar, a box one writes in, what was deleted, and whoever may only look keep the browser’s own', async () => {
    draw(`?folder=${PHOTOS}`)
    await right(screen.getByRole('heading', { level: 1 }))
    await right(screen.getAllByRole('searchbox')[0])
    expect(lines()).toEqual([])
    cleanup()
    draw('?bin=1')
    await right(beside())
    expect(lines()).toEqual([])
    cleanup()
    draw(`?folder=${PHOTOS}`, { edit: false, manage: false })
    await right(beside())
    expect([lines(), screen.queryByRole('button', { name: 'New folder' })]).toEqual([[], null])
  })

  it('far down, the folders between are behind one sign, and one is one press away', async () => {
    const way = ['One', 'Two', 'Three', 'Four'].map((name, i) => ({ ...EMPTY, id: `d-${i + 1}`, name, parent: i ? `d-${i}` : null }))
    draw('?folder=d-4', all, {}, t => ({ ...t, folders: [...t.folders, ...way] }))
    const bar = document.querySelector('header')!
    expect(within(bar).queryAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent).slice(0, 4)).toEqual(['Library', '2990 Home', 'Folders between', 'Three'])
    await press(within(bar).getByRole('button', { name: 'Folders between' }))
    expect(lines()).toEqual(['One', 'Two'])
    await pick('One')
    expect(at()).toEqual(['?folder=d-1', 'One'])
  })
})

// The same day: a folder let go on the page was refused — "Open that folder and drop its files".
describe('a folder from the disk', () => {
  type Made = File | { [name: string]: readonly Made[] }
  const entry = (x: Made): unknown => (x instanceof File ? { name: x.name, isFile: true, isDirectory: false, file: (yes: (f: File) => void) => yes(x) } : (() => {
    const [[name, inside]] = Object.entries(x)
    const left = inside.map(entry)
    return { name, isFile: false, isDirectory: true, createReader: () => ({ readEntries: (yes: (l: unknown[]) => void) => yes(left.splice(0)) }) }
  })())
  const held = (...list: Made[]) => ({ types: ['Files'], files: [], items: list.map(x => { const e = entry(x); return { kind: 'file', webkitGetAsEntry: () => e } }) })
  const drop = (to: Element, ...list: Made[]) => act(async () => { fireEvent.drop(to, { dataTransfer: held(...list) }); await new Promise(r => setTimeout(r, 5)) })
  const beside = () => document.querySelector('[data-mv-scroll]')!
  const dir = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText(name))!
  /** The database makes them, or finds the ones there are. */
  const makes = (known: Record<string, string> = {}) => act_.newMktFolders.mockImplementation(async (sub: string, parent: string | null, ways: string[][]) => ({
    ok: true, folders: ways.map(w => { const k = w.join('/'); const up = w.slice(0, -1).join('/'); return { id: known[k] ?? `d-${k}`, name: w.at(-1), color: 'oklch(0.62 0.13 85)', sub, parent: up ? known[up] ?? `d-${up}` : parent } }),
  }))
  const goes = () => {
    sent.bring.mockImplementation(async (list: File[]) => list.map(f => ({ ok: true, file: { name: f.name, path: 'library/k/a.png' } })))
    act_.fileMktLib.mockImplementation(async (folder: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ ...pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0], id: `up ${f.name}`, folder, name: f.name })) }))
  }
  const SOFA: Made = { 'Sofa 2026': [png('Brief.png'), { Makoto: [png('1.png'), png('2.png')] }, { Empty: [] }] }
  const filed = () => act_.fileMktLib.mock.calls.map(([to, l]) => [to, l.map((f: { name: string }) => f.name)])

  it('goes in as it stands there, folders in folders, each file in its own', async () => {
    makes()
    goes()
    draw(`?folder=${PHOTOS}`)
    await drop(beside(), SOFA)
    expect(act_.newMktFolders).toHaveBeenCalledExactlyOnceWith('co-2990', PHOTOS, [['Sofa 2026'], ['Sofa 2026', 'Empty'], ['Sofa 2026', 'Makoto']])
    await waitFor(() => expect(said()).toBe('3 files saved in Sofa 2026'))
    expect(filed()).toEqual([['d-Sofa 2026', ['Brief']], ['d-Sofa 2026/Makoto', ['1', '2']]])
    expect(dir('Sofa 2026').textContent).toContain('3')
    await press(button(/^Open Sofa 2026/))
    expect([window.location.search, dirs()]).toEqual(['?folder=d-Sofa+2026', ['Empty', 'Makoto']])
  })

  it('it stands there at once, and turns while something is on its way into it', async () => {
    let says: () => void = () => undefined
    goes()
    makes()
    const answer = act_.newMktFolders.getMockImplementation()!
    act_.newMktFolders.mockImplementationOnce((...a: unknown[]) => new Promise(r => { says = () => r((answer as (...x: unknown[]) => unknown)(...a)) }))
    draw(`?folder=${PHOTOS}`)
    await drop(beside(), SOFA)
    expect([said(), dir('Sofa 2026').getAttribute('aria-busy'), sent.bring.mock.calls.length]).toEqual(['Sending 3 files', 'true', 0])
    await act(async () => says())
    await waitFor(() => expect(dir('Sofa 2026').getAttribute('aria-busy')).toBeNull())
  })

  it('on a company it stands at its top; over all of them it asks where, and may stand at the top there', async () => {
    makes()
    draw('?co=2990')
    await drop(beside(), { Raya: [] })
    expect(act_.newMktFolders).toHaveBeenLastCalledWith('co-2990', null, [['Raya']])
    await waitFor(() => expect(said()).toBe('Raya is added'))
    cleanup()
    draw()
    await drop(beside(), { Raya: [] })
    expect(screen.getByText('Save Raya to')).toBeInTheDocument()
    await pick('Carres')
    await pick('Top level')
    expect(act_.newMktFolders).toHaveBeenLastCalledWith('co-CAR', null, [['Raya']])
    expect(window.location.search).toBe('?co=CAR')
  })

  it('one that is there by that name is the one: what is new goes into it', async () => {
    const BRAND = sampleId('n2990.brand')
    makes({ brand: BRAND })
    goes()
    draw('?co=2990')
    await drop(beside(), { brand: [png('Logo.png')] })
    // Nothing to make: the file goes into it.
    await waitFor(() => expect(filed()).toEqual([[BRAND, ['Logo']]]))
    expect([act_.newMktFolders.mock.calls.length, dirs().filter(d => /^brand$/i.test(d ?? ''))]).toEqual([0, ['Brand']])
  })

  it('files beside it in the hand go with it into a folder', async () => {
    makes()
    goes()
    draw('?co=2990')
    await drop(dir('Campaign'), { Raya: [png('1.png')] }, png('Loose.png'))
    await waitFor(() => expect(said()).toBe('2 files saved'))
    expect(filed()).toEqual([[sampleId('n2990.camp'), ['Loose']], ['d-Raya', ['1']]])
    expect(window.location.search).toBe(`?folder=${sampleId('n2990.camp')}`)
  })

  it('not made: it is gone again, nothing of it was sent, and one press tries once more', async () => {
    goes()
    act_.newMktFolders.mockResolvedValueOnce({ ok: false, reason: 'Folders go 20 deep at most.' })
    draw(`?folder=${PHOTOS}`)
    await drop(beside(), SOFA)
    await waitFor(() => expect(said()).toBe('Folders go 20 deep at most.Try again'))
    expect([dirs().includes('Sofa 2026'), sent.bring.mock.calls.length, screen.queryByRole('button', { name: /^Send .+ again$/ })]).toEqual([false, 0, null])
    makes()
    await press(button('Try again'))
    await waitFor(() => expect(said()).toBe('3 files saved in Sofa 2026'))
  })

  it('a file of it that did not arrive is said, and shown where it waits', async () => {
    makes()
    sent.bring.mockImplementation(async (list: File[]) => list.map(() => ({ ok: false, reason: 'The line broke' })))
    draw(`?folder=${PHOTOS}`)
    await drop(beside(), { Raya: [png('1.png')] })
    await waitFor(() => expect(said()).toBe('1 did not arriveShow'))
    await press(button('Show'))
    expect([window.location.search, button('Send 1 again')]).toEqual(['?folder=d-Raya', expect.anything()])
  })

  it('picked in the browser’s own window: only where there is one to pick a folder in', async () => {
    makes()
    goes()
    Object.defineProperty(HTMLInputElement.prototype, 'webkitdirectory', { configurable: true, value: false, writable: true })
    try {
      draw(`?folder=${PHOTOS}`)
      await press(button('New'))
      expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['New folder', 'Upload files', 'Upload folder', 'Add a link'])
      const input = screen.getByLabelText('Upload folder', { selector: 'input' })
      expect(input.hasAttribute('webkitdirectory')).toBe(true)
      const file = Object.defineProperty(png('1.png'), 'webkitRelativePath', { value: 'Raya/Shoot/1.png' })
      await act(async () => { fireEvent.change(input, { target: { files: [file] } }) })
      expect(act_.newMktFolders).toHaveBeenCalledExactlyOnceWith('co-2990', PHOTOS, [['Raya'], ['Raya', 'Shoot']])
      await waitFor(() => expect(filed()).toEqual([['d-Raya/Shoot', ['1']]]))
    } finally {
      delete (HTMLInputElement.prototype as { webkitdirectory?: unknown }).webkitdirectory
    }
  })
})

// 27 Dec 2026, the user, testing it live: a new folder does not open until the page is loaded again. Between Enter and the
// database's answer its card stood there deaf, and what was asked of it was lost without a word.
describe('a folder just made', () => {
  const [CAMP, BRAND] = ['n2990.camp', 'n2990.brand'].map(sampleId)
  /** The database takes its time over the next one: what it answers, when it is let. */
  const slow = (fn = act_.newMktFolder) => {
    let done: { yes: (r: unknown) => void; no: (e: Error) => void } | undefined
    fn.mockImplementationOnce(() => new Promise((yes, no) => { done = { yes, no } }))
    return { says: (r: unknown = MADE) => act(async () => done!.yes(r)), breaks: () => act(async () => done!.no(new Error('Failed to fetch'))) }
  }
  const make = async (name = 'Cut-outs') => { await press(button('New folder')); await type('Folder name', name) }
  const dir = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText(name))!
  const at = () => [window.location.search, screen.getByRole('heading', { level: 1 }).textContent]
  /** What the browser does as the page is closed or loaded again: whether it asks first. */
  const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  const goes = () => {
    sent.bring.mockImplementation(async (list: File[]) => list.map(f => ({ ok: true, file: { name: f.name, path: 'library/k/a.png' } })))
    act_.fileMktLib.mockImplementation(async (folder: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ ...pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0], id: `up ${f.name}`, folder, name: f.name })) }))
  }
  /** The usual folders of Lumen Café, as the database has them once they are made. */
  const withUsual = (t: LibTree): LibTree => ({ ...t, folders: [...t.folders, ...t.usual.map(u => ({ ...MADE.folder, id: `d-${u.name}`, sub: 'co-LUME', name: u.name, tasks: false, n: 0, last: '', faces: [] }))] })
  const held = (files: File[] = []) => ({ types: files.length ? ['Files'] : ['text/plain'], items: [], files, setData: vi.fn(), effectAllowed: '' })
  const drag = async (from: HTMLElement | null, to: HTMLElement, dataTransfer = held()) => {
    if (from) await act(async () => { fireEvent.dragStart(from, { dataTransfer }) })
    await act(async () => { fireEvent.dragOver(to, { dataTransfer }) })
    await act(async () => { fireEvent.drop(to, { dataTransfer }) })
  }

  it.each([['its cards', false], ['the list', true]])('pressed in %s before the database has it, it opens once it has', async (_, list) => {
    const made = slow()
    draw('?co=2990', all, { list })
    if (list) { await press(button('New')); await pick('New folder'); await type('Folder name', 'Cut-outs') } else await make()
    const el = dir('Cut-outs')
    await press(within(el).getByRole('button', { name: list ? 'Cut-outs' : /^Open Cut-outs/ }))
    expect([at()[0], el.getAttribute('aria-busy')]).toEqual(['?co=2990', 'true'])
    await made.says()
    expect(at()).toEqual(['?folder=d-cut', 'Cut-outs'])
    expect(read.readList).toHaveBeenLastCalledWith(expect.objectContaining({ in: 'folder', folder: 'd-cut' }))
  })

  it('pressed elsewhere meanwhile, the page stays where that led', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    await press(button(/^Open Cut-outs/))
    await press(button(/^Open Product photos/))
    await made.says()
    expect(at()).toEqual([`?folder=${PHOTOS}`, 'Product photos'])
  })

  it('two made one after the other: each is itself', async () => {
    const [one, two] = [slow(), slow()]
    draw('?co=2990')
    await make('One')
    await make('Two')
    await press(button(/^Open Two/))
    await one.says({ ok: true, folder: { ...MADE.folder, id: 'd-one', name: 'One' } })
    expect([at()[0], dirs().filter(d => d === 'One' || d === 'Two')]).toEqual(['?co=2990', ['One', 'Two']])
    await two.says({ ok: true, folder: { ...MADE.folder, id: 'd-two', name: 'Two' } })
    expect(at()).toEqual(['?folder=d-two', 'Two'])
  })

  it('what is asked of it meanwhile is drawn at once, and done to it once it is there', async () => {
    const made = slow()
    act_.shareMktLib.mockResolvedValue({ ok: true, share: { kind: 'folder', id: 'd-cut', code: 'c'.repeat(32), download: true, expiry: '7d', expires: null } })
    draw('?co=2990')
    await make()
    const el = dir('Cut-outs')
    // Another folder into it, a new name, a guest's link.
    await drag(dir('Campaign'), el)
    expect([dirs().includes('Campaign'), said()]).toEqual([false, 'Campaign is in Cut-outs nowUndo'])
    await press(button('More for Cut-outs'))
    await pick('Rename')
    await type('Folder name', 'Clay')
    expect(dirs()).toContain('Clay')
    await press(button('More for Clay'))
    await pick('Share a link')
    await pick('7 days')
    expect([act_.moveMktLib, act_.editMktLib, act_.shareMktLib].map(f => f.mock.calls.length)).toEqual([0, 0, 0])
    await made.says()
    expect(act_.moveMktLib).toHaveBeenCalledExactlyOnceWith([{ id: CAMP, folder: 'd-cut', sub: 'co-2990' }])
    expect(act_.editMktLib).toHaveBeenCalledExactlyOnceWith('d-cut', { name: 'Clay' }, { name: 'Cut-outs' })
    expect(act_.shareMktLib).toHaveBeenCalledExactlyOnceWith('folder', 'd-cut', '7d', true)
    // The same card, by the new name: nothing blinked, and Campaign stands in it.
    expect([dir('Clay') === el, el.dataset.dir, dirs().filter(d => d === 'Cut-outs' || d === 'Clay')]).toEqual([true, 'd-cut', ['Clay']])
    await press(button(/^Open Clay/))
    expect([at(), dirs()]).toEqual([['?folder=d-cut', 'Clay'], ['Campaign']])
  })

  it('files dropped on it go into it, and the page with them', async () => {
    const made = slow()
    goes()
    draw('?co=2990')
    await make()
    expect(asks()).toBe(false)
    await drag(null, dir('Cut-outs'), held([png('Lobby.png')]))
    // On their way from now on: whoever loads the page again is asked first.
    expect([sent.bring.mock.calls.length, asks()]).toEqual([0, true])
    await made.says()
    await waitFor(() => expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith('d-cut', [expect.objectContaining({ name: 'Lobby' })]))
    expect(at()).toEqual(['?folder=d-cut', 'Cut-outs'])
  })

  it('dragged, or its menu open, as the answer comes: the same folder still', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    const el = dir('Cut-outs')
    await act(async () => { fireEvent.dragStart(el, { dataTransfer: held() }) })
    await press(button('More for Cut-outs'))
    await made.says()
    // On itself it cannot be let go.
    await act(async () => { fireEvent.dragOver(el, { dataTransfer: held() }) })
    expect(el.dataset.into).toBeUndefined()
    await drag(null, dir('Brand'))
    expect(act_.moveMktLib).toHaveBeenCalledExactlyOnceWith([{ id: 'd-cut', folder: BRAND, sub: 'co-2990' }])
    await press(button('Undo'))
    expect(dirs()).toContain('Cut-outs')
    await pick('Delete')
    expect(act_.deleteMktLib).toHaveBeenCalledExactlyOnceWith(['d-cut'])
  })

  it('deleted and taken back before it was made: made, deleted, put back', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    await press(button('More for Cut-outs'))
    await pick('Delete')
    expect([dirs().includes('Cut-outs'), said()]).toEqual([false, 'Cut-outs is deletedUndo'])
    await press(button('Undo'))
    expect([dirs().includes('Cut-outs'), act_.deleteMktLib.mock.calls.length]).toEqual([true, 0])
    await made.says()
    expect(act_.deleteMktLib).toHaveBeenCalledExactlyOnceWith(['d-cut'])
    await waitFor(() => expect(act_.restoreMktLib).toHaveBeenCalledExactlyOnceWith(['d-cut']))
    expect(dirs()).toContain('Cut-outs')
  })

  it('not made: what waited for it is let go, and says so; its name stands in the box again', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    await drag(dir('Campaign'), dir('Cut-outs'))
    await drag(null, dir('Cut-outs'), held([png('Lobby.png')]))
    await made.says({ ok: false, reason: 'Folders go 8 deep at most.' })
    await waitFor(() => expect(said()).toBe('Lobby did not arrive'))
    expect([at()[0], written('Folder name'), dirs().includes('Campaign'), act_.moveMktLib.mock.calls.length, sent.bring.mock.calls.length]).toEqual(['?co=2990', 'Cut-outs', true, 0, 0])
  })

  it('…and its files stand where it was to stand: sent again, they ask where', async () => {
    const made = slow()
    goes()
    draw('?co=2990')
    await make()
    await drag(null, dir('Cut-outs'), held([png('Lobby.png'), png('Hall.png')]))
    await made.says({ ok: false, reason: 'Folders go 8 deep at most.' })
    await type('Folder name', 'Cut-outs', 'Escape')
    await press(button('Leave Hall'))
    await press(button('Send Lobby again'))
    expect(screen.getByText('Save 1 file to')).toBeInTheDocument()
    await pick('Brand')
    await waitFor(() => expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith(BRAND, [expect.objectContaining({ name: 'Lobby' })]))
    expect(at()).toEqual([`?folder=${BRAND}`, 'Brand'])
    expect(screen.queryByRole('button', { name: /^Send .+ again$/ })).toBeNull()
  })

  // Found by the review of 27 Dec: the menu held the passing name, no box came, and nothing could be dragged any more.
  it('its menu open as the answer comes, Rename opens its box; refused, what was typed stands there again', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    await press(button('More for Cut-outs'))
    await made.says()
    await pick('Rename')
    expect(written('Folder name')).toBe('Cut-outs')
    await type('Folder name', 'Clay', 'Escape')
    expect(dir('Brand').getAttribute('draggable')).toBe('true')
    // Named anew before it was made, and refused after.
    const next = slow()
    await make('Two')
    await press(button('More for Two'))
    await pick('Rename')
    act_.editMktLib.mockResolvedValueOnce({ ok: false, reason: 'That folder is there already.' })
    await type('Folder name', 'Three')
    await next.says({ ok: true, folder: { ...MADE.folder, id: 'd-two', name: 'Two' } })
    await waitFor(() => expect([said(), written('Folder name')]).toEqual(['That folder is there already.', 'Three']))
  })

  it('left with the browser’s Back while it is made, nobody is pulled into it', async () => {
    const made = slow()
    draw()
    await press(button('Open 2990 Home, 46 files'))
    await make()
    await press(button(/^Open Cut-outs/))
    await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 30)) })
    await made.says()
    expect(at()).toEqual(['', 'Library'])
  })

  // The second look at it, 27 Dec: only a move inside the Library was heard.
  it('…nor from another page, before this one is off the screen', async () => {
    const made = slow()
    draw('?co=2990')
    await make()
    await press(button(/^Open Cut-outs/))
    await act(async () => { window.history.replaceState(null, '', '/marketing/calendar'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await made.says()
    expect(window.location.pathname + window.location.search).toBe('/marketing/calendar')
  })

  it.each([['written', 'Enter', 'Clay'], ['half written', null, 'Cut-outs']])('refused with a new name %s over it: the box stands there again', async (_, end, stands) => {
    const made = slow()
    draw('?co=2990')
    await make()
    await press(button('More for Cut-outs'))
    await pick('Rename')
    if (end) await type('Folder name', 'Clay', end)
    else await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Folder name' }), { target: { value: 'Cla' } }) })
    await made.says({ ok: false, reason: 'Folders go 8 deep at most.' })
    expect([written('Folder name'), said(), act_.editMktLib.mock.calls.length]).toEqual([stands, 'Folders go 8 deep at most.', 0])
    act_.newMktFolder.mockResolvedValueOnce(MADE)
    await type('Folder name', stands)
    expect(act_.newMktFolder).toHaveBeenLastCalledWith('co-2990', null, stands)
  })

  it('a link added to one that is then refused is said, and saved elsewhere with a press', async () => {
    const made = slow()
    goes()
    draw('?co=2990')
    await press(button('New'))
    await pick('New folder')
    await type('Folder name', 'Cut-outs')
    await press(button('New'))
    await pick('Add a link')
    await type('Paste a link', 'drive.google.com/x')
    await pick('Cut-outs')
    await made.says({ ok: false, reason: 'Folders go 8 deep at most.' })
    await waitFor(() => expect(said()).toBe('Google Drive was not addedSave it elsewhere'))
    await type('Folder name', 'Cut-outs', 'Escape')
    expect(act_.fileMktLib).not.toHaveBeenCalled()
    await press(button('Save it elsewhere'))
    expect(screen.queryByRole('option', { name: 'Cut-outs' })).toBeNull()
    await pick('Brand')
    expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith(BRAND, [{ name: 'Google Drive', url: 'https://drive.google.com/x' }])
  })

  it('only its answer lost: it is looked for, and never made twice', async () => {
    vi.useFakeTimers()
    try {
      const there = (on: boolean) => read.readTree.mockImplementation(async () => { const t = treeFromRow(sampleLibTree()); return on ? { ...t, folders: [...t.folders, { ...MADE.folder, tasks: false, n: 0, last: '', faces: [] }] } : t })
      const rest = () => act(async () => { await vi.advanceTimersByTimeAsync(1500) })
      draw('?co=2990')
      act_.newMktFolder.mockRejectedValueOnce(new Error('Failed to fetch'))
      there(true)
      await make()
      await press(button(/^Open Cut-outs/))
      await rest()
      expect([at(), said(), act_.newMktFolder.mock.calls.length]).toEqual([['?folder=d-cut', 'Cut-outs'], null, 1])
      // Not there yet as it looked: the name in its box — and there by the time it is sent once more.
      cleanup()
      draw('?co=2990')
      act_.newMktFolder.mockRejectedValueOnce(new Error('Failed to fetch'))
      there(false)
      await make()
      await rest()
      expect([said(), written('Folder name')]).toEqual(['It could not be saved. Please try again.', 'Cut-outs'])
      there(true)
      await type('Folder name', 'Cut-outs')
      expect([act_.newMktFolder.mock.calls.length, dir('Cut-outs').dataset.dir]).toEqual([2, 'd-cut'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays, however long the page takes to be drawn again', async () => {
    vi.useFakeTimers()
    try {
      act_.newMktFolder.mockResolvedValueOnce(MADE)
      draw('?co=2990')
      await make()
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      expect(dirs()).toContain('Cut-outs')
    } finally {
      vi.useRealTimers()
    }
  })

  // Found by the review of 27 Dec: the page drawn again before they were told apart took them away, with what waited.
  it.each([['the page drawn again first', false], ['told by that page alone', true]])('the usual folders, %s: the one pressed opens', async (_, unread) => {
    const usual = slow(act_.usualMktFolders)
    read.readTree.mockImplementation(() => (unread ? Promise.resolve(null) : new Promise(() => undefined)))
    const view = draw('?co=LUME')
    await press(button('Usual folders'))
    await press(button(/^Open Brand/))
    if (unread) await usual.says({ ok: true, ids: ['d-Brand'] })
    await act(async () => view.rerender(page('?co=LUME', all, {}, withUsual)))
    expect([dirs().length, at()[0]]).toEqual(unread ? [0, '?folder=d-Brand'] : [7, '?co=LUME'])
    if (!unread) await usual.says({ ok: true, ids: ['d-Brand'] })
    expect(at()[0]).toBe('?folder=d-Brand')
  })

  // The second look: a colleague's own Brand on the page was taken for the answer, and the others for not made.
  it.each([['read for them', true], ['drawn again', false]])('one of them there already by a colleague: the others wait for a tree %s that has them all', async (_, reads) => {
    const usual = slow(act_.usualMktFolders)
    goes()
    read.readTree.mockResolvedValue(null)
    const withBrand = (t: LibTree): LibTree => ({ ...t, folders: withUsual(t).folders.filter(d => d.sub !== 'co-LUME' || d.name === 'Brand') })
    const view = draw('?co=LUME')
    await press(button('Usual folders'))
    await drag(null, dir('Character'), held([png('Lobby.png')]))
    await act(async () => view.rerender(page('?co=LUME', all, {}, withBrand)))
    const full = withUsual(treeFromRow(sampleLibTree()))
    if (reads) read.readTree.mockResolvedValue(full)
    await usual.says({ ok: true, ids: full.usual.map(u => `d-${u.name}`).filter(id => id !== 'd-Brand') })
    if (!reads) {
      expect([said(), act_.fileMktLib.mock.calls.length, asks()]).toEqual([expect.stringMatching(/folders are added/), 0, true])
      await act(async () => view.rerender(page('?co=LUME', all, {}, withUsual)))
    }
    await waitFor(() => expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith('d-Character', [expect.objectContaining({ name: 'Lobby' })]))
    expect(at()[0]).toBe('?folder=d-Character')
  })

  it('…and a name half written over one of them stays in its box, and is theirs', async () => {
    const usual = slow(act_.usualMktFolders)
    read.readTree.mockResolvedValue(null)
    const view = draw('?co=LUME')
    await press(button('Usual folders'))
    await press(button('More for Brand'))
    await pick('Rename')
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Folder name' }), { target: { value: 'Brand 2027' } }) })
    await usual.says({ ok: true, ids: ['d-Brand'] })
    await act(async () => view.rerender(page('?co=LUME', all, {}, withUsual)))
    expect([written('Folder name'), document.querySelectorAll('[data-dir]').length]).toEqual(['Brand 2027', 7])
    await key('Enter', screen.getByRole('textbox', { name: 'Folder name' }))
    expect(act_.editMktLib).toHaveBeenCalledExactlyOnceWith('d-Brand', { name: 'Brand 2027' }, { name: 'Brand' })
  })

  it('a brand book, uploaded while Brand is being made, arrives in it', async () => {
    const usual = slow(act_.usualMktFolders)
    goes()
    draw('?co=LUME')
    await press(button('Usual folders'))
    await press(button('Brand book'))
    await act(async () => { fireEvent.change(screen.getByLabelText('Choose one file'), { target: { files: [new File(['x'], 'Lumen book.pdf', { type: 'application/pdf' })] } }) })
    read.readTree.mockImplementation(async () => withUsual(treeFromRow(sampleLibTree())))
    await usual.says({ ok: true, ids: ['d-Brand'] })
    await waitFor(() => expect(act_.saveMktCompany).toHaveBeenCalledExactlyOnceWith('co-LUME', { book: 'up Lumen book' }))
    expect(act_.fileMktLib.mock.calls.map(c => c[0])).toEqual(['d-Brand'])
  })

  it('the usual folders, and a new company, open the same way', async () => {
    const usual = slow(act_.usualMktFolders)
    const view = draw('?co=LUME')
    await press(button('Usual folders'))
    await press(button(/^Open Brand/))
    read.readTree.mockImplementation(async () => withUsual(treeFromRow(sampleLibTree())))
    await usual.says({ ok: true, ids: ['d-Brand'] })
    await waitFor(() => expect(at()[0]).toBe('?folder=d-Brand'))
    view.unmount()
    const firm = slow(act_.newMktCompany)
    draw()
    await press(button('New company'))
    await type('Company name', 'Lampu Studio')
    await press(button(/^Open Lampu Studio/))
    await firm.says({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
    expect(at()).toEqual(['?co=LAMPU', 'Lampu Studio'])
  })

  // The second look: its passing name went to the server, and a file let go on it was gone without a card.
  it('a company still being made has no list and takes nothing: a file let go on it asks where', async () => {
    const firm = slow(act_.newMktCompany)
    goes()
    draw()
    await press(button('New company'))
    await type('Company name', 'Lampu Studio')
    const el = [...document.querySelectorAll<HTMLElement>('[data-co]')].find(d => d.dataset.co!.startsWith('new-'))!
    await act(async () => { fireEvent.contextMenu(el.querySelector('button')!, { clientX: 5, clientY: 5 }) })
    expect(screen.queryAllByRole('menuitem')).toEqual([])
    await drag(null, el, held([png('Lobby.png')]))
    expect(screen.getByText('Save 1 file to')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Lampu Studio' })).toBeNull()
    await firm.says({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
    await pick('2990 Home')
    await pick('Brand')
    await waitFor(() => expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith(BRAND, [expect.objectContaining({ name: 'Lobby' })]))
    // Once it is there, both.
    cleanup()
    const next = slow(act_.newMktCompany)
    draw()
    await press(button('New company'))
    await type('Company name', 'Lampu Studio')
    await next.says({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
    const is = document.querySelector<HTMLElement>('[data-co="co-LAMPU"]')!
    await act(async () => { fireEvent.contextMenu(is.querySelector('button')!, { clientX: 5, clientY: 5 }) })
    await pick('Colour')
    await press(screen.getAllByRole('option')[2])
    expect(act_.saveMktCompany.mock.calls.map(c => c[0])).toEqual(['co-LAMPU'])
  })
})

describe('from the disk', () => {
  it('into the folder that is open: filed, drawn at once; one that did not arrive waits to be sent again', async () => {
    const filed = pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0]
    sent.bring.mockImplementation(async (list: File[]) => list.map(f => (f.name === 'lost.png' ? { ok: false, reason: 'It could not be sent.' } : { ok: true, file: { name: f.name, path: 'library/k/a.png' } })))
    act_.fileMktLib.mockImplementation(async (folder: string, list: { name: string }[]) => ({ ok: true, files: list.map((f, i) => ({ ...filed, id: `up-${i}`, folder, name: f.name })) }))
    draw(`?folder=${PHOTOS}`)
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload files'), { target: { files: [png('Lobby_day 1.png'), png('lost.png')] } }) })
    await waitFor(() => expect(card('Lobby day 1')).toBeTruthy())
    expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith(PHOTOS, [expect.objectContaining({ name: 'Lobby day 1', path: 'library/k/a.png' })])
    expect([cards()[0] === card('Lobby day 1'), said()]).toEqual([true, 'lost did not arrive'])
    await press(button('Leave lost'))
    expect(screen.queryByRole('button', { name: 'Send lost again' })).toBeNull()
  })

  it('at the companies it asks where they go', async () => {
    draw()
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload files'), { target: { files: [png('a.png'), png('b.png')] } }) })
    expect(screen.getByText('Save 2 files to')).toBeInTheDocument()
    expect(sent.bring).not.toHaveBeenCalled()
  })

  it('a link: added where the page is, its name to be written', async () => {
    const filed = pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0]
    act_.fileMktLib.mockResolvedValue({ ok: true, files: [{ ...filed, id: 'l-1', kind: 'link', name: 'Google Drive', path: null, url: 'https://drive.google.com/x', folder: PHOTOS }] })
    draw(`?folder=${PHOTOS}`)
    await press(button('New'))
    await pick('Add a link')
    await type('Paste a link', 'not a link')
    expect(said()).toBe('That is not a link')
    await type('Paste a link', 'drive.google.com/x')
    expect(act_.fileMktLib).toHaveBeenCalledExactlyOnceWith(PHOTOS, [{ name: 'Google Drive', url: 'https://drive.google.com/x' }])
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Google Drive'))
  })
})

describe('a company’s page', () => {
  it('its vision is written where it stands, on what it was; Esc leaves it', async () => {
    draw('?co=2990')
    await press(button('Vision'))
    await type('Vision', 'Rest first', 'Escape')
    expect(act_.saveMktCompany).not.toHaveBeenCalled()
    await press(button('Vision'))
    act_.saveMktCompany.mockResolvedValue({ ok: true, co: {} })
    await type('Vision', 'Rest first')
    expect(act_.saveMktCompany).toHaveBeenCalledExactlyOnceWith('co-2990', { vision: 'Rest first' }, { vision: '' })
    expect(button(/^Vision/).textContent).toContain('Rest first')
  })

  // The same review as a file’s words, above.
  it('a vision a save did not take stands in its box again, beside what somebody else wrote', async () => {
    const { rerender } = draw('?co=2990')
    await press(button('Vision'))
    act_.saveMktCompany.mockResolvedValueOnce({ ok: false, reason: 'Mei changed this company meanwhile.' })
    await type('Vision', 'Rest first')
    expect([said(), written('Vision'), nowThere()]).toEqual(['Mei changed this company meanwhile.', 'Rest first', null])
    // The page comes back with Mei’s: hers is there to be looked at, his words are still in the box.
    rerender(page('?co=2990', all, {}, t => ({ ...t, subs: t.subs.map(c => (c.code === '2990' ? { ...c, vision: 'Sleep well' } : c)) })))
    expect([written('Vision'), nowThere()]).toEqual(['Rest first', 'Sleep well'])
    act_.saveMktCompany.mockResolvedValueOnce({ ok: true, co: {} })
    await type('Vision', 'Rest first')
    expect(act_.saveMktCompany).toHaveBeenLastCalledWith('co-2990', { vision: 'Rest first' }, { vision: 'Sleep well' })
    expect([written('Vision'), button(/^Vision/).textContent]).toEqual([null, 'VisionRest first'])
  })

  it('its colour: one of ten, said, and taken back', async () => {
    draw('?co=CAR')
    act_.saveMktCompany.mockResolvedValue({ ok: true, co: {} })
    await press(button('Colour of Carres'))
    await press(screen.getByRole('option', { name: 'Pink' }))
    expect(act_.saveMktCompany).toHaveBeenLastCalledWith('co-CAR', { dot: 'rgb(222 84 164)' })
    expect(said()).toBe('Carres is pink now, in the Calendar tooUndo')
    await press(button('Undo'))
    await waitFor(() => expect(act_.saveMktCompany).toHaveBeenLastCalledWith('co-CAR', { dot: 'rgb(206 38 84)' }))
  })

  it('a new one is a client of Marketing’s own; only an empty client may go', async () => {
    draw()
    act_.newMktCompany.mockResolvedValue({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
    await press(button('New company'))
    await type('Company name', 'Lampu Studio')
    expect(act_.newMktCompany).toHaveBeenCalledExactlyOnceWith('Lampu Studio')
    await press(button('More for Carres'))
    expect([screen.queryByRole('menuitem', { name: 'Delete' }), screen.queryByRole('menuitem', { name: 'Rename' })]).toEqual([null, null])
    await key('Escape')
    await press(button('More for Lumen Café'))
    await pick('Delete')
    expect(act_.dropMktCompany).toHaveBeenCalledExactlyOnceWith('co-LUME')
    await press(button('Undo'))
    await waitFor(() => expect(act_.dropMktCompany).toHaveBeenLastCalledWith('co-LUME', true))
    expect(button('Open Lumen Café, 0 files')).toBeInTheDocument()
  })

  it('a manager stops offering it, the group’s own too, and offers it again; refused, it stays as it was', async () => {
    const signs = () => screen.queryAllByRole('img', { name: 'Not offered for new work' }).length
    draw()
    await press(button('More for Carres'))
    expect(screen.getByRole('menuitem', { name: 'Stop offering' }).title).toMatch(/What it has stays/)
    await pick('Stop offering')
    expect(act_.offerMktCompany).toHaveBeenCalledExactlyOnceWith('co-CAR', false)
    expect([signs(), said()]).toEqual([1, expect.stringContaining('Carres is not offered for new work')])
    // Its lists follow at once.
    await press(button('New'))
    await pick('New folder')
    expect(screen.queryByRole('menuitem', { name: 'Carres' }) ?? screen.queryByRole('option', { name: 'Carres' })).toBeNull()
    // The companies themselves, where a logo or a name is changed, have it still, with its sign.
    await press(button('Add or change a company'))
    expect([within(box()).getByText('Carres').textContent, within(box()).getAllByRole('img', { name: 'Not offered for new work' }).length]).toEqual(['Carres', 1])
    await key('Escape')
    await key('Escape')
    await press(button('More for Carres'))
    act_.offerMktCompany.mockResolvedValueOnce({ ok: false, reason: 'Carres has stopped by its own record.' })
    await pick('Offer for new work')
    expect([act_.offerMktCompany.mock.lastCall, signs(), said()]).toEqual([['co-CAR', true], 1, expect.stringContaining('Carres has stopped by its own record.')])
    await press(button('More for Carres'))
    await pick('Offer for new work')
    expect(signs()).toBe(0)
    await press(button('Undo'))
    await waitFor(() => expect(act_.offerMktCompany).toHaveBeenLastCalledWith('co-CAR', false))
  })

  it('on its page it says so; whoever is no manager sees it, and is offered neither', async () => {
    draw('?co=CAR', { edit: true, manage: false }, {}, t => ({ ...t, subs: t.subs.map(c => (c.code === 'CAR' ? { ...c, closed: true } : c)) }))
    expect(screen.getByText('Not offered for new work')).toBeInTheDocument()
    await press(button('More for Carres'))
    expect([screen.queryByRole('menuitem', { name: 'Offer for new work' }), screen.queryByRole('menuitem', { name: 'Stop offering' })]).toEqual([null, null])
  })

  it('who changed it, behind its dots', async () => {
    draw('?co=CAR')
    await press(button('More for Carres'))
    await pick('History')
    await waitFor(() => expect(screen.getByText('Colour: Blue → Red')).toBeInTheDocument())
    expect(read.readHistory).toHaveBeenCalledWith('CAR')
  })
})

describe('Recently deleted', () => {
  it('puts one back; for good is a manager’s, and asks once more', async () => {
    gone = ['f057']
    const { unmount } = draw('?co=2990&bin=1')
    expect(cards().length).toBe(1)
    await press(card('Makoto').querySelector<HTMLElement>('[data-do="open"]')!)
    await press(button('Put back', box()))
    await waitFor(() => expect(act_.restoreMktLib).toHaveBeenCalledExactlyOnceWith([MAKOTO]))
    expect(said()).toBe('Makoto is back')
    unmount()
    draw('?co=2990&bin=1')
    await press(card('Makoto').querySelector<HTMLElement>('[data-do="open"]')!)
    await press(button('Delete for good', box()))
    expect(act_.wipeMktLib).not.toHaveBeenCalled()
    await pick('Delete Makoto for good')
    expect(act_.wipeMktLib).toHaveBeenCalledExactlyOnceWith('file', MAKOTO)
    cleanup()
    draw('?co=2990&bin=1', { edit: true, manage: false })
    await press(card('Makoto').querySelector<HTMLElement>('[data-do="open"]')!)
    expect(within(box()).queryByRole('button', { name: 'Delete for good' })).toBeNull()
  })
})

describe('whoever may only look', () => {
  it('finds, opens and downloads; nothing to change is drawn', async () => {
    draw(`?folder=${PHOTOS}`, { edit: false, manage: false })
    expect([screen.queryByRole('button', { name: 'New' }), screen.queryByRole('button', { name: 'Upload' })]).toEqual([null, null])
    const w = await open('Makoto')
    expect(within(w).getAllByRole('button').map(b => b.getAttribute('aria-label')).filter(Boolean)).toEqual(expect.arrayContaining(['What AI reads', 'Download']))
    for (const n of ['Move', 'Delete', 'Share a link', 'Attach', 'Rename']) expect(within(w).queryByRole('button', { name: n })).toBeNull()
    await press(button('Download', w))
    expect(zip.saveFile).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: MAKOTO }))
    cleanup()
    draw('?co=2990', { edit: false, manage: false })
    expect([screen.queryByRole('button', { name: 'New folder' }), screen.queryByRole('button', { name: 'Vision' }), screen.queryByRole('button', { name: 'Change the logo' })]).toEqual([null, null, null])
  })
})
