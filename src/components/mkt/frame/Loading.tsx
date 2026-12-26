'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { mktFramedPage, mktTaskPage, mktTitle } from '@/lib/marketing/nav'
import { useFrame } from './Bar'
import MvPage from './Page'
import s from './frame.module.css'

/** A page of the new look on its way: its bar stands already, the skeleton — or what went wrong — on its sheet. A page still
 * in its former dress has its bar and its card from the shell: there, what is handed in alone. */
export default function MvLoading({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? ''
  const { came } = useFrame()
  if (!mktFramedPage(pathname)) return <>{children}</>
  const bar = mktTaskPage(pathname) ? { title: came.label, back: came } : { title: mktTitle(pathname, null).title }
  return (
    <MvPage {...bar}>
      <div className={`${s.sheet} ${s.waiting}`}>{children}</div>
    </MvPage>
  )
}
