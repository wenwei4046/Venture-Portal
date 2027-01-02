// Lead View › voice notes in words (2027-01-02, mig 20270109100000): what ElevenLabs is told to listen for, and what is made of its answer. Pure.
//
// What a voice says is kept as one text. A word that was not heard for sure stands between ⟦ and ⟧, which nobody says or types: the Inbox draws a
// dotted line under it, the AI reads it with (?).

import type { Product } from '../lookups/catalogue'

// ── What to listen for ───────────────────────────────────────────────────────

/** Past a hundred words ElevenLabs charges every voice as 20 seconds at least. */
export const WORDS_MAX = 100
/** What a word handed to ElevenLabs may be: fifty letters, five words, none of its own marks. */
export const may = (w: string) => w.length > 1 && w.length < 50 && w.split(/\s+/).length <= 5 && !/[<>{}[\]\\]/.test(w)

/** How a furniture showroom here talks, and the towns it is asked about. "几多镭" is how much money; PJ was heard as 皮件. */
const TRADE = [
  'half leather', 'full leather', 'PU', 'Easy Clean', 'L shape', '1A+L', '2A+L', '2+L', '2 seater', '3 seater', 'recliner', 'push back', 'sofa bed', 'electric', 'stool',
  'bed frame', 'mattress', 'topper', 'headboard', 'queen size', 'king size', 'super single', 'pocket spring', 'tilam', 'katil',
  '沙发', '半皮', '全皮', '转角', '贵妃椅', '床垫', '床褥', '床架', '床头', '价钱', '几多镭', '分期付款', '门市', '送货',
  'showroom', 'delivery', 'deposit', 'installment', 'warranty', 'voucher', 'promotion', 'walk in', 'salesperson', 'display set',
  'Taman', 'Jalan', 'PJ', 'KL', 'JB', 'Kelana Jaya', 'Petaling Jaya', 'Puchong', 'Cheras', 'Shah Alam', 'Klang', 'Penang', 'Johor',
]

/**
 * A sofa named after an everyday word with a letter doubled: TAMMAN, PASSIR, TANNAH. Told to listen for it, ElevenLabs writes it into addresses
 * ("PASSIR Gudang"), so it is not told; `named` puts the name right afterwards, and only where furniture is spoken of.
 */
const lookalike = (p: Pick<Product, 'name' | 'kind'>) => p.kind === 'SOFA' && /^[a-z]+$/i.test(p.name) && /(.)\1/i.test(p.name)

/** The words for one brand: our own first, then the trade's and the showrooms', then the names on its product list, a hundred in all. */
export function wordsFor(own: string, places: readonly string[], products: ReadonlyArray<Pick<Product, 'name' | 'code' | 'kind' | 'on'>>): string[] {
  const sold = products.filter(p => p.on && (p.kind === 'SOFA' || p.kind === 'MATTRESS' || p.kind === 'BEDFRAME'))
  // A number alone is heard as a number.
  const names = sold.flatMap(p => (lookalike(p) ? [] : [p.name, ...(p.code ? [p.code] : [])])).filter(n => !/^\d+$/.test(n))
  // Nor where somebody put its name on our own list.
  const alike = new Set(products.filter(lookalike).map(p => p.name.toLowerCase())), ours = ownWords(own).filter(w => !alike.has(w.toLowerCase()))
  const out = new Map<string, string>()
  for (const w of [...ours, ...TRADE, ...places, ...names]) { const t = w.trim(); if (may(t) && !out.has(t.toLowerCase())) out.set(t.toLowerCase(), t) }
  return [...out.values()].slice(0, WORDS_MAX)
}
/** Settings › Voice notes › Our words, as they are typed: a line or a comma each. */
export const ownWords = (text: string) => text.split(/[\n,，、;；]+/).map(w => w.trim()).filter(Boolean)
/** Those ElevenLabs would not take, for the page to say. */
export const refusedWords = (text: string) => ownWords(text).filter(w => !may(w))

// ── What was heard ───────────────────────────────────────────────────────────

export const OPEN = '⟦', CLOSE = '⟧'
/** As ElevenLabs hands it over: a letter of Chinese or a word, or the space between two, with how sure it was (`sure` 0 to 1). */
export interface Spoken { text: string; sure: number }
/** Under this a word is marked. Of 46 real voices (2 Jan 2027) each that was wrong was under it, and about as many that were right. */
export const SURE = 0.45

