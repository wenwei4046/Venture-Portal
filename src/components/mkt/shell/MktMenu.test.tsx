import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { mktNavRows, type MktNavKey } from '@/lib/marketing/nav'
import { DropHost } from '../frame/Drop'

// 2026-12-26 — Marketing View v2's menu (note 01): a row a page, a number where something waits, Performance with its pages
// under it, the name at the foot.

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('@/lib/nav-warm', () => ({ warmOnIntent: vi.fn(), cancelWarmIntent: vi.fn() }))

import MktMenu, { type MktMenuProps } from './MktMenu'

const TABS = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', 'mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view', 'mkt.perf_social.view', 'mkt.my_claims.view', 'mkt.claims_approve.view', 'mkt.tracking.view', 'mkt.pool.view']
const on = { onFold: vi.fn(), onClose: vi.fn(), onPick: vi.fn(), onSettings: vi.fn(), onMe: vi.fn() }
const draw = (active: MktNavKey | null = 'work', more: Partial<MktMenuProps> = {}) =>
  render(
    <DropHost>
      <MktMenu
        rows={mktNavRows(TABS)}
        active={active}
        counts={{ myspace: 2, calendar: 0, projects: 0, tracking: 0, claims: 120 }}
        folded={false}
        open={false}
        view={<span>Venture Marketing</span>}
        me={{ name: 'Rachel', punch: null, open: false }}
        {...on}
        {...more}
      />
    </DropHost>,
  )
const menu = () => within(screen.getByRole('complementary', { name: 'Menu' }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Marketing’s menu', () => {
  it('lights the page one is on and counts what waits', () => {
    draw()
    expect(menu().getByRole('link', { current: 'page' })).toHaveTextContent('Work List')
    expect(menu().getByLabelText('2 to accept')).toHaveTextContent('2')
    expect(menu().getByLabelText('120 to approve')).toHaveTextContent('99+')
    fireEvent.click(menu().getByRole('link', { name: 'Library' }))
    expect(on.onPick).toHaveBeenCalledWith('library')
  })

  it('Performance opens its pages under it, and stands open around the one that is open', () => {
    draw()
    const perf = menu().getByRole('button', { name: 'Performance' })
    expect(perf).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(perf)
    expect(perf).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu().getByRole('group', { name: 'Performance' })).getAllByRole('link').map(a => a.getAttribute('href')))
      .toEqual(['/marketing/performance', '/marketing/performance/ads', '/marketing/performance/products', '/marketing/performance/social'])
    cleanup()
    draw('ads')
    expect(menu().getByRole('button', { name: 'Performance' })).toHaveAttribute('aria-expanded', 'true')
    expect(menu().getByRole('link', { current: 'page' })).toHaveTextContent('Ads')
  })

  it('folded, its pages come as a list beside the icon', () => {
    draw('goods', { folded: true })
    fireEvent.click(menu().getByRole('button', { name: 'Performance' }))
    const list = screen.getByRole('menu', { name: 'Performance' })
    expect(within(list).getAllByRole('menuitem').map(o => o.textContent)).toEqual(['Performance Overview', 'Ads Performance', 'Products Performance', 'Social Media Performance'])
    expect(within(list).getByRole('menuitem', { current: 'page' })).toHaveTextContent('Products Performance')
    expect(menu().getByRole('button', { name: 'Show menu' })).toBeInTheDocument()
  })

  it('at the foot Settings and the name, with a dot while a punch waits', () => {
    draw('work', { me: { name: 'Rachel', punch: 'late', open: false } })
    fireEvent.click(menu().getByRole('button', { name: 'Settings' }))
    expect(on.onSettings).toHaveBeenCalledOnce()
    expect(menu().getByRole('img', { name: 'Not clocked in, late' })).toBeInTheDocument()
    fireEvent.click(menu().getByTitle('Rachel'))
    expect(on.onMe).toHaveBeenCalledOnce()
  })

  it('open as a drawer, Esc closes it', () => {
    draw('work', { open: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(on.onClose).toHaveBeenCalledOnce()
  })
})
