// Lead View › Reply templates and the Step library (2026-10-23, the redesign v2 handoff `Auto Reply.dc.html`;
// mig 20261023100010): a template's steps as the canvas draws them, the twin of lead_template_problem, the canvas's
// lines and "Tidy up", the Test-as-customer walk (twin of lead_flow_send / lead_flow_on_message), and copying to and
// from the library. Pure, tested in template.test.ts.

import { findPhone } from './phone'

export type StepKind = 'question' | 'text' | 'phone' | 'message' | 'handoff' | 'ai'
export type SaveAs = 'interest' | 'budget' | 'showroom' | 'preferredTime' | 'note'

export interface StepOption {
  label: string
  /** The option in Chinese (2026-11-11, mig 20261111130000); empty = the English one. */
  labelZh?: string
  /** A step's id, or '' — End here. */
  next: string
  endMsg?: string
  endMsgZh?: string
  /**
   * Other replies sent first, in order: "Send a message" steps whose words go out (their own Goes to not followed)
   * before the option goes on to `next` (2026-10-29, mig 20261029150010). On a question that takes more than one they
   * are the option's replies, and `next` stays ''.
   */
  also?: string[]
}

export interface TemplateStep {
  id: string
  kind: StepKind
  name?: string
  text: string
  /**
   * The step's words in Chinese, beside the English (2026-11-11 — the user: "做中英对照的画面，内容由客服去写"; mig
   * 20261111130000). The customer gets their language (`tr`); an empty box is filled by the other one.
   */
  textZh?: string
  buttons?: StepOption[]
  next?: string | null
  endMsg?: string
  endMsgZh?: string
  saveAs?: SaveAs | null
  retryText?: string
  retryTextZh?: string
  /** '1'…'5'; null = no limit. */
  retryMax?: string | null
  /** 'person' | '' (end) | a step's id. */
  failNext?: string | null
  /** A question the customer may answer with more than one option: it comes back until they tap `doneLabel`. */
  multi?: boolean
  /** The finish button of such a question ("That's all"), 20 characters at most. */
  doneLabel?: string
  doneLabelZh?: string
  /** What it says when it comes back; empty = 'Anything else? Pick another, or tap "That's all".' */
  againText?: string
  againTextZh?: string
  /** A ‹ Back button: the customer may go back to the step that waited before this one (mig 20261102180000). */
  back?: boolean
  pos?: { x: number; y: number }
  lib?: { id: string; ver: number }
  /**
   * A photo or file sent just before the step's words (2026-11-02, the v2 handoff's *Attach photo or file*; mig
   * 20261102120000): the object in `lead-media` under chat/tpl/.
   */
  file?: StepFile | null
  /**
   * Photos, videos, PDFs and other files sent in this order before the step’s words, 10 at most (2026-11-11, mig
   * 20261111130000). A step saved before keeps its one `file` until it is edited.
   */
  files?: StepFile[]
}

export interface StepFile { path: string; name: string; mime: string; size: number }

/** A step sends this many files at most, each up to 25 MB. */
export const FILES_MAX = 10
/** A step's files in their order: `files`, else the one `file` of a step saved before them. Twin of lead_flow_say_file. */
export function filesOf(s: Pick<TemplateStep, 'files' | 'file'>): StepFile[] {
  if (s.files?.length) return s.files.slice(0, FILES_MAX)
  return s.file ? [s.file] : []
}

/** The customer's language for a template: English or Chinese. */
export type Lang = 'en' | 'zh'
const CJK = /[\u3400-\u9fff]/
/**
 * Which language a customer writes — twin of lead_flow_lang: the customer panel's Language first (Mandarin, English),
 * else their latest message with words in it: a Chinese character → zh, else en. Digits, emoji and files do not decide.
 */
export function langOf(messages: string[], language = ''): Lang {
  if (language === 'Mandarin') return 'zh'
  if (language === 'English') return 'en'
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (/^\[[A-Za-z ]+\]/.test(m) || !/[A-Za-z\u3400-\u9fff]/.test(m)) continue
    return CJK.test(m) ? 'zh' : 'en'
  }
  return 'en'
}
/** A box's words in the customer's language, the other language's when it is empty. Twin of lead_flow_t. */
export function tr(o: object, key: string, lang: Lang): string {
  const w = o as Record<string, unknown>
  const en = typeof w[key] === 'string' ? (w[key] as string) : ''
  const zh = typeof w[key + 'Zh'] === 'string' ? (w[key + 'Zh'] as string) : ''
  if (!zh.trim()) return en
  if (!en.trim() || lang === 'zh') return zh
  return en
}

