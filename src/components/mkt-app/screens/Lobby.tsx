'use client'

import { useEffect, useState } from 'react'
import { lobbySpots, type LobbyMate } from '@/lib/marketing/space'
import BuddyPics, { buddyNames } from './BuddyPics'
import s from './lobby.module.css'

// The phone app's lobby (`My Space Bento.dc.html` › the lobby tile, ⑦-4 — the user's answer 37): the buddies of Marketing's
// roster wandering its floor, each with their owner's name — the lobby's last message over its sender's (⑦-3); a
// teammate's open their space, one's own the way home. Everybody with Marketing · View sees it.

export interface LobbyTileProps {
  pets: LobbyMate[]
  /** The viewer's staff id: theirs are "(you)". */
  me: string | null
  /** On one's own space: one's own go nowhere. */
  home: boolean
  onVisit: (staff: string) => void
  /** The lobby's last message, over its sender's (⑦-3). */
  say?: { staff: string; text: string } | null
}

type Spot = { x: number; y: number; facing: 1 | -1 }
const spotsFor = (n: number): Spot[] => lobbySpots(n).map(p => ({ ...p, facing: 1 }))

/** Everybody's walk: every 2.8 s, now and then, a few steps left or right (the prototype's wander, each on its own). */
function useStroll(n: number): Spot[] {
  const [spots, setSpots] = useState<Spot[]>(() => spotsFor(n))
  const [count, setCount] = useState(n)
  if (count !== n) {
    setCount(n)
    setSpots(spotsFor(n))
  }
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return
      setSpots(cur => cur.map(sp => {
        if (Math.random() < 0.4) return sp
        const x = Math.max(6, Math.min(94, sp.x + (Math.random() * 20 - 10)))
        return { ...sp, x, facing: x > sp.x ? -1 : 1 }
      }))
    }, 2800)
    return () => clearInterval(id)
  }, [])
  return spots
}

export default function LobbyTile({ pets, me, home, onVisit, say = null }: LobbyTileProps) {
  const spots = useStroll(pets.length)
  return (
    <div className={s.lobby} data-lobby="">
      <div className={s.lobbyFloor} aria-hidden="true" />
      <span className={s.roomLabel}>🏛️ Lobby · {pets.length}</span>
      {pets.length ? null : <span className={s.lobbyNone}>Nobody here yet</span>}
      {pets.map((p, i) => {
        const mine = p.staff === me
        const spot = spots[i] ?? { x: 50, y: 8, facing: 1 }
        const half = p.buddies.who.length * 18 + 8
        const style = { left: `clamp(${half}px, ${spot.x}%, calc(100% - ${half}px))`, bottom: `${spot.y}%`, zIndex: 10 - (i % 2) }
        const title = buddyNames(p.buddies)
        const body = (
          <>
            {say && say.staff === p.staff ? <span className={s.lobbySay}>{say.text}</span> : null}
            <BuddyPics of={p.buddies} size={44} facing={spot.facing} />
            <span className={s.lobbyName}>{mine ? `${p.first} (you)` : p.first}</span>
          </>
        )
        if (mine && home) {
          return <div key={p.staff} className={s.lobbyPet} style={style} title={title}>{body}</div>
        }
        return (
          <button key={p.staff} type="button" className={s.lobbyPet} style={style} title={title}
            aria-label={mine ? 'Back to my space' : `Visit ${p.first}'s space`} onClick={() => onVisit(p.staff)}>
            {body}
          </button>
        )
      })}
    </div>
  )
}
