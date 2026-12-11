import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ByBrand, { type BrandRow } from './ByBrand'

const row = (name: string, n: number, rev: number): BrandRow => ({
  name, n: String(n), sp: '—', cpl: '—', vis: '1', vr: '10.0%', won: '1', rev: 'RM ' + rev, roas: '—', aov: '—',
  v: { n, sp: 0, cpl: 0, vis: 1, vr: 0.1, won: 1, rev, roas: 0, aov: 0 },
})

describe('By brand as a bar chart with a drop-down (2026-12-11)', () => {
  it('opens on Inquiry bars, switches figure, and shows the full table on "All figures"', () => {
    render(<ByBrand rows={[row('2990\'s', 200, 95000), row('2990\'s Mini', 5, 3000)]} />)
    expect(screen.getByText('200')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.change(screen.getByLabelText('Figure to show by brand'), { target: { value: 'rev' } })
    expect(screen.getByText('RM 95000')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Figure to show by brand'), { target: { value: 'all' } })
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })
})
