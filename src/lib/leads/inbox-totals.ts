import type { ChannelKey } from './channel'
import type { Replier } from './inbox-filters'
import type { LeadStage } from './stage'
import type { LeadContact } from './types'

/**
 * The Inbox past its newest 500 (2026-12-29, mig 20261229170000 — the user: "拿掉500 的限制"). The list read every 15
 * seconds stays the newest 500; the rest comes as it is scrolled (use-older-chats.ts), and the numbers come from here:
 * every chat, counted by what the screens filter on.
 */
export interface InboxGroup {
  brandId: string
  outletId: string | null
  adId: string | null
  sourceAd: string
  adName: string
  adCampaign: string
  replier: Replier
  blocked: boolean
  handed: boolean
  stage: LeadStage
  /** None before mig 20261230020000. */
  channel?: ChannelKey
  /** How many chats. */
  n: number
}

export interface InboxTotals {
  groups: InboxGroup[]
  /** Every chat that waits (unread), whatever its age. */
  waiting: LeadContact[]
}

/** What older chats are asked for by, the screen's own filters. 'none' = no outlet, no ad. */
export interface OlderFilter {
  brand?: string
  outlet?: string
  handed?: boolean
  blocked?: boolean
  ad?: string
  replier?: Replier
  stage?: LeadStage
  label?: string
  channel?: ChannelKey
}

type Tab = 'waiting' | 'answered' | 'handed' | 'all'

/**
 * A tab's chats as rows to count, each with how many it stands for: the waiting ones are the screen's own (it knows what
 * was just opened or marked), Answered is whatever is neither handed over nor waiting.
 */
export function rowsToCount<W extends object>(groups: InboxGroup[], waiting: W[], tab: Tab): Array<InboxGroup | (W & { n: number })> {
  if (tab === 'all') return groups
  if (tab === 'handed') return groups.filter(g => g.handed)
  if (tab === 'waiting') return waiting.map(w => ({ ...w, n: 1 }))
  return [...groups.filter(g => !g.handed), ...waiting.map(w => ({ ...w, n: -1 }))]
}

export function countOf(rows: Array<{ n: number }>): number {
  return Math.max(0, rows.reduce((sum, r) => sum + r.n, 0))
}
