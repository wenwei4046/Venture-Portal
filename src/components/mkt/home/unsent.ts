import { useSyncExternalStore } from 'react'

// What one sent in the chat and is not known to have arrived (27 Dec 2026): it outlives the Home — another page, a refusal that comes
// once one is there, F5, a new release — each with the id it went under, so that sent again it is the one that is there. This tab's own,
// each person's by itself, as what is typed in a comment (talk/drafts.ts).

export interface Sending {
  /** Its own id. */
  key: string
  to: string
  body: string
  /** …as it was typed: what stands there until it is read again. */
  typed?: string
  names: readonly string[]
  /** It did not go through, as far as anybody knows. */
  held: boolean
}

const NONE: readonly Sending[] = []
const MOST = 30
const place = (who: string) => `mkt-chat:${who}`
const isSending = (v: unknown): v is Sending => {
  if (!v || typeof v !== 'object') return false
  const { key, to, body, names } = v as Partial<Record<keyof Sending, unknown>>
  return [key, to, body].every(x => typeof x === 'string') && Array.isArray(names) && names.every(x => typeof x === 'string')
}
let all: Record<string, readonly Sending[]> = {}
const listeners = new Set<() => void>()

function of(who: string): readonly Sending[] {
  if (!who) return NONE
  if (all[who]) return all[who]
  let kept = NONE
  try {
    const was: unknown = JSON.parse(sessionStorage.getItem(place(who)) ?? 'null')
    // Loaded again, nobody knows what became of any of them.
    if (Array.isArray(was)) kept = was.filter(isSending).map(x => ({ ...x, held: true }))
  } catch { /* a private window: they stay while the page does */ }
  return (all[who] = kept)
}
export function setUnsent(who: string, change: (l: readonly Sending[]) => readonly Sending[]) {
  const was = of(who)
  const next = change(was)
  if (!who || next === was) return
  all[who] = next
  for (const l of listeners) l()
  try {
    if (next.length) sessionStorage.setItem(place(who), JSON.stringify(next.slice(-MOST)))
    else sessionStorage.removeItem(place(who))
  } catch { /* a full one: they stay while the page does */ }
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
export const useUnsent = (who: string) => useSyncExternalStore(subscribe, () => of(who), () => NONE)
/** For tests: as the page loaded again has it. */
export const forgetUnsent = () => { all = {} }
