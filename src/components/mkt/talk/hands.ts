'use client'

import { createContext, useContext } from 'react'
import { PART_TOP, type TalkDoc, type TalkSpot, type TalkThread } from '@/lib/marketing/talk'
import type { DropItem, DropList, Pressed } from '../frame/Drop'

// What the parts of a page with comments ask it for (note 07). Nothing here sends anything: a stage or an offer that is drawn
// elsewhere too — in the preview of a workflow, in New Campaign — carries no write there, and no mark (`Talk.tsx` has both).

/** Where a new one was asked for: a point of a part, which may scroll. */
export interface Anchor { el: HTMLElement; dx: number; dy: number }
export interface Fresh extends TalkSpot {
  page: string
  /** What it is called while its part has no name: the row it is about. */
  title: string
  /** Whose the part is. */
  to: string
  anchor: Anchor
  /** Asked for on the photo opened large. */
  large: boolean
}
/** What stands open: a conversation, one about to begin, or all of the page's. `came`: an address asked for it, nobody pressed it yet. */
export type TalkOpen = { id: string; from?: Anchor; came?: boolean } | { fresh: Fresh } | { list: true }

export type Found = { el: HTMLElement; list: DropList } | null
export interface TalkHands {
  /** What a right click opens: *Comment* first, then the page's own lines — words that were selected are kept, or copied. */
  menu: (el: HTMLElement, at: Pressed, own: Found) => Found
  /** *Comment* on what a row of a list is, to go before the row's own lines; none while viewing as somebody. */
  row: (el: HTMLElement, at: Pressed, of: { code: string; name: string }) => DropItem[]
  show: (open: TalkOpen | null) => void
  /** Says that a part is on the page: its marks stand there. */
  stands: (part: string) => () => void
  uid: string
}
export interface TalkState { doc: TalkDoc | null; by: ReadonlyMap<string, readonly TalkThread[]>; open: TalkOpen | null }

export const HandsContext = createContext<TalkHands>({ menu: (_el, _at, own) => own, row: () => [], show: () => undefined, stands: () => () => undefined, uid: '' })
export const StateContext = createContext<TalkState>({ doc: null, by: new Map(), open: null })
export const useTalk = () => useContext(HandsContext)
export const useTalkState = () => useContext(StateContext)
/** In a list: the page a comment stands open on, by its ID — its row is marked meanwhile. */
export function useTalkOn(): string | null {
  const { doc, open } = useContext(StateContext)
  return open ? ('fresh' in open ? open.fresh.page : doc?.code ?? null) : null
}

export const WHOLE: TalkSpot = { part: PART_TOP, name: '', x: null, y: null, quote: null }
