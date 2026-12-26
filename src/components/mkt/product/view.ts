import type { Lay, StoryItem } from '@/lib/marketing/stories'

// Where one is on a product's page (note 15): what is filled in at the left, what customers see at the right. The right side
// follows the left: the item opened there is the one shown here, and the other way round.

export type Tab = 'story' | 'spec' | 'photos' | 'homes'
export type Look = 'sales' | 'page' | 'phone' | 'ai'
export interface ViewAt {
  tab: Tab
  /** The item that is open, by its id; 'spec' and 'homes' while those stand in the sales view; '' for none. */
  at: string
  /** Which of an item's two positions is on: the second is its first picture. */
  side: 1 | 2
  see: Look
  /** The section of the long page whose tools are out. */
  sec: string
  /** *Read more* is open. */
  reading: boolean
  /** The sales view: its details, else the photo view. */
  details: boolean
  /** A photo of its own turned to in the photo view, by its id. */
  pic: string
  /** The names an item is offered are out; and that list itself is being changed. */
  adding: boolean
  listing: boolean
  /** A narrow window has room for one side: what customers see has it. */
  look: boolean
}
export const START: ViewAt = { tab: 'story', at: '', side: 2, see: 'sales', sec: '', reading: false, details: false, pic: '', adding: false, listing: false, look: false }
/** Opened: its first item is open; a product without a story begins with the names of its items. */
export const opened = (items: readonly StoryItem[]): ViewAt => ({ ...START, at: items[0]?.id ?? '', adding: !items.length })
export type Go = (change: Partial<ViewAt>) => void

export const LAYS: readonly { v: Lay; name: string; icon: 'layText' | 'layWide' | 'layLeft' | 'layRight' }[] = [
  { v: 'text', name: 'Text only', icon: 'layText' }, { v: 'wide', name: 'Wide picture', icon: 'layWide' }, { v: 'left', name: 'Picture left', icon: 'layLeft' }, { v: 'right', name: 'Picture right', icon: 'layRight' },
]
/** An id of its own for something begun here. */
export const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
