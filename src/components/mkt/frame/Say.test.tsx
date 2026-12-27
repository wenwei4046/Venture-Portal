import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import Many from './Many'
import { useSay } from './Say'

// What is said at the foot of the window, and the bar of several things at once (2026-12-27).

let say: ReturnType<typeof useSay>['say']
function Page() {
  const it = useSay()
  say = it.say
  return <>{it.said}</>
}
const said = () => screen.queryByRole('status')?.textContent ?? null
/** Is it there still after so long? */
const after = (ms: number) => { act(() => { vi.advanceTimersByTime(ms) }); return said() }

describe('what was just done', () => {
  beforeEach(() => { vi.useFakeTimers(); render(<Page />) })
  afterEach(() => { vi.useRealTimers() })

  it('stands three seconds, with something to press six; a longer sentence as long as it takes to read', () => {
    act(() => say('Approved'))
    expect([after(3100), after(200)]).toEqual(['Approved', null])
    act(() => say('Draft kept', () => undefined, 'Discard'))
    expect([after(5900), after(200)]).toEqual(['Draft keptDiscard', null])
    // Who refused, which one of them, and what to do now.
    const long = 'Backdrop print, 50% deposit (PRQ-2612-0018) was changed since you opened it. Please read it again. None was approved'
    act(() => say(long))
    expect([after(6000), after(500)]).toEqual([long, null])
  })
  it('the next one takes its place, and stands its own time', () => {
    act(() => say('One'))
    act(() => { vi.advanceTimersByTime(3000) })
    act(() => say('Two'))
    expect([after(3000), after(300)]).toEqual(['Two', null])
  })
})

it('several at once: a bar of its own name, and its ✕ lets them go', () => {
  const clear = vi.fn()
  render(<Many label="Those that are ticked" onClear={clear}><p><b role="status">2 ticked</b></p></Many>)
  const bar = screen.getByRole('toolbar', { name: 'Those that are ticked' })
  expect(within(bar).getByRole('status')).toHaveTextContent('2 ticked')
  fireEvent.click(within(bar).getByRole('button', { name: 'Clear' }))
  expect(clear).toHaveBeenCalledTimes(1)
})
