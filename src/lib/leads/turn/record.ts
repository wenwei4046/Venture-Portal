// Lead View › AI Agent, one message answered (2027-01-02, PR 4 of its plan): what is kept of it, without a phone number or an address, and the
// four versions it followed: the brand's rules, its lessons, the look-ups, the model. Pure.

import { TOOLS } from '../lookups/list'
import { wordsOf } from '../lookups/tools'
import type { Gap } from './check'
import type { Answered } from './loop'
import { REPLY_SCHEMA, rulesPrompt, type Rules } from './rules'
import { SEEN_SCHEMA, seePrompt } from './see'
import { APART, lineOf, type Part, type RulesBody, type Spoken, type ToolsBody } from './versions'
import { CHECKS } from './why'
import { scrub as scrubbed } from './words'

// ── What is kept ─────────────────────────────────────────────────────────────

const SHEET_LETTERS = 2400
const asked = (input: Record<string, unknown>) => Object.entries(input).filter(([, v]) => v !== '' && v !== 0 && v !== 'any').map(([k, v]) => `${k}: ${String(v)}`).join(', ')
/** `exam`: a made-up customer's message, kept with the showroom's address and its sheets whole, for the judge. */
export function recordOf(a: Answered, reads: number, saved: boolean, exam = false) {
  const scrub = exam ? (s: string) => s : scrubbed, letters = exam ? 7000 : SHEET_LETTERS
  return {
    kind: exam ? 'exam' : 'test', handed: a.handed ?? '', cost: Number(a.cost.toFixed(6)), ms: Math.round(a.ms), reads,
    told: {
      reply: scrub(a.reply), buttons: a.buttons, media: a.media.map(m => m.id), ...(exam ? { shown: a.media.map(m => `${m.kind}: ${m.shows}`) } : {}), note: scrub(a.note), used: a.used, missing: a.missing, prices: a.traced, ...(a.photos.length ? { photos: a.photos } : {}),
      looks: a.looks.map(l => ({ tool: l.tool, asked: scrub(asked(l.input)), is: l.answer.is, words: scrub(wordsOf(l.answer)).slice(0, letters) })),
      stopped: a.stopped.map(x => ({ reply: scrub(x.reply), checks: x.faults.map(f => f.check), why: x.faults.map(f => scrub(f.why)) })),
      tokens: a.tokens, asked: a.asked, model: a.model, saved, ...(a.words ? { words: a.words } : {}),
    },
  }
}
/**
 * What goes on the list of missing information: what the AI says the customer asked and nothing had, and what a look-up it made should have had.
 * That a product has no story is a look-up's own remark, and is listed once a customer wanted it.
 */
export function gapsOf(a: Answered): Gap[] {
  const own = a.looks.flatMap(l => l.answer.missing.filter(g => (g.what === 'price' ? !/ in Price \d/.test(g.about) : l.answer.is !== 'found' || l.tool === 'get_store_info')))
  return [...new Map([...own, ...a.missing].map(g => [`${g.what} ${g.about.toLowerCase()}`, g])).values()].slice(0, 12)
}
// ── Versions ─────────────────────────────────────────────────────────────────

/** What each part is made of: two that are the same letter for letter are one version. */
export function partsOf(r: Rules, model: string, effort: string): Record<Part, object> {
  const { agentName, personality, dos, donts, examples } = r.persona, p = { ...r.persona, brandName: '' }
  return {
    rules: {
      persona: { agentName, personality, dos, donts, examples }, settings: Object.fromEntries(Object.entries(r.settings).filter(([k]) => !(APART as readonly string[]).includes(k))) as unknown as Spoken,
      answers: r.answers.map(({ id, question, answer }) => ({ id, question, answer })), playbook: r.playbook, memory: r.memory.filter(m => m.kind === 'fixed').map(lineOf),
    } satisfies RulesBody,
    lessons: { lines: r.memory.filter(m => m.kind === 'goal' || (m.kind === 'collected' && m.status === 'on')).map(lineOf), more: r.settings.dirMore, less: r.settings.dirLess },
    // What the house tells it, the look-ups as they are described and the shape of an answer are code's: a change of those is a version too.
    tools: { on: TOOLS.filter(t => !r.settings.toolsOff.includes(t.id)).map(t => t.id), photos: r.settings.photos, told: JSON.stringify([rulesPrompt({ ...r, persona: p })[0], TOOLS, REPLY_SCHEMA, Object.keys(CHECKS), seePrompt(''), SEEN_SCHEMA]) } satisfies ToolsBody,
    model: { model, effort },
  }
}
