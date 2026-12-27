'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn, requireAnyActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { isAnswer, isBusy } from './heard'
import type { MinPatch } from './minutes-doc'
import { formsFromRow, type Form } from './minutes-form'

/**
 * Meeting minutes that stand on their own, and Builder › Minutes (Marketing View v2, 2026-12-27 — note 09, mig 20261227060000): made
 * at the first change with Marketing · Create, written with Create or Edit — only what changed, on the count it was read at —, done
 * and signed, linked to tasks, an action item made a task, deleted and put back as a campaign is; a template saved with Manage.
 * Each asks its gate here and its cell again in the database. A refusal answers in words (production masks a thrown message) —
 * `bad`: something of what was sent is not taken, and sent again it would not be either —; one because somebody else changed the same
 * thing says so (`behind`): the page reads the minutes again, puts both together and sends once more; `gone`: they were deleted. No word
 * from the database at all, or that it could not just now, is no refusal: it is thrown, and whoever asked asks again.
 */
export type MinKept = { ok: true; code: string; rev: number; status: string } | { ok: false; reason: string; bad?: boolean; behind?: boolean; gone?: boolean }
export type MinAnswer<T = object> = ({ ok: true } & T) | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient
const words = (error: { message?: string } | null, fallback: string) => error?.message?.trim() || fallback
/** Nobody answered, or not now: whether it was done, nobody knows. */
function heard(error: { message?: string; code?: string } | null) {
  if (error && (!isAnswer(error) || isBusy(error))) throw new Error(error.message || 'The database did not answer.')
}
const UNSAVED = 'It could not be saved. Please try again.'
const GONE = 'Those minutes are not there any more.'
const KEYS = ['title', 'on', 'writer', 'people', 'pic', 'vals', 'open'] as const
const FIRST = ['template', 'version', 'tasks', 'campaign'] as const

const only = (sent: object, keys: readonly string[]) => Object.fromEntries(keys.flatMap(k => ((sent as Record<string, unknown>)[k] === undefined ? [] : [[k, (sent as Record<string, unknown>)[k]]])))
const kept = (data: unknown): MinKept => {
  const r = (data ?? {}) as { code?: string; rev?: number; status?: string }
  return { ok: true, code: String(r.code ?? ''), rev: Number(r.rev ?? 1), status: String(r.status ?? 'draft') }
}
const refused = (error: { message?: string; code?: string } | null, fallback: string): MinKept => {
  const reason = words(error, fallback)
  return { ok: false, reason, ...(error?.code === 'PT409' ? { behind: true } : reason === GONE ? { gone: true } : { bad: true }) }
}
const freshen = () => revalidatePath('/marketing', 'layout')

/** Kept as typed. `rev` null: the first change, which makes them under the id the page gave — sent again after its answer was lost on
 * the way, they are there once. `quiet`: words still being typed — no other page is drawn again until the field is left; nothing in
 * the patch then only draws them. */
export async function writeMktMinutes(id: string, rev: number | null, patch: MinPatch & { template?: string; version?: number; tasks?: string[]; campaign?: string | null }, quiet = false): Promise<MinKept> {
  await requireAnyActionOn('/marketing/meeting-minutes/[id]', ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(id) || (rev !== null && !Number.isInteger(rev)) || typeof patch !== 'object' || patch === null) return { ok: false, reason: GONE }
  const sent = only(patch, rev === null ? [...KEYS, ...FIRST] : KEYS)
  const { data, error } = await (await client()).rpc('mkt_minutes_write', { p_id: id, p_rev: rev, p_patch: sent })
  heard(error)
  if (error) return refused(error, UNSAVED)
  if (!quiet) freshen()
  return kept(data)
}

/** Done: signed by whoever presses it, on the minutes as they were read; the PIC gets their link where they approve them. */
export async function finishMktMinutes(id: string, rev: number, pic: { name: string; wa: string } | null = null): Promise<MinKept> {
  await requireAnyActionOn('/marketing/meeting-minutes/[id]', ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(id) || !Number.isInteger(rev)) return { ok: false, reason: GONE }
  const { data, error } = await (await client()).rpc('mkt_minutes_finish', { p_id: id, p_rev: rev, p_pic: pic ? { name: String(pic.name ?? ''), wa: String(pic.wa ?? '') } : null })
  heard(error)
  if (error) return refused(error, 'They could not be signed. Please try again.')
  freshen()
  return kept(data)
}

