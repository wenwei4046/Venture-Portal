'use client'

import { createContext, useContext } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import { MARKS, wordOf, WORDS, type Mark } from './marks'
import s from './frame.module.css'

// Whose it is (note 01): a company's mark — the logo it was given on its page in the Library (note 14), else the one it
// came with (five have one, public/mkt/co), else its name, short. Marketing's own for what belongs to no company.

export interface MarkedCo {
  code: string
  name: string
  /** Its logo in the bucket, and that picture's width by its height. */
  logo?: string | null
  wide?: number | null
}
export { wordOf, type Mark }

/** The logos given in the Library, by company: the view's shell reads them once for every page (mkt_shell). */
const Logos = createContext<readonly MarkedCo[]>([])
export const LogosProvider = Logos.Provider

export const markOf = (co: MarkedCo): Mark | null => (co.logo ? { src: fileRoute('marketing', co.logo), wide: co.wide ?? 1 } : MARKS[co.code] ?? null)
/** Whether its mark says its name already: nothing stands beside it. */
export const saysName = (co: MarkedCo) => (markOf(co)?.wide ?? 0) >= 2 || (!co.logo && !!WORDS[co.code])

export default function CoMark({ co, className = '' }: { co: MarkedCo; className?: string }) {
  const given = useContext(Logos)
  const mark = markOf(co.logo ? co : given.find(x => x.code === co.code) ?? co)
  if (!mark) return <b className={`${s.co} ${s.coName} ${className}`} title={co.name}>{wordOf(co)}</b>
  return (
    <span
      className={`${s.co} ${className}`}
      data-co={co.code}
      style={{ backgroundImage: `url("${mark.src}")`, backgroundSize: mark.size }}
      role="img"
      aria-label={co.name}
      title={co.name}
    />
  )
}
