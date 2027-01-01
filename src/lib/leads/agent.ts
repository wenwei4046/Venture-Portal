// Lead View › AI Agent v2 and AI corrections (2026-10-23, the redesign v2 handoff `Auto Reply.dc.html` ?view=ai | corrections;
// mig 20261023200000): the agent's settings and the handoff's presets, what they add to the prompt, and the corrections'
// topics. Pure, tested in agent.test.ts. The soul (lib/leads/ai.ts) and the model call (ai-model.ts) stay; this is what step
// 5 adds to them. The Data Center's files went on 2027-01-02: the AI looks things up (lib/leads/lookups).

import type { KnowledgeCard } from './ai'
import { forBrand, isLive, type LeadInfo } from './info'
import { DEFAULT_LEARN, learnOf, type LearnSettings, type MemoryLine, type MemorySuggestion } from './agent-memory'

export const TONES: ReadonlyArray<[string, string]> = [
  ['Professional', 'Polite and precise. No emoji.'], ['Friendly', 'Warm and casual, like a helpful shop assistant.'],
  ['Concise', 'Straight to the answer, one or two lines.'], ['Enthusiastic', 'Upbeat and energetic, shows excitement about the products.'],
  ['Empathetic', 'Patient and understanding, acknowledges the customer’s concerns first.'], ['Playful', 'Light and fun, with a bit of humour.'],
]
export const LENGTHS: ReadonlyArray<[string, string]> = [['Short', 'One or two sentences.'], ['Medium', 'Up to four sentences.'], ['Detailed', 'A full answer with details when useful.']]
export const GOALS: ReadonlyArray<[string, string]> = [
  ['Get mobile number', 'Get the customer’s mobile number so our salesperson can follow up on WhatsApp.'],
  ['Book showroom visit', 'Book a showroom visit with a date and time.'],
  ['Close the sale', 'Help the customer choose a product and confirm the order.'],
  ['Answer and hand over', 'Answer the question clearly, then hand the chat to a person.'],
]
export const INSTRUCTIONS: ReadonlyArray<[string, string]> = [
  ['Customer’s language', 'Reply in the customer’s language: English, Malay or Chinese.'],
  ['Use first name', 'Use the customer’s first name when you know it.'],
  ['One question at a time', 'Ask only one question per message.'],
  ['End with a question', 'End each reply with a short question to keep the chat going.'],
  ['No emoji', 'Do not use emoji.'],
]
export const SALES_HABITS: ReadonlyArray<[string, string]> = [
  ['Suggest a visit', 'When the customer is interested, suggest visiting the nearest showroom.'],
  ['Mention the promo', 'When talking about price, mention the current promotion.'],
  ['Max 3 products', 'Recommend at most 3 products at a time.'],
  ['Ask room size', 'For sofas and tables, ask the room size or number of people before recommending.'],
  ['Ask budget', 'Ask the customer’s budget politely before suggesting products.'],
]
export const AVOIDS: ReadonlyArray<[string, string]> = [
  ['No stock promises', 'Never promise stock or delivery dates. Say the salesperson will confirm.'],
  ['No extra discounts', 'Never offer discounts beyond the current promotion.'],
  ['No other brands', 'Do not talk about other furniture brands or compare prices.'],
  ['No personal data', 'Do not ask for IC number, address or payment details in chat.'],
]
export const BLOCK_PRESETS = ['Competitor prices', 'Delivery date of an existing order', 'Discounts beyond the promo', 'Refunds and returns', 'Warranty claims', 'Complaints about a salesperson'] as const
export const APPROACHES = ['Agree first, then explain value', 'Mention instalments', 'Mention the current promo', 'Mention the 100-night trial', 'Never lower the price', 'Don’t push', 'Ask what is holding them back', 'Ask one simple question', 'Ask how they sleep', 'Recommend at most 2 options', 'Send the catalogue', 'Invite to the showroom', 'Ask for phone so sales can follow up', 'Be honest, no promises', 'Hand to sales to check stock'] as const
export const PHONE_WORDS = ['Price', 'Showroom', 'Instalment', 'Delivery', 'Promo', 'Appointment'] as const

