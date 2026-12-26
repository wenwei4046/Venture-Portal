'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireAnyActionOn } from '@/lib/auth'
import { pushSoon } from '@/lib/push/outbox'
import { createClient } from '@/lib/supabase/server'

/**
 * A stage's due day moved, on the Calendar (2026-12-24, mig 20261224180000) or on the task's page — the later stages with it —
 * and that move taken back. Marketing's managers or the task's owner — the database asks whose. A refusal answers in words.
 */
export type Moved = { ok: true; event: number; later: number } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const words = (error: { message?: string } | null, fallback: string) => (error?.message?.trim() ? error.message.trim() : fallback)

async function client(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient
}

function freshen() {
  revalidatePath('/marketing', 'layout')
  pushSoon()
}

/** `was`: the day the screen showed — moved by somebody else meanwhile, it is refused. */
export async function moveMktStage(project: string, stage: number, day: string, was: string): Promise<Moved> {
  await requireAnyActionOn(['/marketing/calendar', '/marketing/projects/[id]'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (typeof project !== 'string' || !UUID.test(project)) return { ok: false, reason: 'That task is not there.' }
  if (!Number.isInteger(stage) || stage < 0 || stage > 29) return { ok: false, reason: 'That stage is not there.' }
  if (!DAY.test(String(day)) || !DAY.test(String(was))) return { ok: false, reason: 'Pick today or a later day.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_stage_move', { p_project: project, p_stage: stage, p_day: day, p_was: was })
  if (error) return { ok: false, reason: words(error, 'It could not be moved. Please try again.') }
  freshen()
  const r = (data ?? {}) as { event?: unknown; later?: unknown }
  return { ok: true, event: Number(r.event) || 0, later: Number(r.later) || 0 }
}

/** One's own move taken back, while nobody has changed those stages since. */
export async function undoMktMove(project: string, event: number): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requireAnyActionOn(['/marketing/calendar', '/marketing/projects/[id]'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (typeof project !== 'string' || !UUID.test(project) || !Number.isInteger(event) || event < 1) return { ok: false, reason: 'That move is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_move_undo', { p_project: project, p_event: event })
  if (error) return { ok: false, reason: words(error, 'It could not be taken back. Please try again.') }
  freshen()
  return { ok: true }
}
