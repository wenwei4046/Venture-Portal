'use client'

import { useLayoutEffect, useRef } from 'react'
import { faceAt } from '@/lib/marketing/buddy/figure'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { ME, PARK, type HomeOf } from '@/lib/marketing/home/room'
import { reduced } from '@/lib/marketing/motion'
import { personHue } from '@/lib/marketing/shell'
import { Face } from '../frame/Drop'
import { Icon } from '../frame/icons'
import s from './home.module.css'

// Whose home, in the bar (Marketing View v2, note 03): one's own, the park with everybody, then each colleague's — by their
// buddy's face, the one that is open by its name too. The first is where Home opens: off Marketing's roster, the park.

export default function Faces({ at, start, first, kind, people, onGo }: { at: string; start: string; first: string; kind: BuddyKind | null; people: readonly HomeOf[]; onGo: (at: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const was = useRef('')
  // The one open comes into view in a row too long for its place.
  useLayoutEffect(() => {
    const on = row.current?.querySelector('[aria-pressed="true"]')
    if (!row.current?.clientWidth || !on) return
    const r = row.current.getBoundingClientRect()
    const b = on.getBoundingClientRect()
    const k = r.width / row.current.offsetWidth || 1
    row.current.scrollTo?.({ left: row.current.scrollLeft + (b.left - r.left - (r.width - b.width) / 2) / k, behavior: was.current && !reduced() ? 'smooth' : 'instant' })
    was.current = at
  }, [at])
  const one = (id: string, name: string, says: string, look: BuddyKind | null) => (
    <button key={id} type="button" title={says} aria-label={says} aria-pressed={at === id} onClick={() => onGo(id)}>
      {id === PARK ? <Icon name="park" /> : look ? <i style={{ backgroundPosition: faceAt(look) }} /> : <Face letter={[...name][0] ?? '?'} hue={personHue(id)} />}
      {at === id ? <span>{name}</span> : null}
    </button>
  )
  const two = [one(ME, first || 'My home', 'Your home', kind), one(PARK, 'Park', 'The park, with everybody', null)]
  return (
    <div className={s.who} role="group" aria-label="Whose home" ref={row}>
      {start === PARK ? two.reverse() : two}
      {people.map(p => one(p.id, p.first, `${p.first}’s home`, p.who[0] ?? null))}
    </div>
  )
}
