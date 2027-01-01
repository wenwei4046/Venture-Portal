'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { LeadOutcome } from './actions'
import { settingsOf, type FixedAnswer, type PlaySituation } from './agent'
import { memoryOf, type MemoryLine } from './agent-memory'
import { AI_MODEL } from './ai-model'
import { keep, openAgent, sameVersion, versionsSent } from './turn/book'
import type { Spend } from './turn/lists'
import { answerTurn, type Answered } from './turn/loop'
import { EFFORT, askClaude, lookAt } from './turn/model'
import { pictureOf } from './turn/picture'
import { gapsOf, partsOf, recordOf } from './turn/record'
import { rulesPrompt, rulesUsed, type Rules } from './turn/rules'
import { seenOf, type SeenTurn } from './turn/see'
import type { Part } from './turn/versions'

/**
 * AI Agent's Test chat, answering with the look-ups (2027-01-02, PR 4 of the agent's plan): one message of a pretend customer, answered by the
 * page's rules as they stand, saved or not. Nothing reaches a customer. What it did is kept (lead_ai_turns), and the spending limits are the
 * saved ones. Each action stands behind Lead View · Manage on the AI Agent page, and its function asks again.
 */

const unread = (code: string) => (code === '42501' ? 'Lead View needs the right permission for that.' : code === 'PGRST202' || code === '42883' ? 'Lead View’s database is not set up yet.' : code === 'P0002' ? 'That brand is gone.' : 'The brand could not be read. Please try again.')

export type Tried = Omit<Answered, 'used'> & {
  /** The rules, fixed answers and situations it says it followed. */
  used: string[]
  reads: number
  spend: Spend
  /** The version of each part; none where the page held changes that are not saved. */
  versions: Partial<Record<Part, number>>
  saved: boolean
  /** Whether what it did was kept. */
  kept: boolean
}

/** `photo`: one that came with the last message, in base64. It is shown to Claude once and not kept; what it shows is. `ad`: the one they came from, by Meta's number. */
export async function tryTurn(brandId: string, turns: SeenTurn[], page: { settings: unknown; answers: FixedAnswer[]; playbook: PlaySituation[]; memory: MemoryLine[] }, photo?: string | null, ad?: string | null): Promise<LeadOutcome<Tried>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const picture = photo ? pictureOf(photo) : null
  if (photo && !picture) return { ok: false, reason: 'That photo cannot be looked at. Please use a JPEG or a PNG.' }
  const db = (await createClient()) as unknown as SupabaseClient
  const o = await openAgent(db, brandId)
  if (!o.ok) return { ok: false, reason: unread(o.code) }
  const { persona, more, cat, spend, known } = o.data
  if (!cat) return { ok: false, reason: 'The products could not be read. Please try again.' }

  const rules: Rules = { persona, settings: settingsOf(page.settings, persona.goal), answers: page.answers, playbook: page.playbook, memory: page.memory }
  if (picture && !rules.settings.photos) return { ok: false, reason: 'Customers’ photos are off for this brand: Tools › Customers’ photos.' }
  const clean = turns.filter((t, i) => t.text.trim() || t.photos?.length || (picture && i === turns.length - 1)).slice(-30).map((t): SeenTurn => {
    const photos = (t.photos ?? []).map(seenOf).filter(p => p !== null)
    return { who: t.who, ...(t.who === 'us' ? { by: 'the team' } : {}), text: t.text.slice(0, 2000), ...(photos.length ? { photos } : {}) }
  })
  const a = await answerTurn({
    cat, rules, customer: null, ad, turns: clean, photos: picture && { count: 1, see: lookAt(persona.brandName, [picture]) }, spent: spend.stop, ask: askClaude(rulesPrompt(rules), rules.settings.toolsOff),
  })

  // What is on the page and not saved is no version: it is tried, and said to be.
  const parts = partsOf(rules, AI_MODEL, EFFORT), held = partsOf({ persona, settings: settingsOf(more.settings, persona.goal), answers: more.answers, playbook: more.playbook, memory: memoryOf(more).memory }, AI_MODEL, EFFORT)
  const saved = (Object.keys(parts) as Part[]).filter(p => sameVersion(parts[p], held[p])), whole = saved.length === Object.keys(parts).length
  const k = await keep(db, brandId, { turn: recordOf(a, 2, whole), versions: versionsSent(parts, known).filter(v => saved.includes(v.part)), gaps: gapsOf(a) })
  if (!k.ok) console.error('[lead-ai] a reply was not kept:', k.code, k.words)
  return {
    ok: true, data: {
      ...a, used: rulesUsed(rules, a.used).map(u => u.title), reads: 2, saved: whole, kept: k.ok, versions: k.ok ? k.versions : {},
      spend: { ...spend, day: spend.day + a.cost, month: spend.month + a.cost },
    },
  }
}

/** Tools › Versions: one of them whole, to be put on the page and read over before Save. */
export async function readVersion(brandId: string, version: number): Promise<LeadOutcome<{ part: Part; no: number; body: unknown }>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const o = await openAgent((await createClient()) as unknown as SupabaseClient, brandId, { version })
  if (!o.ok) return { ok: false, reason: unread(o.code) }
  return o.data.version ? { ok: true, data: o.data.version } : { ok: false, reason: 'That version is not there any more.' }
}

/** Tools › Missing information: a line ticked as filled in, or put back. Asked again after that, it opens by itself. */
export async function tickGap(brandId: string, gap: number, on: boolean): Promise<LeadOutcome<null>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const k = await keep((await createClient()) as unknown as SupabaseClient, brandId, { ticked: [{ id: gap, on }] })
  if (k.ok) revalidatePath('/leads/ai')
  return k.ok ? { ok: true, data: null } : { ok: false, reason: k.code === '42501' ? k.words : 'The line was not changed. Please try again.' }
}
