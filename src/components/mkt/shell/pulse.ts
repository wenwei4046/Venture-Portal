'use client'

import { useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

// What an open page of Marketing's asks the database by itself, and when (Marketing View v3, 27 Dec 2026: production stood still, and half of
// what it was asked in a quiet minute were open pages asking the same again). The database says when there is something new for this
// person, on a channel of their own — `bell:<login>`, the one the Revenue app's bell hears (mig 20261014223000) —, and only that there is.
// So while it is heard nothing is asked by the clock but now and then; what happens within a moment is one round, in which each asks once;
// a page out of sight asks nothing, and hears of all of it when it is looked at again. It says so only once, though, and nobody hears it
// before the channel is joined: what was not answered is asked for again, heard or not, and the bell is looked into now and then all the
// same. A database that does not answer is left in peace: each time it is asked twice as seldom, and the open pages do not all come at once
// as it is back.

/** notice: a line of one's bell came, was read or was taken back. chat: somebody wrote in the team's chat, or to one (mig 20261227210500).
 * wrote: this page changed something. read: a line or a comment was read here. */
export type Word = 'notice' | 'chat' | 'wrote' | 'read'
/** `of`: whose chat it is about — `lobby`, or a colleague's People record. `n`: counted from the first. `joined`: nobody said it; the
 * channel was heard from then on, and what was said before nobody knows. `again`: it had been heard before, and was lost. */
export interface Said { word: Word; n: number; of?: string; joined?: number; again?: boolean }

/** A moment: words that come so close after one another are one round… */
const SETTLE = 400
/** …which waits so long at most. */
const MOST = 1500
export const MINUTE = 60_000
/** What reads the bell looks into it so often though nothing was said: a line may have come unheard. */
export const BELL = 7 * MINUTE
/** How often whoever goes by the clock looks at it. */
const TICK = 5000
/** A database that owes an answer, or did not give one time and again, is asked no oftener. */
const SELDOM = 10 * MINUTE
/** Heard again, the open pages ask at any moment of so long, not all in one. */
const SPREAD = 20_000
/** Not answered while the database is heard, it is asked again after twice as long, then twice that. */
const AGAIN = 20_000
/** Asked so short a time before the channel was joined, nothing was said in between. */
const JUST = 1000

const ears = new Set<{ words: readonly Word[]; hear: (said: readonly Said[]) => void }>()
let heard: Said[] = []
/** How many were said so far. */
let count = 0
/** When the first of those not passed on yet was said. */
let since = 0
let round: ReturnType<typeof setTimeout> | undefined
let joined = false
/** When it was heard no more. */
let lost = 0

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
export function tell(word: Word, of?: string, joined?: number, again?: boolean) {
  if (!heard.length) since = Date.now()
  const same = (x: Said) => x.word === word && x.of === of
  // Said for once, it is so, whatever else is not known.
  const only = joined !== undefined && !heard.some(x => same(x) && x.joined === undefined)
  heard = [...heard.filter(x => !same(x)), { word, n: ++count, of, ...(only ? { joined, again } : {}) }]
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
    let late: ReturnType<typeof setTimeout> | undefined
    lost = Date.now()
    void (async () => {
      try {
        // A private channel is joined with the session's own token.
        await db.realtime.setAuth()
        // Left a moment ago, with the shell that stood here before: one of the same name cannot be joined until it is gone.
        const old = db.getChannels().find(c => c.topic === `realtime:bell:${login}`)
        if (old && !gone) await db.removeChannel(old)
        if (gone) return
        channel = db.channel(`bell:${login}`, { config: { private: true } })
          .on('broadcast', { event: 'notice' }, () => tell('notice'))
          .on('broadcast', { event: 'chat' }, (m: { payload?: { with?: unknown } }) => tell('chat', typeof m.payload?.with === 'string' ? m.payload.with : undefined))
          .subscribe(status => {
            const now = status === 'SUBSCRIBED' && !gone
            if (joined && !now) lost = Date.now()
            // Heard from here on: nobody knows what was said before, since each asked last. Back after it was lost, all pages are.
            if (now && !joined) {
              const from = Date.now()
              const again = was
              const all = () => {
                tell('notice', undefined, from, again)
                tell('chat', undefined, from, again)
              }
              clearTimeout(late)
              if (was) late = setTimeout(all, Math.random() * SPREAD)
              else all()
            }
            joined = now
            was ||= now
          })
      } catch {
        // Not heard: the clock has to do.
      }
    })()
    return () => {
      gone = true
      joined = false
      clearTimeout(late)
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
}
export interface Asker {
  /** At once. */
  now: () => void
  /** Old enough to ask with another page. */
  due: () => boolean
  /** Asked just now, some other way. */
  touch: () => void
  /** From here on by itself, as the pace has it and never out of sight, until it is let go. */
  goOn: (pace: Pace) => () => void
}
/** What asks; its answer: whether there was one. */
export type Ask = (said: readonly Said[]) => Promise<boolean> | void
/** Whoever asks the database something again and again. What was said before it asked last it knows: that is not asked for twice. A minute
 * old, it is asked again as it is looked at, or with another page. */
export function asker(ask: Ask): Asker {
  let at = 0
  let knows = 0
  /** By the clock each page goes at a pace of its own: a little faster than the others, or slower. */
  const own = 0.75 + Math.random() / 2
  /** Asked and not answered yet; and how often in a row there was no answer. */
  let owed = 0
  let missed = 0
  /** The channel was heard from some moment on, and what was said before that was not asked for yet. */
  let unsure = false
  const touch = () => {
    at = Date.now()
    knows = count
    unsure = false
  }
  const ripe = (every: number, from = at) => Date.now() - from >= Math.max(every, owed ? SELDOM : Math.min(every * 2 ** missed, SELDOM))
  const due = () => ripe(MINUTE)
  const go = (said: readonly Said[] = []) => {
    touch()
    const answer = ask(said)
    if (!answer) return
    owed++
    void answer.catch(() => false).then(ok => {
      owed--
      missed = ok ? 0 : missed + 1
    })
  }
  return {
    now: () => go(), due, touch,
    goOn({ on = [], live = 0, deaf = 0 }) {
      /** How long after it asked last it may ask by itself. Not answered, it is asked for again: what the database said it said once. Heard
       * from now on, no sooner than if it were not heard: a channel that comes and goes is as good as none. */
      const every = () => (missed || owed ? (joined ? AGAIN : deaf || AGAIN) : unsure ? deaf || AGAIN : joined ? live * own : deaf)
      const off = on.length ? onWord(on, said => {
        const news = said.filter(x => x.n > knows && (x.joined === undefined || x.joined - at >= JUST))
        if (!news.length) return
        if (news.every(x => x.joined !== undefined)) {
          unsure = true
          const calm = !missed && !owed
          // For the first time, whoever has its answer asks at once; else once it is time, by the clock.
          if (!(calm && news.some(x => !x.again)) && !ripe(every())) return
        }
        go(unsure ? [] : said)
      }) : undefined
      const back = () => { if (seen() && at && due()) go() }
      document.addEventListener('visibilitychange', back)
      const clock = on.length || live || deaf ? setInterval(() => {
        const wait = every()
        if (wait && seen() && ripe(wait, joined ? at : Math.max(at, lost))) go()
      }, TICK) : undefined
      return () => {
        off?.()
        document.removeEventListener('visibilitychange', back)
        clearInterval(clock)
      }
    },
  }
}
/** The same for as long as something is drawn; `off`: not now. */
export function usePulse(ask: Ask, { on = [], live, deaf, off = false }: Pace & { off?: boolean }): Omit<Asker, 'goOn'> {
  const own = useRef(ask)
  own.current = ask
  const [me] = useState(() => asker(said => own.current(said)))
  const words = on.join()
  useEffect(() => (off ? undefined : me.goOn({ on: words ? words.split(',') as Word[] : [], live, deaf })), [me, words, live, deaf, off])
  return me
}