export interface ReplyTemplate {
  id: string
  name: string
  description: string
  endMsg: string
  endMsgZh?: string
  steps: TemplateStep[]
  brandId: string | null
  triggerKind: string
  triggerValue: string
  active: boolean
  updatedAt: string
}

export interface LibraryItem {
  id: string
  kind: 'step' | 'flow'
  name: string
  description: string
  ver: number
  steps: TemplateStep[]
  usedIn: Array<{ flowId: string; flowName: string; steps: string[]; outdated: number }>
  updatedByName?: string
  updatedAt?: string
}

export type Reply = 'cs' | 'ai' | string

export interface ReplyRules {
  ads: Array<{ id: string; adId: string; when: 'any' | 'open' | 'closed'; reply: Reply }>
  pages: Array<{ brandId: string; channel: 'messenger' | 'instagram'; work: Reply; after: Reply }>
}

/** The handoff's six step types: its words, its short tag, and its colour token (globals.css `--lv-k-*`). */
export const KINDS: ReadonlyArray<{ kind: StepKind; label: string; hint: string; short: string; tone: string }> = [
  { kind: 'question', label: 'Taps an option', hint: 'Up to 13 choices', short: 'Options', tone: '--lv-accent-text' },
  { kind: 'text', label: 'Types an answer', hint: 'Saved to the card', short: 'Text', tone: '--lv-k-text' },
  { kind: 'phone', label: 'Gives a phone', hint: 'Fills the Phone card', short: 'Phone', tone: '--lv-green' },
  { kind: 'message', label: 'Send a message', hint: 'No reply needed · then ends here, or goes on to another step', short: 'Message', tone: '--lv-k-msg' },
  { kind: 'handoff', label: 'Goes to a person', hint: 'Waits in the Inbox · can still send a message', short: 'Person', tone: '--lv-ink' },
  { kind: 'ai', label: 'Goes to AI Agent', hint: 'AI drafts from here (copilot)', short: 'AI', tone: '--lv-k-ai' },
]
export const kindOf = (k: StepKind) => KINDS.find(x => x.kind === k) ?? KINDS[0]

export const SAVE_AS: ReadonlyArray<{ v: SaveAs; l: string }> = [
  { v: 'interest', l: 'Interest' }, { v: 'budget', l: 'Budget' }, { v: 'showroom', l: 'Showroom' }, { v: 'preferredTime', l: 'Date' }, { v: 'note', l: 'Note' },
]

export const RETRY_PHONE = 'Sorry, that doesn’t look like a phone number. Please reply with numbers only, for example 012-345 6789.'

/** What is wrong with these steps, or null. Twin of lead_template_problem. */
export function templateProblem(steps: TemplateStep[]): string | null {
  if (!Array.isArray(steps) || steps.length === 0) return 'A template needs at least one step.'
  if (steps.length > 40) return 'A template has 40 steps at most.'
  const ids: string[] = []
  for (const s of steps) {
    if (!s.id || !/^[a-z0-9_-]{1,20}$/.test(s.id)) return 'Every step needs an id.'
    if (ids.includes(s.id)) return `Two steps share the id ${s.id}.`
    ids.push(s.id)
  }
  for (const s of steps) {
    const n = s.name || `Step ${ids.indexOf(s.id) + 1}`
    if (!KINDS.some(k => k.kind === s.kind)) return 'A step is an option, an answer, a phone, a message, a person or the AI Agent.'
    if ((s.name ?? '').length > 40) return `${n}: a name is 40 characters at most.`
    if ((s.text ?? '').length > 1000 || (!['handoff', 'ai'].includes(s.kind) && !s.text?.trim() && !s.textZh?.trim())) return `${n} says nothing yet — write its message.`
    if ([s.endMsg, s.retryText, s.textZh, s.endMsgZh, s.retryTextZh, s.againTextZh].some(x => (x ?? '').length > 1000)) return `${n}: a message is 1,000 characters at most.`
    if ((s.files ?? []).length > FILES_MAX) return `${n}: a step sends ${FILES_MAX} files at most.`
    if ((s.files ?? []).some(f => !/^chat\/tpl\/[0-9a-f-]{36}\/[^/]+$/.test(f?.path ?? ''))) return `${n}: a file is still uploading.`
    if (s.retryMax != null && !/^[1-5]$/.test(s.retryMax)) return `${n}: ask again 1 to 5 times, or without a limit.`
    if (s.failNext != null && !['', 'person'].includes(s.failNext) && !ids.includes(s.failNext)) return `${n}: still wrong goes to a person, the end or a step.`
    if (s.kind === 'question') {
      const b = s.buttons ?? []
      if (b.length === 0) return `${n} needs at least one option.`
      if (b.length > 13) return `${n}: Messenger shows 13 options at most.`
      for (const o of b) {
        if ((!o.label.trim() && !o.labelZh?.trim()) || o.label.length > OPTION_MAX || (o.labelZh ?? '').length > OPTION_MAX) return `${n}: an option says 1 to ${OPTION_MAX} characters.`
        if ((o.endMsgZh ?? '').length > 1000) return `${n}: a message is 1,000 characters at most.`
        if (o.next !== '' && !ids.includes(o.next)) return `${n}: every option goes to a step, or ends.`
        if (s.multi && o.next) return `${n}: on a question that takes more than one, an option's replies are its messages.`
        const also = o.also ?? []
        if (also.length > ALSO_MAX) return `${n}: an option sends ${ALSO_MAX} more messages at most.`
        if (new Set(also).size !== also.length) return `${n}: an option sends each reply once.`
        for (const a of also) {
          const t = steps.find(x => x.id === a)
          if (!t || a === s.id) return `${n}: an option's replies are steps of this template.`
          if (t.kind !== 'message') return `${n}: an option's other replies are "Send a message" steps.`
        }
      }
      if ((s.doneLabel ?? '').length > 20 || (s.doneLabelZh ?? '').length > 20) return `${n}: the finish button says 20 characters at most.`
      if ((s.againText ?? '').length > 1000) return `${n}: a message is 1,000 characters at most.`
      if (s.multi && s.next && !ids.includes(s.next)) return `${n}: "${doneOf(s)}" goes to a step that is not there.`
    } else if (s.next && !ids.includes(s.next)) return `${n} goes to a step that is not there.`
  }
  return null
}

