'use client'

import { Fragment, memo, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import type { CupKind } from '@/lib/marketing/home/catalogue'
import { isDrawing, standing, thingOf, type HomeModel, type Place } from '@/lib/marketing/home/room'
import type { Size } from '@/lib/marketing/home/size'
import { drawPiece, verb, type Style } from '@/lib/marketing/home/view'
import { handsAt } from '@/lib/marketing/home/words'
import s from './home.module.css'

// The room (Marketing View v2, note 03): its wall and floor — or the park's sky, hills and grass — and every piece on them,
// a button each. Decorating, a piece is taken by hand or moved with the arrow keys; else it does what it does.

const css = (st: Style | null | undefined) => (st ?? undefined) as CSSProperties | undefined
export const artSrc = (art: string) => (isDrawing(art) ? fileRoute('marketing', art) : `/buddies/art-${art}.webp`)
/** Its sheet, when it is not the studio's. */
const sheetSrc = (path: string | null): CSSProperties => (path ? { backgroundImage: `url("${fileRoute('marketing', path)}")` } : {})

export const Ground = memo(function Ground({ floor, park }: { floor: string; park: boolean }) {
  return (
    <>
      <i className={s.wall} />
      <i className={`${s.floor} ${s[floor]}`} />
      {park ? <><i className={s.sunball} /><i className={s.cloud} /><i className={`${s.cloud} ${s.cloud2}`} /><i className={s.hills} /></> : <i className={s.skirt} />}
    </>
  )
})

export interface PieceHands {
  use: (k: string) => void
  down: (e: PointerEvent<HTMLElement>, k: string) => void
  move: (e: PointerEvent<HTMLElement>) => void
  up: (k: string) => void
  key: (e: KeyboardEvent<HTMLElement>, k: string) => void
}
export interface PiecesProps {
  has: Record<string, Place>
  art: string
  models: readonly HomeModel[]
  size: Size
  won: ReadonlySet<CupKind>
  mine: boolean
  /** Decorating, and which piece is picked, which is in the hand. */
  edit: boolean
  pick: string
  lifted: string
  shook: string
  /** Which side a model shows while it turns once around. */
  spin: { k: string; n: number }
  music: boolean
  dark: boolean
  /** The time on the wall. */
  clock: { h: number; m: number } | null
  hands: PieceHands
}
export const Pieces = memo(function Pieces({ has, art, models, size, won, mine, edit, pick, lifted, shook, spin, music, dark, clock, hands }: PiecesProps) {
  const r = { has }
  return standing(r, models).map(k => {
    const d = drawPiece(k, r, models, size, { won, spin: spin.k === k ? spin.n : 0, lifted: lifted === k })
    const p = thingOf(k, r, models)
    if (!d || !p) return null
    const at = clock ? handsAt(clock.h, clock.m) : null
    const look = [s.piece, p.wall && s.hung, p.flat && s.flat, shook === k && s.shook, pick === k && edit && s.on, lifted === k && s.lifted, k === 'lights' && dark && s.glow]
    return (
      <Fragment key={k}>
        <button
          type="button" className={look.filter(Boolean).join(' ')} style={css(d.box)} data-piece={k}
          title={edit ? undefined : verb(k, { mine, music, dark }) || p.name} aria-label={edit ? `${p.name}, drag or use the arrow keys` : p.name} aria-pressed={edit ? pick === k : undefined}
          onClick={e => { if (!edit) { e.stopPropagation(); hands.use(k) } }} onPointerDown={e => hands.down(e, k)} onPointerMove={hands.move} onPointerUp={() => hands.up(k)} onPointerCancel={() => hands.up(k)}
          onKeyDown={e => hands.key(e, k)}
        >
          {d.sky ? <span className={s.sky} style={css(d.sky)}><i /><i /><b /></span> : null}
          <i className={d.sheet ? s.pic : `${s.pic} ${s.sheet}`} style={{ ...css(d.pic), ...sheetSrc(d.sheet) }} />
          {/* eslint-disable-next-line @next/next/no-img-element -- drawn by its owner, or one of the eight: small, and behind the session */}
          {d.art ? <img className={s.art} style={css(d.art)} src={artSrc(art)} alt="" draggable={false} /> : null}
          {d.hands && at ? <span className={s.hands} style={css(d.hands)}><i style={{ rotate: `${at.hour}deg` }} /><i style={{ rotate: `${at.minute}deg` }} /></span> : null}
          {d.cups.map(c => <i key={c.k} className={`${s.cup} ${s.sheet}${c.won ? '' : ` ${s.yet}`}`} style={css(c.at)} />)}
          {d.disc && music ? <i className={s.disc} style={css(d.disc)} /> : null}
        </button>
        {/* What stands before whoever is in it, right after it: it shakes with it. */}
        {d.fore ? <i className={`${s.fore} ${s.sheet}`} style={css(d.fore)} /> : null}
      </Fragment>
    )
  })
})
