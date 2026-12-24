'use client'

import {
  CATALOG, FLOOR_NAMES, FLOORS, PIECES, WALL_NAMES, WALLS, type PieceKind, type Room,
} from '@/lib/marketing/space'
import s from './myspace.module.css'

// Edit layout's drawer › 🎨 Room (`My Space Bento.dc.html`): *Wall*, *Floor*, *Add furniture* (the sixteen), and the piece
// picked in the room (⇋ Flip, Remove). The handoff's lines of help are left out: no descriptions on a page.

export interface RoomDrawerTabProps {
  room: Room
  selected: string | null
  onRoom: (room: Room) => void
  onAddPiece: (k: PieceKind) => void
  onFlip: () => void
  onRemovePiece: () => void
}

export default function RoomDrawerTab(p: RoomDrawerTabProps) {
  const sel = p.selected ? p.room.items.find(i => i.id === p.selected) : null
  return (
    <>
      <div>
        <div className={s.drawerHead}>Wall</div>
        <div className={s.swatches} role="radiogroup" aria-label="Wall">
          {WALLS.map(k => (
            <button key={k} type="button" role="radio" aria-checked={p.room.wall === k} aria-label={WALL_NAMES[k]} title={WALL_NAMES[k]}
              className={s.bgOpt} data-wall={k} onClick={() => p.onRoom({ ...p.room, wall: k })} />
          ))}
        </div>
      </div>
      <div>
        <div className={s.drawerHead}>Floor</div>
        <div className={s.swatches} role="radiogroup" aria-label="Floor">
          {FLOORS.map(k => (
            <button key={k} type="button" role="radio" aria-checked={p.room.floor === k} aria-label={FLOOR_NAMES[k]} title={FLOOR_NAMES[k]}
              className={s.bgOpt} data-floor={k} onClick={() => p.onRoom({ ...p.room, floor: k })} />
          ))}
        </div>
      </div>
      <div>
        <div className={s.drawerHead}>Add furniture</div>
        <div className={s.catalog}>
          {PIECES.map(k => (
            <button key={k} type="button" className={s.catalogItem} title={`Add ${CATALOG[k].label}`} aria-label={`Add ${CATALOG[k].label}`}
              onClick={() => p.onAddPiece(k)}>
              <span className={s.catalogEmoji} aria-hidden="true">{CATALOG[k].emoji}</span>
              <span className={s.catalogLabel}>{CATALOG[k].label}</span>
            </button>
          ))}
        </div>
      </div>
      {sel ? (
        <div className={s.selPiece}>
          <span className={s.selEmoji} aria-hidden="true">{CATALOG[sel.k].emoji}</span>
          <span className={s.selLabel}>{CATALOG[sel.k].label}</span>
          <button type="button" className={s.selBtn} onClick={p.onFlip}>⇋ Flip</button>
          <button type="button" className={`${s.selBtn} ${s.selRemove}`} onClick={p.onRemovePiece}>Remove</button>
        </div>
      ) : null}
    </>
  )
}