export interface StepRow {
  /** The option's index, or -1 for a step's one way on (on a question that takes more than one, its finish button). */
  i: number
  label: string
  next: string
  /** Other replies sent first (an option's `also`). */
  also?: string[]
}

/** An option sends this many other replies at most. */
export const ALSO_MAX = 5
/** A question's finish button, as it reads to the customer. */
export function doneOf(s: Pick<TemplateStep, 'doneLabel' | 'doneLabelZh'>, lang: Lang = 'en'): string {
  // An empty box is filled by the other language (mig 20261112100000), then the default.
  return lang === 'zh' ? s.doneLabelZh?.trim() || s.doneLabel?.trim() || '就这些' : s.doneLabel?.trim() || s.doneLabelZh?.trim() || "That's all"
}
/** What a question that takes more than one says when it comes back. */
export function againOf(s: Pick<TemplateStep, 'againText' | 'againTextZh' | 'doneLabel' | 'doneLabelZh'>, lang: Lang = 'en'): string {
  return tr(s, 'againText', lang).trim()
    || (lang === 'zh' ? `还有别的吗？再选一个，或点“${doneOf(s, lang)}”。` : `Anything else? Pick another, or tap "${doneOf(s, lang)}".`)
}
/** An option's words as a customer in that language gets them. */
export const labelOf = (b: StepOption, lang: Lang = 'en'): string => tr(b, 'label', lang)
/** Does an answer say this option, in either language? Twin of lead_flow_is. */
export function saysOption(answer: string, b: StepOption): boolean {
  const a = answer.trim().toLowerCase()
  return !!a && (a === b.label.trim().toLowerCase() || a === (b.labelZh ?? '').trim().toLowerCase())
}

/** A card's rows: each option, or one line saying what the customer does, with where it goes. */
export function rowsOf(s: TemplateStep): StepRow[] {
  if (s.kind === 'question') {
    const rows: StepRow[] = (s.buttons ?? []).map((b, i) => ({ i, label: labelOf(b), next: b.next, also: b.also ?? [] }))
    // A question that takes more than one goes on by its finish button.
    return s.multi ? [...rows, { i: -1, label: doneOf(s), next: s.next ?? '' }] : rows
  }
  if (s.kind === 'handoff' || s.kind === 'ai') return []
  const label = s.kind === 'text' ? 'Types an answer…' : s.kind === 'phone' ? 'Gives a phone number' : 'Moves on, no reply'
  return [{ i: -1, label, next: s.next ?? '' }]
}

export const CARD_W = 230
const COL_GAP = 70
const ROW_GAP = 30

/** How many lines words take in a column about this many characters wide (each line of the text, wrapped). */
function wrapped(text: string, perLine: number): number {
  return Math.max(1, text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil([...l].length / perLine)), 0))
}

/**
 * A card's height on the canvas, roughly as drawn: head, the whole message, every option wrapped — the card grows with
 * its words (2026-10-29 — the user: "mind map 图，如果文字太多，它随之变大"). Tidy up spaces the cards by it.
 */