export interface AgentSettings {
  /** What the team calls this AI ("Nino"): on the AI Agent page alone. Never in what the AI is given, so never in a reply. */
  internalName: string
  goal: string
  tone: string
  toneNote: string
  rules: string[]
  instr: string
  habits: string[]
  sellNote: string
  avoid: string[]
  avoidNote: string
  blocked: string[]
  length: string
  phone: { on: boolean; afterOn: boolean; after: number; ask: string; wordsOn: boolean; words: string[]; wordsAsk: string }
  unsure: boolean
  upset: boolean
  maxOn: boolean
  maxReplies: number
  /** Tools: the look-ups this brand's agent may not use (2027-01-02). */
  toolsOff: string[]
  /** Tools › Replies: the Test chat answers with the look-ups, every reply checked (lib/leads/turn). Off: as it did before. */
  lookUp: boolean
  /** Tools › Customers' photos: the AI looks at one a customer sent (2027-01-02). Off: none can be put into the Test chat. */
  photos: boolean
  /** Tools › Spending, US$: what answering customers may cost in a day and a month, and learning in a month. The database stops it there. */
  spend: { day: number; month: number; learn: number; exam: number }
  /** Memory › Settings, as drawn (learning itself is not built). */
  autoLearn: boolean
  learnOthers: boolean
  /** v3 § 5 (2026-11-10): How it replies › How to reach the goal — free text the AI reads before every reply. */
  howGoal: string
  /** v3 § 5: Hand to a person › Also hand over when… */
  handNote: string
  /** v3 § 5: Memory › Collected › LEARNING DIRECTION. */
  dirMore: string[]
  dirLess: string[]
  /** v3 § 5: Memory › How it learns (lib/leads/agent-memory.ts). */
  learn: LearnSettings
}

export const DEFAULT_SETTINGS: AgentSettings = {
  internalName: '', goal: GOALS[0][1], tone: 'Friendly', toneNote: '', rules: ['Customer’s language', 'One question at a time'], instr: '',
  habits: [], sellNote: '', avoid: ['No stock promises'], avoidNote: '', blocked: [], length: 'Short',
  phone: { on: true, afterOn: true, after: 2, ask: 'May I have your mobile number? Our salesperson will WhatsApp you the details.', wordsOn: false, words: [], wordsAsk: '' },
  unsure: true, upset: true, maxOn: false, maxReplies: 6, toolsOff: [], lookUp: true, photos: true, spend: { day: 20, month: 600, learn: 150, exam: 100 }, autoLearn: true, learnOthers: false,
  howGoal: '', handNote: '', dirMore: [], dirLess: [], learn: DEFAULT_LEARN,
}

/**
 * How many letters each box of the AI Agent page takes. The page counts them, and neither Save nor the server takes more:
 * nothing is ever cut (2027-01-01 — a tone of 961 letters had lost everything past its 600th without a word).
 */
export const BOX_MAX = { goal: 1000, howGoal: 4000, note: 2000, ask: 600, reply: 2000, line: 1000, source: 2000 } as const

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
const list = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.slice(0, 80)))].slice(0, max) : [])
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)

/** The saved settings read safely and whole, the defaults where something is missing; the soul's goal when settings have none. */
export function settingsOf(raw: unknown, soulGoal = ''): AgentSettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const p = r.phone && typeof r.phone === 'object' ? (r.phone as Record<string, unknown>) : {}
  const m = r.spend && typeof r.spend === 'object' ? (r.spend as Record<string, unknown>) : {}
  const d = DEFAULT_SETTINGS
  return {
    internalName: str(r.internalName),
    goal: str(r.goal, soulGoal || d.goal),
    tone: TONES.some(t => t[0] === r.tone) ? (r.tone as string) : d.tone,
    toneNote: str(r.toneNote),
    rules: Array.isArray(r.rules) ? list(r.rules, 20) : d.rules,
    instr: str(r.instr),
    habits: list(r.habits, 20),
    sellNote: str(r.sellNote),
    // One that is no longer on the page ("Price from the files only", 2027-01-02) goes with it.
    avoid: Array.isArray(r.avoid) ? list(r.avoid, 20).filter(x => AVOIDS.some(a => a[0] === x)) : d.avoid,
    avoidNote: str(r.avoidNote),
    blocked: list(r.blocked, 30),
    length: LENGTHS.some(t => t[0] === r.length) ? (r.length as string) : d.length,
    phone: {
      on: bool(p.on, d.phone.on), afterOn: bool(p.afterOn, d.phone.afterOn), after: num(p.after, 1, 999, d.phone.after),
      ask: str(p.ask, d.phone.ask), wordsOn: bool(p.wordsOn, false), words: list(p.words, 20), wordsAsk: str(p.wordsAsk),
    },
    unsure: bool(r.unsure, d.unsure), upset: bool(r.upset, d.upset), maxOn: bool(r.maxOn, false), maxReplies: num(r.maxReplies, 1, 999, d.maxReplies),
    toolsOff: list(r.toolsOff, 30), lookUp: bool(r.lookUp, d.lookUp), photos: bool(r.photos, d.photos),
    spend: { day: num(m.day, 0, 9999, d.spend.day), month: num(m.month, 0, 9999, d.spend.month), learn: num(m.learn, 0, 9999, d.spend.learn), exam: num(m.exam, 0, 9999, d.spend.exam) }, autoLearn: bool(r.autoLearn, d.autoLearn), learnOthers: bool(r.learnOthers, d.learnOthers),
    howGoal: str(r.howGoal), handNote: str(r.handNote), dirMore: list(r.dirMore, 30), dirLess: list(r.dirLess, 30),
    learn: learnOf(r.learn),
  }
}

