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
 * The notepad is one call's: opened by it, gone with it, and never seen by another request the same server is answering
 * (AsyncLocalStorage, as lib/mcp/session.ts). So a permission taken away counts at the very next request. Keep nothing
 * about a person anywhere that outlives the request: no module variable, no cookie, no `unstable_cache`, no time to live.
 */
const notepad = new AsyncLocalStorage<Map<ViewSurface, Promise<User | null>>>()

/** Runs `reads` with one notepad between them. */
export function recogniseOnce<T>(reads: () => Promise<T>): Promise<T> {
  return notepad.run(new Map(), reads)
}

/** The caller on `surface`, asked for once a notepad; with none open, asked for now, as ever. */
export function rememberedCaller(surface: ViewSurface, ask: () => Promise<User | null>): Promise<User | null> {
  const kept = notepad.getStore()
  if (!kept) return ask()
  let asked = kept.get(surface)
  if (!asked) {
    asked = ask()
    kept.set(surface, asked)
    asked.catch(() => forgetCaller(surface))
  }
  // A copy for each read, as when each asked for itself: requirePage narrows the one it is given.
  return asked.then(user => user && { ...user })
}

/** The database did not answer: the reads already waiting get what was made of that, the next to ask asks again. */
export function forgetCaller(surface: ViewSurface): void {
  notepad.getStore()?.delete(surface)
}
