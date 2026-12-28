import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import type { ContsOverview, ContsSku } from '@/lib/conts/sku'
import ContsSkuTab from './ContsSkuTab'

vi.mock('../conts-actions', () => ({}))
type Api = NonNullable<ComponentProps<typeof ContsSkuTab>['api']>
afterEach(cleanup)

const sku = (code: string, over: Partial<ContsSku> = {}): ContsSku => ({
  code, name: `Name ${code}`, description: '', erp_group: 'FURNITURE', sub_category: 'Sofa', model: 'M1', model_name: 'Milan', uom: 'UNIT', active: true, gone: false, photo_url: null, own_photo: null, main_supplier: 'HIN LIM FURNITURE', own: false, erp_sku: '', erp_sku_ok: false,
  own_name: null, own_description: null, erp_name: `Name ${code}`, erp_description: '', erp_price: null, own_price: 100, price: 100, is_on: false, category: 'Sofa', own_category: null, group_on: true, category_on: true, model_on: true, offered: false, ...over,
})
const overview: ContsOverview = {
  total: 3, on: 1, offered: 1, unpriced: [], sync: null,
  groups: [{ key: 'Furniture', on: true, skus: 3, offered: 1 }, { key: 'Lighting', on: true, skus: 1, offered: 0 }],
  categories: [{ key: 'Lamp', on: true, skus: 1, offered: 0, groups: ['Lighting'] }, { key: 'Sofa', on: true, skus: 3, offered: 1, groups: ['Furniture'] }], models: [{ key: 'M1', name: 'Milan', on: true, skus: 3, offered: 1, groups: ['Furniture'], categories: ['Sofa'] }],
}
function mount(canEdit = true) {
  const rows = [sku('A1'), sku('A2', { is_on: true, own_price: 88, price: 88, offered: true })]
  const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
  const api = {
    contsOverview: vi.fn(() => ok(overview)), contsSkuPage: vi.fn<Api['contsSkuPage']>(() => ok({ total: 3, rows })), setContsSkus: vi.fn<Api['setContsSkus']>(() => ok(1)), setContsPrices: vi.fn<Api['setContsPrices']>(r => ok(r.length)), contsVersion: vi.fn<Api['contsVersion']>(() => ok('t1')), switchConts: vi.fn<Api['switchConts']>(() => ok(null)), saveContsOwn: vi.fn<Api['saveContsOwn']>(() => ok('IR-0001')), removeContsOwn: vi.fn<Api['removeContsOwn']>(() => ok(null)),
    startContsSync: vi.fn(() => ok('run')), syncContsPage: vi.fn((_r: string, after: string | null) => ok({ count: 500, next: after ? null : 'A500' })), finishContsSync: vi.fn(() => ok({ total: 1000, gone: 2 })),
  }
  render(<ContsSkuTab overview={overview} first={{ total: 3, rows }} canEdit={canEdit} connected api={api} />)
  return api
}

