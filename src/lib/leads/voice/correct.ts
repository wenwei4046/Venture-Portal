// Lead View › a voice note's words, put right by somebody who can hear it (2027-01-02, mig 20270110110000; the user: "for the 虚线, i want can right click
// then put correction"). Pure.
//
// A place is a place in the stored text, whose doubtful words stand between ⟦ and ⟧ (words.ts). ElevenLabs learns nothing from a correction: a word it
// should listen for from now on goes onto our own words, when whoever corrects it says so.

import { bare, may, piecesOf } from './words'

/** What is to be put right: from a place, up to and without another. */
export interface Span { from: number; to: number }

/** A word in Latin letters, or a figure, with what holds it together: 2A+L, half-leather, 2,990. */
const LATIN = /[\p{Script=Latin}\d]+(?:[+'’\-./,][\p{Script=Latin}\d]+)*/gu
const CHINESE = /\p{Script=Han}+/gu
/** Chinese has no spaces: which letters make a word is the browser's own list. */
const chinese = (run: string): Array<[number, number]> => {
  if (typeof Intl.Segmenter !== 'function') return [...run].map((_, i) => [i, i + 1])
  return [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(run)].map(w => [w.index, w.index + w.segment.length])
}
const doubtful = (words: string, at: number) => piecesOf(words).find(p => p.unsure && at >= p.at - 1 && at <= p.at + p.text.length)

/** The word a letter belongs to; of doubtful ones, all that stand together. Null: a space or a comma. */
export function wordAt(words: string, at: number): Span | null {
  const run = doubtful(words, at)
  if (run) return { from: run.at - 1, to: run.at + run.text.length + 1 }
  const piece = piecesOf(words).find(p => at >= p.at && at < p.at + p.text.length)
  if (!piece) return null
  const all = [...piece.text.matchAll(LATIN)].map(m => [m.index, m.index + m[0].length])
  for (const m of piece.text.matchAll(CHINESE)) all.push(...chinese(m[0]).map(([a, b]) => [m.index + a, m.index + b]))
  const here = all.find(([a, b]) => at - piece.at >= a && at - piece.at < b)
  return here ? { from: piece.at + here[0], to: piece.at + here[1] } : null
}
/** What was marked with the mouse, from its first letter to its last: a doubtful word whole, no space at either end. */
export function between(words: string, first: number, last: number): Span | null {
  const a = doubtful(words, first), b = doubtful(words, last)
  let from = a ? a.at - 1 : first, to = b ? b.at + b.text.length + 1 : last + 1
  while (from < to && /\s/.test(words[from])) from++
  while (to > from && /\s/.test(words[to - 1])) to--
  return from < to ? { from, to } : null
}

/** What was heard there. */
export const heardAt = (words: string, { from, to }: Span) => bare(words.slice(from, to))
/** As it is kept: one line, none of our own marks. */
export const tidy = (typed: string) => bare(typed).replace(/\s+/g, ' ').trim()
/** The whole text with that put right. A person has heard it: it is not doubtful any more, also where it stays as it was. */
export const corrected = (words: string, { from, to }: Span, typed: string) => words.slice(0, from) + tidy(typed) + words.slice(to)

/** Worth listening for: a word ElevenLabs takes, and neither a figure nor a price. */
export const listenable = (typed: string) => may(tidy(typed)) && /\p{L}/u.test(typed) && !/^\s*(?:rm)?[\s\d.,]+k?\s*$/i.test(typed)
