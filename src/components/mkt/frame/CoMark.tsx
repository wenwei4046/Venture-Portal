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

/** So many times wider than high, a logo is a word: a hair's line where there is room for a letter. */
const LONG = 3

export default function CoMark({ co, className = '', small, silent }: {
  co: MarkedCo
  className?: string
  /** Its box has room for a letter: a logo that is a word gives way to the company's own. */
  small?: boolean
  /** Its name stands beside it. */
  silent?: boolean
}) {
  const given = useContext(Logos)
  const own = co.logo ? co : given.find(x => x.code === co.code) ?? co
  const mark = small && own.logo && (own.wide ?? 1) >= LONG ? null : markOf(own)
  if (!mark) return <b className={`${s.co} ${s.coName} ${className}`} title={co.name}>{wordOf(co)}</b>
  return (
    <span
      className={`${s.co} ${className}`}
      data-co={co.code}
      style={{ backgroundImage: `url("${mark.src}")`, backgroundSize: mark.size }}
      {...(silent ? { 'aria-hidden': true } : { role: 'img', 'aria-label': co.name, title: co.name })}
    />
  )
}

/** Whose it is, where one has to know it by sight: its mark, and its name with one that is only a drawing — three of the group's have no letters
 * (Loo, 28 Dec 2026: "公司 logo 没有字") —, as the Library writes it; without a mark, its name whole. */
export function CoNamed({ co, look = '', under = false }: {
  co: MarkedCo
  /** The mark's own, where it stands alone. */
  look?: string
  /** The name under the mark, where there is no room beside it. */
  under?: boolean
}) {
  const given = useContext(Logos)
  const own = co.logo ? co : given.find(x => x.code === co.code) ?? co
  if (saysName(own)) return <CoMark co={co} className={look} />
  return (
    <span className={`${s.coNamed}${under ? ` ${s.coUnder}` : ''}`} data-named="" title={co.name}>
      {markOf(own) ? <CoMark co={co} silent /> : null}
      <span>{co.name}</span>
    </span>
  )
}
