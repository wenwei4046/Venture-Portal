import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { samplePicks } from '@/test/mkt-sample-minutes'

// 2026-12-27 — New Minutes (Marketing View v2, note 09, picture 09a): the templates that were saved, each drawn small; one pressed
// opens minutes that are nowhere yet, for the task or the campaign they were asked for.

const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import NewMinutes from './NewMinutes'
import { closeNewMinutes, openNewMinutes } from './open-new'

const settle = () => act(async () => { await Promise.resolve() })
const open = async (preset = {}) => { act(() => openNewMinutes(preset)); await settle() }
const tiles = () => screen.queryAllByRole('button').filter(b => b.querySelector('b')).map(b => b.textContent)

beforeEach(() => {
  router.push.mockReset()
  db.rpc.mockReset().mockResolvedValue({ data: samplePicks(), error: null })
})
afterEach(() => { act(() => closeNewMinutes()); cleanup() })

describe('New Minutes', () => {
  it('is nowhere until it is asked for; one that cannot be read says so', async () => {
    render(<NewMinutes />)
    expect([screen.queryByRole('dialog'), db.rpc.mock.calls.length]).toEqual([null, 0])
    db.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    await open()
    expect(screen.getByText('They could not be read. Please open it again.')).toBeInTheDocument()
  })

  it('offers what was saved, and opens minutes of the one pressed: for that task, on that day', async () => {
    render(<NewMinutes />)
    await open({ task: { id: 't-1', name: 'CNY reels' }, day: '2026-12-29' })
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('mkt_minutes_picker')
    expect(tiles()).toEqual(['Weekly meeting', 'Kickoff', 'Fair briefing', 'Monthly review', 'Photo shoot'])
    expect(screen.getByTitle('Task').textContent).toBe('CNY reels')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Kickoff' })) })
    expect(router.push.mock.calls).toEqual([[expect.stringMatching(/^\/marketing\/meeting-minutes\/[0-9a-f-]{36}\?template=form-kickoff&task=t-1&day=2026-12-29$/)]])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('for a campaign; with more than a handful a search stands over them', async () => {
    db.rpc.mockResolvedValue({ data: [...samplePicks(), ...samplePicks().map(p => ({ ...p, id: `${p.id}-2`, name: `${p.name} two` }))], error: null })
    render(<NewMinutes />)
    await open({ campaign: { id: 'c-1', name: 'CNY sofa weeks' } })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search templates' }), { target: { value: 'floor plan' } })
    expect([tiles(), screen.getByTitle('Campaign').textContent]).toEqual([['Fair briefing', 'Fair briefing two'], 'CNY sofa weeks'])
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Fair briefing' })) })
    expect(router.push.mock.calls[0][0]).toMatch(/\?template=form-fair&campaign=c-1$/)
  })
})
