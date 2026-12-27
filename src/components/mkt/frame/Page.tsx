'use client'

import type { ReactNode, Ref } from 'react'
import Bar, { type BarProps } from './Bar'
import s from './frame.module.css'

// A page of the new look (note 01): its floating bar stays, what is on it slides under. It fills the place the view's shell
// gives it (shell/MktShell.tsx, shell/MktPage.tsx) and is the room its lists open in.

export default function MvPage({ children, over, ground, band, scroller, page, still, onScroll, ...bar }: BarProps & {
  children?: ReactNode
  /** What is said of the whole page for as long as it is so: it stands over its bar, and the page begins under it. */
  band?: ReactNode
  /** What is on it fills the place and scrolls by itself; on a narrow screen the page scrolls as ever. */
  still?: boolean
  /** What stands over the page, inside it. */
  over?: ReactNode
  /** What the page is, behind its bar: it fills the whole of it and scrolls itself (My Space's Home). */
  ground?: ReactNode
  scroller?: Ref<HTMLDivElement>
  page?: Ref<HTMLDivElement>
  onScroll?: () => void
}) {
  return (
    <div className={`${s.mv} ${s.page}`} ref={page} data-mv="" data-mv-room="" data-band={band ? '' : undefined}>
      {band}
      {ground}
      <div className={`${s.scroll}${still ? ` ${s.still}` : ''}${ground ? ` ${s.onGround}` : ''}`} ref={scroller} onScroll={onScroll} data-mv-scroll="">
        {ground ? null : <div className={s.edge} aria-hidden="true" />}
        <Bar {...bar} />
        {children}
      </div>
      {over}
    </div>
  )
}
