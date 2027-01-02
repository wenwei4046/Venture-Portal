// Lead View › voice notes, as the AI reads them (2027-01-02; the user: "听不清楚就标出来；价钱、尺寸、电话 AI 不可以只靠语音，要问顾客确认"). Pure.
//
// A figure that was only heard is never a fact. The AI is told so, each figure is handed to it with (?), and code reads its reply afterwards: one that
// states such a figure, without asking, is not let through. The phone finder and the customer's card never read a voice note at all.
//
// But what one of us listened to and put right counts as typed (mig 20270110120000; the user, shown both ways: "Go with b"): it is handed to the AI with
// (checked), and only that. What nobody put right in the same voice note is still asked back.

import { bare, piecesOf } from './words'

/** As `lead_ai_context` hands it with its message: null, where nobody has listened to it. `heard`: as the machine had written it, where a person put it right. */
export interface VoiceWords { label: string; words: string; heard?: string }
type Said = { direction: 'in' | 'out'; body: string; voice?: VoiceWords | null }

export const isVoice = (body: string) => body.startsWith('[Voice message]')
const wordsIn = (v: VoiceWords | null | undefined) => (v && (v.label === 'ok' || v.label === 'unclear') ? v.words : '')
/** Nobody has written down what it says: only a person knows. One with nothing said in it is no such voice. */
export const notWritten = (m: Said) => isVoice(m.body) && !wordsIn(m.voice) && m.voice?.label !== 'empty'
/** …and it is about to be: worth a few seconds' wait. */
export const onItsWay = (m: Said) => notWritten(m) && m.voice?.label !== 'failed'

// ── Figures ──────────────────────────────────────────────────────────────────

const DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const TIMES: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000, 萬: 10000 }
/** 两千五 is 2500, 十二 is 12, 三千两百 is 3200. */
function chinese(s: string): number {
  let all = 0, part = 0, last = 1, digit = 0, had = false
  for (const c of s) {
    if (c in DIGIT) { digit = DIGIT[c]; had = true; if (digit === 0) last = 10; continue }
    const t = TIMES[c]
    if (t === 10000) { all = (all + part + digit) * t; part = 0 } else part += (had ? digit : 1) * t
    last = t; digit = 0; had = false
  }
  return all + part + (had ? digit * (last >= 100 ? last / 10 : 1) : 0)
}
const UNIT_ZH = '块|塊|元|令吉|令|镭|鐳|尺|呎|寸|吋|米|公分|厘米|座|人位|位|张|張|套|号|號|点|點', UNIT_EN = 'ringgit|rm|ft|feet|cm|inch|seater'
// With what follows, where that says it is an amount, a size or a count: 一 alone is in every other sentence.
const CHINESE = new RegExp(`[零〇一二两兩三四五六七八九十百千万萬]+(?=\\s*(?:${UNIT_ZH}|${UNIT_EN}))`, 'gi')
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g
/** A phone number, however it was grouped. */
const PHONE = /(?<!\d)(?:\+?6[\s-]?)?0\d{1,2}(?:[\s-]?\d){7,8}(?!\d)/g
const phonesIn = (s: string) => (s.match(PHONE) ?? []).map(p => p.replace(/\D/g, '').replace(/^60/, '0'))
/** What a text says in figures, each as one way of writing it. */
function figuresIn(text: string): Set<string> {
  const t = text.normalize('NFKC'), phones = phonesIn(t), rest = t.replace(PHONE, ' ')
  const plain = (rest.match(NUMBER) ?? []).map(n => String(Number(n.replace(/,/g, ''))))
  // "2k", "2 千".
  const thousands = [...rest.matchAll(/(\d+(?:\.\d+)?)\s*(?:k\b|千)/gi)].map(m => String(Number(m[1]) * 1000))
  return new Set([...phones, ...plain, ...thousands, ...(rest.match(CHINESE) ?? []).map(n => String(chinese(n)))])
}

