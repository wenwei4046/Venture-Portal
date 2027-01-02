import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { conversationPrompt, readDraft, systemPrompt, turnsOf, type AgentDraft, type ChatMessage, type KnowledgeCard, type Persona } from './ai'
import { AI_NOT_CONNECTED, askModel } from './ai-model'
import { agentMore, usedMemory } from './agent-read'
import { sendLeadOutbox } from './messenger-outbox'
import type { LeadContact } from './types'
import { askInstead, notWritten, onItsWay, onlyHeard } from './voice/for-ai'

/** `lead_ai_context`'s answer. */
export type ChatContext = {
  persona: Persona
  knowledge: KnowledgeCard[]
  contact: LeadContact
  messages: ChatMessage[]
  today: string
}
type Agent = Awaited<ReturnType<typeof agentMore>>

/** What the next reply answers: the customer's messages since somebody of ours, or the AI, last wrote. A template's greeting answers nothing. */
const dueOf = (messages: ChatMessage[]) => messages.slice(messages.findLastIndex(m => m.direction === 'out' && m.sender !== 'flow' && m.sender !== 'campaign') + 1).filter(m => m.direction === 'in')
/** One of them is a voice note that nobody has written down: only a person knows what was asked. */
export const unheard = (messages: ChatMessage[]) => dueOf(messages).some(notWritten)

/**
 * A chat's reply as the model writes it. Where it states a price, a size or a phone number that was only heard in a voice note, it is written again
 * once, asking instead (voice/for-ai.ts). `heard`: what it still states after that.
 */
export async function writeReply(ctx: ChatContext, more: Agent, alone = false): Promise<{ ok: true; draft: AgentDraft; model: string; heard: string[] } | { ok: false; reason: string }> {
  const { persona, knowledge, contact, messages, today } = ctx, cards = more ? more.cards(knowledge) : knowledge
  const prompt = conversationPrompt(contact, turnsOf(messages), more?.factsOff)
  // What it was given to know: its cards, and what a person wrote on the customer's card. Not the page's settings: "after 7 replies" is no size.
  const known = [...cards.map(c => `${c.title}\n${c.body}`), contact.phone, contact.interest, contact.budget, contact.showroom, contact.preferredTime, contact.note].filter(Boolean).join('\n')
  for (let again = ''; ;) {
    const answer = await askModel(systemPrompt(persona, cards, today, alone), prompt + again, more?.system)
    if (!answer.ok) return answer
    const draft = readDraft(answer.text, cards)
    if (!draft) return { ok: false, reason: NOT_USABLE }
    const heard = onlyHeard(draft.reply, messages, known)
    if (!heard.length || again) return { ok: true, draft, model: answer.model, heard }
    again = `\n\n${askInstead(heard)}`
  }
}
export const NOT_USABLE = 'The AI agent’s answer was not usable — please try again.'

/** Why the AI Agent cannot answer, said on the timeline when it hands the customer to Customer Service. */
export function lastingFailure(reason: string): string | null {
  if (reason === AI_NOT_CONNECTED) return 'the AI is not connected (no API key)'
  if (/off for this brand/i.test(reason)) return 'the AI Agent is not set up for this brand'
  if (/conversation is gone/i.test(reason)) return 'the conversation is gone'
  return null
}

/**
 * The AI Agent answering by itself (mig 20261102170000): after a webhook delivery, the conversations in its hands whose
 * customer wrote last (or that were just handed to it) are claimed (`lead_ai_claim`), each read as a draft is — the
 * brand's agent, General info, its fixed answers and the last 30 messages — and its reply kept
 * (`lead_ai_answered`, which hands the customer to CS when the model asks or at How it replies' "after N replies"), then sent by the outbox.
 * A lasting failure (no API key, the brand's agent not set up) hands the customer to CS; a passing one lets the claim go
 * for the next message. Handed the webhook's client (the service role). Never throws.
 */
export async function answerLeads(client: SupabaseClient, contacts: string[], systemToken: string | undefined): Promise<number> {
  if (!contacts.length) return 0
  const claimed = await client.rpc('lead_ai_claim', { p_contacts: contacts })
  if (claimed.error) {
    console.error('lead_ai_claim failed:', claimed.error.message)
    return 0
  }
  const ids = Array.isArray(claimed.data) ? (claimed.data as string[]) : []
  const answered: string[] = []
  for (const id of ids) {
    try {
      const why = await answerOne(client, id)
      if (why === null) answered.push(id)
      else await stop(client, id, why)
    } catch (e) {
      console.error('AI Agent answer failed:', e instanceof Error ? e.message : e)
      await stop(client, id, { keep: true })
    }
  }
  if (answered.length) await sendLeadOutbox(client, answered, systemToken)
  return answered.length
}

type Stop = { keep: true } | { keep: false; why: string }

async function stop(client: SupabaseClient, id: string, s: Stop) {
  const r = await client.rpc('lead_ai_stop', { p_contact: id, p_why: s.keep ? '' : s.why, p_keep: s.keep })
  if (r.error) console.error('lead_ai_stop failed:', r.error.message)
}

/** A voice note just in is being written down (voice/hear.ts): waited for this long, then a person takes over. */
const VOICE_WAIT_MS = 12_000, VOICE_EVERY_MS = 2_000

/** One conversation: null when its reply was kept, else why it stopped. */
async function answerOne(client: SupabaseClient, id: string): Promise<Stop | null> {
  const until = Date.now() + VOICE_WAIT_MS
  let ctx = await client.rpc('lead_ai_context', { p_contact: id })
  while (!ctx.error && dueOf((ctx.data as ChatContext).messages).some(onItsWay) && Date.now() + VOICE_EVERY_MS <= until) {
    await new Promise(done => setTimeout(done, VOICE_EVERY_MS))
    ctx = await client.rpc('lead_ai_context', { p_contact: id })
  }
  if (ctx.error) {
    const lasting = lastingFailure(ctx.error.message)
    return lasting ? { keep: false, why: lasting } : { keep: true }
  }
  const chat = ctx.data as ChatContext
  if (unheard(chat.messages)) return { keep: false, why: 'a voice note is not written down' }
  const more = await agentMore(client, chat.contact.brandId, chat.today, undefined, id)
  const answer = await writeReply(chat, more, true)
  if (!answer.ok) {
    const lasting = lastingFailure(answer.reason)
    return lasting ? { keep: false, why: lasting } : { keep: true }
  }
  if (answer.heard.length) return { keep: false, why: 'a figure was only heard in a voice note' }
  const { draft } = answer
  const kept = await client.rpc('lead_ai_answered', {
    p_contact: id, p_body: draft.reply, p_name: chat.persona.agentName, p_handoff: draft.handoff, p_note: draft.note,
    p_max: more?.settings.maxOn ? more.settings.maxReplies : null,
  })
  if (kept.error) {
    console.error('lead_ai_answered failed:', kept.error.message)
    return { keep: true }
  }
  // The memory lines it followed, for From goal results' figures (mig 20261110230000; a failure only warns).
  const mem = usedMemory(draft.used)
  if (mem.length) {
    const u = await client.rpc('lead_ai_memory_used', { p_contact: id, p_ids: mem })
    if (u.error) console.warn('lead_ai_memory_used failed:', u.error.message)
  }
  return null
}
