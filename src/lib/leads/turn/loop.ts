// Lead View › AI Agent, one message answered (2027-01-02, PR 4 of its plan): who does what, and when it stops. Claude decides what to look up
// and writes; code runs the look-ups, checks the reply, and hands the chat to a person whenever there is no good one. Claude, the clock and the
// products are handed in, so every ending can be tried (loop.test.ts). Nothing here reads the database or sends a message.

import type Anthropic from '@anthropic-ai/sdk'
import type { CustomerFacts } from '../ai'
import type { Catalogue } from '../lookups/catalogue'
import { TOOLS, toolOf, type Media } from '../lookups/list'
import { adWords, look, wordsOf } from '../lookups/tools'
import { checkReply, filesOf, namedIn, type Fault, type Gap, type Look, type Reply, type Traced } from './check'
import { LOOKS_MAX, readReply, turnPrompt, type Rules } from './rules'
import { readSeen, type Seen, type SeenTurn } from './see'
import { SHOWS, type Hand, type Stop } from './why'
import { HANDED, asksIfAi, langOf, lastWords, mustHand } from './words'

export type Message = Anthropic.Beta.Messages.BetaMessageParam
export type Block = Anthropic.Beta.Messages.BetaContentBlock
/** What one call used, in tokens: read fresh, kept for the next calls (five minutes, one hour), read from what was kept, written. */
export interface Tokens { fresh: number; kept5: number; kept60: number; read: number; out: number }
export type Said = { ok: true; content: Block[]; stop: string | null; tokens: Tokens; cost: number; model: string } | { ok: false; why: 'down' | 'slow' | 'declined'; words: string }
/** One call to Claude, done within `left` milliseconds or given up. */
export type Ask = (messages: Message[], left: number) => Promise<Said>

export interface TurnIn {
  cat: Catalogue
  rules: Rules
  customer: CustomerFacts | null
  /** The ad they came from, by Meta's number. One nobody said what it is about is not spoken of. */
  ad?: string | null
  turns: SeenTurn[]
  /** The photos of the customer's last message, not looked at yet: how many, and the call that looks at them. */
  photos?: { count: number; see: (left: number) => Promise<Said> } | null
  /** The spending limit already reached: Claude is not asked. */
  spent: 'day' | 'month' | null
  ask: Ask
  now?: () => number
}
export interface Answered {
  /** What goes to the customer. */
  reply: string
  buttons: string[]
  media: Media[]
  /** What the customer's new photos show. */
  photos: Seen[]
  /** Why a person takes over; null: nobody needs to. */
  handed: Hand | Stop | null
  /** For the colleague. */
  note: string
  looks: Array<Look & { ms: number }>
  /** What the check stopped, oldest first. */
  stopped: Array<{ reply: string; faults: Fault[] }>
  traced: Traced[]
  used: string[]
  missing: Gap[]
  tokens: Tokens
  cost: number
  /** How often Claude was asked, and which one answered last. */
  asked: number
  model: string
  ms: number
  /** What Claude's side said when it did not answer. */
  words: string
}

export const LIMIT_MS = 40_000
/** Five look-ups asked one at a time, an answer, and one written again. */
const ASKS_MAX = LOOKS_MAX + 3
/** Under this much time a call is not worth starting. */
const LEAST_MS = 1500

const again = (faults: Fault[]) => `The check stopped this message before it went out:\n${faults.map(f => `- ${f.why}`).join('\n')}\n\nWrite it again so that it passes, looking up what is not known yet. What cannot be said is left out, or a colleague will check it. Hand it in in the same shape.`

