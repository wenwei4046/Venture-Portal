'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { calledFromRow, callsOf, type Call, type Called } from '@/lib/marketing/buddy/calls'
import { ASKS } from '@/lib/marketing/buddy/words'
import { createClient } from '@/lib/supabase/client'
import { noticeHref, openHere, readLines } from '../shell/notice-way'
import { BELL, MINUTE, usePulse } from '../shell/pulse'
import { countAgain } from '../shell/useMktShell'
import { buddies } from './store'

// Who wrote to this person and was not read yet (Marketing View v3, 27 Dec 2026): read in the browser on their own session as the bell has something
// new (shell/pulse.ts), and with another page once it is a minute old. What is read on one computer is read on all of them, for it is the
// bell's own lines.

export interface News {
  /** Who calls, but for the lines this device was told already. */
  calls: (told: ReadonlySet<string>) => readonly Call[]
  /** Off to one: read, and there. Those that stand in several places are in the bell. */
  open: (c: Call) => void
}

export function useNews({ page, off, onBell, changed }: {
  page: string
  /** Nobody of theirs is out to bring it: the bell has it. */
  off: boolean
  onBell: () => void
  /** Somebody else wrote, or was read. */
  changed: () => void
}): News {
  const { push } = useRouter()
  const hands = useRef({ onBell, changed, push })
  hands.current = { onBell, changed, push }
  const list = useRef<readonly Called[]>([])
  const turn = useRef(0)
  const { now, due } = usePulse(async () => {
    const mine = ++turn.current
    try {
      const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_buddy_calls')
      if (error || mine !== turn.current) return !error
      const next = calledFromRow(data)
      const was = list.current
      list.current = next
      if (was.map(n => n.id).join() !== next.map(n => n.id).join()) hands.current.changed()
      return true
    } catch {
      // They come with what they knew.
      return false
    }
  }, { on: ['notice', 'wrote', 'read'], live: BELL, deaf: 2 * MINUTE, off })
  useEffect(() => { if (!off && due()) now() }, [page, off, due, now])

  const [news] = useState<News>(() => ({
    calls: told => callsOf(list.current, told, buddies()?.first ?? '', ASKS[buddies()?.set.lang ?? 'zh'].many),
    open: c => {
      if (!c.one) return hands.current.onBell()
      const [n] = c.lines
      readLines(c.lines, countAgain)
      list.current = list.current.filter(x => !c.ids.includes(x.id))
      if (!openHere(n)) hands.current.push(noticeHref(n))
    },
  }))
  return news
}
