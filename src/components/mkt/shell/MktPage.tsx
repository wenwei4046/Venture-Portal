'use client'

import type { CSSProperties, ReactNode } from 'react'
import { LOOK_SIZES, type Look } from '@/lib/marketing/look'
import { BuddiesHere } from '../buddy/here'
import { dmSerif, grotesk, lookFamily, nunito, playfair, plex } from '../fonts'
import s from './shell.module.css'

// What a page of Marketing's own stands on, in whichever view it is opened (2026-12-24 — the user, of Performance in the
// Principal's view: "should not be like this in principal view"). Marketing's shell stands on it whole; any other view's
// shell puts the page on it (`MktPage`, from PortalFrame), so no page carries the tokens by itself.

/** Marketing's tokens (`.mkt-shell`, globals.css), its faces, and its words' size, ink and line. */
export const MKT_GROUND = `mkt-shell ${s.ground} ${nunito.variable} ${plex.variable} ${playfair.variable} ${dmSerif.variable} ${grotesk.variable}`

/** The Appearance chosen in Marketing's Settings, as its pages read it. */
export const groundStyle = (look: Look) =>
  ({ '--mk-base': `${LOOK_SIZES[look.size]}px`, fontFamily: lookFamily(look.font) }) as CSSProperties

/** The white card a page is drawn on, and its scroller. */
export function MktCard({ children }: { children: ReactNode }) {
  return <main className={`${s.content} route-surface page-enter print:p-0`} data-mkt-own="">{children}</main>
}

/**
 * Marketing's page inside another view's frame. The ground takes no box (`contents`): the card is laid out by the frame,
 * and what a page draws outside its card (the Calendar's preview, a card being dragged) finds the tokens on it. The
 * Working Buddies stay in Marketing's own view.
 */
export default function MktPage({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <div className={`${MKT_GROUND} contents`} style={groundStyle(look)} data-mkt-shell="">
      <BuddiesHere.Provider value={false}>
        <MktCard>{children}</MktCard>
      </BuddiesHere.Provider>
    </div>
  )
}
