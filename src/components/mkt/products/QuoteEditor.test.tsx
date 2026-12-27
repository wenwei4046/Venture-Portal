import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { quoteBookFromRow } from '@/lib/marketing/quotes'

// 2026-12-27 — a product made in Builder has one price, and none for each of its workflows (mig 20261227100000): in a quotation its
// quantities are read, never stepped — another one would leave the price as it is. What has a unit price is stepped as before.

const actions = vi.hoisted(() => ({ saveMktQuote: vi.fn(), moveMktQuote: vi.fn(), saveMktItem: vi.fn() }))
vi.mock('@/lib/marketing/quote-actions', () => actions)
import QuoteEditor from './QuoteEditor'

const item = (name: string, qty: number, unit: number, base = qty) => ({ name, group: 'Workflows', base, qty, unit })
const drawFor = (clients: object[], ...items: ReturnType<typeof item>[]) => {
  const book = quoteBookFromRow({
    today: '2026-12-27', clients,
    quotes: [{ id: 'q1', no: 'QT-2612-001', sub: 's1', status: 'draft', date: '2026-12-27', valid: 30, lines: [{ kind: 'package', key: 'l', product: 'p', name: 'Social media package', code: 'PRD-26002', pkind: 'one', version: 1, list: 3900, cost: null, months: 1, price: null, items }] }],
  })
  const none = () => undefined
  render(<QuoteEditor quote={book.quotes[0]} setQuote={none} book={book} setItems={none} onBack={none} onDuplicate={none} onAccepted={none} onAssign={none} flash={none} people={[]} />)
}
const draw = (...items: ReturnType<typeof item>[]) => drawFor([{ id: 's1', code: 'CAR', name: 'Carres' }], ...items)
const price = () => (screen.getByRole('textbox', { name: 'Quoted price' }) as HTMLInputElement).value
const row = (name: string) => screen.getByText(name, { exact: true }).parentElement as HTMLElement
beforeEach(() => { vi.clearAllMocks() })

// The user's own test, 27 Dec 2026 (9): a company that has stopped was still there to choose.
it('is for no company that is closed — but the one it is for already', () => {
  const cos = () => screen.getAllByRole('option').map(o => o.textContent).filter(x => x === 'Carres' || x === 'CMI' || x === 'Hookka')
  const [CAR, CMI, HK] = [{ id: 's1', code: 'CAR', name: 'Carres' }, { id: 's2', code: 'CMI', name: 'CMI', closed: true }, { id: 's3', code: 'HK', name: 'Hookka' }]
  drawFor([CAR, CMI, HK], item('Reels video', 2, 800))
  expect(cos()).toEqual(['Carres', 'Hookka'])
  cleanup()
  drawFor([{ ...CAR, closed: true }, HK], item('Reels video', 2, 800))
  expect(cos()).toEqual(['Carres', 'Hookka'])
})

describe('a package in a quotation', () => {
  it('an item with a unit price: its quantity is stepped, and the price follows', () => {
    draw(item('Reels video', 2, 800))
    fireEvent.click(screen.getByRole('button', { name: 'One more' }))
    expect([price(), row('Reels video').textContent]).toEqual(['4700', 'Workflows ·Reels video−3+RM 800+RM 800'])
  })

  it('one without: its quantity is read — no stepper that would leave the price as it is — and it has no unit price', () => {
    draw(item('Reels video', 2, 0), item('Social media poster', 4, 0))
    expect([screen.queryAllByRole('button', { name: /^One (more|less)$/ }).length, row('Reels video').textContent, price()]).toEqual([0, 'Workflows ·Reels video2——', '3900'])
    // Its price is still set by hand.
    fireEvent.change(screen.getByRole('textbox', { name: 'Quoted price' }), { target: { value: '5000' } })
    expect(screen.getByText(/price set by hand/)).toBeTruthy()
  })

  it('one moved before that: put back to what the package has', () => {
    draw(item('Reels video', 6, 0, 2))
    fireEvent.click(screen.getByRole('button', { name: 'Reset to list' }))
    expect(row('Reels video').textContent).toBe('Workflows ·Reels video2——')
    expect(screen.queryByRole('button', { name: 'Reset to list' })).toBeNull()
  })
})
