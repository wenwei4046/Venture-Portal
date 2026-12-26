'use client'

import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { LOOK_SIZES, LOOK_ZOOM, type Look } from '@/lib/marketing/look'
import { mktFramedPage } from '@/lib/marketing/nav'
import { BuddiesHere } from '../buddy/here'
import NewCampaign from '../campaign/NewCampaign'
import { dmSerif, grotesk, lookFamily, nunito, playfair, plex } from '../fonts'
import Bar, { useFrame, type BarProps } from '../frame/Bar'
import { DropHost } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { GroundProvider } from '../frame/Layer'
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

/** Where a page of the new look stands: the whole place, its words grown with the size chosen. */
export function MktBare({ look, children }: { look: Look; children: ReactNode }) {
  return <main className={`${s.bare} route-surface page-enter`} style={{ '--mv-zoom': LOOK_ZOOM[look.size] } as CSSProperties} data-mkt-own="">{children}</main>
}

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

/**
 * Marketing's page inside another view's frame. The ground takes no box (`contents`): the card is laid out by the frame,
 * and what a page draws outside its card (the Calendar's preview, a card being dragged) finds the tokens on it. The
 * Working Buddies stay in Marketing's own view.
 */
export default function MktPage({ look, who, children }: { look: Look; /** The login. */ who: string; children: ReactNode }) {
  const pathname = usePathname() ?? ''
  const framed = mktFramedPage(pathname)
  const ground = useMemo(() => ({ className: MKT_GROUND, style: groundStyle(look), zoom: LOOK_ZOOM[look.size] }), [look])
  return (
    <div className={`${MKT_GROUND} contents`} style={ground.style} data-mkt-shell="" data-density={look.density}>
      <BuddiesHere.Provider value={false}>
        {framed ? (
          <GroundProvider value={ground}>
            <DropHost at={pathname}>
              <MktBare look={look}>{children}</MktBare>
              <NewCampaign who={who} />
            </DropHost>
          </GroundProvider>
        ) : <MktCard>{children}</MktCard>}
      </BuddiesHere.Provider>
    </div>
  )
}
