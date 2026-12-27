'use client'

import type { CSSProperties } from 'react'
import { CUPS } from '@/lib/marketing/home/catalogue'
import type { Cups as Won } from '@/lib/marketing/home/room'
import { kitShot, smallShot } from '@/lib/marketing/home/view'
import s from './home.module.css'

/** The trophies of a quarter (Marketing View v2, note 03 — picture 03g): each with what it is for and how far one is. */
export default function Cups({ won }: { won: Won }) {
  return (
    <ul className={s.cups}>
      {CUPS.map(([k, name, how, goal]) => {
        const n = won[k]
        const has = n >= goal
        return (
          <li key={k} className={has ? s.won : undefined}>
            <i className={s.sheet} style={smallShot(kitShot(k), 46, 50) as CSSProperties} />
            <b>{name}</b>
            <span>{how}</span>
            <em>{has ? n : `${n} / ${goal}`}</em>
            <u><i style={{ width: `${Math.min(100, (n / goal) * 100).toFixed(0)}%` }} /></u>
          </li>
        )
      })}
    </ul>
  )
}
