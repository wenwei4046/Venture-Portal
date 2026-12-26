import { useMemo, useSyncExternalStore } from 'react'

// Next keeps useSearchParams with the browser's own history (pushState, replaceState, Back); in a test, this does. For
// `vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))`.

const ears = new Set<() => void>()
const said = () => ears.forEach(hear => hear())
if (typeof window !== 'undefined') {
  for (const way of ['pushState', 'replaceState'] as const) {
    const real = window.history[way].bind(window.history)
    window.history[way] = (...a) => { real(...a); said() }
  }
  window.addEventListener('popstate', said)
}
const hear = (ear: () => void) => {
  ears.add(ear)
  return () => { ears.delete(ear) }
}
export const navigation = (router: Record<string, unknown>) => ({
  useRouter: () => router,
  usePathname: () => useSyncExternalStore(hear, () => window.location.pathname),
  useSearchParams: () => {
    const q = useSyncExternalStore(hear, () => window.location.search)
    return useMemo(() => new URLSearchParams(q), [q])
  },
})
