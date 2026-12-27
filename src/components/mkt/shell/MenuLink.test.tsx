import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetReads, heldInMemory, staleInMemory } from '@/lib/route-freshen'

// What Next's own link is asked for: a page is fetched ahead while it says `prefetch`, and called off when it no longer does.
const asked = vi.hoisted(() => ({ ahead: false }))
vi.mock('next/link', () => ({
  default: ({ prefetch, ...rest }: { prefetch: boolean; href: string }) => { asked.ahead = prefetch; return <a {...rest} /> },
}))

import MenuLink from './MenuLink'

// 27 Dec 2026 — a row's page was drawn ahead 0.12 s after the pointer came, and nothing could call it off: pressed just then, the page was
// drawn twice.

const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const row = () => screen.getByRole('link')
beforeEach(() => {
  vi.useFakeTimers()
  forgetReads('/elsewhere', performance.now())
  render(<MenuLink href="/marketing/calendar" onClick={e => e.preventDefault()}>Calendar</MenuLink>)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('a row of the menu', () => {
  it('asks for its page once the pointer rests on it, not while it is on its way over it', () => {
    expect(asked.ahead).toBe(false)
    fireEvent.mouseEnter(row())
    later(40)
    fireEvent.mouseLeave(row())
    later(1000)
    expect(asked.ahead).toBe(false)
    fireEvent.mouseEnter(row())
    later(60)
    expect(asked.ahead).toBe(true)
    fireEvent.mouseLeave(row())
    expect(asked.ahead).toBe(false)
    expect(heldInMemory('/marketing/calendar', performance.now())).toBe(false)
  })

  it('pressed, it is called off: what has not been asked for yet, the press asks for', () => {
    fireEvent.mouseEnter(row())
    later(100)
    fireEvent.mouseDown(row())
    expect(asked.ahead).toBe(false)
    fireEvent.click(row())
    // Its skeleton waits for nothing; and should the page have been here already, it is a moment old, not to be read again.
    expect(heldInMemory('/marketing/calendar', performance.now())).toBe(false)
    later(0)
    expect(staleInMemory('/marketing/calendar', performance.now())).toBe(false)
  })

  it('rested on, its page is held; and a pointer that stays there asks for nothing more', () => {
    fireEvent.mouseEnter(row())
    later(450)
    expect([asked.ahead, heldInMemory('/marketing/calendar', performance.now())]).toEqual([true, true])
    later(3000)
    expect(asked.ahead).toBe(false)
  })

  it('never on a line that saves data, nor the page one is on', () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })
    fireEvent.mouseEnter(row())
    later(1000)
    expect(asked.ahead).toBe(false)
    Reflect.deleteProperty(navigator, 'connection')
    cleanup()
    render(<MenuLink href={window.location.pathname}>Here</MenuLink>)
    fireEvent.mouseEnter(row())
    later(1000)
    expect(asked.ahead).toBe(false)
  })
})