/** The PIC's link stopped: it opens nothing any more. Minutes that wait for the PIC are being written again then; Done sends a new one. */
export async function stopMktMinutesLink(id: string): Promise<MinAnswer> {
  await requireAnyActionOn('/marketing/meeting-minutes/[id]', ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_minutes_unsend', { p_id: id })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'It could not be stopped. Please try again.') }
  freshen()
  return { ok: true }
}

/** Linked to a task, or let go of it. */
export async function linkMktMinutes(minutes: string, project: string, on: boolean): Promise<MinAnswer> {
  await requireAnyActionOn(['/marketing/meeting-minutes/[id]', '/marketing', '/marketing/projects', '/marketing/projects/[id]', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_minutes_link', { p_minutes: minutes, p_project: project, p_on: on === true })
  heard(error)
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  freshen()
  return { ok: true }
}

/** An action item made a task in one step — its words, its person, its day —, linked. */
export async function taskFromMinutes(minutes: string, item: string, sub: string): Promise<MinAnswer<{ id: string; track: string; title: string; sub: string }>> {
  await requireActionOn('/marketing/meeting-minutes/[id]', 'marketing', 'create')
  if (!isId(minutes) || typeof item !== 'string' || !item) return { ok: false, reason: GONE }
  if (!isId(sub)) return { ok: false, reason: 'Pick who the task is for.' }
  const { data, error } = await (await client()).rpc('mkt_minutes_task', { p_minutes: minutes, p_item: item, p_sub: sub })
  heard(error)
  const r = (data ?? {}) as { id?: string; track?: string; title?: string; sub?: string }
  if (error || !r.id) return { ok: false, reason: words(error, 'The task could not be created. Please try again.') }
  // Whose it is hears of it on their phone at once, as from New Task. Asked for here: the pages that only link minutes hold this file too.
  ;(await import('@/lib/push/outbox')).pushSoon()
  freshen()
  return { ok: true, id: r.id, track: String(r.track ?? ''), title: String(r.title ?? ''), sub: String(r.sub ?? sub) }
}

/** Deleted — by whoever made them or a manager (the database decides); their links and files wait with them. */
export async function removeMktMinutes(id: string): Promise<MinAnswer> {
  await requireAnyActionOn(['/marketing/meeting-minutes/[id]', '/marketing/projects', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_minutes_remove', { p_id: id })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'They could not be deleted. Please try again.') }
  freshen()
  return { ok: true }
}
/** …and put back, within the hour. */
export async function restoreMktMinutes(id: string): Promise<MinAnswer> {
  await requireAnyActionOn(['/marketing/meeting-minutes/[id]', '/marketing/projects', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_minutes_restore', { p_id: id })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'They could not be put back. Please try again.') }
  freshen()
  return { ok: true }
}

// ── Builder › Minutes ────────────────────────────────────────────────────────────

/** A template made (`rev` null) under the id the page gave it, or what changed of its draft — and with `publish` saved: what new minutes
 * start from. `key`: this save's own — asked again with it, it is done once. */
export async function saveMktForm(id: string, rev: number | null, patch: Record<string, unknown>, publish: boolean, key: string): Promise<MinAnswer<{ id: string; rev: number; version: number; name: string }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if ((rev !== null && !Number.isInteger(rev)) || !isId(key)) return { ok: false, reason: 'Reload the page and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const { data, error } = await (await client()).rpc('mkt_minutes_form_save', { p_id: id, p_rev: rev, p_patch: patch, p_publish: publish === true, p_key: key })
  heard(error)
  const r = (data ?? {}) as { id?: string; rev?: number; version?: number; name?: string }
  if (error || !r.id) return { ok: false, reason: words(error, UNSAVED) }
  if (publish) freshen()
  return { ok: true, id: r.id, rev: Number(r.rev ?? 1), version: Number(r.version ?? 0), name: String(r.name ?? '') }
}
/** A copy of one, with everything it holds, under the id the page gave the copy. */
export async function copyMktForm(id: string, to: string): Promise<MinAnswer<{ form: Form | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id) || !isId(to)) return { ok: false, reason: 'That template is not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_form_copy', { p_id: id, p_new: to })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'It could not be copied. Please try again.') }
  const { data } = await db.rpc('mkt_minutes_templates')
  return { ok: true, form: formsFromRow(data).find(f => f.id === to) ?? null }
}
/** What was changed since it was last saved, taken back. */
export async function undoMktForm(id: string, rev: number): Promise<MinAnswer<{ form: Form | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id) || !Number.isInteger(rev)) return { ok: false, reason: 'That template is not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_discard', { p_id: id, p_rev: rev })
  heard(error)
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  freshen()
  const { data } = await db.rpc('mkt_minutes_templates')
  return { ok: true, form: formsFromRow(data).find(f => f.id === id) ?? null }
}
export async function deleteMktForm(id: string, rev: number): Promise<MinAnswer> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id) || !Number.isInteger(rev)) return { ok: false, reason: 'That template is not there any more.' }
  const { error } = await (await client()).rpc('mkt_minutes_delete', { p_id: id, p_rev: rev })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  freshen()
  return { ok: true }
}
