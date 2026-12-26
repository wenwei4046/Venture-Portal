import { useCallback, useEffect, useRef, useState } from 'react'
import { flash } from '@/components/hrv/toast'

type Answer = { ok: true } | { ok: false; reason: string }

/**
 * What each thing is set to, saved at the press (2026-12-26): presses made while one is on its way go together in the next,
 * and a refusal puts back what is saved. No answer at all — it may well have been saved — and `again` reads what it is now:
 * the page never shows less than an AI was given.
 */
export function useSaved<V extends string>(
  save: (moved: Array<[id: string, value: V]>) => Promise<Answer>,
  again: () => Promise<ReadonlyMap<string, V>>,
  first: ReadonlyMap<string, V> = new Map(),
) {
  const [shown, setShown] = useState(first)
  const saved = useRef(first), wanted = useRef(first), sending = useRef(false)

  // A press still on its way holds the tab open.
  useEffect(() => {
    const hold = (e: BeforeUnloadEvent) => { if (sending.current) e.preventDefault() }
    window.addEventListener('beforeunload', hold)
    return () => window.removeEventListener('beforeunload', hold)
  }, [])

  /** What the database has. */
  const start = useCallback((values: ReadonlyMap<string, V>) => {
    saved.current = wanted.current = values
    setShown(values)
  }, [])

  async function send() {
    if (sending.current) return
    sending.current = true
    try {
      while (true) {
        const next = wanted.current
        const moved = [...next].filter(([id, value]) => saved.current.get(id) !== value)
        if (!moved.length) return
        const r = await save(moved).catch(() => null)
        if (!r?.ok) {
          const now = r ? saved.current : await again().catch(() => null)
          start(now ?? saved.current)
          return flash(r ? r.reason : now ? 'No answer came back. This is what is saved.' : 'No answer came back. Reload the page.')
        }
        saved.current = next
      }
    } finally {
      sending.current = false
    }
  }

  function put(ids: readonly string[], value: V | ((id: string) => V)) {
    wanted.current = new Map([...wanted.current, ...ids.map((id): [string, V] => [id, typeof value === 'function' ? value(id) : value])])
    setShown(wanted.current)
    void send()
  }

  return { shown, start, put }
}
