// Lead View › voice notes, as the AI reads them (2027-01-02; the user: "听不清楚就标出来；价钱、尺寸、电话 AI 不可以只靠语音，要问顾客确认"). Pure.
//
// A figure that was only heard is never a fact. The AI is told so, each figure is handed to it with (?), and code reads its reply afterwards: one that
// states such a figure, without asking, is not let through. The phone finder and the customer's card never read a voice note at all.

import { bare, piecesOf } from './words'

/** As `lead_ai_context` hands it with its message: null, where nobody has listened to it. */
export interface VoiceWords { label: string; words: string }
type Said = { direction: 'in' | 'out'; body: string; voice?: VoiceWords | null }

export const isVoice = (body: string) => body.startsWith('[Voice message]')
const heard = (v: VoiceWords | null | undefined) => (v && (v.label === 'ok' || v.label === 'unclear') ? v.words : '')
/** Nobody has written down what it says: only a person knows. One with nothing said in it is no such voice. */
export const notWritten = (m: Said) => isVoice(m.body) && !heard(m.voice) && m.voice?.label !== 'empty'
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
// With what follows, where that says it is an amount, a size or a count: 一 alone is in every other sentence.
const CHINESE = /[零〇一二两兩三四五六七八九十百千万萬]+(?=\s*(?:块|塊|元|令吉|令|镭|鐳|尺|呎|寸|吋|米|公分|厘米|座|人位|位|张|張|套|号|號|点|點|ringgit|rm|ft|feet|cm|inch|seater))/gi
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

// ── What the AI reads ────────────────────────────────────────────────────────

/** A voice note as one line of the chat: every doubtful word and every figure with (?) behind it. */
export function voiceLine(v: VoiceWords | null | undefined): string {
  const words = heard(v)
  if (!words) return v?.label === 'empty' ? '[Voice note] (nothing is said in it)' : '[Voice note] (not written down: nobody but a person can hear it)'
  const doubt = (s: string) => s.replace(new RegExp(`${PHONE.source}|${NUMBER.source}|${CHINESE.source}`, 'gi'), '$&(?)')
  return `[Voice note${v?.label === 'unclear' ? ', hard to hear' : ''}] ${piecesOf(words).map(p => (p.unsure ? `${p.text}(?)` : doubt(p.text))).join('')}`
}
/** A message as the AI reads it. */
export const saidIn = (m: Said) => (isVoice(m.body) || heard(m.voice) ? voiceLine(m.voice) : m.body)

/** The rule, for every prompt a voice note may be in. */
export const VOICE_RULE = '- A line that begins with [Voice note] was written down from a recording by a computer and may be wrong; (?) stands behind what is doubtful. Never take a price, a budget, a size, a quantity, a date, an address or a phone number from it as known, and never count with one: ask the customer whether you heard it right ("7 feet, is that right?"). A phone number that was only heard is not theirs yet: ask them to type it. Where a voice note is not written down, set handoff to true.'

// ── What its reply may not do ────────────────────────────────────────────────

const ASKS = /[?？]|(?:对吗|對嗎|是吗|是嗎|对不对|對不對|betul ke|betul tak|is that right)\s*[.。!！]?$/i
/** Asked to write their number down. */
const TYPE_IT = /\b(?:type|write|key in|taip|tulis|whatsapp|send)\b|打(?:出|给|給|一|字)|输入|輸入|写(?:下|给|一)|寫(?:下|給|一)|发(?:给|一)|發(?:給|一)/i
/**
 * What a reply states though it was only heard: no typed message says it, none of ours, nor what the AI was given to know. Empty: nothing wrong.
 * A sentence that asks may name it.
 */
export function onlyHeard(reply: string, messages: readonly Said[], known: string): string[] {
  const voices = messages.filter(m => m.direction === 'in').map(m => bare(heard(m.voice))).join('\n')
  if (!voices) return []
  const typed = figuresIn(`${messages.filter(m => !heard(m.voice)).map(m => m.body).join('\n')}\n${known}`)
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
