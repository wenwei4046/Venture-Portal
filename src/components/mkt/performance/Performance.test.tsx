import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AdRow, PostRow } from '@/lib/marketing/performance'
import Performance from './Performance'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const post = (over: Partial<PostRow>): PostRow => ({ id: '1', channel: 'facebook', page: 'Carres', day: '2026-12-10', title: 'Raya', kind: 'Reel', url: 'https://www.facebook.com/reel/1', track: 'TSK-CAR-2612-001', code: null, read: true,
  views: null, reach: null, likes: 10, comments: 2, shares: 1, saves: null, ...over })
const ad = (id: string, over: Partial<AdRow> = {}): AdRow => ({ id, name: `Ad ${id}`, campaign: 'Sofa', account: '7', accountName: 'Carres ads', spend: 10, impressions: 100, reach: 80, clicks: 5, messages: 2, ...over })
const range = { month: '2026-12', from: '2026-12-01', to: '2026-12-24', next: false }

describe('Performance', () => {
  it('shows each post with its task, and picks a channel', () => {
    render(<Performance show="posts" range={range} manage={false} refused={['@carres: Meta refused']} posts={[post({}),post({ id: '2', channel: 'instagram', page: '@carres', title: 'Tour', track: null, code: 'SOC-0001', likes: 3, comments: null, shares: null })]} />)
    expect(screen.getByRole('link', { name: 'TSK-CAR-2612-001' }).getAttribute('href')).toBe('/marketing/projects/TSK-CAR-2612-001')
    expect(screen.getByText('Meta did not give views')).toBeTruthy()
    expect(screen.getByText('@carres: Meta refused')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Ads' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Next month' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Instagram' }))
    expect(screen.queryByText('Raya')).toBeNull()
    expect(screen.getByText('Tour')).toBeTruthy()
  })
  it('says views were not given only when no post has them', () => {
    const { rerender } = render(<Performance show="posts" range={range} manage={false} refused={[]} posts={[post({ views: 40, reach: 30 }), post({ id: '2' })]} />)
    expect(screen.getByText('30 reached, added up by post')).toBeTruthy()
    rerender(<Performance show="posts" range={range} manage={false} refused={[]} posts={[]} />)
    expect(screen.queryByText('Meta did not give views')).toBeNull()
  })
  it('opens a campaign on its ads, for a manager', () => {
    render(<Performance show="ads" range={range} manage refused={[]} ads={[ad('1'), ad('2', { spend: 30, messages: 0 })]} />)
    expect(screen.queryByText('Ad 2')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Sofa' }))
    expect(screen.getByText('Ad 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Posts' }))
    expect(push).toHaveBeenCalledWith('/marketing/performance?m=2026-12')
  })
})
