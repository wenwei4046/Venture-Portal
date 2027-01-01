import { expect, it } from 'vitest'
import { SECTIONS, showroomFields } from '@/test/showroom-fields'
import { countedOf } from './admin'
import { asked } from './model'
import { setupOf } from './setup-of'

it('offers Performance’s showrooms under its own brands, and knows where a branch is counted', () => {
  const { perf, brands } = setupOf({ shops: [], brands: [{ id: 'a', name: '2990s mini', outlets: [] }, { id: 'b', name: 'Akemi', outlets: [] }], branches: [{ id: 'CKJ', name: 'Carress Kelana Jaya', place: 'Kelana Jaya' }, { id: 'S-1', name: '2990s Puchong', place: 'Puchong' }] })
  expect([perf.brands.map(b => b.code), perf.branches, brands.map(b => b.perf)]).toEqual([['2990', 'CAR', 'DC', 'CONTS'], [{ id: 'CKJ', name: 'Kelana Jaya', brand: 'CAR' }, { id: 'S-1', name: 'Puchong', brand: '2990' }], ['2990', '']])
  expect([countedOf({ id: 'CKJ', branch: 'CKJ' }, perf), countedOf({ id: 'S-1', branch: 'S-1' }, perf), countedOf({ id: 'S-2', branch: 'CKJ' }, perf), countedOf({ id: 'S-1', branch: null }, perf)])
    .toEqual([{ brand: 'CAR', to: 'CKJ' }, { brand: '2990', to: 'own' }, { brand: 'CAR', to: 'CKJ' }, { brand: '', to: '' }])
})
it('asks by the showroom’s own parts, a sale’s right under the status wherever that stands', () => {
  const fields = showroomFields(["2990's"]), [visit, customer, looking, result, sold] = SECTIONS
  expect(asked(fields, [result, visit, sold, looking, customer], 'close_sales').map(x => x.key)).toEqual(['status', 'purchaseOn', 'orderNo', 'items', 'addOns', 'sales', 'remarks', 'staff', 'visitOn', 'brand', 'products', 'name', 'phone', 'repeat', 'source'])
})
