'use client'

import type { CSSProperties } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import { at as cellAt, sheetOf } from '@/lib/marketing/buddy/figure'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { standing, wonAll, type Cups, type HomeModel, type Room } from '@/lib/marketing/home/room'
import { stillSize } from '@/lib/marketing/home/size'
import { drawPiece, petPic } from '@/lib/marketing/home/view'
import { Ground, artSrc } from './Room'
import s from './home.module.css'

// Somebody's home as a small still (the Marketing phone app's Space tab, until the Home itself is drawn there): the room as its
// owner keeps it, with their buddies in the middle. Nothing in it is pressed, nothing moves.

export default function Still({ room, models, cups, who, height, label }: { room: Room; models: readonly HomeModel[]; cups: Cups; who: readonly BuddyKind[]; height: number; label: string }) {
  const z = stillSize((height / 15) * 23, height)
  const won = wonAll(cups)
  const css = (o: Record<string, string | number> | null) => (o ?? undefined) as CSSProperties | undefined
  return (
    <div
      className={s.still} role="img" aria-label={label}
      style={{ height, '--wall': `var(--mv-hm-${room.wall})`, '--u': `${z.u.toFixed(1)}px`, '--yf': `${z.yf.toFixed(1)}px` } as CSSProperties}
    >
      <Ground floor={room.floor} park={false} />
      <div className={s.mid} style={{ left: '50%' }}>
        {standing(room, models).map(k => {
          const d = drawPiece(k, room, models, z, { won })
          return d ? (
            <span key={k} className={s.piece} style={css(d.box)}>
              {d.sky ? <span className={s.sky} style={css(d.sky)}><i /><i /><b /></span> : null}
              <i className={d.sheet ? s.pic : `${s.pic} ${s.sheet}`} style={{ ...css(d.pic), ...(d.sheet ? { backgroundImage: `url("${fileRoute('marketing', d.sheet)}")` } : {}) }} />
              {/* eslint-disable-next-line @next/next/no-img-element -- small, and behind the session when it is drawn by its owner */}
              {d.art ? <img className={s.art} style={css(d.art)} src={artSrc(room.art)} alt="" /> : null}
              {d.cups.map(c => <i key={c.k} className={`${s.cup} ${s.sheet}${c.won ? '' : ` ${s.yet}`}`} style={css(c.at)} />)}
            </span>
          ) : null
        })}
        {who.map((k, i) => {
          const pic = petPic(z.u)
          return (
            <i
              key={k} className={s.fig}
              style={{ ...css(pic), left: (i - (who.length - 1) / 2) * 2.5 * z.u, bottom: undefined, top: z.yf + 0.66 * z.deep * z.K - parseFloat(String(pic.height)) + 0.2 * z.u, zIndex: 3000 + i, backgroundImage: `url(${sheetOf(k)})`, backgroundPosition: cellAt(0, z.u) }}
            />
          )
        })}
      </div>
    </div>
  )
}
