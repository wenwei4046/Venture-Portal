import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { libIx, treeFromRow } from '@/lib/marketing/library'
import { sampleId, sampleLibTree } from '@/test/mkt-sample-library'

// 27 Dec 2026 — while the server still draws the page again after a save, Next holds back every move that was made
// meanwhile: the address changed at the press, the page seconds later. The Library goes by the browser's own address.

const next = vi.hoisted(() => ({ params: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(next.params) }))
vi.mock('@/lib/marketing/library-actions', () => ({}))
vi.mock('@/lib/marketing/actions', () => ({}))
vi.mock('./read', () => ({}))

import { useAddress } from './useLibrary'

const ix = libIx(treeFromRow(sampleLibTree()))
const [PHOTOS, BRAND] = ['n2990.photo', 'n2990.brand'].map(sampleId)
/** What Next says of the address, once it says it. */
const nextSays = (query: string, rerender: () => void) => act(async () => { next.params = query; rerender() })
const open = (query: string) => {
  window.history.replaceState(null, '', `/marketing/library?${query}`)
  next.params = query
  const { result, rerender } = renderHook(() => useAddress())
  return { at: () => result.current.of(ix), to: (id: string) => act(async () => result.current.to(ix, { t: 'dir', id })), rerender: () => rerender() }
}
afterEach(cleanup)

describe('the page’s place', () => {
  it('is the address at once, though Next has not said so yet; what Next says late takes nobody back', async () => {
    const page = open('co=2990')
    await page.to(PHOTOS)
    expect(page.at()).toEqual({ t: 'dir', id: PHOTOS })
    await page.to(BRAND)
    await nextSays(`folder=${PHOTOS}`, page.rerender)
    expect(page.at()).toEqual({ t: 'dir', id: BRAND })
    await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 20)) })
    expect(page.at()).toEqual({ t: 'dir', id: PHOTOS })
  })

  // Found by the review: *Library* in the side menu, pressed before Next had caught up with a move of the page's own. That
  // Next does draw the page again after such a link no test here can say — it was seen on the real one (a browser, 27 Dec):
  // without this the address changed, and the page stayed where it was.
  it('drawn again after a link back to the address Next still holds, goes there, though Next tells of no change', async () => {
    const page = open('')
    await page.to(PHOTOS)
    window.history.pushState(null, '', '/marketing/library')
    await nextSays('', page.rerender)
    expect(page.at()).toEqual({ t: 'home' })
  })

  it('follows a link that leads here from elsewhere, and leaves with the page', async () => {
    const page = open('co=2990')
    window.history.pushState(null, '', `/marketing/library?folder=${BRAND}`)
    await nextSays(`folder=${BRAND}`, page.rerender)
    expect(page.at()).toEqual({ t: 'dir', id: BRAND })
    // Another page's address on its way in: this one stays as it is until it goes.
    await act(async () => { window.history.replaceState(null, '', '/marketing/calendar?view=list'); window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(page.at()).toEqual({ t: 'dir', id: BRAND })
  })
})
