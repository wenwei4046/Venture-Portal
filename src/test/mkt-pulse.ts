import { act } from '@testing-library/react'
import { vi } from 'vitest'
import { tell, type Word } from '@/components/mkt/shell/pulse'

// What an open page of Marketing's hears and when it is looked at (components/mkt/shell/pulse.ts), for the tests of whoever goes by it.

const pass = async (ms: number) => {
  if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms)
  else await new Promise(go => setTimeout(go, ms))
}

/** The database says something is new, or the page wrote it itself — and the moment it waits for more has passed. */
export const said = (word: Word, of?: string) => act(async () => {
  tell(word, of)
  await pass(420)
})

let ahead = 0
/** The window is looked at again, so long after. */
export const back = (after = 61_000) => act(async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + (ahead += after))
  document.dispatchEvent(new Event('visibilitychange'))
  clock.mockRestore()
  await pass(0)
})
