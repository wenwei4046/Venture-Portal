import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetReads, markRead } from '@/lib/route-freshen'
import { pressFor as press } from '@/test/on-its-way'
import { DRAWN_MS, STALL_MS, useOnItsWay } from './useOnItsWay'

// 27 Dec 2026 — what is pressed for stands there with the press, whatever the router knows of it: no page's skeleton is fetched ahead for it.

function Probe({ here }: { here: string }) {
  return <p>{useOnItsWay(here, (from, to) => from.pathname !== to.pathname) ?? 'where one is'}</p>
}
const seen = () => screen.getByText(/./).textContent
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  forgetReads('/marketing', performance.now())
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the page that is on its way', () => {
  it('is there with the press, with its query, until the router has it', async () => {
    render(<Probe here="/marketing" />)
    expect(seen()).toBe('where one is')
    const come = press('/marketing/calendar?month=2027-01')
    expect(seen()).toBe('/marketing/calendar?month=2027-01')
    await come()
    expect(seen()).toBe('where one is')
  })

  it('one the router still holds is not announced for the moment it takes; if it takes longer, it is', async () => {
    markRead('/marketing/projects', performance.now())
    render(<Probe here="/marketing" />)
    const come = press('/marketing/projects')
    later(DRAWN_MS - 1)
    expect(seen()).toBe('where one is')
    later(1)
    expect(seen()).toBe('/marketing/projects')
    await come()
  })

  it('Back too — the browser’s address is the next one’s by then, so the page on the screen is told, not asked for', async () => {
    window.history.replaceState(null, '', '/marketing/projects')
    render(<Probe here="/marketing/calendar" />)
    const come = press('/marketing/projects', 'traverse')
    expect(seen()).toBe('/marketing/projects')
    await come()
    // Held: Back finds it however old it is.
    markRead('/marketing/projects', performance.now())
    later(600_000)
    const again = press('/marketing/projects', 'traverse')
    expect(seen()).toBe('where one is')
    await again()
    window.history.replaceState(null, '', '/')
  })

  it('a page that changes its own address is not left; a press back to it calls the other off', async () => {
    render(<Probe here="/marketing" />)
    const same = press('/marketing?who=s1')
    expect(seen()).toBe('where one is')
    const away = press('/marketing/billing')
    expect(seen()).toBe('/marketing/billing')
    const back = press('/marketing')
    expect(seen()).toBe('where one is')
    await same(); await away(); await back()
  })

  it('one that never comes gives the page back', async () => {
    render(<Probe here="/marketing" />)
    const come = press('/marketing/billing')
    later(STALL_MS)
    expect(seen()).toBe('where one is')
    await come()
  })

  // The review of #1389: once one had not come, none pressed for after it was announced.
  it('…and what is pressed for next is there with the press again', async () => {
    render(<Probe here="/marketing" />)
    const never = press('/marketing/billing')
    later(STALL_MS)
    const next = press('/marketing/calendar')
    expect(seen()).toBe('/marketing/calendar')
    later(STALL_MS)
    expect(seen()).toBe('where one is')
    await never(); await next()
  })
})
