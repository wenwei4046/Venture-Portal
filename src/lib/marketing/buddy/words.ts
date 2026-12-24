// What the settings call things — apart from the engine, which loads only where the buddies stand.
import { LINES } from './lines'
import type { BuddyKind, Care } from './rules'

/** What it reminds of, in the settings' words. */
export const CARE_LABEL: Record<Care, string> = {
  water: 'Drink water',
  walk: 'Walk a bit',
  far: 'Look far away',
  eyes: 'Rest your eyes',
  stretch: 'Stretch',
  wrist: 'Loosen your wrists',
  lunch: 'Lunch',
  breath: 'Breathe',
  home: 'Time to go home',
}
/** Everyone has a name of its own, until somebody gives it another one. */
export const given = (k: BuddyKind) => `${LINES[k].name} ${LINES[k].en}`