const SAYS = /[\p{L}\p{N}]/u
/** Scribe's words as one text, the doubtful ones marked, a run of them once. */
export function written(words: readonly Spoken[]): string {
  let out = '', run = '', gap = ''
  // A comma that came with its word stands outside the mark.
  const close = () => { if (run) out += run.replace(/^([^\p{L}\p{N}]*)([^]*?)([^\p{L}\p{N}]*)$/u, `$1${OPEN}$2${CLOSE}$3`); out += gap; run = ''; gap = '' }
  for (const w of words) {
    const text = w.text.replace(/[⟦⟧]/g, '')
    if (!SAYS.test(text)) { if (run) gap += text; else out += text; continue }
    if (w.sure < SURE) { run += (run ? gap : '') + text; gap = ''; continue }
    close(); out += text
  }
  close()
  return out.replace(/\.{4,}/g, '…').replace(/\s+/g, ' ').trim()
}

/** `at`: where its first letter stands in the whole. */
export interface Piece { text: string; unsure: boolean; at: number }
/** The text in pieces, to be drawn. */
export function piecesOf(words: string): Piece[] {
  let end = 0
  return words.split(/(⟦[^⟦⟧]*⟧)/).filter(Boolean).map(p => {
    const at = end, unsure = p.startsWith(OPEN)
    end += p.length
    return unsure ? { text: p.slice(1, -1), unsure, at: at + 1 } : { text: p, unsure, at }
  })
}
/** The words alone. */
export const bare = (words: string) => words.replace(/[⟦⟧]/g, '')

const letters = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length
/** Written in Korean or Japanese: nobody spoke it. A voice of a second or two was taken for one of them (2 of 46). */
export const mistaken = (text: string) => /[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)
/** How a voice came out: nothing said, hard to hear as a whole, or written down (with single words marked). `sure`: how sure of the language. */
export function labelOf(words: string, sure: number): 'ok' | 'unclear' | 'empty' {
  const all = letters(bare(words))
  if (!all) return 'empty'
  const doubtful = piecesOf(words).reduce((n, p) => n + (p.unsure ? letters(p.text) : 0), 0)
  return sure < 0.5 || doubtful * 2 >= all || mistaken(words) ? 'unclear' : 'ok'
}

// ── Our names, put right ─────────────────────────────────────────────────────

/** As it sounds: TAMMAN and Taman are one, KABBIN and cabin, LOBBI and lobby. */
const sound = (s: string) => s.toLowerCase().replace(/[cq]/g, 'k').replace(/y/g, 'i').replace(/(.)\1+/g, '$1')
const BEFORE = /(?:\b(?:sofa|couch|model|series|set)|沙发|沙發|款)\s*$/i
const AFTER = /^\s*(?:sofa|couch|model|series|set\b|\d\s*(?:\+|a\b|seater|人|座)|l[\s-]?shape|half leather|full leather|recliner|的?\s*(?:沙发|沙發|半皮|全皮|款))/i
/** A place goes on with its own name: Taman Maluri, Pasir Gudang. */
const PLACE = /^\s*[A-Z][a-z]/
/**
 * A sofa named after an everyday word is written as we write it, where a sofa is spoken of: "Taman sofa", "沙发 Taman", "Pasir 3 seater". Everywhere
 * else the word stays what it is: "Taman Desa", "Jalan Pasir".
 */
export function named(heard: string, products: ReadonlyArray<Pick<Product, 'name' | 'kind' | 'on'>>): string {
  // Malay for a mattress, in the middle of Chinese: written by its sound, which means nothing.
  const words = heard.replace(/⟦?[滴地低提]⟧?⟦?浪⟧?/g, 'tilam')
  const by = new Map(products.filter(p => p.on && lookalike(p)).map(p => [sound(p.name), p.name]))
  if (!by.size) return words
  return words.replace(/(?<![A-Za-z])[A-Za-z]{3,}(?![A-Za-z])/g, (w, at: number) => {
    const name = by.get(sound(w))
    if (!name) return w
    const before = bare(words.slice(0, at)), after = bare(words.slice(at + w.length))
    return AFTER.test(after) || (BEFORE.test(before) && !PLACE.test(after)) ? name : w
  })
}
