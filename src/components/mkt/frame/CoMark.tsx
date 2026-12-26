'use client'

import { createContext, useContext } from 'react'
import { fileRoute } from '@/lib/storage/browser'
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
/** A mark that is a picture: where it is, how large it lies in its box, how wide it is by its height. */
export interface Mark { src: string; size?: string; wide: number }

const MARKS: Record<string, Mark> = {
  '2990': { src: '/mkt/co/2990.png', wide: 2.2 }, CAR: { src: '/mkt/co/car.png', size: '100% auto', wide: 3.8 },
  HC: { src: '/mkt/co/hc.png', wide: 1 }, DC: { src: '/mkt/co/dc.png', wide: 1 }, CONTS: { src: '/mkt/co/conts.png', wide: 1 },
}
/** The word a company without a mark is known by. */
const WORDS: Record<string, string> = { HK: 'HOOKKA' }

/** The logos given in the Library, by company: the view's shell reads them once for every page (mkt_shell). */
const Logos = createContext<readonly MarkedCo[]>([])
export const LogosProvider = Logos.Provider

export const markOf = (co: MarkedCo): Mark | null => (co.logo ? { src: fileRoute('marketing', co.logo), wide: co.wide ?? 1 } : MARKS[co.code] ?? null)
/** What stands for a company that has no picture. */
export const wordOf = (co: MarkedCo) => WORDS[co.code] ?? co.name.split(/\s+/)[0]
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
