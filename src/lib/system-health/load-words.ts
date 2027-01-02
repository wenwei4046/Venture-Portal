import type { Said, Strain } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of how hard the database works. What is too much, and for how long, is the watch's to say (watch/src/load.ts).

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`
const whyOf = ({ why, worst }: Strain): string[] => why.map(w => (w === 'full' ? `Its connections reached ${worst.share}%.` : `Its longest read took ${seconds(worst.slowMs)}.`))

/** It is a warning: it has not stopped yet. A watch that has stopped looking does not know whether it goes on. */
export const loadFixes = ({ watch, load }: Said, today: number): Fix[] => (watch.quiet ? [] : load?.strains ?? []).filter(s => s.to === null).map(s => ({
  key: `load-${s.id}`, title: 'Database is too busy', chip: `Since ${stamp(s.from, today)}`, tone: 'alert', since: s.from,
  why: whyOf(s),
  affects: 'Everybody. Pages open slowly, and may soon not open at all.',
  press: [{ words: 'Copy the prompt and paste it into the terminal', href: null }],
  evidence: [{ what: 'At its worst', words: `${s.worst.used} of ${s.worst.most} connections · longest read ${seconds(s.worst.slowMs)}` }],
  prompt: s.prompt,
}))

export const loadHistory = ({ load }: Said): { id: number; from: number; to: number; what: string; why: string }[] =>
  (load?.strains ?? []).flatMap(s => (s.to === null ? [] : [{ id: s.id, from: s.from, to: s.to, what: 'Database', why: whyOf(s).join(' ') }]))

/** Its row: how it is, how many of its connections are taken, and when that was. Nothing is known by an old reading, or with no look of the last minutes. */
export function loadRow(said: Said | null, known: boolean): { state: 'easy' | 'busy' | 'unknown'; words: string | null; at: number | null } {
  const now = said?.load?.now ?? null
  if (!now || !known) return { state: 'unknown', words: null, at: now?.at ?? null }
  return { state: said!.load!.strains.some(s => s.to === null) ? 'busy' : 'easy', words: `${now.used} of ${now.most} in use`, at: now.at }
}