export interface FixedAnswer { id: string; question: string; answer: string; source?: string; draftId?: number | string | null; editedAt?: string | null }
export interface PlaySituation { id: string; active: boolean; name: string; words: string; approaches: string[]; reply: string }

/** The first box that holds more than it takes, said to whoever typed it — null when everything fits. Asked by Save and by the server. */
export function tooLong(d: { settings: AgentSettings; answers: FixedAnswer[]; playbook: PlaySituation[]; memory?: MemoryLine[] }): string | null {
  const s = d.settings, start = (t: string) => `“${t.slice(0, 40)}${t.length > 40 ? '…' : ''}”`
  const boxes: Array<[string, string, number]> = [
    ['Goal', s.goal, BOX_MAX.goal], ['How to reach the goal', s.howGoal, BOX_MAX.howGoal], ['Tone', s.toneNote, BOX_MAX.note], ['How it talks', s.instr, BOX_MAX.note],
    ['How it sells', s.sellNote, BOX_MAX.note], ['What it avoids', s.avoidNote, BOX_MAX.note], ['Also hand over when', s.handNote, BOX_MAX.note],
    ['How it asks for the phone number', s.phone.ask, BOX_MAX.ask], ['How it asks for the phone number', s.phone.wordsAsk, BOX_MAX.ask],
    ...s.learn.custom.map((c): [string, string, number] => [`How it learns › ${start(c.name)}`, c.text, BOX_MAX.source]),
    ...d.answers.map((a): [string, string, number] => [`The fixed answer to ${start(a.question)}`, a.answer, BOX_MAX.reply]),
    ...d.playbook.map((p): [string, string, number] => [`The reply in ${start(p.name)}`, p.reply, BOX_MAX.reply]),
    ...(d.memory ?? []).map((m): [string, string, number] => [`The line ${start(m.body)}`, m.body, BOX_MAX.line]),
  ]
  const b = boxes.find(([, text, max]) => text.length > max)
  if (!b) return null
  const over = b[1].length - b[2], n = (x: number) => x.toLocaleString('en')
  return `${b[0]} is ${n(over)} letter${over === 1 ? '' : 's'} too long (${n(b[1].length)} of ${n(b[2])}). Shorten it, then save.`
}

export interface AgentMore {
  brandId: string
  settings: unknown
  answers: FixedAnswer[]
  playbook: PlaySituation[]
  /** Since mig 20261110230000 (v3 § 5): Memory's lines and From goal results' suggestions. */
  memory?: MemoryLine[]
  suggestions?: MemorySuggestion[]
}

const pick = (table: ReadonlyArray<[string, string]>, chosen: string[]) => chosen.map(c => table.find(t => t[0] === c)?.[1]).filter(Boolean) as string[]

