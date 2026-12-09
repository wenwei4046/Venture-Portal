import { describe, expect, it } from 'vitest'
import { branchBrand, branchCounts, branchLabel, branchMenu, inboxOutletRows, passesBranch } from './outlets'

// The Inbox's Filters › OUTLET (2026-11-11 — the user: "筛选brand, outlet 的方式再容易看懂").
describe('inboxOutletRows', () => {
  const brands = [{ id: 'b1', name: '2990s' }, { id: 'b2', name: 'Carress' }, { id: 'b3', name: '2990s mini' }]
  const outlets = [
    { id: 'o1', brandId: 'b1', name: 'Kelana Jaya' },
    { id: 'o2', brandId: 'b2', name: 'Puchong' },
    { id: 'o3', brandId: 'b1', name: 'Cheras' },
  ]
  const draw = (brand: string) => inboxOutletRows(outlets, brands, brand).map(r => (r.kind === 'head' ? `# ${r.label}` : r.label))

  it('All brands: each brand’s outlets under its name, in the brands’ order, then No outlet', () => {
    expect(draw('all')).toEqual(['# 2990S', 'Kelana Jaya', 'Cheras', '# CARRESS', 'Puchong', 'No outlet'])
  })
  it('one brand picked: only its outlets', () => {
    expect(draw('b2')).toEqual(['# CARRESS', 'Puchong', 'No outlet'])
  })
  it('a brand with no outlets: only No outlet', () => {
    expect(draw('b3')).toEqual(['No outlet'])
  })
})

// The Branch menu everywhere (2026-12-10 — the user: "所有的brands 都改成branch").
describe('the Branch filter', () => {
  const brands = [{ id: 'b1', name: '2990s' }, { id: 'b2', name: 'Carress' }]
  const outlets = [{ id: 'o1', brandId: 'b1', name: 'Kelana Jaya' }, { id: 'o2', brandId: 'b2', name: 'Puchong' }]
  const items = [{ o: 'o1', b: 'b1' }, { o: null, b: 'b1' }, { o: 'o2', b: 'b2' }]
  it('lists All branches, each brand with its outlets, then No branch, with counts', () => {
    const counts = branchCounts(items, x => x.o, x => x.b)
    expect(branchMenu(outlets, brands, counts).map(r => [r.kind, r.label, r.count])).toEqual([
      ['all', 'All branches', 3], ['brand', '2990s', 2], ['outlet', 'Kelana Jaya', 1], ['brand', 'Carress', 1], ['outlet', 'Puchong', 1], ['none', 'No branch', 1],
    ])
  })
  it('a brand takes its whole brand, an outlet its own, No branch those with none', () => {
    expect(items.filter(x => passesBranch('b:b1', x.o, x.b))).toHaveLength(2)
    expect(items.filter(x => passesBranch('o2', x.o, x.b))).toHaveLength(1)
    expect(items.filter(x => passesBranch('none', x.o, x.b))).toHaveLength(1)
    expect(passesBranch('b:b2', null, ['b1', 'b2'])).toBe(true)
  })
  it('names the pick and the brand it stands for', () => {
    expect(branchLabel(outlets, brands, 'all')).toBe('All branches')
    expect(branchLabel(outlets, brands, 'b:b2')).toBe('Carress')
    expect(branchLabel(outlets, brands, 'o1')).toBe('Kelana Jaya')
    expect(branchBrand(outlets, 'o2')).toBe('b2')
    expect(branchBrand(outlets, 'none')).toBeNull()
  })
})
