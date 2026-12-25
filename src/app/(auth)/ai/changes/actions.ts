'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getUser } from '@/lib/auth'
import { sameWords, wordsOf, type Card } from '@/lib/mcp/card'
import { changeByName, runOnce, stands } from '@/lib/mcp/changing'
import { isChangeId } from '@/lib/mcp/consent'
import { changeDesk } from '@/lib/mcp/filed'
import { hidePrivate } from '@/lib/mcp/hide'
import { inWords } from '@/lib/mcp/named'
import { ToolProblem } from '@/lib/mcp/tool'
import { officeMonth, officeToday } from '@/lib/office-time'
import { createClient } from '@/lib/supabase/server'

export type Decided = { ok: true; said: string; path?: string } | { ok: false; reason: string; card?: Card }

/** Whoever is signed in here, never an AI app's key; theirs alone is asked by the database (`ai_connector_change_*`). */
async function theirs(id: string): Promise<{ user: NonNullable<Awaited<ReturnType<typeof getUser>>>; db: SupabaseClient } | string> {
  const user = await getUser()
  if (!user) return 'Sign in again.'
  if (user.viewingAs) return 'Read-only while viewing as somebody.'
  if (!isChangeId(id)) return 'Reload the page and try again.'
  return { user, db: (await createClient()) as unknown as SupabaseClient }
}

function refusal(problem: unknown): Decided {
  if (problem instanceof ToolProblem) return { ok: false, reason: problem.message }
  console.error('[mcp] change', problem instanceof Error ? problem.message : problem)
  return { ok: false, reason: 'That did not go through. Try again.' }
}

/** Their yes: what they read is what runs. `seen` — its words on their screen; the records moved since, and it is shown again. */
export async function doAiChange(id: string, seen: string): Promise<Decided> {
  const who = await theirs(id)
  if (typeof who === 'string') return { ok: false, reason: who }
  const { user, db } = who
  const desk = changeDesk(db)
  try {
    const filed = await desk.read(id)
    if (!filed) return { ok: false, reason: 'There is no such change.' }
    const over = stands(filed)
    if (over) return { ok: false, reason: over }
    const c = changeByName.get(filed.tool)
    if (!c || c.risk !== filed.risk || !c.may(user)) return { ok: false, reason: 'That change is not open to this account.' }
    const ctx = { db, user, today: officeToday(), month: officeMonth(), link: (path: string) => path }
    const card = hidePrivate(await inWords(() => c.card(filed.settled as never, ctx))) as Card
    if (typeof seen !== 'string' || !sameWords(wordsOf(card), seen)) return { ok: false, reason: 'It changed since you were asked. Read it again.', card }
    const done = await runOnce(c, id, desk, work => inWords(() => work(ctx)))
    revalidatePath('/ai/changes')
    return { ok: true, said: done.said, path: done.path }
  } catch (problem) {
    return refusal(problem)
  }
}

export async function dropAiChange(id: string): Promise<Decided> {
  const who = await theirs(id)
  if (typeof who === 'string') return { ok: false, reason: who }
  try {
    await changeDesk(who.db).drop(id)
    revalidatePath('/ai/changes')
    return { ok: true, said: 'Dropped' }
  } catch (problem) {
    return refusal(problem)
  }
}
