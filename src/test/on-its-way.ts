import { act } from '@testing-library/react'
import { startTransition } from 'react'
import { navigationStarted, type NavStart } from '@/lib/nav-progress'

/** A press on a link as Next tells of it: inside the router's own transition, which is over once the page is on the screen. Gives back
 * the moment it is. */
export function pressFor(url: string, how: NavStart['how'] = 'push'): () => Promise<void> {
  let come = () => {}
  act(() => startTransition(async () => {
    navigationStarted({ url, how })
    await new Promise<void>(done => { come = done })
  }))
  return () => act(async () => come())
}
