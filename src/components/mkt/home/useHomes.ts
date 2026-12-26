'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addMktHomeModel, dropMktHomeModel, likeMktHome, saveMktHome } from '@/lib/marketing/home-actions'
import type { ChatMessage } from '@/lib/marketing/chat'
import { readHomesNow } from '@/lib/marketing/home/read'
import { givenRoom, patched, roomPatch, type HomeModel, type HomeOf, type Homes, type Place, type Room, type Shots } from '@/lib/marketing/home/room'

// Everybody's homes in this tab (Marketing View v2, note 03). One's own room is drawn as it is changed and kept a moment
// later, only what changed: a refusal is said and put back, what the other computer changed meanwhile stays. A colleague's
// is read again when one goes there a while after the page was read — never while one views as somebody: the database answers
// for the login that looks.

const SETTLE = 500
const OLD = 60_000
const FAILED = { ok: false as const, reason: 'Your home could not be saved. Please try again.' }

export function useHomes(first: Homes, say: (text: string) => void, seen = false) {
  const given = useMemo(() => givenRoom(first.me.staff ?? ''), [first.me.staff])
  const [people, setPeople] = useState(first.people)
  const [models, setModels] = useState(first.models)
  const [room, setRoom] = useState<Room>(first.me.room ?? given)
  const o = useRef({ room, saved: room, kept: !!first.me.room, timer: 0, busy: false, read: 0 }).current
  const draw = useCallback((r: Room) => { o.room = r; setRoom(r) }, [o])

  // The page read again by the server: the others as they are now; one's own too, unless something of it is on its way.
  const drawn = useRef(first)
  useEffect(() => {
    o.read = Date.now()
    if (drawn.current === first) return
    drawn.current = first
    setPeople(first.people)
    if (o.busy || o.timer) return
    o.saved = first.me.room ?? given
    o.kept = !!first.me.room
    draw(o.saved)
    setModels(first.models)
  }, [first, given, o, draw])

  const keep = useCallback(async () => {
    window.clearTimeout(o.timer)
    o.timer = 0
    // One at a time: what is changed meanwhile goes after it.
    while (!o.busy) {
      const sent = o.room
      const patch = roomPatch(o.saved, sent, o.kept)
      if (!patch) return
      o.busy = true
      const r = await saveMktHome(patch).catch(() => FAILED)
      o.busy = false
      if (!r.ok) {
        say(r.reason)
        return draw(o.saved)
      }
      const now = patched(r.room, roomPatch(sent, o.room, true))
      Object.assign(o, { saved: r.room, kept: true })
      draw(now)
      // Still being moved: its own settling sends it.
      if (o.timer) return
    }
  }, [o, say, draw])
  const change = useCallback((next: Room, soon = SETTLE) => {
    draw(next)
    window.clearTimeout(o.timer)
    o.timer = window.setTimeout(() => void keep(), soon)
  }, [o, draw, keep])
  /** Only drawn: a piece in the hand. */
  const move = draw
  // Leaving the page keeps what was moved a moment ago.
  useEffect(() => () => { if (o.timer) void keep() }, [o, keep])

  /** One's own as it is kept now: something of it is not there any more, another computer changed it. */
  const again = useCallback(async () => {
    const h = seen ? null : await readHomesNow()
    if (!h?.me.room || o.busy || o.timer) return
    Object.assign(o, { saved: h.me.room, kept: true })
    draw(h.me.room)
    setModels(h.models)
  }, [o, seen, draw])
  /** A drawing of one's own, sent already: it hangs once it is kept, in the place of the one it was drawn over. False when not:
   * said, and what hangs there now is drawn. */
  const hang = useCallback(async (art: string): Promise<boolean> => {
    await keep()
    const was = o.saved
    const r = await saveMktHome({ art, over: was.art, ...(o.kept ? {} : { base: was }) }).catch(() => FAILED)
    if (r.ok) {
      const now = patched(r.room, roomPatch(was, o.room, true))
      Object.assign(o, { saved: r.room, kept: true })
      draw(now)
      return true
    }
    await again()
    // Kept all the same, its answer lost on the way.
    if (o.saved.art === art) return true
    say(r.reason)
    return false
  }, [o, keep, say, draw, again])

  /** Kept: its pictures and its file are in the bucket already. */
  const addModel = useCallback(async (m: { name: string; sheet: string; shots: Shots; file: string; at: Place }): Promise<HomeModel | string> => {
    const was = o.saved
    const r = await addMktHomeModel({ ...m, base: o.kept ? null : was }).catch(() => FAILED)
    if (!r.ok) return r.reason
    setModels(l => [...l, r.model])
    const now = patched(r.room, roomPatch(was, o.room, true))
    Object.assign(o, { saved: r.room, kept: true })
    draw(now)
    return r.model
  }, [o, draw])
  const dropModel = useCallback(async (id: string) => {
    const r = await dropMktHomeModel(id).catch(() => FAILED)
    if (!r.ok) return say(r.reason)
    const without = (x: Room): Room => ({ ...x, has: Object.fromEntries(Object.entries(x.has).filter(([k]) => k !== `m:${id}`)) })
    setModels(l => l.filter(m => m.id !== id))
    o.saved = without(o.saved)
    draw(without(o.room))
  }, [o, say, draw])

  const like = useCallback(async (p: HomeOf, on: boolean): Promise<ChatMessage | null> => {
    const put = (liked: boolean, by: number) => setPeople(l => l.map(x => (x.id === p.id ? { ...x, liked, likes: Math.max(0, x.likes + by) } : x)))
    put(on, on ? 1 : -1)
    const r = await likeMktHome(p.id, on).catch(() => FAILED)
    if (r.ok) return r.message
    say(r.reason)
    put(!on, on ? -1 : 1)
    return null
  }, [say])

  /** Off to somebody's: as it is now, if the page was read a while ago. */
  const refresh = useCallback(() => {
    if (seen || Date.now() - o.read < OLD) return
    o.read = Date.now()
    void readHomesNow().then(h => { if (h) setPeople(h.people) })
  }, [o, seen])

  return { people, models, room, change, move, keep, hang, addModel, dropModel, like, refresh, again }
}