// ── What a person put right ──────────────────────────────────────────────────

/** A phone number, a figure with its unit (RM 3,000, 7 feet, 六尺), a letter of Chinese, a word; or what stands between two of them. */
const TOKEN = new RegExp([
  PHONE.source, `(?:rm\\s*)?(?:${NUMBER.source}|[零〇一二两兩三四五六七八九十百千万萬]+)(?:\\s*[k千万萬](?![a-z]))?(?:[\\s-]*(?:${UNIT_ZH}|(?:${UNIT_EN})(?:e?s)?(?![a-z])))?`,
  '\\p{Script=Han}', '(?:(?!\\p{Script=Han})[\\p{L}\\p{M}])+', '\\p{N}', '[^\\p{L}\\p{N}]+',
].join('|'), 'giu')
const tokens = (words: string) => piecesOf(words).flatMap(p => (p.text.match(TOKEN) ?? []).map(text => ({ text, unsure: p.unsure, says: /[\p{L}\p{N}]/u.test(text) })))
const keys = (all: ReturnType<typeof tokens>) => all.filter(x => x.says).map(x => x.text.toLowerCase().replace(/\s+/g, ' ') + (x.unsure ? '?' : ''))

/** Which of the words now stood there already, in the same order. */
function stood(was: readonly string[], now: readonly string[]): boolean[] {
  const out = now.map(() => false)
  let a = 0, x = was.length, y = now.length
  while (a < x && a < y && was[a] === now[a]) out[a++] = true
  while (x > a && y > a && was[x - 1] === now[y - 1]) { x--; out[--y] = true }
  // So much of it is new that nobody could say what: then none of it counts as put right, and it is asked back.
  if ((x - a) * (y - a) > 1_000_000) return now.map(() => true)
  const len = Array.from({ length: x - a + 1 }, () => new Uint16Array(y - a + 1))
  for (let i = x - 1; i >= a; i--) for (let j = y - 1; j >= a; j--) len[i - a][j - a] = was[i] === now[j] ? len[i - a + 1][j - a + 1] + 1 : Math.max(len[i - a + 1][j - a], len[i - a][j - a + 1])
  for (let i = a, j = a; i < x && j < y;) {
    if (was[i] === now[j]) { out[j++] = true; i++ } else if (len[i - a + 1][j - a] >= len[i - a][j - a + 1]) i++
    else j++
  }
  return out
}

/** A voice note in pieces: what was doubtful, what a person put right (anything that is not as the machine had written it), and the rest. */
function partsOf(v: VoiceWords): Array<{ text: string; unsure: boolean; checked: boolean }> {
  if (!v.heard) return piecesOf(v.words).map(p => ({ text: p.text, unsure: p.unsure, checked: false }))
  const all = tokens(v.words), same = stood(keys(tokens(v.heard)), keys(all))
  let n = 0
  const put = all.map(x => x.says && !same[n++])
  const out: ReturnType<typeof partsOf> = []
  all.forEach((x, i) => {
    // A space or a comma belongs to what was put right only with that on both its sides; of several figures put right each is said to be.
    const checked = !x.unsure && (x.says ? put[i] : !!put[i - 1] && !!put[i + 1]), last = out.at(-1)
    if (last && last.unsure === x.unsure && last.checked === checked && !(checked && figuresIn(last.text).size)) last.text += x.text
    else out.push({ text: x.text, unsure: x.unsure, checked })
  })
  return out
}
/** What of it counts as if the customer had typed it. */
const checkedIn = (v: VoiceWords | null | undefined) => (v && wordsIn(v) ? partsOf(v).filter(p => p.checked).map(p => p.text).join('\n') : '')

// ── What the AI reads ────────────────────────────────────────────────────────