export async function answerTurn(t: TurnIn): Promise<Answered> {
  const now = t.now ?? Date.now, from = now(), until = from + LIMIT_MS, s = t.rules.settings
  const cat = t.cat
  const open = new Set<string>(TOOLS.filter(x => !s.toolsOff.includes(x.id)).map(x => x.id))
  const out: Answered = { reply: '', buttons: [], media: [], photos: [], handed: null, note: '', looks: [], stopped: [], traced: [], used: [], missing: [], tokens: { fresh: 0, kept5: 0, kept60: 0, read: 0, out: 0 }, cost: 0, asked: 0, model: '', ms: 0, words: '' }
  const done = (more: Partial<Answered>): Answered => ({ ...out, ...more, ms: now() - from })
  /** To a person, in code's own words. */
  const hand = (why: Hand | Stop, more: Partial<Answered> = {}) => done({ reply: HANDED[langOf(t.turns)], handed: why, ...more })

  // What code alone can tell needs no Claude.
  const last = lastWords(t.turns), must = mustHand(last)
  if (must === 'asks_if_ai' || must === 'wants_person') return hand(must)
  if (t.spent) return hand(t.spent)

  /** What a call took, added to the turn's. */
  const count = (said: Said & { ok: true }) => {
    out.model = said.model
    out.cost += said.cost
    for (const k of Object.keys(out.tokens) as Array<keyof Tokens>) out.tokens[k] += said.tokens[k]
  }
  const wordsIn = (content: Block[]) => content.flatMap(b => (b.type === 'text' ? [b.text] : [])).at(-1) ?? ''

  // A photo is looked at first, by itself: what it is decides whether the AI answers at all.
  let turns = t.turns
  if (t.photos) {
    const said = await t.photos.see(until - now())
    out.asked++
    if (!said.ok) return hand(said.why, { words: said.words })
    count(said)
    if (said.stop === 'refusal') return hand('declined')
    const seen = said.stop === 'end_turn' ? readSeen(wordsIn(said.content), t.photos.count) : null
    if (!seen) return hand('format')
    // Our own design in a picture that does not say whose it is, is ours by its name.
    out.photos = seen.map(p => (p.shows === 'furniture' && namedIn(cat.products, p.name).length ? { ...p, shows: 'ours' } : p))
    const one = out.photos.find(p => SHOWS[p.shows].person)
    if (one) return hand('photo', { note: `The customer’s photo: ${SHOWS[one.shows].name.replace(/^./, c => c.toLowerCase())}.` })
    turns = t.turns.map((x, i) => (i === t.turns.length - 1 ? { ...x, photos: out.photos } : x))
  }

  const messages: Message[] = [{ role: 'user', content: turnPrompt(t.customer, turns, new Date(from), adWords(cat, t.ad)) }]
  let kept: Reply | null = null
  for (let n = 0; n < ASKS_MAX; n++) {
    const left = until - now()
    if (left < LEAST_MS) return hand(kept?.handoff ?? 'slow')
    const said = await t.ask(messages, left)
    out.asked++
    if (!said.ok) return hand(kept?.handoff ?? said.why, { words: said.words })
    count(said)
    if (said.stop === 'refusal') return hand('declined')

    // An answer that did not fit its shape: nothing of it is used, and the same is asked again.
    if (said.stop === 'schema_enforcement_failed') continue

    if (said.stop === 'tool_use') {
      // Every call is answered, in one message, as the API wants it: run, or told why not.
      const results = said.content.flatMap((b): Anthropic.Beta.Messages.BetaToolResultBlockParam[] => {
        if (b.type !== 'tool_use') return []
        const no = (content: string) => [{ type: 'tool_result' as const, tool_use_id: b.id, content, is_error: true }]
        if (out.looks.length >= LOOKS_MAX) return no('No look-ups are left this turn. Answer with what you have, or say a colleague will check.')
        const tool = toolOf(b.name)
        if (!tool || !open.has(tool.id)) return no('There is no such look-up for this brand.')
        const at = now(), input = (b.input ?? {}) as Record<string, unknown>, answer = look(cat, tool.id, input)
        out.looks.push({ tool: tool.id, input, answer, ms: now() - at })
        return [{ type: 'tool_result', tool_use_id: b.id, content: wordsOf(answer) }]
      })
      messages.push({ role: 'assistant', content: said.content as Message['content'] }, { role: 'user', content: results })
      continue
    }

    const text = wordsIn(said.content)
    const draft = said.stop === 'end_turn' ? readReply(text) : null
    const { faults, traced } = draft ? checkReply(draft, { cat, looks: out.looks, answers: t.rules.answers, turns, internalName: s.internalName, adKind: cat.ads.find(a => a.id === t.ad)?.kind }) : { faults: [{ check: 'shape' as const, why: 'the answer was not in the fixed shape' }], traced: [] }
    if (draft && !faults.length) {
      const rest = { note: draft.note, used: draft.used, missing: draft.missing }
      // Asked whether it is an AI, the words are code's: nothing the AI writes here is as safe.
      if (draft.handoff === 'asks_if_ai' || asksIfAi(last)) return hand('asks_if_ai', rest)
      return done({ ...rest, reply: draft.reply, buttons: draft.buttons, media: filesOf(out.looks).filter((f, i, all) => draft.media.includes(f.id) && all.findIndex(x => x.id === f.id) === i), handed: draft.handoff, traced })
    }
    kept = draft ?? kept
    out.stopped.push({ reply: draft?.reply ?? text.slice(0, 2000), faults })
    if (out.stopped.length > 1) return hand(draft ? draft.handoff ?? 'check' : 'format', draft ? { note: draft.note, missing: draft.missing } : {})
    messages.push({ role: 'assistant', content: said.content as Message['content'] }, { role: 'user', content: again(faults) })
  }
  return hand('format')
}
