import { act, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import AutoUpdate from '@/components/pwa/AutoUpdate'

/** Time passing (fake timers on). */
export const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

/** An app left open across a release: `reload` stands for the browser's. Loaded again, it is drawn afresh by the test. */
export async function openAcrossRelease(app: ReactNode) {
  const reload = vi.fn()
  const { unmount } = render(<>{app}<AutoUpdate built="old" readLive={async () => 'new'} reload={reload} /></>)
  await pass(50)
  return { reload, unmount }
}
