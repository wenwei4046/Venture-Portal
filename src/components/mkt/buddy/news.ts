'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { calledFromRow, callsOf, type Call, type Called } from '@/lib/marketing/buddy/calls'
import { ASKS } from '@/lib/marketing/buddy/words'
import { createClient } from '@/lib/supabase/client'
import { noticeHref, openHere, readLines } from '../shell/notice-way'
import { countAgain } from '../shell/useMktShell'
import { buddies } from './store'

// Who wrote to this person and was not read yet (Marketing View v3, 27 Dec 2026): read in the browser on their own session with each page, each
// write, when the window is looked at again — and once a minute while they are there (engine.ts asks). What is read on one computer is
// read on all of them, for it is the bell's own lines.

export interface News {
  /** Who calls, but for the lines this device was told already. */
  calls: (told: ReadonlySet<string>) => readonly Call[]
  /** Off to one: read, and there. Those that stand in several places are in the bell. */
  open: (c: Call) => void
  ask: () => void
}

const FRESH = 20_000

export function useNews({ beat, onBell, changed }: { beat: unknown; onBell: () => void; /** Somebody else wrote, or was read. */ changed: () => void }): News {
  const { push } = useRouter()
  const hands = useRef({ onBell, changed, push })
  hands.current = { onBell, changed, push }
  const list = useRef<readonly Called[]>([])
  const known = useRef<ReadonlySet<string> | null>(null)
  const turn = useRef({ n: 0, at: 0, own: false })

  /** `soon`: not again within twenty seconds. */
  const ask = useCallback(async (soon = false) => {
    // Nobody of theirs is out to bring it: the bell has it.
    if (buddies()?.set.on === false) return
    const t = turn.current
    if (soon && Date.now() - t.at < FRESH) return
    t.at = Date.now()
    const mine = ++t.n
    try {
      const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_buddy_calls')
      if (error || mine !== t.n) return
      const next = calledFromRow(data)
      const was = list.current
      const had = known.current
      list.current = next
      known.current = new Set([...(had ?? []), ...next.map(n => n.id)])
      if (was.map(n => n.id).join() === next.map(n => n.id).join()) return
      hands.current.changed()
      // Written since the page was opened: the bell counts it too.
      if (!had || next.every(n => had.has(n.id))) return
      t.own = true
      countAgain()
      t.own = false
    } catch {
      // They come with what they knew.
    }
  }, [])

  useEffect(() => { void ask(true) }, [beat, ask])
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') void ask(true) }
    const again = () => { if (!turn.current.own) void ask() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('mkt:shell-reload', again)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('mkt:shell-reload', again)
    }
  }, [ask])

  const [news] = useState<News>(() => ({
    calls: told => callsOf(list.current, told, buddies()?.first ?? '', ASKS[buddies()?.set.lang ?? 'zh'].many),
    open: c => {
      if (!c.one) return hands.current.onBell()
      const [n] = c.lines
      readLines(c.lines, countAgain)
      list.current = list.current.filter(x => !c.ids.includes(x.id))
      if (!openHere(n)) hands.current.push(noticeHref(n))
    },
    ask: () => void ask(),
  }))
  return news
}
