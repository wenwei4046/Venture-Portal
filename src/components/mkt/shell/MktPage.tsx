'use client'

import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useOnItsWay } from '@/components/layout/useOnItsWay'
import { LOOK_SIZES, LOOK_ZOOM, type Look } from '@/lib/marketing/look'
import { mktFramedPage, mktOwnPage } from '@/lib/marketing/nav'
import { BuddiesHere } from '../buddy/here'
import NewCampaign from '../campaign/NewCampaign'
import NewMinutes from '../minutes/NewMinutes'
import { lookFamily, nunito, plex } from '../fonts'
import { DropHost } from '../frame/Drop'
import { GroundProvider } from '../frame/Layer'
import { anotherPage, ComingPage } from './Coming'
import s from './shell.module.css'

// What a page of Marketing's own stands on, in whichever view it is opened (2026-12-24 — the user, of Performance in the
// Principal's view: "should not be like this in principal view"). Marketing's shell stands on it whole; any other view's
// shell puts the page on it (`MktPage`, from PortalFrame), so no page carries the tokens by itself. No page imports this file: it
// carries New Campaign, whose writes would be the page's then (MktFormer.tsx is what a page takes).

/** Marketing's tokens (`.mkt-shell`, globals.css), its faces, and its words' size, ink and line. */
export const MKT_GROUND = `mkt-shell ${s.ground} ${nunito.variable} ${plex.variable}`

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

/**
 * Marketing's page inside another view's frame. The ground takes no box (`contents`): the card is laid out by the frame,
 * and what a page draws outside its card (the Calendar's preview, a card being dragged) finds the tokens on it. The
 * Working Buddies stay in Marketing's own view. A page pressed for in it stands at once in its place, as in the shell.
 */
export default function MktPage({ look, who, children }: { look: Look; /** The login. */ who: string; children: ReactNode }) {
  const pathname = usePathname() ?? ''
  const query = useSearchParams()?.toString() ?? ''
  const to = useOnItsWay(`${pathname}${query ? `?${query}` : ''}`, (from, at) => mktOwnPage(at.pathname) && anotherPage(from, at))
  const framed = mktFramedPage(pathname)
  const ground = useMemo(() => ({ className: MKT_GROUND, style: groundStyle(look), zoom: LOOK_ZOOM[look.size] }), [look])
  return (
    <div className={`${MKT_GROUND} contents`} style={ground.style} data-mkt-shell="" data-density={look.density}>
      <BuddiesHere.Provider value={false}>
        <div className={to ? s.left : 'contents'} inert={!!to}>{framed ? (
          <GroundProvider value={ground}>
            <DropHost at={pathname}>
              <MktBare look={look}>{children}</MktBare>
              <NewCampaign who={who} />
              <NewMinutes />
            </DropHost>
          </GroundProvider>
        ) : <MktCard>{children}</MktCard>}</div>
        {to ? <div className={`${s.stand} ${s.coming}`} data-mv-coming=""><ComingPage path={to.split('?')[0]} look={look} /></div> : null}
      </BuddiesHere.Provider>
    </div>
  )
}
