'use client'

import type { CSSProperties } from 'react'
import f from '../frame/frame.module.css'
import s from './help.module.css'

/** Over the whole of a page, for as long as a manager works for somebody on it (Loo, 27 Dec 2026: "画面上清楚写着现在是在帮谁按，避免按错人"). */
export default function HelpBand({ name, hue, off, onStop }: { name: string; hue: number; off?: boolean; onStop: () => void }) {
  return (
    <div className={s.band} data-mv-help="">
      <b className={f.face} style={{ '--hue': hue } as CSSProperties} aria-hidden="true">{name.charAt(0)}</b>
      <p role="status">You are working for <strong>{name}</strong></p>
      <button type="button" disabled={off} onClick={onStop}>Stop</button>
    </div>
  )
}