/** A voice note as one line of the chat: every doubtful word and every figure with (?) behind it, what a person put right with (checked). */
export function voiceLine(v: VoiceWords | null | undefined): string {
  const words = wordsIn(v)
  if (!v || !words) return v?.label === 'empty' ? '[Voice note] (nothing is said in it)' : '[Voice note] (not written down: nobody but a person can hear it)'
  const doubt = (s: string) => s.replace(new RegExp(`${PHONE.source}|${NUMBER.source}|${CHINESE.source}`, 'gi'), '$&(?)')
  return `[Voice note${v.label === 'unclear' ? ', hard to hear' : ''}] ${partsOf(v).map(p => (p.unsure ? `${p.text}(?)` : p.checked ? `${p.text}(checked)` : doubt(p.text))).join('')}`
}
/** A message as the AI reads it. */
export const saidIn = (m: Said) => (isVoice(m.body) || wordsIn(m.voice) ? voiceLine(m.voice) : m.body)
/** Our two marks have no place in what a customer is sent. */
export const unmarked = (text: string) => text.replace(/\s*\((?:\?|checked)\)/gi, '')

/** The rule, for every prompt a voice note may be in. */
export const VOICE_RULE = '- A line that begins with [Voice note] was written down from a recording by a computer and may be wrong; (?) stands behind what is doubtful. (checked) stands behind what one of us listened to and put right: take it as if the customer had typed it, and do not ask about it again. Of everything else in it, never take a price, a budget, a size, a quantity, a date, an address or a phone number as known, and never count with one: ask the customer whether you heard it right ("7 feet, is that right?"). A phone number without (checked) is not theirs yet: ask them to type it. Where a voice note is not written down, set handoff to true. Never write (?) or (checked) in a reply.'

// ── What its reply may not do ────────────────────────────────────────────────

const ASKS = /[?？]|(?:对吗|對嗎|是吗|是嗎|对不对|對不對|betul ke|betul tak|is that right)\s*[.。!！]?$/i
/** Asked to write their number down. */
const TYPE_IT = /\b(?:type|write|key in|taip|tulis|whatsapp|send)\b|打(?:出|给|給|一|字)|输入|輸入|写(?:下|给|一)|寫(?:下|給|一)|发(?:给|一)|發(?:給|一)/i
/**
 * What a reply states though it was only heard: no typed message says it, none of ours, nobody put it right, and the AI was not given it to know.
 * Empty: nothing wrong. A sentence that asks may name it.
 */
export function onlyHeard(reply: string, messages: readonly Said[], known: string): string[] {
  const voices = messages.filter(m => m.direction === 'in').map(m => bare(wordsIn(m.voice))).join('\n')
  if (!voices) return []
  const typed = figuresIn(`${messages.map(m => (wordsIn(m.voice) ? checkedIn(m.voice) : m.body)).join('\n')}\n${known}`)
  const doubtful = new Set([...figuresIn(voices)].filter(f => !typed.has(f)))
  const stated = (reply.match(/[^.!?。！？\n]+(?:\.(?=\d)[^.!?。！？\n]+)*[.!?。！？]*/g) ?? []).filter(s => !ASKS.test(s.trim()))
  const out = new Set(stated.flatMap(s => [...figuresIn(s)].filter(f => doubtful.has(f))))
  // Thanked for a number that was only heard, and not asked to write it.
  const phones = phonesIn(voices).filter(p => !typed.has(p))
  if (phones.length && /\b(?:number|nombor|no\.?\s*(?:tel|phone)|contact you|call you|hubungi)\b|号码|號碼|电话|電話|联系您|联系你|聯繫/i.test(reply) && !TYPE_IT.test(reply) && !ASKS.test(reply)) out.add(phones[0])
  return [...out]
}
/** Said to the AI when it has to write its reply again. */
export const askInstead = (figures: readonly string[]) => `Your reply states ${figures.join(', ')}, which was only heard in a voice note. Write the reply again: ask the customer whether that is right instead of stating it, and ask them to type a phone number.`
