import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

// 2026-12-27 — one boundary for all of Marketing (marketing/loading.tsx and error.tsx): a page of the new look has its own
// bar at once, one still in its former dress has the shell's; and the bar of a page in its former dress at an address of the
// new look, which stands in another view's frame too where it is the way to the page's other views (My Space's Home).

const nav = vi.hoisted(() => ({ path: '/marketing' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('../fonts', () => ({ nunito: { variable: '' }, plex: { variable: '' }, playfair: { variable: '' }, dmSerif: { variable: '' }, grotesk: { variable: '' }, lookFamily: (f: string) => f }))

import MarketingError from '@/app/(portal)/marketing/error'
import { MktFormer } from '../shell/MktFormer'
import MvLoading from './Loading'

afterEach(cleanup)
const bar = () => screen.queryByRole('heading', { level: 1 })?.textContent ?? null

describe('on its way', () => {
  it('My Space has its bar; a page in its former dress only what is handed in', () => {
    nav.path = '/marketing'
    const { unmount } = render(<MvLoading>soon</MvLoading>)
    expect([bar(), !!screen.getByText('soon')]).toEqual(['My Space', true])
    unmount()
    nav.path = '/marketing/chat-review'
    render(<MvLoading>soon</MvLoading>)
    expect([bar(), document.body.textContent]).toEqual([null, 'soon'])
  })

  it('what did not load is said the same way, and asked for again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const reset = vi.fn()
    nav.path = '/marketing'
    render(<MarketingError error={Object.assign(new Error('x'), { digest: '42' })} reset={reset} />)
    expect([bar(), !!screen.getByText('Reference 42')]).toEqual(['My Space', true])
    screen.getByRole('button', { name: 'Try again' }).click()
    expect(reset).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })
})

it('a page in its former dress has no bar in another view’s frame, unless that is its way about', () => {
  const { unmount } = render(<MktFormer title="Work List">board</MktFormer>)
  expect(bar()).toBeNull()
  unmount()
  render(<MktFormer title="My Space" tools={<a href="/marketing">By status</a>} always>board</MktFormer>)
  expect([bar(), !!screen.getByRole('link', { name: 'By status' })]).toEqual(['My Space', true])
})
