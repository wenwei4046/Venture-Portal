import type { Load, Said, Strain } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of how hard the database works. What is too much, and for how long, is the watch's to say (watch/src/load.ts).

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`
const taken = ({ used, most }: Load) => `${used} of ${most} connections`
const working = ({ busy, pool }: Load) => `${busy} of the ${pool} questions the portal can ask at once`
/** Of its two limits the one that was nearer: they are not the same connections. */
const fuller = (l: Load) => (l.busy / l.pool > l.used / l.most ? `It was answering ${working(l)}.` : `${taken(l)} were taken.`)
const whyOf = ({ why, worst }: Strain): string[] => why.map(w => (w === 'full' ? fuller(worst) : `Its longest read took ${seconds(worst.slowMs)}.`))

/** It is a warning: it has not stopped yet. A watch that has stopped looking does not know whether it goes on. */
export const loadFixes = ({ watch, load }: Said, today: number): Fix[] => (watch.quiet ? [] : load?.strains ?? []).filter(s => s.to === null).map(s => ({
  key: `load-${s.id}`, title: 'Database is too busy', chip: `Since ${stamp(s.from, today)}`, tone: 'alert', since: s.from,
  why: whyOf(s),
  affects: 'Everybody. Pages open slowly, and may soon not open at all.',
  press: [{ words: 'Copy the prompt and paste it into the terminal', href: null }],
  evidence: [{ what: 'At its worst', words: `${taken(s.worst)} · ${s.worst.busy} of ${s.worst.pool} questions at once · longest read ${seconds(s.worst.slowMs)}` }],
  prompt: s.prompt,
}))

export const loadHistory = ({ load }: Said): { id: number; from: number; to: number; what: string; why: string }[] =>
  (load?.strains ?? []).flatMap(s => (s.to === null ? [] : [{ id: s.id, from: s.from, to: s.to, what: 'Database', why: whyOf(s).join(' ') }]))

/** `high`: too much at the last look, and not for long enough to be a problem. */
export type LoadState = 'easy' | 'high' | 'busy' | 'unknown'
/** Its row: how it is, how many of its connections are taken, and when that was. Nothing is known by an old reading, or with no look of the last minutes. */
export function loadRow(said: Said | null, known: boolean): { state: LoadState; words: string | null; at: number | null } {
  const now = said?.load?.now ?? null
  if (!now || !known) return { state: 'unknown', words: null, at: now?.at ?? null }
  return { state: said!.load!.strains.some(s => s.to === null) ? 'busy' : now.high ? 'high' : 'easy', words: `${now.used} of ${now.most} in use`, at: now.at }
}
