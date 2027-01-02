import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { KnowledgeCard } from './ai'
import { agentCards, answersPrompt, settingsOf, settingsPrompt, type AgentMore } from './agent'
import { memoryCards, memoryOf, orderedPrompt, type AgentMemory } from './agent-memory'
import { forBrand, isLive, type LeadInfo } from './info'
import { saidIn, type VoiceWords } from './voice/for-ai'

type Read<T> = { ok: true; data: T } | { ok: false }

async function read<T>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<Read<T>> {
  const { data, error } = await client.rpc(fn, args)
  return error ? { ok: false } : { ok: true, data: data as T }
}

/** What Try it hands in from the page as it stands (saved or not). */
export type AgentOverride = Pick<AgentMore, 'settings' | 'answers' | 'playbook'> & Partial<Pick<AgentMemory, 'memory'>>

type Earlier = Array<{ brand: string; channel: string; lastAt: string; messages: Array<{ in: boolean; body: string; voice?: VoiceWords | null }> }>

/**
 * What a brand's agent reads the old way — the Inbox's AI draft, the AI answering by itself, and the Test chat where the
 * look-ups are off (with them it is lib/leads/turn): its settings, then every source How it learns lists, in that order
 * (Lead View v3 § 5 — Fixed memory, How to reach the goal and its lines, Fixed answers, This customer, Earlier chats
 * with this customer, the Sales playbook, General info, Current promotions, Collected memory, and the brand's own
 * sources), a source switched off left out; and the cards it may cite (General info, fixed answers, and the memory lines
 * so a reply can name them). The Data Center's files went on 2027-01-02. Read with the client it is handed: a person's
 * session, or the webhook's service role. Null before mig 20261023200000 (the draft runs as before).
 */
export async function agentMore(client: SupabaseClient, brandId: string, today: string, override?: AgentOverride, contactId?: string) {
  const [more, info, earlier] = await Promise.all([
    read<AgentMore & Partial<AgentMemory>>(client, 'lead_ai_more', { p_brand: brandId }),
    read<LeadInfo>(client, 'lead_info', {}),
    contactId ? read<Earlier>(client, 'lead_ai_earlier', { p_contact: contactId }) : Promise.resolve({ ok: false } as Read<Earlier>),
  ])
  if (!more.ok) return null
  const m = { ...more.data, ...(override ?? {}) }
  const mem = memoryOf(m)
  const settings = settingsOf(m.settings)
  const on = (k: string) => k === 'fixed' || !settings.learn.off[k]
  // Current promotions: General info cards of a promotions category, live today, for this brand.
  const promos = info.ok
    ? info.data.cards.filter(c => isLive(c, today) && forBrand(c, brandId) && /promo/i.test(info.data.cats.find(k => k.id === c.catId)?.label ?? ''))
    : []
  const earlierText = earlier.ok && earlier.data.length
    ? earlier.data.map(e => `<earlier brand="${e.brand}" channel="${e.channel}" last="${e.lastAt.slice(0, 10)}">\n${e.messages.map(x => `[${x.in ? 'Customer' : 'Us'}] ${saidIn({ direction: x.in ? 'in' : 'out', ...x })}`).join('\n')}\n</earlier>`).join('\n')
    : ''
  const memCards = memoryCards(mem.memory).filter(c => {
    const line = mem.memory.find(x => `mem-${x.id}` === c.id)
    return line && (line.kind === 'fixed' || on(line.kind === 'goal' ? 'how' : 'col'))
  }) as KnowledgeCard[]
  return {
    settings,
    /** The second block of its system prompt. */
    system: [
      settingsPrompt(settings),
      orderedPrompt(settings.learn, {
        howGoal: settings.howGoal, memory: mem.memory, answers: answersPrompt(m.answers, []), playbook: answersPrompt([], m.playbook), earlier: earlierText,
        promotions: promos.map(c => `- ${c.name}: ${[...c.fields.filter(x => x.value.trim()).map(x => `${x.label} ${x.value}`), c.note.trim()].filter(Boolean).join('; ')}`).join('\n'),
      }),
    ].filter(Boolean).join('\n\n'),
    /** This customer switched off: the conversation is sent without what we know about them. */
    factsOff: !on('cust'),
    cards: (old: KnowledgeCard[]) => [...agentCards(old, info.ok && on('gen') ? info.data : null, brandId, today, on('faq') ? m.answers : []), ...memCards],
  }
}

/** The memory lines a reply named (`mem-…` in its used cards), for the figures. */
export function usedMemory(used: Array<{ id: string }>): string[] {
  return used.filter(u => u.id.startsWith('mem-')).map(u => u.id.slice(4))
}
