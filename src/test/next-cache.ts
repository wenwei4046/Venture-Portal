import { AsyncLocalStorage } from 'node:async_hooks'

// Next's data cache as `unstable_cache` keeps it (16.4, server/web/spec-extension/unstable-cache.js), in a few lines, for what the
// portal keeps of Meta: fresh it is given, stale it is given and asked again behind; what throws is not kept and leaves what was
// there; one asked from inside another is always run and written; a tag that is let go of is gone at once. A test puts it in
// Next's place: vi.mock('next/cache', () => import('@/test/next-cache')).

interface Entry { body: string; at: number; tags: string[] }
interface State { held: Map<string, Entry>; asked: { key: string[]; keep: number | false; tag?: string }[]; behind: Promise<unknown>[] }
const box = globalThis as { nextCacheOfTheTests?: State }
const state: State = (box.nextCacheOfTheTests ??= { held: new Map(), asked: [], behind: [] })
const inside = new AsyncLocalStorage<true>()

/** What was asked of it: the key, the seconds, the tag. */
export const asked = state.asked
export const held = state.held
export function forgetAll(): void {
  held.clear()
  asked.length = state.behind.length = 0
}
/** What `updateTag` does. */
export const letGo = (tag: string): void => { for (const [k, e] of held) if (e.tags.includes(tag)) held.delete(k) }
/** What was asked again behind an answer is in, or was refused. */
export const settled = async (): Promise<void> => { await Promise.all(state.behind.splice(0)) }

export const unstable_cache = <T>(read: () => Promise<T>, key: string[] = [], { revalidate = false, tags = [] }: { revalidate?: number | false; tags?: string[] } = {}) => async (): Promise<T> => {
  asked.push({ key, keep: revalidate, tag: tags[0] })
  const id = `${read.toString()} | ${key.join()}`
  const run = async () => {
    const got = await inside.run(true, read)
    held.set(id, { body: JSON.stringify(got), at: Date.now(), tags })
    return got
  }
  const had = inside.getStore() ? undefined : held.get(id)
  if (!had) return run()
  if (revalidate !== false && (Date.now() - had.at) / 1000 > revalidate) state.behind.push(run().catch(() => undefined))
  return JSON.parse(had.body) as T
}
