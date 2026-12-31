import { brandOf, PERF_BRANDS, placeOf } from '@/lib/marketing/outlets-of'
import type { Setup, SetupBrand, SetupShop } from './admin'

type Row = { brands: Omit<SetupBrand, 'perf'>[]; shops: SetupShop[]; branches: { id: string; name: string; place: string }[] }
/** `showroom_log_admin`'s answer, with Performance's showrooms under the brands and names Performance itself draws them by. Pure. */
export function setupOf(data: unknown): Setup {
  const r = data as Row
  const at = (b: Row['branches'][number]) => ({ id: b.id, name: b.name, type: 'Showroom' as const, erpBranch: b.place, crmBrand: null })
  const branches = r.branches.map(b => ({ id: b.id, name: placeOf(at(b)), brand: brandOf(at(b)) }))
  return {
    shops: r.shops,
    brands: r.brands.map(b => ({ ...b, perf: PERF_BRANDS.find(p => p.code === brandOf({ id: '', name: b.name, crmBrand: null }).code)?.code ?? '' })),
    perf: { brands: [...new Map([...PERF_BRANDS, ...branches.map(b => b.brand)].map(b => [b.code, b])).values()], branches: branches.map(b => ({ ...b, brand: b.brand.code })) },
  }
}
