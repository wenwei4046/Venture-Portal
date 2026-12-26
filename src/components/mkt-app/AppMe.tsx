'use client'

import { useCallback, useEffect } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { MeOverlay } from '@/components/me/MeOverlay'
import { useClock, useMe, useOpenedRequest } from '@/components/me/useMe'
import { todayCard } from '@/lib/me/today'
import { punchWord } from '@/lib/mkt-app/tabs'
import { officeToday } from '@/lib/office-time'
import type { AppToday } from './app'

/**
 * Me in the Marketing app — the punch, one's profile (components/me, as in the HR app and the Finance app), over the whole
 * screen. It tells the frame what today says, only when the words change: its clock ticks in here alone.
 */
export default function AppMe({ open, punch, backLabel, onOpen, onToday }: {
  open: boolean
  /** Straight on its camera. */
  punch: 'in' | 'out' | null
  backLabel: string
  onOpen: (open: boolean) => void
  onToday: (now: AppToday | null) => void
}) {
  const me = useMe(true)
  const sec = useClock(me.s.today?.now, me.s.todayAt)
  const card = todayCard(me.s.today, sec, officeToday())
  // A tapped notice about one's own request (`?open=me:<id>`): Me opens on it, once.
  const [asked, askedDone] = useOpenedRequest()
  useEffect(() => { if (asked) onOpen(true) }, [asked, onOpen])
  const close = useCallback(() => { onOpen(false); askedDone() }, [onOpen, askedDone])
  useEscape(open, close)

  const word = punchWord(card)
  const line = card?.line ?? null
  const does = card?.punch ?? null
  const late = card?.punch === 'in' && card.chip === 'Late'
  const { photo } = me.s
  useEffect(() => onToday(line === null ? null : { word, line, punch: does, late, photo }), [onToday, word, line, does, late, photo])
  return <MeOverlay me={me} open={open} onClose={close} backLabel={backLabel} startPunch={open ? punch : null} startRequest={open ? asked : null} />
}
