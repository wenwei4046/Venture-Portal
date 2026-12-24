import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Products2990 from './Products2990'
import type { Retail2990 } from '@/lib/report/retail'

const shop: Retail2990 = {
  skus: [
    { c: 'B-2A', n: 'SOFA', k: 'SOFA', m: '2392', bm: '2392', id: 'm1', mod: '2A(LHF)', on: true, s: [{ h: '24', t: 'PRICE_1', p: 1990 }, { h: '28', t: 'PRICE_1', p: 2190 }] },
    { c: 'AKKA (K)', n: 'AKKA', k: 'MATTRESS', m: 'Akka', sz: 'KING', on: true, p: 2990 }],
  combos: [{ bm: '2392', l: '2A + L', mods: [], p: { 24: 3990, 28: 4490 } }],
  addons: { fabric: [{ on: 'sofa', ref: null, tier: 'PRICE_2', price: 190 }], extras: [{ group: 'special', label: 'Latex Seat', when: null, price: 490 }] },
  pricesAt: '2026-12-24T01:00:00Z',
  stories: [{ id: 'm1', name: '2392', cat: 'Sofa', series: 2, price: 3990, media: 'https://api.example.com/media', at: null, content: { hero: null, homes: [],
    items: [{ name: 'About', h: '', t: 'Drawn around a single line.', f: '', b1: '', b2: '', p1: null, m: { key: 'product-stories/a.jpg', kind: 'image' } }] } }],
}
const orders = [{ id: '1', day: '2026-12-02', venue: null, state: null, by: null, total: 3990, lines: [{ g: 'sofa', c: 'B-2A', q: 2, a: 7980, k: 'SOFA', m: '2392', mod: '2A(LHF)' }] }]
const W = { from: '2026-12-01', to: '2026-12-31', venue: 'all', rooms: [], orders }

describe('Products', () => {
  it('shows price and units, and opens on the sets, modules and story', () => {
    render(<Products2990 shop={shop} {...W} />)
    const row = screen.getByRole('button', { name: /2392/ })
    expect(row.closest('tr')).toHaveTextContent('RM 3,990 – RM 4,4902')
    expect(screen.queryByText('Drawn around a single line.')).toBeNull()
    fireEvent.click(row)
    expect(screen.getByText('Drawn around a single line.')).toBeInTheDocument()
    expect(screen.getByText('24″ RM 3,990 · 28″ RM 4,490')).toBeInTheDocument()
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://api.example.com/media/a.jpg')
  })
  it('says the prices have not arrived, and still counts what was sold', () => {
    render(<Products2990 shop={null} {...W} />)
    expect(screen.getByText(/have not arrived from the ERP yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2392/ }).closest('tr')).toHaveTextContent('—2')
  })
  it('finds a product by name', () => {
    render(<Products2990 shop={shop} {...W} />)
    fireEvent.change(screen.getByLabelText('Find a product'), { target: { value: 'akk' } })
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
