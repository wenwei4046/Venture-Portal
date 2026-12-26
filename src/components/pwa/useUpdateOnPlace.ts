'use client'

import { useEffect, useRef } from 'react'
import { AFTER_WRITE_MS, isTypingField } from '@/lib/app-update'
import { movedTo, placeAfterUpdate, updateOnPlace } from '@/lib/update-moment'
import { sinceWrite } from '@/lib/writes-watch'

/** Once the place has settled: a phone's own history step is taken back a moment after a ‹. */
const SETTLE_MS = 600
const AGAIN_MS = 200
const LOOKS = 20

/**
 * A new release where one address holds many screens: `AutoUpdate` goes by the address, so the app says itself when it
 * moves. `place` changing (never its first value, nor to `null` — something is open over the screen) loads a waiting
 * release, unless `held`.
 */
export function useUpdateOnPlace(place: string | null, held: () => boolean, load: (place: string) => boolean): void {
  const was = useRef<string | null | undefined>(undefined)
  const now = useRef({ held, load })
  now.current = { held, load }
  useEffect(() => {
    const first = was.current === undefined
    if (was.current === place) return
    was.current = place
    if (first || place === null) return
    let looks = 0
    let timer = 0
    const look = () => {
      if (now.current.held() || now.current.load(place) || ++looks >= LOOKS) return
      timer = window.setTimeout(look, AGAIN_MS) // the app is reading, or sending
    }
    timer = window.setTimeout(look, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [place])
}

/**
 * The HR, Marketing and Lead apps on a phone (2026-12-26): loaded again for a new release as they move, each opens where
 * it stood. A write that moved it (Approve, back on the list) has its answer seen first.
 *
 * `place`: what puts it back there; `null` while something is open that waits (a sheet); `undefined` while Me is — it
 * keeps screens of its own and may stay open for days (a punch leaves it so), so any click takes the release there, as on
 * a page (lib/click-trail.ts). `held`: the app keeps something not sent that no field on the screen shows — nothing takes
 * the release then. `open` is handed the place once, as the app opens — written by the build before this one, so what it
 * names may be gone.
 */
export function useUpdatePlace<P extends object>(app: string, place: P | null | undefined, held: () => boolean, open: (place: P) => void): void {
  const at = place ? JSON.stringify(place) : null
  const said = place !== undefined || held()
  useUpdateOnPlace(
    at,
    () => isTypingField(document.activeElement) || held(),
    (here) => sinceWrite() >= AFTER_WRITE_MS && updateOnPlace(app, here),
  )
  useEffect(() => movedTo(said), [at, said])
  useEffect(() => () => movedTo(false), [])
  const opening = useRef(open)
  useEffect(() => {
    const kept = placeAfterUpdate(app)
    if (kept) opening.current(JSON.parse(kept) as P)
  }, [app])
}