export function cardHeight(s: TemplateStep): number {
  const lines = s.text?.trim() ? wrapped(s.text.trim(), 32) : 1
  const rows = rowsOf(s)
  const rowsH = rows.length ? rows.reduce((h, r) => h + Math.max(22, 6 + wrapped(r.label || '—', 24) * 16) + 4, 0) : 26
  return 36 + lines * 17 + 14 + rowsH + 12
}

/** A list with one item moved from one place to another (an option dragged by its grip). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** "Tidy up": each step in the column of its first path from the start, top to bottom in the order they are reached. */
export function tidy(steps: TemplateStep[]): TemplateStep[] {
  if (steps.length === 0) return steps
  const col = new Map<string, number>()
  const order: string[] = []
  const queue = [steps[0].id]
  col.set(steps[0].id, 0)
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    const s = steps.find(x => x.id === id)
    if (!s) continue
    const outs = [...rowsOf(s).flatMap(r => [...(r.also ?? []), r.next]), s.kind === 'phone' && s.failNext && s.failNext !== 'person' ? s.failNext : '']
    for (const n of outs) if (n && !col.has(n) && steps.some(x => x.id === n)) { col.set(n, col.get(id)! + 1); queue.push(n) }
  }
  let last = Math.max(0, ...col.values())
  for (const s of steps) if (!col.has(s.id)) { col.set(s.id, ++last); order.push(s.id) }
  const y = new Map<number, number>()
  const pos = new Map<string, { x: number; y: number }>()
  for (const id of order) {
    const s = steps.find(x => x.id === id)!
    const c = col.get(id)!
    const top = y.get(c) ?? 0
    pos.set(id, { x: 40 + c * (CARD_W + COL_GAP), y: 40 + top })
    y.set(c, top + cardHeight(s) + ROW_GAP)
  }
  return steps.map(s => ({ ...s, pos: pos.get(s.id) }))
}

/** Every step placed: those without a place are tidied in with the rest. */
export function placed(steps: TemplateStep[]): TemplateStep[] {
  return steps.every(s => s.pos) ? steps : tidy(steps)
}

/** A fresh id not yet in the template. */
export function freshId(steps: Array<Pick<TemplateStep, 'id'>>): string {
  for (let n = steps.length + 1; ; n++) if (!steps.some(s => s.id === `s${n}`)) return `s${n}`
}

/** A new step as "+" on an End row makes it: a message named after the option, placed right of the card. */
export function stepAfter(steps: TemplateStep[], from: TemplateStep, label: string): TemplateStep {
  const p = from.pos ?? { x: 40, y: 40 }
  return { id: freshId(steps), kind: 'message', name: label.slice(0, 40), text: '', next: '', pos: { x: p.x + CARD_W + COL_GAP, y: p.y } }
}

// ── Test as customer (twin of the runner) ──

const CN: Readonly<Record<string, string>> = { 零: '0', 〇: '0', 一: '1', 幺: '1', 二: '2', 两: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9' }
/** Full-width digits and Chinese numerals as digits, so 〇一二三四五六七八九 and ０１２ read as a number. */
export function normDigits(v: string): string {
  return v.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[零〇一幺二两三四五六七八九]/g, c => CN[c] ?? c)
}

/** The ‹ Back button (a Messenger quick reply), and the words a customer may type for it — twin of lead_flow_on_message. */
export const BACK_LABEL = '‹ Back'
export const BACK_LABEL_ZH = '‹ 返回'
export const backLabel = (lang: Lang): string => (lang === 'zh' ? BACK_LABEL_ZH : BACK_LABEL)
const BACK_WORDS = ['‹ back', '‹ 返回', 'back', '返回', '上一步', 'kembali']
export function isBack(answer: string): boolean {
  return BACK_WORDS.includes(answer.trim().toLowerCase())
}

/**
 * Does the customer ask for a person (客服, 真人, customer service, a real person, khidmat pelanggan …)? Then no template or
 * AI answers: the chat waits for CS. Twin of lead_asks_for_person (mig 20261102190000).
 */
const ASKS_FOR_PERSON = new RegExp([
  '客服|真人|人工|找人|转人工|轉人工|联系人员|聯繫人員',
  '\\bcustomer (service|support|care)\\b', '\\breal (person|people|human)\\b', '\\bhuman\\b', '\\blive (agent|chat|person)\\b',
  '\\b(talk|speak|chat) (to|with) (a |an |your |someone|somebody|person|people|human|agent|staff|sales)', '\\bcustomer servise\\b',
  '\\bkhidmat pelanggan\\b', '\\borang sebenar\\b', '\\b(cakap|bercakap) dengan (orang|staf|ejen)\\b',
].join('|'))
export function asksForPerson(text: string): boolean {
  return ASKS_FOR_PERSON.test(text.toLowerCase())
}

