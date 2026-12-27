'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

// What an open page of Marketing's asks the database by itself, and when (Marketing View v3, 27 Dec 2026: production stood still, and half of
// what it was asked in a quiet minute were open pages asking the same again). The database says when there is something new for this
// person, on a channel of their own — `bell:<login>`, the one the Revenue app's bell hears (mig 20261014223000) —, and only that there is.
// So while it is heard nothing is asked by the clock but now and then; what happens within a moment is one round, in which each asks once;
// a page out of sight asks nothing, and hears of all of it when it is looked at again.

/** notice: a line of one's bell came, was read or was taken back. chat: somebody wrote in the team's chat, or to one (mig 20261227210500).
 * wrote: this page changed something. read: a line or a comment was read here. */
export type Word = 'notice' | 'chat' | 'wrote' | 'read'
/** `of`: whose chat it is about — `lobby`, or a colleague's People record. */
export interface Said { word: Word; at: number; of?: string }

/** A moment: words that come so close after one another are one round… */
const SETTLE = 400
/** …which waits so long at most. */
const MOST = 1500
export const MINUTE = 60_000
/** How often whoever goes by the clock looks at it. */
const TICK = 5000

const ears = new Set<{ words: readonly Word[]; hear: (said: readonly Said[]) => void }>()
let heard: Said[] = []
/** When the first of them was said. */
let since = 0
let round: ReturnType<typeof setTimeout> | undefined
let joined = false

const seen = () => document.visibilityState === 'visible'
function settle() {
  clearTimeout(round)
  if (!heard.length || !seen()) return
  round = setTimeout(() => {
    const said = heard
    heard = []
    for (const e of [...ears]) {
      const mine = said.filter(x => e.words.includes(x.word))
      if (mine.length) e.hear(mine)
    }
  }, Math.max(0, Math.min(SETTLE, since + MOST - Date.now())))
}
/** Something is new: whoever goes by it asks again, once, in a moment — out of sight, once it is looked at. */
export function tell(word: Word, of?: string) {
  if (!heard.length) since = Date.now()
  heard = [...heard.filter(x => x.word !== word || x.of !== of), { word, at: Date.now(), of }]
  settle()
}
export function onWord(words: readonly Word[], hear: (said: readonly Said[]) => void): () => void {
  if (!ears.size) document.addEventListener('visibilitychange', settle)
  const ear = { words, hear }
  ears.add(ear)
  return () => {
    ears.delete(ear)
    if (ears.size) return
    document.removeEventListener('visibilitychange', settle)
    clearTimeout(round)
    heard = []
  }
}
/** The database is heard: nothing need be asked by the clock. */
export const listening = () => joined

/** The channel of the login that looks, while Marketing's view is open; null: none is heard (viewing as somebody, it would be another's). */
export function useChannel(login: string | null) {
  useEffect(() => {
    if (!login) return
    const db = createClient()
    let channel: RealtimeChannel | null = null
    let gone = false
    let was = false
    void (async () => {
      try {
        // A private channel is joined with the session's own token.
        await db.realtime.setAuth()
        if (gone) return
        channel = db.channel(`bell:${login}`, { config: { private: true } })
          .on('broadcast', { event: 'notice' }, () => tell('notice'))
          .on('broadcast', { event: 'chat' }, (m: { payload?: { with?: unknown } }) => tell('chat', typeof m.payload?.with === 'string' ? m.payload.with : undefined))
          .subscribe(status => {
            joined = status === 'SUBSCRIBED' && !gone
            // Back after it was lost: nobody knows what was said meanwhile.
            if (joined && was) {
              tell('notice')
              tell('chat')
            }
            was ||= joined
          })
      } catch {
        // Not heard: the clock has to do.
      }
    })()
    return () => {
      gone = true
      joined = false
      if (channel) void db.removeChannel(channel)
    }
  }, [login])
}

export interface Pace {
  /** What it goes by. */
  on?: readonly Word[]
  /** By the clock while the database is heard, and while it is not; none: never by itself. */
  live?: number
  deaf?: number
  /** Looked at again, or another page: so old it is asked again. */
  stale?: number
  off?: boolean
}
/** Asks again by itself, as `pace` has it, and never out of sight. `now` asks at once; `due`: old enough to ask with another page; `touch`: asked just
 * now, some other way. What was said before it was asked last is not asked for again. */
export function usePulse(ask: (said: readonly Said[]) => void, { on, live = 0, deaf = 0, stale = MINUTE, off = false }: Pace): { now: () => void; due: () => boolean; touch: () => void } {
  const at = useRef(0)
  const own = useRef(ask)
  own.current = ask
  const go = useCallback((said: readonly Said[] = []) => {
    at.current = Date.now()
    own.current(said)
  }, [])
  const now = useCallback(() => go(), [go])
  const touch = useCallback(() => { at.current = Date.now() }, [])
  const due = useCallback(() => Date.now() - at.current >= stale, [stale])
  const words = on?.join() ?? ''
  useEffect(() => {
    if (off || !words) return
    return onWord(words.split(',') as Word[], said => { if (said.some(x => x.at > at.current)) go(said) })
  }, [off, words, go])
  useEffect(() => {
    if (off) return
    const back = () => { if (seen() && at.current && due()) go() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [off, due, go])
  useEffect(() => {
    if (off || !(live || deaf)) return
    const clock = window.setInterval(() => {
      const every = joined ? live : deaf
      if (every && seen() && Date.now() - at.current >= every) go()
    }, TICK)
    return () => window.clearInterval(clock)
  }, [off, live, deaf, go])
  return { now, due, touch }
}

// ── The page drawn again by the server ──

let asked = 0
/** The page is asked for again (useAgain): what comes back is no write of anybody's. */
export const askedAgain = () => { asked = Date.now() }
/** Whether what just came back from the server was only that. */
export function wasAsked(): boolean {
  const yes = Date.now() - asked < 20_000
  asked = 0
  return yes
}
