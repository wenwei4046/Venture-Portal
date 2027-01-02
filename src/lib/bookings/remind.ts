// Lead View › Calendar › Reminders (2027-01-02, mig 20270111120000; the owner: "几天前、几点、最多几条、开或关，还是在 UI 设，不可以烦人" … "上线时开关先关着，我自己开"): what a showroom's and a
// brand's setting is, the words of one that somebody sends by hand where the agent wrote none, and how a reminder reads on a visit. Pure, tested in remind.test.ts;
// when one goes, and whether it may, is the database's (lead_reminder_calls); what it says is the agent's (nino.ts).

import { officeTime } from '@/lib/office-time'
import { timeLabel } from '@/lib/leads/follow-up'
import { whenWords, type Booking, type Showroom } from './model'

export type ReminderKind = 'before' | 'day' | 'missed'
export const REMINDER_KINDS: readonly ReminderKind[] = ['before', 'day', 'missed']
export const KIND_LABEL: Readonly<Record<ReminderKind, string>> = { before: 'Before the day', day: 'On the day', missed: 'Did not come' }
/** `words`: they wrote back in their own. */
export type Answer = 'coming' | 'change' | 'no' | 'words'
/** Why the agent would not send: the chat speaks of another time, they wait for an answer, or it cannot tell. */
export type Hold = 'another_time' | 'waiting' | 'unsure'
export type Lang = 'en' | 'zh' | 'ms'

export interface ReminderStep { on: boolean; /** Of `before`: how many days. */ days?: number; time: string }
export interface ReminderSetting { shop: string; brandId: string; /** Messages a visit, at most. */ most: number; steps: Record<ReminderKind, ReminderStep> }
/** As the database hands one; nobody has set any: null, and everything is off. `agent`: what the team calls the brand's. */
export interface ReminderRow { shop: string; brandId: string; brand: string; agent: string; most: number | null; steps: ReminderSetting['steps'] | null }

/** One that went, or was seen to by hand, of the time a visit stands at. `closed`: somebody has seen to a visit of an hour the showroom is closed. */
export interface Reminder { kind: ReminderKind | 'closed'; at: string; /** `not_needed`: they said again that they come, or (`by`) a colleague read the chat and found the visit right. */ state: 'writing' | 'sending' | 'sent' | 'open' | 'by_hand' | 'not_needed'; hold: Hold | ''; why: string; /** Who did it by hand. */ by: string; /** Who saw to what they wrote back. */ seenBy: string; answer: Answer | null; answeredAt: string | null }
/** What waits for a person: one to remind by hand or to read first, with why and the agent's words of that day; who asks for another time; who wrote back; who is booked when it is closed. `seen`: the last they wrote. */
export type Todo = Booking & { todo: ReminderKind | 'change' | 'wrote' | 'closed'; why: string; hold: Hold | ''; words: string; seen: number }

