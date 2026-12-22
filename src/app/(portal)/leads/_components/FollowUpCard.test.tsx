import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReplyTemplate } from '@/lib/leads/template'

const save = vi.fn((...a: unknown[]) => Promise.resolve({ ok: a.length > 0, data: null }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }))
vi.mock('@/lib/leads/actions', () => ({ saveFollowUp: (...a: unknown[]) => save(...a) }))
const { default: FollowUpCard } = await import('./FollowUpCard')

const t = (id: string, name: string, files = 0) => ({ id, name, steps: [{ id: 's', kind: 'message', text: 'x', files: Array.from({ length: files }, (_, i) => ({ path: `p${i}`, name: 'a', mime: 'image/png' })) }] }) as unknown as ReplyTemplate
const none = { sent: 0, replied: 0, failed: 0, lastError: null }

describe('Reply rules › Follow-up', () => {
  it('adds days, picks the day and the template, and saves the brand', async () => {
    render(<FollowUpCard brands={[{ id: 'b', name: '2990s' }]} templates={[t('x', 'Promo', 2)]} canEdit settings={[{ brandId: 'b', on: false, steps: [], ...none }]} />)
    fireEvent.click(screen.getByRole('switch', { name: '2990s follow-up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert').textContent).toMatch(/Add a step/)
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }))
    fireEvent.change(screen.getByLabelText('2990s step 1 day'), { target: { value: '4' } })
    expect((screen.getByLabelText('2990s step 1 time') as HTMLSelectElement).selectedOptions[0].text).toBe('12:00 pm')
    fireEvent.change(screen.getByLabelText('2990s step 1 time'), { target: { value: '19:30' } })
    fireEvent.change(screen.getByLabelText('2990s step 1 template'), { target: { value: 'x' } })
    expect(screen.getByText('2 files')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('b', true, [{ day: 4, time: '19:30', flowId: 'x' }]))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull())
  })
  it('is read only without Manage, and shows the results', () => {
    render(<FollowUpCard brands={[{ id: 'b', name: '2990s' }]} templates={[t('x', 'Promo')]} canEdit={false} settings={[{ brandId: 'b', on: true, steps: [{ day: 3, time: '12:00', flowId: 'x' }], sent: 9, replied: 2, failed: 1, lastError: 'No' }]} />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Add day' })).toBeNull()
    expect(screen.getByText('30 days: 9 sent · 2 replied · 1 not sent')).toBeTruthy()
  })
})