export interface Said { from: 'bot' | 'customer' | 'system'; text: string; buttons?: string[]; file?: StepFile }

export interface Walk {
  said: Said[]
  /** The step waiting on the customer, or null when it ended. */
  waiting: string | null
  tries: number
  ended: 'done' | 'person' | 'ai' | 'stopped' | null
  /** The options picked so far on a question that takes more than one (lead_contacts.flow_picked). */
  picked?: number[]
  /** The steps that waited in this run, oldest first, for ‹ Back (lead_contacts.flow_trail). */
  trail?: string[]
  /** The customer's language (Test as customer's EN / ZH). */
  lang?: Lang
}

const NUMBERS = /^\s*\d{1,2}((\s*([,，、/&+]|和|及|and)\s*|\s+)\d{1,2})*\s*$/i

const OPTION_WORD = '(?:option|opt|choice|pilihan|方案|选项|選項)'
const AS_OPTION = new RegExp('^(?:i\\s*(?:want|choose|pick|prefer|like|would like)\\s+|我?(?:想|要|选|選)*\\s*)' + OPTION_WORD + '\\s*[:：#.-]?\\s*(\\d{1,2})(?!\\d)([\\s\\S]*)$', 'i')
const ANOTHER = new RegExp('(or|and|vs|[&+/,，、和跟或]|还是|還是|' + OPTION_WORD + ')\\s*(?:' + OPTION_WORD + ')?\\s*[:：#.-]?\\s*\\d{1,2}(?!\\d)', 'i')
/**
 * A number said as an option — Option 1, 方案一, 1️⃣, 1., 选2, 第二个 — as the number alone; anything else as it came. Twin of
 * lead_flow_typed (mig 20261223100000): "option 1 or 2?" and "No. 12, Jalan …" stay with Customer Service.
 */