/** 9 am to 8:30 pm: nobody is written to at night. */
export const REMINDER_TIMES: string[] = Array.from({ length: 24 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const ASKS: Readonly<Record<Lang, [string, string]>> = { en: ['Yes, coming', 'Change time'], zh: ['会到', '改时间'], ms: ['Ya, datang', 'Tukar masa'] }
/** The buttons under each; the database reads the same words back (lead_visit_word). */
export const buttonsOf = (kind: ReminderKind, lang: Lang): string[] => (kind === 'missed' ? { en: ['Another time', 'No, thanks'], zh: ['改时间', '不用了'], ms: ['Tukar masa', 'Tak apa'] }[lang] : ASKS[lang])

/** As it stands until somebody saves their own: everything off. */
export const settingOf = (r: Pick<ReminderRow, 'shop' | 'brandId' | 'most' | 'steps'>): ReminderSetting => ({
  shop: r.shop, brandId: r.brandId, most: r.most ?? 3, steps: r.steps ?? { before: { on: false, days: 1, time: '18:00' }, day: { on: false, time: '10:00' }, missed: { on: false, time: '12:00' } },
})
/** What stops it from being saved, in the database's words; null: it may be. */
export function reminderProblem(d: Pick<ReminderSetting, 'most' | 'steps'>): string | null {
  if (![1, 2, 3].includes(d.most)) return 'One to three messages a visit.'
  if (REMINDER_KINDS.some(k => !REMINDER_TIMES.includes(d.steps[k].time))) return 'A reminder goes between 9 am and 8:30 pm.'
  const days = d.steps.before.days
  return Number.isInteger(days) && days! >= 1 && days! <= 7 ? null : 'One to seven days before.'
}

// ── A visit's day, hour and place, as code says them ──

const DAYS: Readonly<Record<Lang, readonly string[]>> = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], zh: ['礼拜日', '礼拜一', '礼拜二', '礼拜三', '礼拜四', '礼拜五', '礼拜六'], ms: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'] }
/** "Sun 3 Jan, 2:00 pm" · "礼拜日 3 Jan，2:00 pm" · "Ahad 3 Jan, 2:00 pm" */
export function whenIn(start: string, lang: Lang): string {
  const at = officeTime(start)
  return `${DAYS[lang][at.day()]} ${at.format('D MMM')}${lang === 'zh' ? '，' : ', '}${timeLabel(at.format('HH:mm'))}`
}
export const factsOf = (start: string, s: Pick<Showroom, 'name' | 'address' | 'mapUrl'>, lang: Lang): string => [whenIn(start, lang), [s.name, s.address].filter(Boolean).join(' · '), s.mapUrl].filter(Boolean).join('\n')

/** Said by hand where the agent wrote nothing: whoever sends it changes it as they like. Chinese to who has a Chinese name. */
export function plainWords(kind: ReminderKind, b: Pick<Booking, 'name' | 'start'>, s: Pick<Showroom, 'name' | 'address' | 'mapUrl'>): string {
  const zh = /[\u3400-\u9fff]/.test(b.name), facts = factsOf(b.start, s, zh ? 'zh' : 'en')
  if (kind === 'missed') return zh ? `${b.name} 你好，${whenIn(b.start, 'zh')} 没有见到你。要不要改个时间？` : `Hi ${b.name}, we did not get to see you on ${whenIn(b.start, 'en')}. Would you like another time?`
  return zh ? `${b.name} 你好，提醒你约好的时间：\n${facts}\n\n会到吗？` : `Hi ${b.name}, a reminder of your visit:\n${facts}\n\nWill you be coming?`
}

/** Said under every reminder by code, never by the agent: that it is automatic, and who reads the answer. Not a word of AI (the owner, 2 Jan 2027: "Set don't talk about ai"). */
export const TOLD: Readonly<Record<Lang, string>> = {
  en: 'This is an automatic reminder. Reply here and our team will read it.', zh: '自动提醒。回复这里，会有同事看。', ms: 'Ini peringatan automatik. Balas di sini, pasukan kami akan baca.',
}
/** …as a person sends it from their own WhatsApp: that one is not automatic. */
export const byHand = (words: string): string => Object.values(TOLD).reduce((t, s) => t.replace(s, ''), words).trim()

// ── How it reads on a visit ──

const ANSWERED: Readonly<Record<Answer, string>> = { coming: 'will come', change: 'asks for another time', no: 'no, thanks', words: 'wrote back' }
/** A visit's reminders, a line each: what went when, or why not, and what they answered. One still on its way after ten minutes may never have gone. */
export const reminderLines = (b: Pick<Booking, 'reminders'>, now: number): string[] => (b.reminders ?? []).filter(r => r.state !== 'writing').map(r => {
  if (r.kind === 'closed') return `Closed then, seen to by ${r.by} · ${whenWords(r.at)}`
  if (r.state === 'not_needed') return r.by ? `Chat read by ${r.by} · ${whenWords(r.at)}` : `Not needed: ${r.why}`
  const went = r.state === 'by_hand' ? `By hand, ${r.by} · ${whenWords(r.at)}` : r.state === 'open' ? `Not sent: ${r.why}`
    : r.state === 'sending' ? `${now - Date.parse(r.at) > 600_000 ? 'May not have gone' : 'Sending'} · ${whenWords(r.at)}` : `Sent ${whenWords(r.at)}`
  return r.answer ? `${went} · ${ANSWERED[r.answer]}${r.seenBy ? `, seen to by ${r.seenBy}` : ''}` : went
})
/** They asked for another time and nobody has seen to it yet. Said since that they will come, or come, they ask no more. */
export const asksChange = (b: Pick<Booking, 'reminders' | 'state'>): boolean => ['booked', 'moved', 'no_show'].includes(b.state) && (b.reminders ?? []).some(r => r.answer === 'change' && !r.seenBy)