/** What the settings add to the agent's instructions — the second block of its system prompt. `hand`: how the AI says that a person takes over. */
export function settingsPrompt(s: AgentSettings, hand = 'set handoff to true'): string {
  const lines: string[] = []
  const tone = TONES.find(t => t[0] === s.tone)?.[1]
  lines.push(`# How you reply\nTone: ${s.tone}${tone ? ` — ${tone}` : ''}${s.toneNote.trim() ? ` ${s.toneNote.trim()}` : ''}`)
  lines.push(`Length: ${LENGTHS.find(l => l[0] === s.length)?.[1] ?? s.length}`)
  const rules = [...pick(INSTRUCTIONS, s.rules), ...(s.instr.trim() ? [s.instr.trim()] : [])]
  if (rules.length) lines.push(`# Instructions\n${rules.map(r => `- ${r}`).join('\n')}`)
  const sell = [...pick(SALES_HABITS, s.habits), ...(s.sellNote.trim() ? [s.sellNote.trim()] : [])]
  if (sell.length) lines.push(`# Sales approach\n${sell.map(r => `- ${r}`).join('\n')}`)
  const avoid = [...pick(AVOIDS, s.avoid), ...(s.avoidNote.trim() ? [s.avoidNote.trim()] : [])]
  if (avoid.length) lines.push(`# What you avoid\n${avoid.map(r => `- ${r}`).join('\n')}`)
  if (s.blocked.length) lines.push(`# Do not answer — ${hand} and say a colleague will help\n${s.blocked.map(b => `- ${b}`).join('\n')}`)
  if (s.phone.on) {
    const when = [s.phone.afterOn ? `after ${s.phone.after} of your replies` : '', s.phone.wordsOn && s.phone.words.length ? `straight away when the customer mentions ${s.phone.words.join(', ')}` : ''].filter(Boolean)
    lines.push(`# The mobile number\nAsk for it ${when.join(', or ') || 'when the customer shows interest'}${s.phone.ask.trim() ? `, for example: "${s.phone.ask.trim()}"` : ''}. Never ask again once we have it.`)
  } else {
    lines.push('# The mobile number\nDo not ask for it.')
  }
  const limits = [s.unsure ? 'when you are unsure of the answer' : '', s.upset ? 'when the customer is upset or complains' : '', s.maxOn ? `after ${s.maxReplies} of your replies in one conversation` : '', s.handNote.trim()].filter(Boolean)
  if (limits.length) lines.push(`# When to hand to a person (${hand})\n${limits.map(l => `- ${l}`).join('\n')}`)
  return lines.join('\n\n')
}

/** The fixed answers and the playbook, worded for the prompt. */
export function answersPrompt(answers: FixedAnswer[], playbook: PlaySituation[]): string {
  const parts: string[] = []
  if (answers.length) parts.push(`# Fixed answers — when the customer asks something like this, reply with the answer word for word\n${answers.map(a => `<fixed id="answer-${a.id}">\nAsks: ${a.question}\nReply: ${a.answer}\n</fixed>`).join('\n')}`)
  const on = playbook.filter(p => p.active)
  if (on.length) parts.push(`# Sales playbook — how our best salesperson handles these\n${on.map(p => `<situation name="${p.name.replace(/"/g, "'")}">\nCustomer says: ${p.words || '(anything like it)'}\nHow: ${p.approaches.join('; ') || '-'}\nExample reply (a guide, not the words): ${p.reply || '-'}\n</situation>`).join('\n')}`)
  return parts.join('\n\n')
}

/**
 * Everything the agent may cite as a card: the old text cards, the brand's live General info and the fixed answers — so
 * `usedCardIds` names one of them and the Inbox shows what a draft relied on.
 */
export function agentCards(old: KnowledgeCard[], info: LeadInfo | null, brandId: string, today: string, answers: FixedAnswer[]): KnowledgeCard[] {
  const infoCards: KnowledgeCard[] = info ? info.cards
    .filter(c => isLive(c, today) && forBrand(c, brandId))
    .map(c => ({
      id: `info-${c.id}`, brandId: c.brandId, kind: 'note', title: c.name || c.code,
      body: [...c.fields.filter(f => f.value.trim()).map(f => `${f.label}: ${f.value}`), c.note.trim()].filter(Boolean).join('\n').slice(0, 4000) || '-',
      startsOn: c.validFrom, endsOn: c.validUntil, active: true, updatedByName: '', updatedAt: '',
    } as KnowledgeCard)) : []
  const answerCards = answers.map(a => ({ id: `answer-${a.id}`, brandId, kind: 'faq', title: a.question.slice(0, 80), body: a.answer, startsOn: null, endsOn: null, active: true, updatedByName: '', updatedAt: '' } as KnowledgeCard))
  return [...old, ...infoCards, ...answerCards]
}

/** The corrections' topics for the Summary view, by the customer's question. */
export const CORRECTION_TOPICS: ReadonlyArray<[string, RegExp]> = [
  ['Delivery', /(deliver|送货|送貨|penang|area|hantar)/i], ['Product details', /(colou?r|size|sofa bed|mattress|颜色|顏色|尺寸)/i],
  ['Payment', /(instal|paylater|pay|refund|分期|ansur)/i], ['Promo and price', /(price|promo|discount|rm\s?\d|价|價|harga)/i], ['Other', /./],
]
export function topicOf(question: string): string {
  return CORRECTION_TOPICS.find(([, re]) => re.test(question))?.[0] ?? 'Other'
}

export interface Correction { id: number; at: string; by: string; wrong: string; right: string; contactId: string; conversation: string; question: string | null; answerId: string | null }