export function typedNumber(answer: string): string {
  const v = normDigits(answer).replace(/[\uFE0F\u20E3*_]/g, '').trim()
  const m = AS_OPTION.exec(v)
  if (m) return ANOTHER.test(m[2]) ? answer : m[1]
  const n = /^(?:我?(?:选择|選擇|选|選)\s*第?|第)\s*(\d{1,2})\s*(?:个|個|号|號|项|項)?(?:方案|选项|選項)?\s*[.。!！]*$/.exec(v)
    ?? /^(?:[(（]|#|no\.\s*|number\s+|nombor\s+)?\s*(\d{1,2})\s*[.)）、。!！]*$/i.exec(v)
  return n?.[1] ?? answer
}

/**
 * Which options an answer picks — twin of lead_flow_question: an option's words, the finish button (a question that
 * takes more than one), else numbers as `shown` (the list last sent) numbers them; one only where it takes one.
 * Null: none of those.
 */
export function answerPicks(s: TemplateStep, answer: string, shown: string[]): { picks: number[]; finish: boolean } | null {
  const opts = s.buttons ?? []
  const dones = [doneOf(s, 'en').toLowerCase(), doneOf(s, 'zh').toLowerCase()]
  const a = answer.trim().toLowerCase()
  if (s.multi && dones.includes(a)) return { picks: [], finish: true }
  const byWords = opts.findIndex(b => saysOption(answer, b))
  if (byWords >= 0) return { picks: [byWords], finish: false }
  const norm = normDigits(typedNumber(answer))
  if (!NUMBERS.test(norm)) return null
  const picks: number[] = []
  let finish = false
  for (const m of norm.match(/\d+/g) ?? []) {
    const k = Number(m)
    const label = k >= 1 ? shown[k - 1] : undefined
    if (label === undefined) continue
    if (s.multi && dones.includes(label.trim().toLowerCase())) { finish = true; continue }
    const i = opts.findIndex(b => saysOption(label, b))
    if (i >= 0 && !picks.includes(i)) picks.push(i)
  }
  const kept = s.multi ? picks : picks.slice(0, 1)
  return kept.length || finish ? { picks: kept, finish } : null
}

function endWith(t: { endMsg: string; endMsgZh?: string }, own: string | undefined, said: Said[], lang: Lang) {
  const msg = own?.trim() || tr(t, 'endMsg', lang).trim()
  if (msg) said.push({ from: 'bot', text: msg })
  said.push({ from: 'system', text: own?.trim() ? 'End · closing message (step)' : msg ? 'End · closing message (template)' : 'End' })
}

/**
 * Whether a waiting step offers ‹ Back: it has Back on, it is not the first step, and another step waited before it in
 * this run. Twin of lead_flow_buttons. `trail` may already end with the step itself.
 */
export function hasBack(t: Pick<ReplyTemplate, 'steps'>, s: Pick<TemplateStep, 'id' | 'back'>, trail: string[]): boolean {
  return !!s.back && s.id !== t.steps[0]?.id && trail.some(x => x !== s.id)
}

/** Send from a step on. Twin of lead_flow_send. */
export function walkFrom(t: Pick<ReplyTemplate, 'steps' | 'endMsg' | 'endMsgZh'>, from: string, before: Said[] = [], trail: string[] = [], lang: Lang = 'en'): Walk {
  const said = [...before]
  let at: string | null | undefined = from
  for (let hops = 0; hops < 40; hops++) {
    const s = t.steps.find(x => x.id === at)
    if (!s) return { said, waiting: null, tries: 0, ended: 'done', lang }
    for (const file of filesOf(s)) said.push({ from: 'bot', text: '', file })
    const waits = s.kind === 'question' || s.kind === 'phone' || s.kind === 'text'
    // Twin of lead_flow_buttons: the options, then ‹ Back when something waited before this step in the run.
    const back = waits && hasBack(t, s, trail)
    const opts = s.kind === 'question' ? (s.buttons ?? []).map(b => labelOf(b, lang)) : undefined
    const buttons = back ? [...(opts ?? []), backLabel(lang)] : opts
    const text = tr(s, 'text', lang)
    if (text.trim()) said.push({ from: 'bot', text, buttons })
    if (waits) return { said, waiting: s.id, tries: 0, ended: null, trail: s.id === t.steps[0]?.id ? [s.id] : [...trail, s.id], lang }
    if (s.kind === 'handoff' || s.kind === 'ai') {
      said.push({ from: 'system', text: s.kind === 'ai' ? 'Goes to the AI Agent · it reads the chat and answers from here' : 'Goes to a person · waits in the Inbox' })
      return { said, waiting: null, tries: 0, ended: s.kind === 'ai' ? 'ai' : 'person', lang }
    }
    if (!s.next) { endWith(t, tr(s, 'endMsg', lang), said, lang); return { said, waiting: null, tries: 0, ended: 'done', lang } }
    at = s.next
  }
  return { said, waiting: null, tries: 0, ended: 'done', lang }
}

/** The customer answered. Twin of lead_flow_on_message. */
export function walkAnswer(t: Pick<ReplyTemplate, 'steps' | 'endMsg' | 'endMsgZh'>, w: Walk, answer: string): Walk {
  const t0 = t
  const lang = w.lang ?? 'en'
  const said: Said[] = [...w.said, { from: 'customer', text: answer }]
  const s = t.steps.find(x => x.id === w.waiting)
  if (!s) return { said, waiting: null, tries: 0, ended: 'stopped', lang }
  // A tapped or typed option of the waiting question is that option, whatever its words — "Talk to Person" included
  // (mig 20261112110000).
  const isOption = s.kind === 'question' && (s.buttons ?? []).some(b => saysOption(answer, b))
  if (!isOption && asksForPerson(answer)) {
    said.push({ from: 'system', text: 'Asked for a person · goes to a person' })
    return { said, waiting: null, tries: 0, ended: 'person', lang }
  }
  const trail = w.trail ?? []
  if (s.back && isBack(answer) && trail.length > 1 && trail[trail.length - 1] === s.id) {
    said.push({ from: 'system', text: 'Back to the question before' })
    return walkFrom(t, trail[trail.length - 2], said, trail.slice(0, -2), lang)
  }
  let next: string | null = null
  let end: string | undefined
  if (s.kind === 'question') {
    const shown = [...w.said].reverse().find(x => x.from === 'bot' && x.buttons)?.buttons ?? (s.buttons ?? []).map(b => labelOf(b, lang))
    const hit = answerPicks(s, answer, shown)
    const sayAlso = (ids: string[] | undefined) => {
      for (const id of ids ?? []) {
        const t = t0.steps.find(x => x.id === id)
        if (!t) continue
        for (const file of filesOf(t)) said.push({ from: 'bot', text: '', file })
        const text = tr(t, 'text', lang)
        if (text.trim()) said.push({ from: 'bot', text })
      }
    }
    if (hit && !s.multi) {
      const o = s.buttons![hit.picks[0]]
      sayAlso(o.also)
      next = o.next
      end = tr(o, 'endMsg', lang)
    } else if (hit) {
      const had = [...(w.picked ?? [])]
      for (const i of hit.picks) {
        if (had.includes(i)) continue
        sayAlso(s.buttons![i].also)
        had.push(i)
      }
      if (s.saveAs && hit.picks.length) said.push({ from: 'system', text: `Saved to ${SAVE_AS.find(x => x.v === s.saveAs)?.l ?? s.saveAs}: ${had.map(i => labelOf(s.buttons![i], lang)).join(', ')}` })
      const left = (s.buttons ?? []).map((b, i) => ({ b, i })).filter(x => !had.includes(x.i)).map(x => labelOf(x.b, lang))
      if (!hit.finish && left.length) {
        said.push({ from: 'bot', text: againOf(s, lang), buttons: [...left, doneOf(s, lang)] })
        return { said, waiting: s.id, tries: 0, ended: null, picked: had, trail, lang }
      }
      next = s.next ?? ''
      end = tr(s, 'endMsg', lang)
    }
  } else if (s.kind === 'text') {
    next = s.next ?? ''
    end = tr(s, 'endMsg', lang)
    if (s.saveAs) said.push({ from: 'system', text: `Saved to ${SAVE_AS.find(x => x.v === s.saveAs)?.l ?? s.saveAs}` })
  } else if (s.kind === 'phone') {
    const phone = findPhone(normDigits(answer))
    if (phone) { next = s.next ?? ''; end = tr(s, 'endMsg', lang); said.push({ from: 'system', text: 'Phone saved to the card' }) }
    else if (tr(s, 'retryText', lang).trim()) {
      if (s.retryMax == null || w.tries < Number(s.retryMax)) {
        said.push({ from: 'bot', text: tr(s, 'retryText', lang) })
        return { said, waiting: s.id, tries: w.tries + 1, ended: null, trail, lang }
      }
      if ((s.failNext ?? 'person') === 'person') { said.push({ from: 'system', text: 'Still not a phone · goes to a person' }); return { said, waiting: null, tries: 0, ended: 'person', lang } }
      next = s.failNext ?? ''
    }
  }
  if (next === null) { said.push({ from: 'system', text: 'Typed their own answer · the template stops for CS' }); return { said, waiting: null, tries: 0, ended: 'stopped', lang } }
  if (next === '') { endWith(t, end, said, lang); return { said, waiting: null, tries: 0, ended: 'done', lang } }
  return walkFrom(t, next, said, trail, lang)
}

// ── The library ──

/** What "Save to library" keeps of a step — or, with the steps after it, the chain it starts — as the library's own s1, s2 … */
export function toLibrary(steps: TemplateStep[], from: string, withAfter: boolean): TemplateStep[] {
  const chain: TemplateStep[] = []
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id) || chain.length >= 40) return
    const s = steps.find(x => x.id === id)
    if (!s) return
    seen.add(id)
    chain.push(s)
    if (withAfter) for (const r of rowsOf(s)) for (const n of [...(r.also ?? []), r.next]) if (n) walk(n)
  }
  walk(from)
  const ids = new Map(chain.map((s, i) => [s.id, `s${i + 1}`]))
  const to = (n: string | null | undefined) => (n && ids.has(n) ? ids.get(n)! : '')
  return chain.map(s => {
    const rest: TemplateStep = { ...s }
    delete rest.pos
    delete rest.lib
    return {
      ...rest,
      id: ids.get(s.id)!,
      ...(s.kind === 'question' ? { buttons: (s.buttons ?? []).map(b => ({ ...b, next: to(b.next), ...(b.also ? { also: b.also.map(to).filter(Boolean) } : {}) })), next: to(s.next) } : { next: to(s.next) }),
      ...(s.failNext && s.failNext !== 'person' ? { failNext: to(s.failNext) } : {}),
    }
  })
}

