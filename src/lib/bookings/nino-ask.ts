import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import { settingsOf } from '@/lib/leads/agent'
import { AI_MODEL, AI_NOT_CONNECTED } from '@/lib/leads/ai-model'
import { keep, openAgent } from '@/lib/leads/turn/book'
import type { Said, Tokens } from '@/lib/leads/turn/loop'
import { costOf } from '@/lib/leads/turn/model'
import { WRITTEN_SCHEMA, ninoRules, type AskNino, type Reminded, type ToRemind } from './nino'
import { hide } from './nino-words'

/**
 * Claude, asked for a reminder (2027-01-02): the model the brand's agent answers with, in one fixed shape, no look-ups. Medium effort: whether the chat still
 * agrees with the visit is the part that must be right, and nobody waits for it on a screen.
 */
const EFFORT = 'medium'
export const askNino = ([house, brand]: [string, string]): AskNino => async (messages, left): Promise<Said> => {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, why: 'down', words: AI_NOT_CONNECTED }
  try {
    const res = await new Anthropic({ maxRetries: 1 }).beta.messages.create({
      model: AI_MODEL, max_tokens: 6000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', thinking: { type: 'adaptive' },
      output_config: { effort: EFFORT, format: { type: 'json_schema', schema: WRITTEN_SCHEMA } },
      system: [{ type: 'text', text: house }, { type: 'text', text: brand, cache_control: { type: 'ephemeral' } }], messages,
    }, { signal: AbortSignal.timeout(Math.max(left, 1)) })
    const u = res.usage, tokens: Tokens = { fresh: u.input_tokens, kept5: u.cache_creation_input_tokens ?? 0, kept60: 0, read: u.cache_read_input_tokens ?? 0, out: u.output_tokens }
    return { ok: true, content: res.content, stop: res.stop_reason, tokens, cost: costOf(res.model, tokens), model: res.model }
  } catch (e) {
    const slow = e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError || (e instanceof Error && e.name === 'TimeoutError')
    // What the API said: its errors name the fault and never the key.
    const words = slow ? 'slow' : e instanceof Anthropic.APIError ? [e.status, e.message].filter(Boolean).join(' ').slice(0, 300) : e instanceof Error ? e.name : 'unknown'
    console.error('[reminders] Claude did not answer', words)
    return { ok: false, why: slow ? 'slow' : 'down', words }
  }
}

/** A brand's agent as its page has it saved: the rules it writes by, and whether its money for the day or the month is used up. Null: it could not be read. */
export async function ninoOf(client: SupabaseClient, brandId: string): Promise<{ rules: [string, string]; spent: boolean } | null> {
  const a = await openAgent(client, brandId)
  if (!a.ok) { console.error('[reminders] the agent could not be read', a.code); return null }
  return { rules: ninoRules(a.data.persona, settingsOf(a.data.more.settings, a.data.persona.goal)), spent: !!a.data.spend.stop }
}

/** What it took, kept with everything else the agent did, and counted in the same money. No phone number and no address. A failure only warns. */
export async function keepReminder(client: SupabaseClient, r: ToRemind, w: Reminded, kind: 'reply' | 'test') {
  const told = {
    reminder: r.kind, ...(w.ok ? { send: w.written.send, reply: w.said, why: hide(w.written.why), buttons: w.buttons } : { send: 'none', why: w.words }),
    stopped: w.stopped.map(s => ({ reply: hide(s.text), why: s.faults.map(f => hide(f)) })), tokens: w.tokens, asked: w.asked, model: w.model,
  }
  const kept = await keep(client, r.brandId, { turn: { kind, handed: '', cost: Number(w.cost.toFixed(6)), ms: Math.round(w.ms), reads: 0, told } })
  if (!kept.ok) console.error('[reminders] what it took was not kept', kept.code, kept.words)
}
