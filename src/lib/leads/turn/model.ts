import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { AI_MODEL, AI_NOT_CONNECTED } from '../ai-model'
import type { Brain } from '../exam/exam'
import { JUDGE_RULES, JUDGE_SCHEMA } from '../exam/marks'
import { TOOLS, schemaOf } from '../lookups/list'
import type { Ask, Said, Tokens } from './loop'
import type { Picture } from './picture'
import { REPLY_SCHEMA } from './rules'
import { SEEN_SCHEMA, seePrompt } from './see'

/**
 * Claude, asked with the look-ups (2027-01-02, PR 4 of the AI Agent's plan; written from Anthropic's own pages of 2027-01-01). The look-ups are
 * strict and the answer has one fixed shape; Claude decides by itself whether to look up, since this model cannot be made to — the check is what
 * keeps an unlooked-up price in. The rules and the look-ups are kept for an hour at Anthropic's, so a message reads them for a twentieth.
 */
export const EFFORT = 'low'
const TODAY: Brain = { model: AI_MODEL, effort: EFFORT }

/** US$ for a million tokens: read fresh, kept five minutes, kept an hour, read again, written. */
const PRICES: Record<string, readonly [number, number, number, number, number]> = { 'claude-opus-5-5': [4, 5, 8, 0.2, 20], 'claude-opus-5-6': [4, 5, 8, 0.2, 20] }
/** A model that is not listed (one that stood in) is counted at the dearest it can be, never at too little. */
const DEAREST = [5, 6.25, 10, 0.5, 25] as const
export function costOf(model: string, t: Tokens): number {
  const [fresh, kept5, kept60, read, out] = PRICES[model] ?? DEAREST
  return (t.fresh * fresh + t.kept5 * kept5 + t.kept60 * kept60 + t.read * read + t.out * out) / 1_000_000
}

type Call = Pick<Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, 'messages' | 'system' | 'tools' | 'output_config'> & { model?: string }
/** One call, whatever it asks: what Claude said and what it took, or why there is no answer. */
async function call(left: number, what: Call): Promise<Said> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, why: 'down', words: AI_NOT_CONNECTED }
  try {
    const res = await new Anthropic({ maxRetries: 1 }).beta.messages.create({
      model: AI_MODEL, max_tokens: 6000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', thinking: { type: 'adaptive' }, ...what,
    }, { signal: AbortSignal.timeout(left) })
    const u = res.usage, kept60 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
    const tokens: Tokens = { fresh: u.input_tokens, kept5: (u.cache_creation_input_tokens ?? 0) - kept60, kept60, read: u.cache_read_input_tokens ?? 0, out: u.output_tokens }
    return { ok: true, content: res.content, stop: res.stop_reason, tokens, cost: costOf(res.model, tokens), model: res.model }
  } catch (e) {
    const slow = e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError || (e instanceof Error && e.name === 'TimeoutError')
    // What the API said, for whoever opens the record: its errors name the fault and never the key.
    const words = e instanceof Anthropic.APIError ? [e.status, e.message].filter(Boolean).join(' ').slice(0, 400) : e instanceof Error ? e.name : 'unknown'
    console.error('[lead-ai] turn: Claude did not answer', slow ? 'slow' : words)
    return { ok: false, why: slow ? 'slow' : 'down', words: slow ? '' : words }
  }
}

/** `brain`: another Claude than today's, for an exam. */
export function askClaude([house, brand]: [string, string], toolsOff: string[], brain = TODAY): Ask {
  const tools = TOOLS.filter(t => !toolsOff.includes(t.id)).map(t => ({ name: t.id, description: t.about, input_schema: schemaOf(t), strict: true }))
  return (messages, left) => call(left, {
    model: brain.model, output_config: { effort: brain.effort, format: { type: 'json_schema', schema: REPLY_SCHEMA } }, ...(tools.length ? { tools } : {}),
    system: [{ type: 'text', text: house }, { type: 'text', text: brand, cache_control: { type: 'ephemeral', ttl: '1h' } }], messages,
  })
}

/** A customer's photos, looked at together and once; each stands after its number, as Anthropic's page on pictures asks (2027-01-02). */
export const lookAt = (brandName: string, photos: Picture[], brain = TODAY) => (left: number): Promise<Said> => call(left, {
  model: brain.model, output_config: { effort: brain.effort, format: { type: 'json_schema', schema: SEEN_SCHEMA } }, system: [{ type: 'text', text: seePrompt(brandName) }],
  messages: [{
    role: 'user', content: [
      ...photos.flatMap((p, i) => [{ type: 'text' as const, text: `Photo ${i + 1}:` }, { type: 'image' as const, source: { type: 'base64' as const, media_type: p.mime, data: p.data } }]),
      { type: 'text', text: 'Note what each of them shows.' },
    ],
  }],
})

/** An exam's reply marked by a Claude of its own, always the same one, whichever sat the exam. */
export const judge = (prompt: string, left: number): Promise<Said> => call(left, {
  output_config: { effort: 'medium', format: { type: 'json_schema', schema: JUDGE_SCHEMA } }, system: [{ type: 'text', text: JUDGE_RULES }], messages: [{ role: 'user', content: prompt }],
})