/** An item's steps copied into a template: fresh ids, linked to the item, placed from `at` down. */
export function fromLibrary(steps: TemplateStep[], item: Pick<LibraryItem, 'id' | 'ver' | 'steps'>, at: { x: number; y: number }): TemplateStep[] {
  const taken: Array<Pick<TemplateStep, 'id'>> = [...steps]
  const ids = new Map<string, string>()
  for (const s of item.steps) { const id = freshId(taken); ids.set(s.id, id); taken.push({ id }) }
  const to = (n: string | null | undefined) => (n && ids.has(n) ? ids.get(n)! : '')
  let y = at.y
  return item.steps.map(s => {
    const copy: TemplateStep = {
      ...s,
      id: ids.get(s.id)!,
      ...(s.kind === 'question' ? { buttons: (s.buttons ?? []).map(b => ({ ...b, next: to(b.next), ...(b.also ? { also: b.also.map(to).filter(Boolean) } : {}) })), next: to(s.next) } : { next: to(s.next) }),
      ...(s.failNext && s.failNext !== 'person' ? { failNext: to(s.failNext) } : {}),
      pos: { x: at.x, y },
      lib: { id: item.id, ver: item.ver },
    }
    y += cardHeight(copy) + ROW_GAP
    return copy
  })
}

/**
 * A linked step brought up to the library's version — the twin of lead_library_push (mig 20261102120000): the library's
 * type, name, message, file, options' words and extras; the template's own way on kept (where it and each option go,
 * what each option also sends, its closing messages, its place).
 */
