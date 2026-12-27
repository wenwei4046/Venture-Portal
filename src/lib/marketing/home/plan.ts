import type { BuddyKind, BuddySet } from '../buddy/rules'
import type { Guest } from './life'
import { ME, PARK, type HomeOf, type Homes } from './room'

// Whose home is open and who is in it (Marketing View v2, note 03): one's own, the park with everybody, or a colleague's — one's
// own buddies come along. Whoever switched their buddies off keeps them at home: seen there, never in the park nor on a
// visit. Pure.

interface Params { get(k: string): string | null }
/** Where Home opens: one's own; for somebody who is not on Marketing's roster (the shared login, a director) the park, where
 * everybody is — theirs stands beside it. */
export const startOf = (me: Pick<Homes['me'], 'staff'>) => (me.staff ? ME : PARK)
/** From the address: `?visit=<staff>`, `?home=park`, `?home=mine`, else where it opens (`?home=1`, `?chat=`). */
export function homeAt(q: Params | null, people: readonly Pick<HomeOf, 'id'>[], start: string = ME): string {
  const home = q?.get('home')
  if (home === PARK) return PARK
  if (home === MINE) return ME
  const visit = q?.get('visit')?.toLowerCase()
  return visit && people.some(p => p.id === visit) ? visit : start
}
const MINE = 'mine'
export const addressOf = (at: string, start: string = ME) => `/marketing?${at === start ? 'home=1' : at === ME ? `home=${MINE}` : at === PARK ? 'home=park' : `visit=${at}`}`

export interface Plan {
  /** There as one comes in, and coming in by the door after. */
  live: Guest[]
  come: Guest[]
  /** Says hello. */
  host: string
  /** Who may drop by one's own home, and how many at once. */
  callers: Guest[]
  most: number
}
const own = (set: Pick<BuddySet, 'who'>): Guest[] => set.who.map(kind => ({ id: `${ME}/${kind}`, who: ME, kind }))
const face = (p: HomeOf): Guest[] => (p.out && p.who[0] ? [{ id: p.id, who: p.id, kind: p.who[0] }] : [])

export function whoIsIn(at: string, set: Pick<BuddySet, 'who' | 'on'>, people: readonly HomeOf[], phone: boolean, rand: () => number = Math.random): Plan {
  const mine = own(set)
  const out = set.on ? mine : []
  if (at === ME) {
    const callers = people.flatMap(face)
    const first = callers.length ? [callers[Math.floor(rand() * callers.length)]] : []
    return { live: [...mine, ...first], come: [], host: mine[0]?.id ?? first[0]?.id ?? '', callers, most: phone ? 1 : 2 }
  }
  if (at === PARK) {
    const come = out.slice(0, 2)
    const live = people.flatMap(face).slice(0, (phone ? 4 : 9) - come.length)
    return { live, come, host: live[0]?.id ?? come[0]?.id ?? '', callers: [], most: 0 }
  }
  const p = people.find(x => x.id === at)
  const theirs = (p?.who ?? []).map((kind, i): Guest => ({ id: i ? `${at}/${kind}` : at, who: at, kind }))
  const others = people.filter(x => x.id !== at).flatMap(face)
  const friend = others.length ? [others[(people.findIndex(x => x.id === at) + 2) % others.length]] : []
  return { live: [...theirs, ...friend], come: out, host: theirs[0]?.id ?? out[0]?.id ?? '', callers: [], most: 0 }
}

/** The homes as one of the people sees them (View as a person): theirs is *mine*, without the files that are theirs alone. */
export function seenAs(h: Homes, staff: string): { homes: Homes; who: BuddyKind[]; names: HomeOf['names']; on: boolean } | null {
  const p = h.people.find(x => x.id === staff)
  if (!p) return null
  return {
    homes: { me: { staff, first: p.first, room: p.room, cups: p.cups, likes: p.likes }, models: p.models, people: h.people.filter(x => x.id !== staff) },
    who: p.who, names: p.names, on: p.out,
  }
}
