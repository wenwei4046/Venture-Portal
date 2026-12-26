import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pageFromRow, treeFromRow, type LibAsk, type LibFile } from '@/lib/marketing/library'
import { sampleId, sampleLibList, sampleLibTree } from '@/test/mkt-sample-library'

// 2026-12-27 — the Library in a window, for whatever asks for a file (note 14 › From a task): it opens on the company it is
// for, what is uploaded in it is filed there and picked, and what it gives back is the Library's own files.

const actions = vi.hoisted(() => Object.fromEntries([
  'fileMktLib', 'readMktFile', 'newMktFolder', 'usualMktFolders', 'editMktLib', 'moveMktLib', 'deleteMktLib', 'restoreMktLib', 'wipeMktLib', 'shareMktLib', 'stopMktLibShare', 'saveMktCompany',
  'newMktCompany', 'renameMktCompany', 'dropMktCompany', 'prepareMktFiles',
].map(n => [n, vi.fn()])))
vi.mock('@/lib/marketing/library-actions', () => actions)
vi.mock('@/lib/marketing/actions', () => ({ attachMktTaskFiles: vi.fn() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
const read = vi.hoisted(() => ({ readList: vi.fn(), readTree: vi.fn(), readHistory: vi.fn() }))
vi.mock('./read', () => read)
const sent = vi.hoisted(() => ({ bring: vi.fn(), bringDress: vi.fn() }))
vi.mock('./send', () => sent)
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))

import { DropHost } from '../frame/Drop'
import Pick, { type PickProps } from './Pick'

const PHOTOS = sampleId('n2990.photo')
const [MAKOTO, FENRIR] = ['f057', 'f060'].map(sampleId)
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

beforeEach(() => {
  onDone.mockReset()
  for (const f of [...Object.values(actions), ...Object.values(sent)]) f.mockReset()
  read.readTree.mockReset().mockImplementation(async () => treeFromRow(sampleLibTree()))
  read.readList.mockReset().mockImplementation(async (ask: LibAsk) => pageFromRow(sampleLibList(ask as never)))
})
afterEach(cleanup)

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
    expect(onDone).toHaveBeenCalledExactlyOnceWith([], [MAKOTO])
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
    expect(read.readList).toHaveBeenLastCalledWith(expect.objectContaining({ in: 'recent', kinds: ['photo'] }))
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

  it('what is uploaded in it is filed in the folder it stands in, and picked; Done waits for what is still on its way', async () => {
    const filed: LibFile = pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0]
    let arrive: (v: unknown) => void = () => undefined
    sent.bring.mockImplementation(() => new Promise(r => { arrive = r }))
    actions.fileMktLib.mockImplementation(async (folder: string) => ({ ok: true, files: [{ ...filed, id: 'up-1', name: 'Lobby', folder }] }))
    await draw()
    await into('Product photos')
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload files'), { target: { files: [new File(['x'], 'Lobby.png', { type: 'image/png' })] } }) })
    await press(button('Done'))
    expect([button('Sending').hasAttribute('disabled'), onDone.mock.calls.length]).toEqual([true, 0])
    await act(async () => { arrive([{ ok: true, file: { name: 'Lobby.png', path: 'library/k/lobby.png' } }]); await new Promise(r => setTimeout(r, 0)) })
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect([actions.fileMktLib.mock.calls[0][0], names()]).toEqual([PHOTOS, ['Lobby']])
  })

  it('it says when it could not be read, and reads again', async () => {
    read.readTree.mockResolvedValueOnce(null)
    render(<DropHost><Pick co={null} onDone={onDone} /></DropHost>)
    await waitFor(() => expect(screen.getByText('It could not be read')).toBeInTheDocument())
    await press(button('Try again'))
    await waitFor(() => expect(button(/^Open Carres/)).toBeInTheDocument())
  })
})
