import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/marketing/actions', () => ({ addMktOption: vi.fn() }))
import ChoiceField from './ChoiceField'

// 2026-12-20 — the user: "预设的 Select 不能用，不能预设，后期也补不了": a choice's own options take another on the task.
const draw = (onOwn?: (o: string) => Promise<string | null>) => {
  const onAnswer = vi.fn()
  render(<ChoiceField field={{ label: 'Size', type: 'Select', opts: ['A4'] }} value={undefined} lists={{}} live busy={false} onAnswer={onAnswer} onList={vi.fn()} onOwn={onOwn} say={vi.fn()} />)
  return onAnswer
}
describe('a choice with options of its own', () => {
  it('takes one more, then picks it', async () => {
    const own = vi.fn(async (o: string) => o)
    const answered = draw(own)
    fireEvent.change(screen.getByRole('combobox', { name: 'Size' }), { target: { value: ' + add ' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'New option for Size' }), { target: { value: ' A3 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(answered).toHaveBeenCalledWith('A3'))
    expect(own).toHaveBeenCalledWith('A3')
  })
  it('refused: nothing is picked', async () => {
    const own = vi.fn(async () => null)
    const answered = draw(own)
    fireEvent.change(screen.getByRole('combobox', { name: 'Size' }), { target: { value: ' + add ' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'New option for Size' }), { target: { value: 'A3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(own).toHaveBeenCalled())
    expect(answered).not.toHaveBeenCalled()
  })
})
