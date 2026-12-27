'use client'

import type { CSSProperties } from 'react'
import RouteSkeleton from '@/components/layout/RouteSkeleton'
import { LOOK_ZOOM, type Look } from '@/lib/marketing/look'
import { mktFinancePage, mktFramedPage, mktOwnPage, mktTitle } from '@/lib/marketing/nav'
import { appTabOf, MKT_MORE } from '@/lib/mkt-app/tabs'
import More from '../../mkt-app/More'
import Bar from '../frame/Bar'
import f from '../frame/frame.module.css'
import MvLoading from '../frame/Loading'
import { MktBare, MktCard } from './MktPage'
import s from './shell.module.css'

// The page that was pressed for, over the one that is left (2026-12-27): what its own loading.tsx draws, there with the press — no
// link of Marketing's is fetched ahead for it any more. The page that is left stays under it as it is, out of reach, until the router
// has the new one: should that never come, it is there again with what was typed in it.

/** Another page than the one on the screen: another address, or My Space's work and its Home, which share one. */
export const anotherPage = (from: URL, to: URL) => from.pathname !== to.pathname || appTabOf(from.pathname, from.searchParams) !== appTabOf(to.pathname, to.searchParams)

/** What stands in the page's place. */
export function ComingPage({ path, look }: { path: string; look: Look }) {
  if (path === MKT_MORE) return <MktBare look={look}><More /></MktBare>
  const drawn = <RouteSkeleton at={path} />
  if (mktFramedPage(path)) return <MktBare look={look}><MvLoading at={path}>{drawn}</MvLoading></MktBare>
  if (mktOwnPage(path)) return <MktCard>{drawn}</MktCard>
  return <main className={`sheet-theme sheet hrv-sheet${mktFinancePage(path) ? ' fin-sheet' : ''} route-surface page-enter`}>{drawn}</main>
}

/** …in Marketing's shell: its bar with it, where a page has none of its own. */
export default function Coming({ to, look }: { to: string; look: Look }) {
  const [path, q = ''] = to.split('?')
  const framed = mktFramedPage(path)
  const { tabs, ...title } = mktTitle(path, new URLSearchParams(q))
  return (
    <div className={`${s.stage} ${s.coming} print:hidden`} data-mv-coming="">
      {framed ? null : (
        <div className={`${f.mv} ${s.bar}`} style={{ '--mv-zoom': LOOK_ZOOM[look.size] } as CSSProperties} data-mv="">
          <Bar {...title} tabs={tabs?.map(t => ({ ...t, on: t.href === path }))} />
        </div>
      )}
      <div className={`${s.frame}${mktFinancePage(path) ? ' fin-view' : ''}${framed ? ` ${s.whole}` : ''}`}><ComingPage path={path} look={look} /></div>
    </div>
  )
}
