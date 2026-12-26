import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import type { ContsBoard, ContsCard, ContsCardSku, ContsOverview } from '@/lib/conts/sku'
import ContsModularTab from './ContsModularTab'

vi.mock('../conts-actions', () => ({}))
type Api = NonNullable<ComponentProps<typeof ContsModularTab>['api']>
afterEach(cleanup)

const sku = (code: string, over: Partial<ContsCardSku> = {}): ContsCardSku => ({
  code, name: `Name ${code}`, description: '', model_name: 'Milan', uom: 'UNIT', active: true, gone: false, price: 100, is_on: false, offered: false, group_on: true, category_on: true, model_on: true, ...over,
})
const card = (key: string, category: string, skus: ContsCardSku[], over: Partial<ContsCard> = {}): ContsCard => ({
  key, solo: false, group: 'Furniture', category, model_on: true, offered: skus.filter(s => s.offered).length, skus, ...over,
})
const overview: ContsOverview = {
  total: 5, on: 2, offered: 1, unpriced: [], sync: null, models: [],
  groups: [{ key: 'Furniture', on: true, skus: 5, offered: 1 }, { key: 'Lighting', on: true, skus: 1, offered: 0 }],
  categories: [{ key: 'Sofa', on: true, skus: 4, offered: 1, groups: ['Furniture'] }, { key: 'Table', on: false, skus: 1, offered: 0, groups: ['Furniture'] }],
}
const CARDS = [
  card('M1', 'Sofa', [sku('A1', { is_on: true, offered: true }), sku('A2', { price: 80 })]),
  card('M2', 'Sofa', [sku('B1'), sku('B2', { active: false })]),
  card('T1', 'Table', [sku('T1', { is_on: true, price: null, name: '-', model_name: 'Oak table' })], { solo: true }),
]
const BOARD: ContsBoard = { total: 90, sections: [{ group: 'Furniture', category: 'Sofa', cards: 88, on: 1 }, { group: 'Furniture', category: 'Table', cards: 2, on: 1 }], cards: CARDS }

function mount(canEdit = true) {
  const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
  const api = {
    contsBoard: vi.fn<Api['contsBoard']>(() => ok(BOARD)), contsOverview: vi.fn(() => ok(overview)), contsVersion: vi.fn<Api['contsVersion']>(() => ok('t1')),
    setContsSkus: vi.fn<Api['setContsSkus']>(() => ok(1)), switchConts: vi.fn<Api['switchConts']>(() => ok(null)),
  }
  render(<ContsModularTab overview={overview} first={BOARD} canEdit={canEdit} api={api} />)
  return api
}
const press = (name: string) => fireEvent.click(screen.getByRole('switch', { name }))

it("draws the ERP's categories and items as Fair's board, and says why one that is on is not offered", () => {
  mount()
  const furniture = screen.getByRole('region', { name: 'Furniture' })
  expect(within(furniture).getByText('90 items · 2 on')).toBeTruthy()
  expect(within(screen.getByRole('group', { name: 'Furniture · Sofa' })).getByText('88 items · 1 on')).toBeTruthy()
  expect(screen.getByRole('switch', { name: 'M1 on the quote' }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('switch', { name: 'M2 on the quote' }).getAttribute('aria-checked')).toBe('false')
  const table = screen.getByRole('button', { name: 'Open T1' })
  expect(within(table).getByText('Oak table')).toBeTruthy()
  expect(within(table).getByText('No price')).toBeTruthy()
})

it('switches an item on by its active SKUs, one of several off by its model, one alone by its SKU', async () => {
  const api = mount()
  press('M2 on the quote')
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(['B1'], null, { on: true }))
  await screen.findByText('M2 is on.')
  press('M1 on the quote')
  await screen.findByText('M1 is off.')
  expect(api.switchConts).toHaveBeenCalledWith('model', 'M1', false)
  expect(api.setContsSkus).toHaveBeenCalledTimes(1)
  press('T1 on the quote')
  await screen.findByText('T1 is off.')
  expect(api.setContsSkus).toHaveBeenLastCalledWith(['T1'], null, { on: false })
})

it('switches a whole category or sub-category, and says a refusal', async () => {
  const api = mount()
  press('The whole of Furniture on the quote')
  await screen.findByText('Furniture is off.')
  expect(api.switchConts).toHaveBeenCalledWith('group', 'Furniture', false)
  api.switchConts.mockResolvedValueOnce({ ok: false, error: 'Not allowed.' })
  press('All of Table on the quote')
  await screen.findByText('Not allowed.')
  expect(api.switchConts).toHaveBeenLastCalledWith('category', 'Table', true)
})

it('opens a card on its SKUs and ticks one', async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Open M1' }))
  const box = screen.getByRole('dialog')
  expect(within(box).getByText('Sales can pick 1 of 2 SKUs on a quote.')).toBeTruthy()
  fireEvent.click(within(box).getByRole('checkbox', { name: 'Offer SKU A2' }))
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(['A2'], null, { on: true }))
  await within(box).findByText('A2 is on.')
})

it('filters by category, by what is on and by what is typed, and shows more', async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Furniture' }))
  await waitFor(() => expect(api.contsBoard).toHaveBeenLastCalledWith({ q: '', group: 'Furniture', category: '', show: '' }, 0, 60))
  fireEvent.click(screen.getByRole('button', { name: 'Sofa' }))
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'on' } })
  fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'milan' } })
  await waitFor(() => expect(api.contsBoard).toHaveBeenLastCalledWith({ q: 'milan', group: 'Furniture', category: 'Sofa', show: 'on' }, 0, 60))
  api.contsBoard.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Show 60 more' }))
  await waitFor(() => expect(api.contsBoard).toHaveBeenCalledWith(expect.objectContaining({ q: 'milan' }), 0, 63))
})

it('changes nothing for somebody who may only look', () => {
  mount(false)
  for (const s of screen.getAllByRole('switch')) expect((s as HTMLButtonElement).disabled).toBe(true)
})
