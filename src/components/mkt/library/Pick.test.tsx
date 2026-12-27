import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pageFromRow, treeFromRow, type LibAsk } from '@/lib/marketing/library'
import { sampleId, sampleLibList, sampleLibTree } from '@/test/mkt-sample-library'

// 2026-12-27 — the Library in a window, for whatever asks for a file (note 14 › From a task): it opens on the company it is
// for, what is uploaded in it is filed there and picked, and what it gives back is the Library's own files.

const actions = vi.hoisted(() => Object.fromEntries([
  'fileMktLib', 'readMktFile', 'newMktFolder', 'usualMktFolders', 'editMktLib', 'moveMktLib', 'deleteMktLib', 'restoreMktLib', 'wipeMktLib', 'shareMktLib', 'stopMktLibShare', 'saveMktCompany',
  'newMktCompany', 'renameMktCompany', 'offerMktCompany', 'dropMktCompany', 'prepareMktFiles',
].map(n => [n, vi.fn()])))
vi.mock('@/lib/marketing/library-actions', () => actions)
vi.mock('@/lib/marketing/actions', () => ({ attachMktTaskFiles: vi.fn() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
const read = vi.hoisted(() => ({ readList: vi.fn(), readTree: vi.fn(), readHistory: vi.fn() }))
vi.mock('./read', () => read)
const sent = vi.hoisted(() => ({ bring: vi.fn(), bringDress: vi.fn() }))
vi.mock('./send', () => ({ ...sent, LARGE: 40 * 1024 * 1024 }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))

import { DropHost } from '../frame/Drop'
import Pick, { type PickProps } from './Pick'
import { letGo, useGoing } from './sending'

const PHOTOS = sampleId('n2990.photo')
const [MAKOTO, FENRIR] = ['f057', 'f076'].map(sampleId)
const onDone = vi.fn<PickProps['onDone']>()
const draw = async (p: Partial<PickProps> = {}) => {
  render(<DropHost><Pick co="co-2990" several onDone={onDone} {...p} /></DropHost>)
  await waitFor(() => expect(document.querySelector('[data-dir], [data-co]')).not.toBeNull())
}
const press = (el: Element) => act(async () => { fireEvent.click(el, { detail: 1 }) })
const win = () => screen.getByRole('dialog', { name: 'Library' })
const button = (name: string | RegExp) => within(win()).getByRole('button', { name })
const into = async (name: string) => { await press(button(new RegExp(`^Open ${name}`))); await waitFor(() => expect(within(win()).queryByRole('heading', { name: 'Recent' })).toBeNull()) }
const names = () => onDone.mock.lastCall![0].map(f => f.name)
const png = (name: string) => new File(['x'], name, { type: 'image/png' })
/** What the Library makes of files that have arrived. */
const files = () => actions.fileMktLib.mockImplementation(async (folder: string, list: { name: string }[]) => ({
  ok: true, files: list.map(x => ({ ...pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0], id: `up ${x.name}`, name: x.name, folder })),
}))
/** Those called lost… do not arrive. */
const arrive = async (list: File[]) => list.map(x => (x.name.startsWith('lost') ? { ok: false, reason: 'Check the connection and try again.' } : { ok: true, file: { name: x.name, path: `library/k/${x.name}` } }))
const upload = (...list: File[]) => act(async () => { fireEvent.change(screen.getByLabelText('Upload files'), { target: { files: list } }) })
const says = () => screen.queryByRole('status')?.textContent ?? null

beforeEach(() => {
  onDone.mockReset()
  for (const f of [...Object.values(actions), ...Object.values(sent)]) f.mockReset()
  read.readTree.mockReset().mockImplementation(async () => treeFromRow(sampleLibTree()))
  read.readList.mockReset().mockImplementation(async (ask: LibAsk) => pageFromRow(sampleLibList(ask as never)))
})
afterEach(() => {
  cleanup()
  // What one test left on its way is not the next one's.
  const { result } = renderHook(() => useGoing())
  act(() => result.current.forEach(g => letGo(g.id)))
  cleanup()
})

describe('files picked from the Library', () => {
  it('opens on the company it is for; several are ticked, counted and given back', async () => {
    await draw()
    expect(button(/^Open Product photos/)).toBeInTheDocument()
    await into('Product photos')
    await waitFor(() => expect(button('Makoto, Photo')).toBeInTheDocument())
    await press(button('Makoto, Photo'))
    await press(button('Fenrir, Photo'))
    await press(button('Aria, Photo'))
    await press(button('Aria, Photo'))
    await press(button('Done, 2'))
    expect([names(), onDone.mock.lastCall![1], onDone.mock.calls.length]).toEqual([['Makoto', 'Fenrir'], [], 1])
    expect(onDone.mock.lastCall![0][0]).toMatchObject({ id: MAKOTO, kind: 'photo' })
  })

  it('what was picked before is marked, and can be taken off', async () => {
    await draw({ taken: [MAKOTO, FENRIR] })
    await into('Product photos')
    await waitFor(() => expect(button('Makoto, Photo').getAttribute('aria-pressed')).toBe('true'))
    await press(button('Makoto, Photo'))
    await press(button('Done, 1'))
    expect(onDone).toHaveBeenCalledExactlyOnceWith([], [MAKOTO], [])
  })

  it('one alone: the first pressed is the one', async () => {
    await draw({ several: false })
    await into('Product photos')
    await waitFor(() => expect(button('Makoto, Photo')).toBeInTheDocument())
    await press(button('Makoto, Photo'))
    expect([names(), onDone.mock.calls.length]).toEqual([['Makoto'], 1])
  })

  it('asks for the kinds it was given alone, and stands at the companies when it is for none', async () => {
    await draw({ co: null, kinds: ['photo'] })
    // It is asked a moment after the window stands there: on a busy machine the test looked first.
    await waitFor(() => expect(read.readList).toHaveBeenLastCalledWith(expect.objectContaining({ in: 'recent', kinds: ['photo'] })))
    expect(button(/^Open Carres/)).toBeInTheDocument()
  })

  it('closed with ✕ or Esc, what is picked stays picked — as the design, it has no Cancel', async () => {
    await draw()
    await into('Product photos')
    await waitFor(() => expect(button('Makoto, Photo')).toBeInTheDocument())
    await press(button('Makoto, Photo'))
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    expect([names(), onDone.mock.calls.length]).toEqual([['Makoto'], 1])
  })

  // 27 Dec 2026: a folder just made was deaf until the page was loaded again.
  it('a folder made as it asks where: what was dropped goes into it, and it opens, pressed before it was there', async () => {
    let made: (r: unknown) => void = () => undefined
    actions.newMktFolder.mockImplementation(() => new Promise(r => { made = r }))
    sent.bring.mockImplementation(arrive)
    files()
    await draw()
    await upload(png('Lobby.png'))
    await press(screen.getByRole('option', { name: 'New folder' }))
    const box = screen.getByRole('textbox', { name: 'Folder name' })
    await act(async () => { fireEvent.change(box, { target: { value: 'Cut-outs' } }) })
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) })
    await press(button(/^Open Cut-outs/))
    expect(document.querySelector('[data-dir][aria-busy]')?.textContent).toContain('Cut-outs')
    await act(async () => made({ ok: true, folder: { id: 'd-cut', name: 'Cut-outs', color: 'oklch(0.62 0.13 20)', sub: 'co-2990', parent: null } }))
    await waitFor(() => expect(button('Lobby, Photo').getAttribute('aria-pressed')).toBe('true'))
    expect([within(win()).getByRole('heading', { level: 2 }).textContent, actions.fileMktLib.mock.calls[0][0]]).toEqual(['Cut-outs', 'd-cut'])
    await press(button('Done, 1'))
    expect(names()).toEqual(['Lobby'])
  })

  it('that folder not made: its file stands where it was to stand, and asks where it goes', async () => {
    let made: (r: unknown) => void = () => undefined
    actions.newMktFolder.mockImplementation(() => new Promise(r => { made = r }))
    sent.bring.mockImplementation(arrive)
    files()
    await draw()
    await upload(png('Lobby.png'))
    await press(screen.getByRole('option', { name: 'New folder' }))
    const box = screen.getByRole('textbox', { name: 'Folder name' })
    await act(async () => { fireEvent.change(box, { target: { value: 'Cut-outs' } }) })
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) })
    await upload(png('Hall.png'))
    await press(screen.getByRole('option', { name: 'Cut-outs' }))
    await act(async () => made({ ok: false, reason: 'Folders go 8 deep at most.' }))
    await press(button('Send Hall again'))
    await press(screen.getByRole('option', { name: 'Product photos' }))
    await waitFor(() => expect(button('Done, 1')).toBeInTheDocument())
    await press(button('Done, 1'))
    expect([names(), actions.fileMktLib.mock.calls.map(c => c[0]), onDone.mock.lastCall![2]]).toEqual([['Hall'], [PHOTOS], []])
  })

  it('what is uploaded in it is filed in the folder it stands in, and picked; Done waits for what is still on its way', async () => {
    let go: () => void = () => undefined
    sent.bring.mockImplementation(async (list: File[]) => { await new Promise<void>(r => { go = r }); return arrive(list) })
    files()
    await draw()
    await into('Product photos')
    await upload(png('Lobby.png'))
    await press(button('Done'))
    expect([button('Sending').hasAttribute('disabled'), onDone.mock.calls.length]).toEqual([true, 0])
    await act(async () => { go(); await new Promise(r => setTimeout(r, 0)) })
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect([actions.fileMktLib.mock.calls[0][0], names(), onDone.mock.lastCall![2]]).toEqual([PHOTOS, ['Lobby'], []])
  })

  // 2026-12-27, found by the review: Done while an upload failed closed it, and nobody heard that the file was not there.
  it('one that did not arrive: Done stays and says which; sent again it is picked, or Done once more goes without it', async () => {
    let go: () => void = () => undefined
    sent.bring.mockImplementation(async (list: File[]) => { await new Promise<void>(r => { go = r }); return arrive(list) })
    files()
    await draw()
    await into('Product photos')
    await upload(png('Lobby.png'), png('lost.png'))
    // It is looked for elsewhere meanwhile: it comes back to where the one that failed stands.
    await press(button('Back'))
    await press(button('Done'))
    await act(async () => { go(); await new Promise(r => setTimeout(r, 0)) })
    await waitFor(() => expect(says()).toBe('lost did not arrive'))
    expect([onDone.mock.calls.length, button('Done, 1').hasAttribute('disabled'), button('Send lost again').title]).toEqual([0, false, 'Check the connection and try again.'])
    // Once more, and it still does not come: Done goes without it, and whoever opened it is told.
    await press(button('Send lost again'))
    await act(async () => { go(); await new Promise(r => setTimeout(r, 0)) })
    await waitFor(() => expect(button('Send lost again')).toBeInTheDocument())
    await press(button('Done, 1'))
    expect([names(), onDone.mock.lastCall![2], onDone.mock.calls.length]).toEqual([['Lobby'], ['lost'], 1])
    cleanup()
    // Sent again, and there: picked as the others are.
    onDone.mockReset()
    sent.bring.mockImplementation(async (list: File[]) => list.map(x => ({ ok: true, file: { name: x.name, path: 'library/k/x.png' } })))
    await draw()
    await into('Product photos')
    await press(button('Send lost again'))
    await waitFor(() => expect(button('Done, 1')).toBeInTheDocument())
    await press(button('Done, 1'))
    expect([names(), onDone.mock.lastCall![2]]).toEqual([['lost'], []])
  })

  it('closed with ✕ before one has arrived, whoever opened it is told which', async () => {
    const ends: (() => void)[] = []
    sent.bring.mockImplementation(async (list: File[]) => { await new Promise<void>(r => { ends.push(r) }); return arrive(list) })
    files()
    await draw()
    await into('Product photos')
    await upload(png('Lobby.png'))
    await press(button('Close'))
    expect(onDone).toHaveBeenCalledExactlyOnceWith([], [], ['Lobby'])
    // It goes on up all the same, and is filed in the Library.
    await act(async () => { ends.forEach(f => f()); await new Promise(r => setTimeout(r, 0)) })
    await waitFor(() => expect(actions.fileMktLib).toHaveBeenCalledOnce())
    expect(onDone).toHaveBeenCalledOnce()
  })

  it('left there with its ×, one that did not arrive holds nothing up', async () => {
    sent.bring.mockImplementation(arrive)
    files()
    await draw()
    await into('Product photos')
    await upload(png('Lobby.png'), png('lost.png'))
    await waitFor(() => expect(button('Leave lost')).toBeInTheDocument())
    await press(button('Leave lost'))
    await press(button('Done, 1'))
    expect([names(), onDone.mock.lastCall![2]]).toEqual([['Lobby'], []])
  })

  // …and a file let go on it was sent twice: once here, once by the field whose window it is (a portal's events go on up).
  it('a file let go on it, or beside it, is its own alone — sent once, never the field’s behind it', async () => {
    sent.bring.mockImplementation(arrive)
    files()
    const field = { over: vi.fn(), leave: vi.fn(), drop: vi.fn() }
    render(<DropHost><div onDragOver={field.over} onDragLeave={field.leave} onDrop={field.drop}><Pick co="co-2990" several onDone={onDone} /></div></DropHost>)
    await waitFor(() => expect(document.querySelector('[data-dir]')).not.toBeNull())
    await into('Product photos')
    const dataTransfer = { types: ['Files'], files: [png('Lobby.png')] }
    const wall = button('Makoto, Photo')
    /** Dragged over it and let go; false: the browser is told not to open the file itself. */
    const on = async (el: Element) => { let left = [true]; await act(async () => { left = [fireEvent.dragOver(el, { dataTransfer }), fireEvent.drop(el, { dataTransfer })]; fireEvent.dragLeave(el, { dataTransfer }) }); return left }
    expect(await on(wall)).toEqual([false, false])
    await waitFor(() => expect(button('Done, 1')).toBeInTheDocument())
    expect([sent.bring.mock.calls.length, actions.fileMktLib.mock.calls.length]).toEqual([1, 1])
    // On the page dimmed behind it: nobody's.
    expect(await on(win().parentElement!)).toEqual([false, false])
    expect([sent.bring.mock.calls.length, field.over.mock.calls.length, field.leave.mock.calls.length, field.drop.mock.calls.length]).toEqual([1, 0, 0, 0])
  })

  it('it says when it could not be read, and reads again', async () => {
    read.readTree.mockResolvedValueOnce(null)
    render(<DropHost><Pick co={null} onDone={onDone} /></DropHost>)
    await waitFor(() => expect(screen.getByText('It could not be read')).toBeInTheDocument())
    await press(button('Try again'))
    await waitFor(() => expect(button(/^Open Carres/)).toBeInTheDocument())
  })
})
