import { AsyncLocalStorage } from 'node:async_hooks'
import type { User } from '@/types'
import type { ViewSurface } from '@/lib/view-as'

/**
 * A batch of reads recognises its caller once (2027-01-01 — the owner, lightening the database: "一批读取只认一次人").
 *
 * React's cache() joins the loads of a page being drawn, and nothing inside a Server Action: the sixteen reads of one
 * `readMemberBatch` asked the database the same six questions about the same person up to 23 times over. Inside
 * `recogniseOnce` the first read to ask writes its question on this notepad, and the others wait for that one answer.
 *
 * The notepad is one call's: opened by it, wiped as it ends, and never seen by another request the same server is
 * answering (AsyncLocalStorage, as lib/mcp/session.ts). So a permission taken away counts at the very next request. Keep
 * nothing about a person anywhere that outlives the request: no module variable, cookie, `unstable_cache` or time to live.
 */
type Notepad = Map<ViewSurface, Promise<User | null>>
const notepad = new AsyncLocalStorage<Notepad>()

/** Runs `reads` with one notepad between them. */
export async function recogniseOnce<T>(reads: () => Promise<T>): Promise<T> {
  const kept: Notepad = new Map()
  try {
    return await notepad.run(kept, reads)
  } finally {
    kept.clear()
  }
}

/** The caller on `surface`, asked for once a notepad; with none open, asked for now, as ever. */
export function rememberedCaller(surface: ViewSurface, ask: () => Promise<User | null>): Promise<User | null> {
  const kept = notepad.getStore()
  return kept ? shared(kept, surface, ask) : ask()
}

/** The database did not answer a question about the caller on `surface`: what was made of that is nobody's to keep. */
export function forgetCaller(surface: ViewSurface): void {
  notepad.getStore()?.delete(surface)
}

async function shared(kept: Notepad, surface: ViewSurface, ask: () => Promise<User | null>): Promise<User | null> {
  const first = written(kept, surface, ask)
  await first.catch(() => null)
  // Forgotten while we waited: asked once more, between the reads again. What the second time makes of it stands.
  const user = await (kept.get(surface) === first ? first : written(kept, surface, ask))
  // A copy for each read, as when each asked for itself: requirePage narrows the one it is given.
  return user && { ...user }
}

/** The question on the notepad, put there now if nobody has. */
function written(kept: Notepad, surface: ViewSurface, ask: () => Promise<User | null>): Promise<User | null> {
  const there = kept.get(surface)
  if (there) return there
  const asked = ask()
  kept.set(surface, asked)
  asked.catch(() => kept.delete(surface))
  return asked
}
