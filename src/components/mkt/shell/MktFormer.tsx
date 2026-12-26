'use client'

import type { ReactNode } from 'react'
import Bar, { useFrame, type BarProps } from '../frame/Bar'
import f from '../frame/frame.module.css'
import s from './shell.module.css'

// What a page still in its former dress stands on at an address of the new look. Pages import it, so it stands apart from
// MktPage.tsx: that one carries New Campaign, and a page that imports it would own its writes (src/lib/write-pages.test.ts).

/** A page still in its former dress at an address of the new look (a product project, its plan): under a bar of its own, on
 * the white card — in another view's frame, on the card alone, as every page of the former dress there; `always`: with its
 * bar there too, where the bar is the way to the page's other views. */
export function MktFormer({ children, always, ...bar }: BarProps & { always?: boolean; children: ReactNode }) {
  const own = useFrame().bell !== null
  return (
    <div className={s.stand}>
      {own || always ? <div className={`${f.mv} ${s.bar} print:hidden`} data-mv=""><Bar {...bar} /></div> : null}
      <div className={own ? s.frame : s.plain} data-hrv-overlay=""><div className={s.content}>{children}</div></div>
    </div>
  )
}

/** …opened from a list: called by it, its ‹ leading back there. */
export function MktOpened({ tools, children }: { tools?: ReactNode; children: ReactNode }) {
  const { came } = useFrame()
  return <MktFormer title={came.label} back={came} tools={tools}>{children}</MktFormer>
}
