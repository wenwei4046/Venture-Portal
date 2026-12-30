'use client'

import { createContext, useContext } from 'react'
import Link from 'next/link'
import { markBits, type WorkMark } from '@/lib/marketing/marks'
import t from './page.module.css'

// What the words of a task name with an @ (lib/marketing/marks.ts), for whatever draws them on its page. Nothing here sends anything: the Builder draws the same fields,
// where nobody is told and nothing is kept.

export interface Marking {
  marks: readonly WorkMark[]
  /** Kept, and whoever is named is told: once the words are saved. `field`: '' for the note. None where nothing is. */
  tell?: (field: string, marks: WorkMark[]) => void
}
const MarkingContext = createContext<Marking>({ marks: [] })
export const MarkingHost = MarkingContext.Provider
export const useMarking = () => useContext(MarkingContext)

export const fileHref = (m: WorkMark) => `/marketing/library?file=${encodeURIComponent(m.id)}`

/** Words that are read: a person stands out, a file of the Library leads to it. */
export function MarkedWords({ words }: { words: string }) {
  const { marks } = useMarking()
  return markBits(words, marks).map((b, i) => (!b.mark ? <span key={i}>{b.v}</span>
    : b.mark.k === 'file' ? <Link key={i} href={fileHref(b.mark)} prefetch={false}>{b.v}</Link> : <b key={i} className={t.named}>{b.v}</b>))
}
