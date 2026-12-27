'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn, requireAnyActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { CampPatch } from './campaign-edit'
import { campaignFromDoc, type CampDoc } from './campaigns'

/**
 * A campaign's writes (Marketing View v2, 2026-12-27 — note 10, mig 20261227050000): made with Marketing · Create, changed with
 * Edit — only what changed, on the version it was read —, linked to a task or to minutes with either, deleted and put back
 * as a task is. Each asks its gate here and its cell again in the database. A refusal answers in words (production masks a
 * thrown message) — `bad`: one of the values sent is not taken, sent again it would not be either —; a change made on a version
 * somebody has moved on from answers with the campaign as it stands now.
 */
export type CampDone = { ok: true; doc: CampDoc } | { ok: false; reason: string; fresh?: CampDoc; bad?: boolean }
export type CampAnswer = { ok: true } | { ok: false; reason: string }
/** Its photos and files: put on once they are in the bucket, or the Library's; taken off by their id. */
export interface CampFilesPatch { add?: ({ path: string; preview?: string; name: string } | { lib: string })[]; drop?: string[] }
/** A new one: whose, its first and last day, and what it is made for. `id`: its window's own — Create pressed again after its
 * answer was lost on the way finds the campaign it made. */
export type NewCamp = CampPatch & { id: string; sub: string; name: string; from: string; until: string; files?: CampFilesPatch; task?: string; minutes?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient
const words = (error: { message?: string } | null, fallback: string) => error?.message?.trim() || fallback
const KEYS = ['name', 'theme', 'kind', 'products', 'offers', 'from', 'until', 'files'] as const
const UNSAVED = 'It could not be saved. Please try again.'
const GONE = 'That campaign is not there any more.'

/** The keys a campaign has, whatever else was sent. */
function patchOf(sent: object): Record<string, unknown> {
  const all = sent as Record<string, unknown>
  return Object.fromEntries(KEYS.flatMap(k => (all[k] === undefined ? [] : [[k, all[k]]])))
}

/** A new campaign, with its ID. */
export async function createMktCampaign(input: NewCamp): Promise<CampDone> {
  await requireActionOn(['/marketing', '/marketing/campaigns/new'], 'marketing', 'create')
  if (!input || !isId(input.sub)) return { ok: false, reason: 'Pick whose campaign it is.' }
  if (!isId(input.id)) return { ok: false, reason: 'Open New Campaign again.' }
  if ((input.task && !isId(input.task)) || (input.minutes && !isId(input.minutes))) return { ok: false, reason: 'Open it from the task again.' }
  const { data, error } = await (await client()).rpc('mkt_campaign_save', {
    p_id: null, p_rev: null, p_patch: { ...patchOf(input), id: input.id, sub: input.sub, ...(input.task ? { task: input.task } : {}), ...(input.minutes ? { minutes: input.minutes } : {}) },
  })
  const doc = error ? null : campaignFromDoc(data)
  if (!doc) return { ok: false, reason: words(error, 'The campaign could not be made. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, doc }
}

/** What changed on it. `quiet`: words still being typed — no other page is drawn again until the field is left; nothing in
 * the patch then only draws them. */
export async function saveMktCampaign(id: string, rev: number, patch: CampPatch & { files?: CampFilesPatch }, quiet = false): Promise<CampDone> {
  await requireActionOn('/marketing/campaigns/[id]', 'marketing', 'edit')
  if (!isId(id) || !Number.isInteger(rev)) return { ok: false, reason: GONE }
  const db = await client()
  const { data, error } = await db.rpc('mkt_campaign_save', { p_id: id, p_rev: rev, p_patch: patchOf(patch ?? {}) })
  if (error?.code === 'PT409') {
    const now = await db.rpc('mkt_campaign', { p_key: id })
    return { ok: false, reason: words(error, UNSAVED), fresh: campaignFromDoc(now.data) ?? undefined }
  }
  const doc = error ? null : campaignFromDoc(data)
  if (!doc) return { ok: false, reason: words(error, UNSAVED), ...(error?.code === '22023' ? { bad: true } : {}) }
  if (!quiet) revalidatePath('/marketing', 'layout')
  return { ok: true, doc }
}

/** Linked to a task or to minutes, or that taken off. */
export async function linkMktCampaign(campaign: string, kind: 'task' | 'minutes', id: string, on: boolean): Promise<CampAnswer> {
  await requireAnyActionOn(['/marketing', '/marketing/campaigns/[id]', '/marketing/projects', '/marketing/projects/[id]', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(campaign)) return { ok: false, reason: GONE }
  if ((kind !== 'task' && kind !== 'minutes') || !isId(id)) return { ok: false, reason: 'That is not there any more.' }
  const { error } = await (await client()).rpc('mkt_campaign_link', { p_campaign: campaign, p_kind: kind, p_id: id, p_on: on === true })
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}

/** Deleted by whoever made it, or a manager; put back within the hour (the page offers it for six seconds). `leaving`: asked on its
 * own page, which goes to the Work List and reads that afresh — drawn again here, it would say that there is no such page. */
export async function deleteMktCampaign(id: string, leaving = false): Promise<CampAnswer> {
  await requireAnyActionOn(['/marketing/campaigns/[id]', '/marketing/projects', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_campaign_delete', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  if (!leaving) revalidatePath('/marketing', 'layout')
  return { ok: true }
}

export async function restoreMktCampaign(id: string): Promise<CampAnswer> {
  await requireAnyActionOn(['/marketing/projects', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(id)) return { ok: false, reason: 'It can no longer be put back.' }
  const { error } = await (await client()).rpc('mkt_campaign_restore', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'It could not be put back. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}
