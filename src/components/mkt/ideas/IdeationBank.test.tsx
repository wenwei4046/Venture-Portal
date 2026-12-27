import { startTransition, Suspense, use, useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { findIdeas, ideaBrief, ideasFromRow } from '@/lib/marketing/ideas'

const actions = vi.hoisted(() => ({ saveMktIdea: vi.fn(), deleteMktIdea: vi.fn() }))
vi.mock('@/lib/marketing/idea-actions', () => actions)
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
import IdeationBank from './IdeationBank'

const bank = ideasFromRow({
  ideas: [
    { id: 'i1', title: 'Cat on a sofa', note: 'Reel, 15s', link: 'https://x.com/a', sub: 's1', by: 'Mei', day: '2026-12-01', mine: true },
    { id: 'i2', title: 'Truck wrap', note: '', link: 'javascript:alert(1)', sub: null, by: 'Ali', day: '2026-12-02', mine: false },
    { title: 'no id' },
  ],
  subs: [{ id: 's1', name: 'Carres', emoji: '🛋️' }],
})
beforeEach(() => { vi.clearAllMocks(); actions.saveMktIdea.mockResolvedValue({ ok: true }); actions.deleteMktIdea.mockResolvedValue({ ok: true }) })

it('read, searched, and what a task opened from one starts with', () => {
  expect(bank.ideas.map(i => [i.title, i.link])).toEqual([['Cat on a sofa', 'https://x.com/a'], ['Truck wrap', null]])
  expect(findIdeas(bank.ideas, 'reel mei', '').map(i => i.id)).toEqual(['i1'])
  expect(findIdeas(bank.ideas, '', 's1').map(i => i.id)).toEqual(['i1'])
  expect(ideaBrief(bank.ideas[0])).toBe('Reel, 15s\nhttps://x.com/a')
})

it('written, changed by whoever wrote it, deleted once asked; opened as a task', async () => {
  render(<IdeationBank data={bank} canWrite canOpen />)
  expect(screen.getAllByRole('link', { name: 'Open Task' })[0].getAttribute('href')).toBe('/marketing/new?idea=i1')
  expect([screen.queryByRole('button', { name: 'Edit Cat on a sofa' }), screen.queryByRole('button', { name: 'Edit Truck wrap' })].map(Boolean)).toEqual([true, false])
  fireEvent.click(screen.getByRole('button', { name: '+ Add Idea' }))
  const form = screen.getByRole('form', { name: 'New idea' })
  fireEvent.change(within(form).getByLabelText('Idea'), { target: { value: 'Raya set' } })
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  expect(actions.saveMktIdea).toHaveBeenCalledWith(null, { title: 'Raya set', note: '', link: '', sub: null })
  fireEvent.click(screen.getByRole('button', { name: 'Delete Cat on a sofa' }))
  expect(actions.deleteMktIdea).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(actions.deleteMktIdea).toHaveBeenCalledWith('i1'))
})

// The user's own test, 27 Dec 2026 (9): a company that has stopped was still there to choose.
it('a new one is for no company that is closed; one written for it before still says whose it is', () => {
  const subs = [{ id: 's1', name: 'Carres' }, { id: 's2', name: 'CMI', closed: true }]
  render(<IdeationBank data={ideasFromRow({ subs, ideas: [{ id: 'i3', title: 'Last fair', sub: 's2', by: 'Mei', day: '2026-12-01', mine: true }] })} canWrite canOpen />)
  const cos = (form: string) => within(within(screen.getByRole('form', { name: form })).getByLabelText('For')).getAllByRole('option').map(o => o.textContent)
  fireEvent.click(screen.getByRole('button', { name: '+ Add Idea' }))
  expect(cos('New idea')).toEqual(['None', 'Carres'])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Edit Last fair' }))
  expect(cos('Edit idea')).toEqual(['None', 'Carres', 'CMI'])
})

// The review of #1390: the answer was there and the page not yet, Delete could be pressed again — and said the idea was gone.
it('deleted, and until the page has been read again it cannot be asked for once more', async () => {
  let come!: (d: typeof bank) => void
  const fresh = new Promise<typeof bank>(r => { come = r })
  let again: () => void = () => undefined
  refresh.mockImplementation(() => again())
  function Page() {
    const [of, setOf] = useState<typeof bank | Promise<typeof bank>>(bank)
    again = () => startTransition(() => setOf(fresh))
    return <IdeationBank data={of instanceof Promise ? use(of) : of} canWrite />
  }
  render(<Suspense fallback="…"><Page /></Suspense>)
  const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
  const del = async () => {
    await press('Delete Cat on a sofa')
    await press('Delete')
  }
  await del()
  await del()
  expect(actions.deleteMktIdea).toHaveBeenCalledOnce()
  await act(async () => { come({ ...bank, ideas: bank.ideas.slice(1) }) })
  await waitFor(() => expect(screen.queryByText('Cat on a sofa')).toBeNull())
  expect([screen.queryByRole('alert'), (screen.getByRole('button', { name: '+ Add Idea' }) as HTMLButtonElement).disabled]).toEqual([null, false])
})

it('read only without Create or Edit', () => {
  render(<IdeationBank data={bank} />)
  expect([screen.queryByRole('button'), screen.queryByRole('link', { name: 'Open Task' })]).toEqual([null, null])
})