it('switches one SKU; typed prices wait, are confirmed together, then saved', async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('switch', { name: 'A1 on the quote' }))
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(['A1'], null, { on: true }))
  await screen.findByText('A1 is on.')
  const price = screen.getByLabelText('Selling price of A1')
  fireEvent.change(price, { target: { value: '1,250.5' } }); fireEvent.blur(price)
  fireEvent.click(screen.getByRole('button', { name: 'Selling price of A2: remove' }))
  expect(screen.getByText('2 prices not saved yet')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  const box = screen.getByRole('dialog')
  expect(within(box).getByText('1,250.50')).toBeTruthy()
  expect(within(box).getByText('No price, so not on the quote')).toBeTruthy()
  expect(api.setContsPrices).not.toHaveBeenCalled()
  fireEvent.click(within(box).getByRole('button', { name: 'Go back' }))
  expect(api.setContsPrices).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and save' }))
  await screen.findByText('2 prices saved.')
  expect(api.setContsPrices).toHaveBeenCalledWith([{ code: 'A1', price: 1250.5 }, { code: 'A2', price: null }])
  expect(screen.queryByText(/not saved yet/)).toBeNull()
})
it('throws typed prices away, and drops one typed back as it was', () => {
  mount()
  const price = screen.getByLabelText('Selling price of A1') as HTMLInputElement
  fireEvent.change(price, { target: { value: '5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
  expect(price.value).toBe('100.00')
  fireEvent.change(price, { target: { value: '100' } })
  expect(screen.queryByText(/not saved yet/)).toBeNull()
})
it('follows a price somebody else saved while the page is open, and keeps what is being typed', async () => {
  vi.useFakeTimers()
  try {
    const api = mount()
    await vi.advanceTimersByTimeAsync(0)
    fireEvent.change(screen.getByLabelText('Selling price of A2'), { target: { value: '77' } })
    api.contsVersion.mockResolvedValue({ ok: true, data: 't2' })
    api.contsSkuPage.mockResolvedValue({ ok: true, data: { total: 2, rows: [sku('A1', { own_price: 140, price: 140 }), sku('A2', { own_price: 88, price: 88 })] } })
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect((screen.getByLabelText('Selling price of A1') as HTMLInputElement).value).toBe('140.00')
    expect((screen.getByLabelText('Selling price of A2') as HTMLInputElement).value).toBe('77')
  } finally { vi.useRealTimers() }
})
it("follows the ERP's selling price where none is typed, and can go back to it", async () => {
  const api = mount()
  api.contsSkuPage.mockResolvedValue({ ok: true, data: { total: 2, rows: [sku('A1', { erp_price: 120, own_price: null, price: 120 }), sku('A2', { erp_price: 90, own_price: 88, price: 88 })] } })
  fireEvent.click(screen.getByRole('switch', { name: 'A1 on the quote' }))
  expect(await screen.findByText('From the ERP')).toBeTruthy()
  expect((screen.getByLabelText('Selling price of A1') as HTMLInputElement).value).toBe('120.00')
  await waitFor(() => expect((screen.getByRole('button', { name: 'Selling price of A2: use erp price' }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Selling price of A2: use erp price' }))
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  const box = screen.getByRole('dialog')
  expect(within(box).getByText('Follows the ERP')).toBeTruthy()
  expect(within(box).getByText('90.00')).toBeTruthy()
})
it('refuses a price of 0 and saves nothing', async () => {
  const api = mount()
  const price = screen.getByLabelText('Selling price of A1')
  fireEvent.change(price, { target: { value: '0' } }); fireEvent.blur(price)
  fireEvent.click(screen.getByRole('button', { name: 'Check and save' }))
  expect((await screen.findByRole('alert')).textContent).toContain('above 0')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(api.setContsPrices).not.toHaveBeenCalled()
})
it('switches every SKU found, and has no category of its own to type', async () => {
  const api = mount()
  fireEvent.click(screen.getByLabelText('Pick every SKU shown'))
  fireEvent.click(screen.getByRole('button', { name: 'Pick all 3 found' }))
  expect(screen.queryByText('IR CATEGORY')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(null, expect.objectContaining({ state: '' }), { on: true }))
})
it('switches a whole model, and syncs page by page', async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Modular' }))
  expect(screen.getByText('1 of 3 on quote')).toBeTruthy()
  fireEvent.click(within(screen.getByRole('table')).getByRole('switch', { name: 'M1 on the quote' }))
  await waitFor(() => expect(api.switchConts).toHaveBeenCalledWith('model', 'M1', false))
  await screen.findByText('M1 is off.')
  fireEvent.click(screen.getByRole('button', { name: 'Update now' }))
  expect(await screen.findByText(/1,000 SKUs updated, 2 gone from the ERP/)).toBeTruthy()
  expect(api.syncContsPage.mock.calls.map(x => x[1])).toEqual([null, 'A500'])
})
it("has the ERP's categories in its order, their sub-categories under them, each with a switch", async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Furniture' }))
  await waitFor(() => expect(api.contsSkuPage).toHaveBeenCalledWith(expect.objectContaining({ group: 'Furniture' }), 0))
  expect(screen.queryByRole('button', { name: 'Lamp' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Sofa' }))
  await waitFor(() => expect(api.contsSkuPage).toHaveBeenCalledWith(expect.objectContaining({ group: 'Furniture', category: 'Sofa' }), 0))
  fireEvent.click(screen.getByRole('button', { name: 'All furniture' }))
  fireEvent.click(screen.getByRole('button', { name: 'All' }))
  fireEvent.click(screen.getByRole('button', { name: 'Categories' }))
  expect(within(screen.getByRole('table')).getAllByRole('switch').map(x => x.getAttribute('aria-label'))).toEqual(['Furniture on the quote', 'Sofa on the quote', 'Lighting on the quote', 'Lamp on the quote'])
  fireEvent.click(screen.getByRole('switch', { name: 'Furniture on the quote' }))
  await waitFor(() => expect(api.switchConts).toHaveBeenCalledWith('group', 'Furniture', false))
})
it('names the items on the quote that still need a price, and marks those without an ERP SKU', () => {
  render(<ContsSkuTab overview={{ ...overview, unpriced: ['PARTITION DOOR'] }} first={{ total: 1, rows: [sku('RN-PARTITION-DOOR', { own: true, is_on: true, own_price: null, price: null })] }} canEdit connected api={{} as Api} />)
  expect(screen.getByRole('alert').textContent).toBe('1 item on the quote still needs a selling price: PARTITION DOOR.')
  expect(screen.getByText('NO ERP SKU')).toBeTruthy()
})
it("adds IR's own photo to a SKU, says why when it cannot, and takes it off again", async () => {
  const api = mount(), upload = vi.fn<(f: File) => Promise<string>>().mockResolvedValueOnce('/files/ir-quote/config/u/a.jpg').mockRejectedValueOnce(new Error('Use a JPG, PNG or WebP.'))
  cleanup()
  render(<ContsSkuTab overview={overview} first={{ total: 1, rows: [sku('A1', { own_photo: '/files/x.jpg', photo_url: '/files/x.jpg' })] }} canEdit connected api={api} upload={upload} />)
  const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Photo of A1'), { target: { files: [file] } })
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(['A1'], null, { photo: '/files/ir-quote/config/u/a.jpg' }))
  await screen.findByText('A1 has a new photo.')
  fireEvent.change(screen.getByLabelText('Photo of A1'), { target: { files: [file] } })
  expect(await screen.findByText('Use a JPG, PNG or WebP.')).toBeTruthy()
  expect(api.setContsSkus).toHaveBeenCalledTimes(1)
})
it('adds an item of its own, and keeps the form with the reason when it is refused', async () => {
  const api = mount()
  api.saveContsOwn.mockResolvedValueOnce({ ok: false, error: 'A1 is already on the list. Use another code.' })
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
  const box = screen.getByRole('dialog'), press = () => fireEvent.click(within(box).getByRole('button', { name: 'Add item' }))
  press()
  expect(api.saveContsOwn).not.toHaveBeenCalled()
  for (const [label, value] of [['Name', 'Shelf'], ['Category', 'Sofa'], ['Unit', 'PCS'], ['Selling price (RM)', '1,250']]) fireEvent.change(within(box).getByLabelText(label), { target: { value } })
  press()
  expect((await within(box).findByRole('alert')).textContent).toContain('already on the list')
  press()
  await screen.findByText(/IR-0001 is added/)
  expect(api.saveContsOwn).toHaveBeenLastCalledWith({ code: '', name: 'Shelf', description: '', category: 'Sofa', uom: 'PCS', erpSku: '', price: 1250, on: true }, true)
  expect(api.contsSkuPage).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'IR-0001' }), 0)
})
it('edits and deletes only what was added here', async () => {
  const api = mount(); cleanup()
  render(<ContsSkuTab overview={overview} first={{ total: 2, rows: [sku('A1'), sku('IR-0001', { own: true, name: 'Shelf' })] }} canEdit connected api={api} />)
  expect(screen.queryByRole('button', { name: 'Delete A1' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Edit IR-0001' }))
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Wall shelf' } })
  fireEvent.change(screen.getByLabelText('The Conts SKU'), { target: { value: ' RN-SHELF ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.saveContsOwn).toHaveBeenCalledWith(expect.objectContaining({ code: 'IR-0001', name: 'Wall shelf', erpSku: 'RN-SHELF' }), false))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  cleanup()
  render(<ContsSkuTab overview={overview} first={{ total: 1, rows: [sku('IR-0001', { own: true })] }} canEdit connected api={api} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete IR-0001' }))
  expect(api.removeContsOwn).not.toHaveBeenCalled()
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(api.removeContsOwn).toHaveBeenCalledWith('IR-0001'))
})
it("changes an ERP SKU's name and description for the CRM alone", async () => {
  const api = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Edit A1' }))
  const box = screen.getByRole('dialog')
  expect(within(box).getByText(/ERP name: Name A1/)).toBeTruthy()
  fireEvent.change(within(box).getByLabelText('Name'), { target: { value: ' Swing door wardrobe ' } })
  fireEvent.change(within(box).getByLabelText('Description'), { target: { value: 'Soft close' } })
  api.setContsSkus.mockResolvedValueOnce({ ok: false, error: 'A name is at most 200 characters.' })
  fireEvent.click(within(box).getByRole('button', { name: 'Save' }))
  await within(box).findByText('A name is at most 200 characters.')
  fireEvent.click(within(box).getByRole('button', { name: 'Save' }))
  await screen.findByText('A1 is saved.')
  expect(api.setContsSkus).toHaveBeenLastCalledWith(['A1'], null, { name: 'Swing door wardrobe', description: 'Soft close' })
  expect(api.saveContsOwn).not.toHaveBeenCalled()
})

it("never fills in the ERP's description, and a blank name is the ERP's again", async () => {
  const api = mount(); cleanup()
  render(<ContsSkuTab overview={overview} first={{ total: 1, rows: [sku('A1', { name: 'Ours', own_name: 'Ours', description: 'Supplier 300-T', erp_description: 'Supplier 300-T' })] }} canEdit connected api={api} />)
  expect(screen.getByText('ERP name: Name A1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Edit A1' }))
  const box = screen.getByRole('dialog')
  expect((within(box).getByLabelText('Description') as HTMLInputElement).value).toBe('')
  fireEvent.change(within(box).getByLabelText('Name'), { target: { value: '' } })
  fireEvent.click(within(box).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(api.setContsSkus).toHaveBeenCalledWith(['A1'], null, { name: null, description: null }))
})

it('says which The Conts SKU an item of its own is sold as', () => {
  const api = mount(); cleanup()
  render(<ContsSkuTab overview={overview} first={{ total: 3, rows: [sku('IR-0001', { own: true, erp_sku: 'RN-PAINTING', erp_sku_ok: true }), sku('IR-0002', { own: true, erp_sku: 'RN-OLD' }), sku('IR-0003', { own: true })] }} canEdit connected api={api} />)
  for (const said of ['SO: RN-PAINTING', 'RN-OLD NOT ACTIVE', 'NO ERP SKU']) expect(screen.getByText(said)).toBeTruthy()
})
it('shows each main supplier', () => {
  mount()
  expect(screen.getByText('MAIN SUPPLIER')).toBeTruthy()
  expect(screen.getAllByText('HIN LIM FURNITURE')).toHaveLength(2)
})
it('only reads without Edit', () => {
  mount(false)
  expect(screen.queryByRole('button', { name: 'Update now' })).toBeNull()
  expect((screen.getByRole('switch', { name: 'A1 on the quote' }) as HTMLButtonElement).disabled).toBe(true)
})
// The user, 2026-12-28: "那个长的文字可以像erp 的那样延长，不要像现在那样变成一个很多的文字".
it('keeps a long description on one line, whole on hover', () => {
  const long = 'Size: DIA460 H480 Colour: BEIGE Assembly: SETUP (BUILT UP) Pack: 1PC/CTN'
  render(<ContsSkuTab overview={overview} first={{ total: 1, rows: [sku('A1', { description: long })] }} canEdit connected api={{} as Api} />)
  const words = screen.getByText(long)
  expect(words.title).toBe(long)
  expect(words.closest('td')!.className).toMatch(/skuLine/)
  expect(words.closest('td')!.hasAttribute('data-wrap')).toBe(false)
})
