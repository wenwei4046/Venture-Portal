'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { mktTaskPage, mktTitle } from '@/lib/marketing/nav'
import { useFrame } from './Bar'
import MvPage from './Page'
import s from './frame.module.css'

/** A page of the new look on its way: its bar stands already, the skeleton — or what went wrong — on its sheet. */
export default function MvLoading({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? ''
  const { came } = useFrame()
  const bar = mktTaskPage(pathname) ? { title: came.label, back: came } : { title: mktTitle(pathname, null).title }
  return (
    <MvPage {...bar}>
      <div className={`${s.sheet} ${s.waiting}`}>{children}</div>
    </MvPage>
  )
}
