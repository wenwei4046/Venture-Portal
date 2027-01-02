// Lead View › Calendar › Reminders (2027-01-02, mig 20270108110000; the owner: "前一天傍晚 6 点：提醒一次，按钮「会到」「改时间」" … "全部先关着，我自己开"): what a
// showroom's and a brand's setting is, what it says before anybody wrote their own words, and how a reminder reads on a visit. Pure, tested in
// remind.test.ts; when one goes, and whether it may, is the database's (lead_reminder_calls).

import { officeTime } from '@/lib/office-time'
import { timeLabel } from '@/lib/leads/follow-up'
import { whenWords, type Booking, type Showroom } from './model'

export type ReminderKind = 'before' | 'day' | 'missed'
export const REMINDER_KINDS: readonly ReminderKind[] = ['before', 'day', 'missed']
export type Answer = 'coming' | 'change' | 'no'
export type Lang = 'en' | 'zh'
type Words = Record<Lang, string>

export interface ReminderStep extends Words { on: boolean; /** Of `before`: how many days. */ days?: number; time: string }
export interface ReminderSetting { shop: string; brandId: string; /** Messages a visit, at most. */ most: number; steps: Record<ReminderKind, ReminderStep>; answers: Record<Answer, Words> }

/** As the database hands one: nobody has written any, and there is its brand alone. */
export type ReminderRow = { shop: string; brandId: string; brand: string } & ({ most: number; steps: ReminderSetting['steps']; answers: ReminderSetting['answers'] } | { most: null; steps: null; answers: null })

/** One that went, or was seen to by hand, of the time a visit stands at. `closed`: somebody has seen to a visit of an hour the showroom is closed. */
export interface Reminder { kind: ReminderKind | 'closed'; at: string; state: 'sending' | 'sent' | 'failed' | 'by_hand'; why: string; /** Who did it by hand, or saw to the other time. */ by: string; answer: Answer | null; answeredAt: string | null }
/** What waits for a person: one to remind by hand, with why and the words ready; who asks for another time; who is booked when it is closed. */
export type Todo = Booking & { todo: ReminderKind | 'change' | 'closed'; why: string; words: string }

/** 9 am to 8:30 pm: nobody is written to at night. */
export const REMINDER_TIMES: string[] = Array.from({ length: 24 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
/** The buttons under each (twin: lead_reminder_buttons). */
export const BUTTONS: Readonly<Record<ReminderKind, Record<Lang, string[]>>> = {
  before: { en: ['Yes, coming', 'Change time'], zh: ['会到', '改时间'] }, day: { en: ['Yes, coming', 'Change time'], zh: ['会到', '改时间'] }, missed: { en: ['Another time', 'No, thanks'], zh: ['改时间', '不用了'] },
}

/** As it stands until somebody saves their own: everything off. */
export const blankSetting = (shop: string, brandId: string): ReminderSetting => ({
  shop, brandId, most: 3,
  steps: {
    before: { on: false, days: 1, time: '18:00', en: 'Hi {name}, a reminder of your visit:\n{when}\n{where}\n\nWill you be coming?', zh: '{name} 你好，提醒你约好的时间：\n{when}\n{where}\n\n会到吗？' },
    day: { on: false, time: '10:00', en: 'Hi {name}, see you today:\n{when}\n{where}\n\nWill you be coming?', zh: '{name} 你好，今天见：\n{when}\n{where}\n\n会到吗？' },
    missed: { on: false, time: '12:00', en: 'Hi {name}, we did not get to see you on {when}. Would you like another time?', zh: '{name} 你好，{when} 没有见到你。要不要改个时间？' },
  },
  answers: {
    coming: { en: 'Great, see you then 😊', zh: '好的，到时见 😊' }, change: { en: 'No problem. Which day and time would suit you?', zh: '没问题，想改到哪一天、几点？' }, no: { en: 'All right. Write to us any time.', zh: '好的，有需要随时找我们。' },
  },
})

/** What stops it from being saved, in the database's words; null: it may be. */
export function reminderProblem(d: Pick<ReminderSetting, 'most' | 'steps' | 'answers'>): string | null {
  if (![1, 2, 3].includes(d.most)) return 'One to three messages a visit.'
  for (const k of REMINDER_KINDS) {
    const s = d.steps[k], en = s.en.trim(), zh = s.zh.trim()
    if (!REMINDER_TIMES.includes(s.time)) return 'A reminder goes between 9 am and 8:30 pm.'
    if (k === 'before' && !(Number.isInteger(s.days) && s.days! >= 1 && s.days! <= 7)) return 'One to seven days before.'
    if (en.length > 600 || zh.length > 600) return 'The words are too long (600 characters at most).'
    if (s.on && (!en || !zh)) return 'Write both, the English and the Chinese.'
    if (s.on && !(en.includes('{when}') && zh.includes('{when}'))) return 'Say when: put {when} in the words, the English and the Chinese.'
  }
  return Object.values(d.answers).some(a => a.en.trim().length > 300 || a.zh.trim().length > 300) ? 'An answer is too long (300 characters at most).' : null
}

const ZH_DAYS = ['礼拜日', '礼拜一', '礼拜二', '礼拜三', '礼拜四', '礼拜五', '礼拜六']
/** The words with a visit's own in them, for the window's picture of it (twin: lead_reminder_words). */
export function fillWords(words: string, lang: Lang, b: Pick<Booking, 'name' | 'start'>, s: Pick<Showroom, 'name' | 'address' | 'mapUrl'>): string {
  const at = officeTime(b.start), when = lang === 'zh' ? `${ZH_DAYS[at.day()]} ${at.format('D MMM')}，${timeLabel(at.format('HH:mm'))}` : whenWords(b.start)
  return words.replaceAll('{when}', when).replaceAll('{where}', [[s.name, s.address].filter(Boolean).join(' · '), s.mapUrl].filter(Boolean).join('\n')).replaceAll('{name}', b.name).trim()
}

const ANSWERED: Readonly<Record<Answer, string>> = { coming: 'will come', change: 'asks for another time', no: 'no, thanks' }
/** A visit's reminders, a line each: what went when, or why not, and what they answered. One still on its way after ten minutes may never have gone. */
export const reminderLines = (b: Pick<Booking, 'reminders'>, now: number): string[] => (b.reminders ?? []).map(r => {
  if (r.kind === 'closed') return `Closed then, seen to by ${r.by} · ${whenWords(r.at)}`
  const went = r.state === 'by_hand' ? `By hand, ${r.by} · ${whenWords(r.at)}` : r.state === 'failed' ? `Not sent: ${r.why}`
    : r.state === 'sending' ? `${now - Date.parse(r.at) > 600_000 ? 'May not have gone' : 'Sending'} · ${whenWords(r.at)}` : `Sent ${whenWords(r.at)}`
  return r.answer ? `${went} · ${ANSWERED[r.answer]}` : went
})
/** They asked for another time and nobody has seen to it yet. Said since that they will come, or come, they ask no more. */
export const asksChange = (b: Pick<Booking, 'reminders' | 'state'>): boolean => ['booked', 'moved', 'no_show'].includes(b.state) && (b.reminders ?? []).some(r => r.answer === 'change' && !r.by)
