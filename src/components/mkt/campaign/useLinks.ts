'use client'

import { useMemo, useRef, useState } from 'react'
import { linkMktCampaign } from '@/lib/marketing/campaign-actions'
import type { CampRow } from '@/lib/marketing/campaigns'
import { UNSAVED } from './useCampaign'

// What a campaign is linked to, as a press leaves it (note 10): drawn at once and kept behind it — the page drawn again says the
// same —, taken back where it is refused, and Undo stands with what was done.

type Kind = 'task' | 'minutes'
export interface Links {
  /** The campaigns with the links made here. */
  camps: CampRow[]
  link: (c: Pick<CampRow, 'id' | 'name'>, kind: Kind, id: string, on: boolean) => void
}

/** None: one and the same each time a page is drawn. */
export const NO_CAMPS: readonly CampRow[] = []
const keyOf = (campaign: string, kind: Kind, id: string) => `${campaign}|${kind}|${id}`

export function useLinks(sent: readonly CampRow[], say: (words: string, undo?: () => void) => void): Links {
  const [made, setMade] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [seen, setSeen] = useState(sent)
  const going = useRef(new Set<string>())
  // Read again since: what it brings stands, but for what is on its way yet.
  if (seen !== sent) {
    setSeen(sent)
    if (made.size) setMade(new Map([...made].filter(([key]) => going.current.has(key))))
  }
  const camps = useMemo(() => {
    if (!made.size) return [...sent]
    const has = (c: CampRow, kind: Kind, was: readonly string[]) => {
      const mine = [...made].flatMap(([key, on]) => { const [campaign, k, id] = key.split('|'); return campaign === c.id && k === kind ? [{ id, on }] : [] })
      return mine.reduce<string[]>((l, x) => (x.on === l.includes(x.id) ? l : x.on ? [...l, x.id] : l.filter(y => y !== x.id)), [...was])
    }
    return sent.map(c => ({ ...c, tasks: has(c, 'task', c.tasks), minutes: has(c, 'minutes', c.minutes) }))
  }, [sent, made])

  const link: Links['link'] = (c, kind, id, on) => {
    const key = keyOf(c.id, kind, id)
    going.current.add(key)
    setMade(m => new Map(m).set(key, on))
    void linkMktCampaign(c.id, kind, id, on).catch(() => ({ ok: false as const, reason: UNSAVED })).then(r => {
      going.current.delete(key)
      if (r.ok) return say(on ? `Linked to ${c.name}` : `Taken off ${c.name}`, () => link(c, kind, id, !on))
      // As it was before this press: the page may not have been drawn again since the last one.
      setMade(m => new Map(m).set(key, !on))
      say(r.reason)
    })
  }
  return { camps, link }
}
