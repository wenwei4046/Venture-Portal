'use client'

import { Fragment, useEffect, useState, type CSSProperties } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import { SMALL, smallOf } from '@/lib/marketing/buddy/figure'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { standing, wonAll, type Cups, type HomeModel, type Room } from '@/lib/marketing/home/room'
import { stillSize } from '@/lib/marketing/home/size'
import { drawPiece } from '@/lib/marketing/home/view'
import { handsAt } from '@/lib/marketing/home/words'
import { officeTime } from '@/lib/office-time'
import { Ground, artSrc } from './Room'
import s from './home.module.css'

// Somebody's home as a small still (the Marketing phone app's Space tab, until the Home itself is drawn there): the room as its
// owner keeps it, with their buddies in the middle — each its one small picture, never its sheet: this is a phone. Nothing in it is
// pressed, nothing moves but the clock.

export default function Still({ room, models, cups, who, height, label }: { room: Room; models: readonly HomeModel[]; cups: Cups; who: readonly BuddyKind[]; height: number; label: string }) {
  const z = stillSize((height / 15) * 23, height)
  const won = wonAll(cups)
  const css = (o: Record<string, string | number> | null) => (o ?? undefined) as CSSProperties | undefined
  const [at, setAt] = useState<{ hour: number; minute: number } | null>(null)
  const clock = !!room.has.clock
  useEffect(() => {
    if (!clock) return
    const tick = () => { const t = officeTime(new Date()); setAt(handsAt(t.hour(), t.minute())) }
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [clock])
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
            <Fragment key={k}>
              <span className={s.piece} style={css(d.box)}>
                {d.sky ? <span className={s.sky} style={css(d.sky)}><i /><i /><b /></span> : null}
                <i className={d.sheet ? s.pic : `${s.pic} ${s.sheet}`} style={{ ...css(d.pic), ...(d.sheet ? { backgroundImage: `url("${fileRoute('marketing', d.sheet)}")` } : {}) }} />
                {/* eslint-disable-next-line @next/next/no-img-element -- small, and behind the session when it is drawn by its owner */}
                {d.art ? <img className={s.art} style={css(d.art)} src={artSrc(room.art)} alt="" /> : null}
                {d.hands && at ? <span className={s.hands} style={css(d.hands)}><i style={{ rotate: `${at.hour}deg` }} /><i style={{ rotate: `${at.minute}deg` }} /></span> : null}
                {d.cups.map(c => <i key={c.k} className={`${s.cup} ${s.sheet}${c.won ? '' : ` ${s.yet}`}`} style={css(c.at)} />)}
              </span>
              {/* What stands before whoever is in it: the bed's blanket, the slide's roof. */}
              {d.fore ? <i className={`${s.fore} ${s.sheet}`} style={css(d.fore)} /> : null}
            </Fragment>
          ) : null
        })}
        {who.map((k, i) => {
          const w = (SMALL.px / SMALL.unit) * z.u
          return (
            <i
              key={k} className={s.fig}
              style={{ width: w, height: w, left: (i - (who.length - 1) / 2) * 2.5 * z.u, top: z.yf + 0.66 * z.deep * z.K - w + SMALL.low * z.u, zIndex: 3000 + i, backgroundImage: `url(${smallOf(k)})`, backgroundSize: '100% 100%' }}
            />
          )
        })}
      </div>
    </div>
  )
}
