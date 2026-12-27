// What the settings and the house call things — apart from the engine, which loads only where the buddies stand.
import { LINES, type Lines } from './lines'
import { LINES_EN } from './lines-en'
import type { BuddyKind, BuddySet, Care } from './rules'

export type Lang = BuddySet['lang']

/** What it reminds of, in the settings' words. */
export const CARE_LABEL: Record<Care, string> = {
  water: 'Water',
  walk: 'Walk',
  far: 'Look far',
  eyes: 'Rest eyes',
  stretch: 'Stretch',
  wrist: 'Wrists',
  lunch: 'Lunch',
  breath: 'Breathe',
  home: 'Go home',
}
/** Everyone has a name of its own, until somebody gives it another one. */
export const given = (k: BuddyKind, lang: Lang = 'zh') => (lang === 'en' ? LINES[k].en : `${LINES[k].name} ${LINES[k].en}`)
/** The same, one word: what it is called in the language it speaks. */
export const ownName = (k: BuddyKind, lang: Lang) => (lang === 'en' ? LINES[k].en : LINES[k].name)
/** What one is like: "♂ Mochi. Slow, sweet, a bit lost". */
export const tellOf = (k: BuddyKind, lang: Lang) => `${LINES[k].sex} ${lang === 'en' ? '' : `${LINES[k].en}. `}${LINES[k].about.replace(/^\w+\. /, '')}`
export const linesOf = (k: BuddyKind, lang: Lang): Lines => (lang === 'en' ? LINES_EN : LINES)[k]
/** Words on what they ask and count. */
export const ASKS: Record<Lang, { start: string; done: string; later: string; stop: string; open: string; inn: string; out: string; many: (n: number, who: string) => string }> = {
  zh: { start: '开始', done: '好了', later: '等下', stop: '停', open: '看', inn: '吸……', out: '呼……', many: (n, who) => `${who} · ${n} 条` },
  en: { start: 'Start', done: 'Done', later: 'Later', stop: 'Stop', open: 'Open', inn: 'In…', out: 'Out…', many: (n, who) => `${n} from ${who}` },
}