export function updateFromLibrary(step: TemplateStep, item: Pick<LibraryItem, 'id' | 'ver' | 'steps'>): TemplateStep {
  const src = item.steps[0]
  if (!src) return step
  const buttons = src.kind === 'question'
    ? (src.buttons ?? []).map((b, i) => {
        const own = step.buttons?.[i]
        const o: StepOption = { ...b, next: own?.next ?? '' }
        delete o.also
        delete o.endMsg
        delete o.endMsgZh
        if (own?.also) o.also = own.also
        if (own?.endMsg) o.endMsg = own.endMsg
        if (own?.endMsgZh) o.endMsgZh = own.endMsgZh
        return o
      })
    : undefined
  const out: TemplateStep = { ...step, kind: src.kind, name: src.name, text: src.text, lib: { id: item.id, ver: item.ver } }
  for (const k of ['textZh', 'file', 'files', 'saveAs', 'retryText', 'retryTextZh', 'retryMax', 'multi', 'doneLabel', 'doneLabelZh', 'againText', 'againTextZh', 'buttons'] as const) delete out[k]
  return {
    ...out,
    ...(src.textZh ? { textZh: src.textZh } : {}), ...(src.files?.length ? { files: src.files } : {}),
    ...(src.retryTextZh ? { retryTextZh: src.retryTextZh } : {}), ...(src.doneLabelZh ? { doneLabelZh: src.doneLabelZh } : {}),
    ...(src.againTextZh ? { againTextZh: src.againTextZh } : {}),
    ...(src.file ? { file: src.file } : {}), ...(src.saveAs ? { saveAs: src.saveAs } : {}), ...(src.retryText ? { retryText: src.retryText } : {}),
    ...(src.retryMax ? { retryMax: src.retryMax } : {}), ...(src.multi ? { multi: src.multi } : {}), ...(src.doneLabel ? { doneLabel: src.doneLabel } : {}),
    ...(src.againText ? { againText: src.againText } : {}), ...(buttons ? { buttons } : {}),
  }
}

/** "Used by …" as the reference writes it (the templates' list and the editor's head): where the reply rules run it. */
export function usedBy(templateId: string, rules: ReplyRules, brandName: (id: string) => string, adName: (id: string) => string): string {
  const where: string[] = []
  for (const p of rules.pages) {
    const ch = p.channel === 'instagram' ? 'Instagram' : 'Messenger'
    if (p.work === templateId && p.after === templateId) where.push(`${brandName(p.brandId)} ${ch}`)
    else if (p.work === templateId) where.push(`${brandName(p.brandId)} ${ch} working hours`)
    else if (p.after === templateId) where.push(`${brandName(p.brandId)} ${ch} after hours`)
  }
  const ads = [...new Set(rules.ads.filter(a => a.reply === templateId).map(a => a.adId))]
  for (const id of ads) where.push(`${adName(id)} ad`)
  return where.length ? where.join(' · ') : 'Not used yet'
}

/** "Runs on …": where the reply rules start a template, in words. */
export function runsOn(templateId: string, rules: ReplyRules, brandName: (id: string) => string, adName: (id: string) => string): string {
  const where: string[] = []
  for (const p of rules.pages) {
    const ch = p.channel === 'instagram' ? 'Instagram' : 'Messenger'
    if (p.work === templateId && p.after === templateId) where.push(`${brandName(p.brandId)} ${ch}`)
    else if (p.work === templateId) where.push(`${brandName(p.brandId)} ${ch} · working hours`)
    else if (p.after === templateId) where.push(`${brandName(p.brandId)} ${ch} · after hours`)
  }
  for (const a of rules.ads) if (a.reply === templateId) where.push(`ad “${adName(a.adId)}”${a.when === 'open' ? ' · working hours' : a.when === 'closed' ? ' · after hours' : ''}`)
  return where.length ? `Runs on ${where.join(', ')}` : 'Not used by any reply rule yet'
}

/** Reply templates' right panel (Edit step / Test as customer): its width, dragged by its left edge (2026-10-28). */
/**
 * An option's words, at most (mig 20261029100010 — the user: "button 不要限制字数"). Messenger's button shows 20 of them;
 * a longer option is written in full in the message too (lib/leads/messenger.ts `messageOf`).
 */
export const OPTION_MAX = 200

export const SIDE_W = { start: 360, min: 300, max: 720 }
export function clampSide(w: number): number {
  return Number.isFinite(w) ? Math.round(Math.min(SIDE_W.max, Math.max(SIDE_W.min, w))) : SIDE_W.start
}
