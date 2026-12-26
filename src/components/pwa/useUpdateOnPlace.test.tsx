import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { placeIsSaid, setWaitingUpdate, whenMoved } from '@/lib/update-moment'
import { watchWrites } from '@/lib/writes-watch'
import { useUpdatePlace } from './useUpdateOnPlace'

// What the hook does as a place changes is tested on the CRM (member/crm/shared/update-place.test.tsx) and in each phone
// app's own tests (› a new version).
type Place = { tab: string }
function App({ place, held = false, open = () => undefined }: { place: Place | null | undefined; held?: boolean; open?: (place: Place) => void }) {
  useUpdatePlace('test-app', place, () => held, open)
  return null
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const realFetch = window.fetch
let take = vi.fn(() => true)

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  take = vi.fn(() => true)
  setWaitingUpdate(take)
})
afterEach(() => {
  cleanup()
  setWaitingUpdate(null)
  window.fetch = realFetch
  vi.useRealTimers()
})

describe('an app whose screens share one address', () => {
  it('is loaded as its place changes, and handed that place once as it opens again', async () => {
    const v = render(<App place={{ tab: 'home' }} />)
    v.rerender(<App place={{ tab: 'people' }} />)
    await pass(1_000)
    expect(take).toHaveBeenCalledTimes(1)
    v.unmount()
    const open = vi.fn()
    render(<App place={{ tab: 'home' }} open={open} />).unmount()
    render(<App place={{ tab: 'home' }} open={open} />)
    expect(open.mock.calls).toEqual([[{ tab: 'people' }]])
  })

  it('waits while something is open over it, and while it holds something', async () => {
    const v = render(<App place={{ tab: 'home' }} />)
    v.rerender(<App place={null} />)
    await pass(5_000)
    v.rerender(<App place={{ tab: 'people' }} held />)
    await pass(5_000)
    expect(take).not.toHaveBeenCalled()
    v.rerender(<App place={null} />)
    v.rerender(<App place={{ tab: 'people' }} />)
    await pass(1_000)
    expect(take).toHaveBeenCalledTimes(1)
  })

  it('a write that moved it is seen first: three seconds from its answer', async () => {
    window.fetch = (async () => new Response('', { headers: { 'x-action-revalidated': '1' } })) as typeof fetch
    watchWrites()
    const v = render(<App place={{ tab: 'request' }} />)
    await act(async () => { await window.fetch('/hr-app', { method: 'POST' }) })
    v.rerender(<App place={{ tab: 'approve' }} />)
    await pass(2_800)
    expect(take).not.toHaveBeenCalled()
    await pass(400)
    expect(take).toHaveBeenCalledTimes(1)
  })
})

describe('the general click', () => {
  it('is off while the app says its place, and on while it leaves that to Me', () => {
    const left = vi.fn()
    whenMoved(left)
    expect(placeIsSaid()).toBe(false)
    const v = render(<App place={{ tab: 'home' }} />)
    expect(placeIsSaid()).toBe(true)
    left.mockClear()
    v.rerender(<App place={{ tab: 'people' }} />)
    v.rerender(<App place={null} />)
    expect(placeIsSaid()).toBe(true)
    v.rerender(<App place={undefined} />)
    expect(placeIsSaid()).toBe(false)
    expect(left).toHaveBeenCalledTimes(3) // each move leaves behind what was typed
    v.rerender(<App place={{ tab: 'home' }} />)
    v.unmount()
    expect(placeIsSaid()).toBe(false)
    whenMoved(null)
  })
})
