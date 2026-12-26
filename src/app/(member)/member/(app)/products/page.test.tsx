import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Each view has its own Product List (2026-12-26 — the user: "我在 IR view 里，不应该在 product list 里看到 fair 的所有东西；如果没有的，就写没有资讯就好").
const m = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => { throw new Error(`to ${to}`) }),
  fair: vi.fn(async (): Promise<unknown> => []),
  status: vi.fn(async () => ({ lastStatus: 'error' })),
  conts: vi.fn(async () => ({ ok: true, data: {} })),
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('next/navigation', () => ({
  redirect: m.redirect,
  usePathname: () => '/member/products',
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/auth', () => ({ getMemberUser: async () => ({ id: 'u' }) }))
vi.mock('@/lib/member/product-access', () => ({ canEditProductList: async () => true, productListAccess: async () => ({ group: 'PRINCIPAL', audience: 'Principal only' }) }))
vi.mock('@/lib/conts/erp', () => ({ contsConfigured: () => true }))
vi.mock('@/app/(portal)/revenue/_lib/sub-departments', () => ({
  listSubDepartments: async () => [['dc', 'DC'], ['fair', 'Fair'], ['ir', 'IR']].map(([slug, name]) => ({ id: `${slug}-id`, slug, name, schemeId: `s-${slug}` })),
}))
vi.mock('./load', () => ({
  costingGapWindow: () => ({ from: '2026-08-01', to: '2027-01-01' }), toPickSku: (s: unknown) => s, loadMirrorStatus: m.status,
  loadBrandDivisors: m.fair, loadCombos: m.fair, loadCostRatioBrands: m.fair, loadCostRatios: m.fair, loadCostingGaps: m.fair, loadGwp: m.fair,
  loadKivCosts: m.fair, loadMaintenance: m.fair, loadModels: m.fair, loadSchemeBrands: m.fair, loadSchemeRules: m.fair, loadSkus: m.fair, loadSofaSizes: m.fair,
}))
vi.mock('./conts-actions', () => ({ contsOverview: m.conts, contsSkuPage: m.conts, contsBoard: m.conts }))
vi.mock('./_components/SkuMasterTab', () => ({ default: () => <p>Houzs SKUs</p> }))
vi.mock('./_components/ContsSkuTab', () => ({ default: () => <p>The Conts SKUs</p> }))
vi.mock('./_components/ContsModularTab', () => ({ default: () => <p>The Conts items</p> }))
for (const tab of ['ModularTab', 'MaintenanceTab', 'ComboPricingTab', 'CostingGapsSection', 'CostSettingTab', 'GwpTab']) vi.doMock(`./_components/${tab}`, () => ({ default: () => <p>{tab}</p> }))

const TABS = ['sku', 'modular', 'maintenance', 'combos', 'gaps', 'costing', 'gwp']
async function open(query: { tab?: string; q?: string; department?: string }) {
  cleanup()
  const { default: ProductListPage } = await import('./page')
  render(await ProductListPage({ searchParams: Promise.resolve(query) }))
}

beforeEach(() => { vi.clearAllMocks() })
afterEach(cleanup)

describe('the Product List by view', () => {
  it("shows Fair its own list, and nothing of IR's", async () => {
    await open({ department: 'fair-id' })
    expect(screen.getByText('Houzs SKUs')).toBeInTheDocument()
    expect(screen.getByText('Principal only · Fair')).toBeInTheDocument()
    expect(m.conts).not.toHaveBeenCalled()
  })

  it("shows IR The Conts' SKUs and their Modular, and says so where it has nothing", async () => {
    for (const tab of TABS) {
      await open({ tab, department: 'ir-id' })
      if (tab === 'sku') expect(screen.getByText('The Conts SKUs')).toBeInTheDocument()
      else if (tab === 'modular') expect(screen.getByText('The Conts items')).toBeInTheDocument()
      else expect(screen.getByText('No information yet.')).toBeInTheDocument()
      expect(screen.getByText('Principal only · IR')).toBeInTheDocument()
    }
    // Nothing of Fair's is read, its catalogue's delivery notice included.
    expect(m.fair).not.toHaveBeenCalled()
    expect(m.status).not.toHaveBeenCalled()
  })

  it('says DC has nothing yet, on every tab', async () => {
    for (const tab of TABS) {
      await open({ tab, department: 'dc-id' })
      expect(screen.getByText('No information yet.')).toBeInTheDocument()
    }
    expect(m.fair).not.toHaveBeenCalled()
    expect(m.conts).not.toHaveBeenCalled()
  })

  it("opens Fair's for a link that names no view, and IR's for an old IR SKU Master link", async () => {
    await open({})
    expect(screen.getByText('Houzs SKUs')).toBeInTheDocument()
    await expect(open({ tab: 'conts', q: 'TV' })).rejects.toThrow('to /member/products?q=TV&department=ir-id')
  })
})
