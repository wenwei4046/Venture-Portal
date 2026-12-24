import type { Buddies } from '@/lib/marketing/space'
import BuddyPics, { buddyNames } from './BuddyPics'
import s from './myspace.module.css'

// The buddies' own tile (2026-12-23 — InHub's Working Buddies took the pet's place): who they are, their names, the snacks
// waiting on their plate, and — on one's own space — *Choose*, their settings.

export interface BuddyTileProps {
  buddies: Buddies
  /** Snacks on the plate; null on a visit. */
  snacks: number | null
  /** Marketing · Edit, on one's own space. */
  onChoose: (() => void) | null
}

export default function BuddyTile({ buddies, snacks, onChoose }: BuddyTileProps) {
  return (
    <div className={s.petTile}>
      {buddies.who.length ? <BuddyPics of={buddies} size={buddies.who.length > 1 ? 58 : 88} /> : null}
      <div className={s.petTileMain}>
        <span className={s.petTileName}>{buddies.who.length ? buddyNames(buddies) : '🐾 No buddies here'}</span>
        {snacks != null && buddies.who.length ? <span className={s.petTileState}>{snacks ? `🍰 ${snacks} snack${snacks === 1 ? '' : 's'} on the plate` : 'The plate is empty'}</span> : null}
        {onChoose ? <button type="button" className={s.careBtn} onClick={onChoose}>Choose</button> : null}
      </div>
    </div>
  )
}
