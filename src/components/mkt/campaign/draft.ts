import { offersKept, tidy, type CampFields } from '@/lib/marketing/campaign-edit'
import type { Fresh, Kept } from './photo'

// What is typed in New Campaign before it is made (note 10): it stays while the view is open, also when the window is closed in
// between, and its words are copied into this tab's storage, so that the page loaded again — F5, a new release — has them still.
// Photos cannot be. Each login's own: whoever signs in next on the same computer finds nothing of it.

export interface Draft {
  /** The id it will have, given before it is made: Create pressed again after its answer was lost finds the campaign it made. */
  id: string
  sub: string | null
  fields: CampFields
  files: (Fresh | Kept)[]
}
const FIELDS: CampFields = { name: '', theme: '', kind: 'promotion', products: [], offers: [], from: '', until: '', told: false }
export const blank = (): Draft => ({ id: crypto.randomUUID(), sub: null, fields: FIELDS, files: [] })

const place = (who: string) => `mkt-new-campaign:${who}`
let now: { who: string; draft: Draft } | null = null

function copied(who: string): Draft | null {
  try {
    const was = JSON.parse(sessionStorage.getItem(place(who)) ?? 'null') as Partial<Draft> | null
    if (!was || typeof was.id !== 'string' || !was.fields) return null
    return { id: was.id, sub: was.sub ?? null, fields: { ...FIELDS, ...was.fields }, files: [] }
  } catch {
    return null
  }
}
/** What this login typed and has not made; null for nothing. */
export function keptDraft(who: string): Draft | null {
  if (now?.who !== who) {
    const draft = copied(who)
    now = draft && { who, draft }
  }
  return now?.draft ?? null
}
/** As it stands now; null once it is made. */
export function keepDraft(who: string, draft: Draft | null) {
  now = draft && { who, draft }
  try {
    if (draft) sessionStorage.setItem(place(who), JSON.stringify({ id: draft.id, sub: draft.sub, fields: draft.fields }))
    else sessionStorage.removeItem(place(who))
  } catch { /* a private window, a full one: it stays while the page does */ }
}

/** Something was written in it, or put on it — its days and whose it is alone are picked again in a moment. */
const written = ({ fields: f, files }: Draft) => !!(tidy(f.name) || tidy(f.theme) || f.products.length || offersKept(f.offers).length || files.length)

const PASS = 2000
let passes = 0
/**
 * Asked before the page goes: true, and the browser asks the person first. A new release puts the same question without leaving
 * (`guardHolds`, lib/app-update.ts) and then loads the page again: with the window closed and nothing but words in it, it may —
 * they are there again after.
 */
export function holdsDraft(who: string, e: Event, open: boolean): boolean {
  const draft = keptDraft(who)
  if (!draft || !written(draft)) return false
  if (open || draft.files.length) return true
  if (!e.isTrusted) {
    passes = Date.now() + PASS
    return false
  }
  return Date.now() > passes
}
