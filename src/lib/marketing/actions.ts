'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn, requireAnyActionOn } from '@/lib/auth'
import { addressFromParts, addressRefusal, cleanAddress, isEmptyAddress } from '@/lib/address/address'
import { MALAYSIA_DATA } from '@/lib/address/malaysia-data'
import { pushSoon } from '@/lib/push/outbox'
import { createClient } from '@/lib/supabase/server'
import { correctionOk, projectLogFromRow, type ProjectLog } from './audit'
import { billingFromRow, clientBillFromRow, type BillingPage } from './billing'
import { subFromRow, type MktSub } from './board'
import { metaAdInsights, type MetaFig } from '@/lib/member/crm-ad-names-meta'
import {
  adsPageFromRow, adsPatchOf, adsPeriod, adsValuesOf, choicesFromRow, crmFromRow, metaSum, type AdsChoice, type AdsCrm, type AdsMeta,
  type AdsPage, type AdsPatch, type AdsPeriod, type AdsValues,
} from './ads'
import { openDraftFromRow } from './drafts'
import { keyDatesFromRow, keyPatchOf, type KeyPatch, type MktKeyDate } from './key-dates'
import { freeFromRow, taskFromRow, type FreeBlock, type FreeType, type MktTaskPage } from './task'
import type { StageWork } from './tasks'
import { minutesFoldersFromRow, minutesTemplatesFromRow, type MinutesFolder, type MinutesTemplate } from './minutes'
import { picksOf } from './options'
import { productBookFromRow, type ProductBook, type ProductStatus } from './products'
import { productProjectFromRow, type ProductProjectPage } from './project'
import { replaceDoneFromRow, type ReplaceDone } from './replace'
import { workflowBookFromRow, type WfBook, type WfGroup } from './workflows'
import { choiceToRow } from './buddy/data'
import type { BuddySet } from './buddy/rules'
import { spaceFromRow, spacePatchOf, type Space, type SpacePatch } from './space'
import { chatMessageFromRow, type ChatMessage } from './chat'
import { reviewOpenFromRow, type ChatReviewOpen } from './chat-review'
import {
  libraryFromRow, NO_PROFILE, profileFromRow, profileToRow, SHARE_EXPIRIES, taskFilesFromRow, type Library, type LibProfile, type ShareExpiry,
  type TaskFile,
} from './library'

/**
 * Marketing's writes (2026-10-23, migs 20261023234000, 20261023235500, 20261023235800, 20261023235900, 20261024002000 and
 * 20261024004000) — New Project's quick and recurring tasks, a stage accepted, worked, handed on, approved or sent back,
 * Nudge, a series paused or ended, the Free space; the Workflow Builder's, the Minutes Builder's and the Product Builder's
 * drafts saved and published (a workflow cloned, a product retired or reactivated); a 📦 product project started, its
 * intake minutes written, signed, sent to the PIC, started before approval, resent; Marketing's own client added, a
 * client's details edited (mig 20261025034000).
 * Each asks its gate here and its cell again in
 * the database, which also decides whose stage it is. A refusal answers `{ ok: false, reason }` in words (production
 * masks a thrown message).
 */
export type Done<T = object> = ({ ok: true } & T) | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const words = (error: { message?: string } | null, fallback: string) => (error?.message?.trim() ? error.message.trim() : fallback)
/** A ringgit amount as sent: null for none, undefined for one that is not an amount (above zero, two decimals). */
const amountOf = (v: unknown): number | null | undefined =>
  v == null ? null : typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e13 && Math.round(v * 100) === v * 100 ? v : undefined
const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

async function client(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient
}

/** Every Marketing page draws the board: fresh after a write; the people told hear it on their phones. */
function freshen() {
  revalidatePath('/marketing', 'layout')
  pushSoon()
}

/** The task as it now stands, for the page that wrote it — no router refresh (it would drop every page kept). */
async function fresh(db: SupabaseClient, project: string): Promise<MktTaskPage | null> {
  const { data, error } = await db.rpc('mkt_project', { p_key: project })
  return error ? null : taskFromRow(data)
}

export interface NewTaskInput {
  sub: string
  kind: 'quick' | 'recurring'
  title: string
  type: string
  brief: string
  stages: Record<string, unknown>[]
  recur: Record<string, unknown> | null
  /** The project it is opened from (④-4c — answer 23), none for none. */
  from?: string | null
  /** The draft it was typed in (mig 20261025211000), dropped once the task is made. */
  draft?: string | null
  /** Its meeting minutes instead of what is written (②a-3 — mkt_task_create's p_minutes): { template, vals, notes, sign,
   * pic } — pic { name, whatsapp, name2?, whatsapp2? } when the PIC approves them (②a-4), else null. */
  minutes?: Record<string, unknown> | null
  /** The PIC a stage's 🔗 level asks, when the minutes do not name them (②a-5 — mkt_task_create's p_pic): { name, whatsapp,
   * name2?, whatsapp2? }; null for none. */
  pic?: Record<string, unknown> | null
  /** Who is told once it is done (2026-12-20 — mkt_task_notify); a recurring task's, once each run is. */
  notify?: string[]
  /** The workflow template it starts from, at the version laid out (2026-12-24 — mkt_task_from_template). */
  template?: { id: string; version: number } | null
}

/** The draft a project was made from, dropped — what fails here leaves it on the list, to discard by hand. */
async function dropDraft(db: SupabaseClient, draft: string | null | undefined) {
  if (draft && isId(draft)) await db.rpc('mkt_new_draft_drop', { p_id: draft })
}

/** New Project kept as it is typed (mig 20261025211000 — the user: "一有输入就会自动进 draft"): a new draft (id null), or
 * the viewer's own on the count it was last saved on — another window's save is never written over. Nothing else changes,
 * so no page is drawn again. */
export async function saveMktDraft(id: string | null, rev: number | null, data: Record<string, unknown>): Promise<Done<{ id: string; rev: number; at: string }>> {
  await requireActionOn('/marketing/new', 'marketing', 'create')
  if (id != null && !isId(id)) return { ok: false, reason: 'That draft is not there any more.' }
  if (id != null && !Number.isInteger(rev)) return { ok: false, reason: 'Reload the page and try again.' }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'Nothing to keep.' }
  const { data: r, error } = await (await client()).rpc('mkt_new_draft_save', { p_id: id, p_rev: id == null ? null : rev, p_data: data })
  if (error) return { ok: false, reason: words(error, 'The draft could not be saved. Please try again.') }
  const out = (r ?? {}) as { id?: string; rev?: number; updatedAt?: string }
  return { ok: true, id: String(out.id ?? ''), rev: Number(out.rev ?? 1), at: String(out.updatedAt ?? '') }
}

/** One of the viewer's drafts opened from New Project's list — its form as kept. */
export async function openMktDraft(id: string): Promise<Done<{ id: string; rev: number; data: unknown; at: string }>> {
  await requireActionOn('/marketing/new', 'marketing', 'create')
  if (!isId(id)) return { ok: false, reason: 'That draft is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_new_draft', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The draft could not be opened. Please try again.') }
  const r = openDraftFromRow(data)
  if (!r) return { ok: false, reason: 'That draft is not there any more.' }
  return { ok: true, ...r }
}

/** A draft discarded — the viewer's own. */
export async function dropMktDraft(id: string): Promise<Done> {
  await requireActionOn('/marketing/new', 'marketing', 'create')
  if (!isId(id)) return { ok: false, reason: 'That draft is not there any more.' }
  const { error } = await (await client()).rpc('mkt_new_draft_drop', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The draft could not be discarded. Please try again.') }
  return { ok: true }
}

/** New Project: a quick task, or a recurring one and its runs — opened from another, or from nowhere. */
export async function createMktTask(input: NewTaskInput): Promise<Done<{ id: string; track: string; open: string }>> {
  await requireActionOn('/marketing/new', 'marketing', 'create')
  if (!isId(input.sub)) return { ok: false, reason: 'Pick who the task is for.' }
  if (input.kind !== 'quick' && input.kind !== 'recurring') return { ok: false, reason: 'Pick a quick task or a recurring task.' }
  if (!Array.isArray(input.stages) || input.stages.length === 0) return { ok: false, reason: 'A task has 1 to 20 stages.' }
  if (input.from != null && !isId(input.from)) return { ok: false, reason: 'The project it is opened from is not there.' }
  const minutes = input.minutes ?? null
  if (minutes !== null && (typeof minutes !== 'object' || Array.isArray(minutes) || !isId(minutes.template))) {
    return { ok: false, reason: 'Pick the meeting minutes.' }
  }
  if (minutes?.pic != null && (typeof minutes.pic !== 'object' || Array.isArray(minutes.pic))) return { ok: false, reason: 'Name the PIC, or leave the PIC out.' }
  const pic = input.pic ?? null
  if (pic !== null && (typeof pic !== 'object' || Array.isArray(pic))) return { ok: false, reason: 'Name the PIC, or leave the PIC out.' }
  // Started from a workflow template (mig 20261224100000): the same task, naming the template's version.
  const tpl = input.template ?? null
  if (tpl !== null && (typeof tpl !== 'object' || !isId(tpl.id) || !Number.isInteger(tpl.version))) return { ok: false, reason: 'Pick the workflow again.' }
  const db = await client()
  const task = {
    p_subsidiary: input.sub,
    p_kind: input.kind,
    p_title: String(input.title ?? ''),
    p_q_type: String(input.type ?? ''),
    p_brief: String(input.brief ?? ''),
    p_stages: input.stages,
    p_recur: input.kind === 'recurring' ? input.recur : null,
    ...(input.from ? { p_source: input.from } : {}),
    ...(minutes ? { p_minutes: minutes } : {}),
    ...(pic ? { p_pic: pic } : {}),
  }
  const { data, error } = tpl ? await db.rpc('mkt_task_from_template', { p_workflow: tpl.id, p_version: tpl.version, ...task })
    : await db.rpc('mkt_task_create', task)
  if (error) return { ok: false, reason: words(error, 'The task could not be created. Please try again.') }
  const r = (data ?? {}) as { id?: string; track?: string; open?: string }
  // The task is made whatever this answers: its page says who is told, and changes it.
  const notify = (Array.isArray(input.notify) ? input.notify : []).filter(isId)
  if (notify.length && r.id) await db.rpc('mkt_task_notify', { p_project: r.id, p_people: notify })
  await dropDraft(db, input.draft)
  freshen()
  return { ok: true, id: String(r.id ?? ''), track: String(r.track ?? ''), open: String(r.open ?? r.id ?? '') }
}

/** Accept the stage that is yours — from My Space's tile or the task's page. */
export async function acceptMktStage(project: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn(['/marketing', '/marketing/projects/[id]'], 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_accept', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'The stage could not be accepted. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** Start the stage that is yours: it is on the way from now — accepted with it, when it was not yet. */
export async function startMktStage(project: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn(['/marketing', '/marketing/projects/[id]'], 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_start', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'The stage could not be started. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A post marked posted with its link (④-2c — the user's answer 15) — its owner's (the task's, the stage's) or the
 * manager's, once its task is done. Answered with the task as it now stands. */
export async function markMktPost(project: string, stage: number, field: string, link: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !Number.isInteger(stage) || stage < 0 || typeof field !== 'string' || !field) return { ok: false, reason: 'That post is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_post_mark', { p_project: project, p_stage: stage, p_field: field.slice(0, 200), p_link: String(link ?? '').slice(0, 600) })
  if (error) return { ok: false, reason: words(error, 'The post could not be marked. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A post's posted mark taken back (④-2c) — its owner's or the manager's. */
export async function unmarkMktPost(project: string, stage: number, field: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !Number.isInteger(stage) || stage < 0 || typeof field !== 'string' || !field) return { ok: false, reason: 'That post is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_post_unmark', { p_project: project, p_stage: stage, p_field: field.slice(0, 200) })
  if (error) return { ok: false, reason: words(error, 'The mark could not be taken back. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A record of the formal log corrected (④-3b — the user's answer 19, the manager's): a record of its own, *correction
 * of #n*; the record and the project untouched. Answered with the log as it now stands. */
export async function correctMktLogRecord(project: string, record: number, text: string): Promise<Done<{ log: ProjectLog | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project) || !Number.isSafeInteger(record) || record < 1) return { ok: false, reason: 'That record is not there.' }
  if (!correctionOk(String(text ?? ''))) return { ok: false, reason: 'Say what was wrong and what is right — 5 to 500 characters.' }
  const { data, error } = await (await client()).rpc('mkt_log_correct', { p_project: project, p_event: record, p_text: String(text).trim() })
  if (error) return { ok: false, reason: words(error, 'The correction could not be added. Please try again.') }
  freshen()
  return { ok: true, log: projectLogFromRow(data) }
}

/** What a person fills in on a stage or a sub-task, only what changed: a field cleared is null, a table its rows. */
export interface MktWorkPatch {
  notes?: string
  links?: StageWork['links']
  vals?: Record<string, string | boolean | string[] | { rows: string[][] } | null>
  /** The whole list, those just sent to the bucket among them. */
  files?: { path: string; name: string; field: string | null }[]
}
type Listed = NonNullable<MktWorkPatch['files']>
const listed = (files: Listed): Listed => (Array.isArray(files) ? files : []).slice(0, 40).map(f => ({
  path: String(f?.path ?? '').slice(0, 1100), name: String(f?.name ?? '').slice(0, 300), field: f?.field ? String(f.field).slice(0, 200) : null,
}))

/** Your stage's work: only what changed — a field cleared is sent as null. */
export async function saveMktWork(project: string, work: Omit<MktWorkPatch, 'files'>): Promise<Done<{ missing: string[] }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const { data, error } = await (await client()).rpc('mkt_stage_save', { p_project: project, p_work: work ?? {} })
  if (error) return { ok: false, reason: words(error, 'Your work could not be saved. Please try again.') }
  const missing = Array.isArray((data as { missing?: unknown })?.missing) ? ((data as { missing: unknown[] }).missing.map(String)) : []
  return { ok: true, missing }
}

/** Your stage's files (②b-2e, mig 20261025113000): the whole list — those already the stage's, the ones just sent to
 * the bucket under stage/ — each a File field's (field: its label) or the stage's own Files (null); one left out is
 * taken off. Answered with the task as it now stands (each file's size, who sent it, when). */
export async function saveMktStageFiles(project: string, files: { path: string; name: string; field: string | null }[]): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_save', { p_project: project, p_work: { files: listed(files) } })
  if (error) return { ok: false, reason: words(error, 'The files could not be saved. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** Hand your stage on: to its approver, or — none — completed. `pick`: who takes the next stage, when it is yours to pick. */
export async function submitMktStage(project: string, pick?: string | null): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  if (pick != null && !isId(pick)) return { ok: false, reason: 'Pick who takes the next stage.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_submit', { p_project: project, p_pick: pick ?? null })
  if (error) return { ok: false, reason: words(error, 'The stage could not be handed on. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** The approver's answer: approve, or request changes with a reason. Somebody named on the level decides — Marketing ·
 * Approve, or Edit (the team's: anybody may be named an approver since 2026-11-14 — the user: "被选上当审批人就能审");
 * mkt_stage_decide asks the same and that the level waits for them. */
export async function decideMktStage(project: string, approve: boolean, reason?: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireAnyActionOn('/marketing/projects/[id]', ['marketing', 'approve'], ['marketing', 'edit'])
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_stage_decide', { p_project: project, p_approve: approve === true, p_reason: reason ?? null })
  if (error) return { ok: false, reason: words(error, 'The answer could not be saved. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

// ── Sub-tasks (migs 20261025101000, 20261226230000): a part of the stage now given to somebody else by its owner — for one
// field of it, or of its own — accepted, begun, filled in and sent by whoever has it, reviewed by whoever gave it, passed on,
// moved or taken back. Each answers with the task as it now stands. ──────────────────────────────────

/** A part for somebody else on the roster, due on or before the stage's own day; `field`: the one it is for — what was typed
 * in it goes along, the answer comes back into it. */
export async function addMktSubtask(project: string, title: string, assignee: string, due: string, field: string | null = null): Promise<Done<{ page: MktTaskPage | null; code: string }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  if (!isId(assignee)) return { ok: false, reason: 'Pick who does it.' }
  if (!DAY.test(String(due ?? ''))) return { ok: false, reason: 'Give it a deadline.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_subtask_add', {
    p_project: project, p_title: String(title ?? '').slice(0, 200), p_assignee: assignee, p_due: due, p_field: field ? String(field).slice(0, 200) : null,
  })
  if (error) return { ok: false, reason: words(error, 'The sub-task could not be made. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project), code: String((data as { code?: unknown } | null)?.code ?? '') }
}

/** Accept a sub-task that is yours, or start it. */
export async function takeMktSubtask(project: string, subtask: string, start: boolean): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That sub-task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_take', { p_subtask: subtask, p_start: start === true })
  if (error) return { ok: false, reason: words(error, 'It could not be accepted. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** What stands in your sub-task, only what changed — its files the whole list, those just sent to the bucket under subtask/
 * among them. Answered with the task as it now stands once its files changed, else with nothing new. */
export async function saveMktSubtask(project: string, subtask: string, work: MktWorkPatch): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That sub-task is not there.' }
  const files = work?.files ? listed(work.files) : null
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_save', { p_subtask: subtask, p_work: { ...(work ?? {}), ...(files ? { files } : {}) } })
  if (error) return { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
  if (!files) return { ok: true, page: null }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** Your sub-task sent to whoever gave it — what it holds, whole: v1, v2 … */
export async function deliverMktSubtask(project: string, subtask: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That sub-task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_deliver', { p_subtask: subtask })
  if (error) return { ok: false, reason: words(error, 'It could not be sent. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A sub-task passed to somebody else, or due another day (`was`: the day the screen showed) — whoever gave it, or a manager. */
export async function changeMktSubtask(project: string, subtask: string, change: { staff: string } | { day: string; was: string | null }): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireAnyActionOn(['/marketing/projects', '/marketing/projects/[id]'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That sub-task is not there.' }
  const staff = 'staff' in change ? change.staff : null
  const day = 'day' in change ? change.day : null
  if (staff !== null && !isId(staff)) return { ok: false, reason: 'Pick who does it.' }
  if (day !== null && !DAY.test(day)) return { ok: false, reason: 'Pick today or a later day.' }
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_change', { p_subtask: subtask, p_staff: staff, p_due: day, p_was: 'was' in change ? change.was : null })
  if (error) return { ok: false, reason: words(error, 'It could not be changed. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A sub-task's review, by whoever gave it: yes, or back with what should change. */
export async function reviewMktSubtask(project: string, subtask: string, approve: boolean, reason?: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That subtask is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_review', { p_subtask: subtask, p_approve: approve === true, p_reason: approve === true ? null : String(reason ?? '').slice(0, 2000) })
  if (error) return { ok: false, reason: words(error, 'The review could not be saved. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A sub-task not approved yet, taken back by whoever gave it, or a manager: what stood in it goes back into its field. */
export async function removeMktSubtask(project: string, subtask: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireAnyActionOn(['/marketing/projects', '/marketing/projects/[id]'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(project) || !isId(subtask)) return { ok: false, reason: 'That subtask is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_subtask_remove', { p_subtask: subtask })
  if (error) return { ok: false, reason: words(error, 'The subtask could not be taken back. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** The manager's Nudge: a notice to whoever the task waits on, at most one an hour. */
export async function nudgeMkt(project: string): Promise<Done<{ who: string; already: boolean }>> {
  // Tracking's person card, and the task page's MM banner (Workflow Builder 2a).
  await requireActionOn(['/marketing/projects/[id]', '/marketing/tracking'], 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const { data, error } = await (await client()).rpc('mkt_nudge', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'The nudge could not be sent. Please try again.') }
  pushSoon()
  const r = (data ?? {}) as { who?: string; already?: boolean }
  return { ok: true, who: String(r.who ?? ''), already: r.already === true }
}

/** A recurring task paused, resumed or ended (`current`: the run or series the page shows, read again). */
export async function setMktSeries(series: string, to: 'pause' | 'resume' | 'end', current?: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(series) || (current != null && !isId(current))) return { ok: false, reason: 'That recurring task is not there.' }
  if (to !== 'pause' && to !== 'resume' && to !== 'end') return { ok: false, reason: 'Pause, resume or end.' }
  const db = await client()
  const { error } = await db.rpc('mkt_series_set', { p_series: series, p_to: to })
  if (error) return { ok: false, reason: words(error, 'The recurring task could not be changed. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, current ?? series) }
}

/** The Workflow Builder's categories, groups and templates as they now stand (migs 20261023235500, 20261113200000);
 * null when they cannot be read. */
async function freshWorkflows(db: SupabaseClient): Promise<WfBook | null> {
  const { data, error } = await db.rpc('mkt_workflows')
  return error ? null : workflowBookFromRow(data)
}

/** A template made (`id` null: its category — `category` an id, or `action` a name found or made — its name and first
 * stages), or what changed of its draft saved — `rev`, the draft the builder last saw; a draft somebody saved since is
 * not written over. */
export async function saveMktWorkflow(id: string | null, rev: number | null, patch: Record<string, unknown>): Promise<Done<{ id: string; rev: number; book: WfBook | null }>> {
  // The Product Builder makes an action's Standard template too (+ New action workflow).
  await requireActionOn(['/marketing/workflows', '/marketing/products'], 'marketing', 'manage')
  if (id !== null && !isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (id !== null && !Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_workflow_save', { p_id: id, p_rev: id === null ? null : rev, p_patch: patch })
  if (error) return { ok: false, reason: words(error, 'The template could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; rev?: number }
  // A new template: the list again, so the builder shows it where it belongs.
  return { ok: true, id: String(r.id ?? ''), rev: Number(r.rev ?? 1), book: id === null ? await freshWorkflows(db) : null }
}

/** The draft, as its publisher saw it, published as the template's next version. */
export async function publishMktWorkflow(id: string, rev: number): Promise<Done<{ version: number; live: number }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const { data, error } = await (await client()).rpc('mkt_workflow_publish', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The template could not be published. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { version?: number; live?: number }
  return { ok: true, version: Number(r.version ?? 0), live: Number(r.live ?? 0) }
}

/** A new template of the same category from this one's draft ("… copy"). */
export async function cloneMktWorkflow(id: string): Promise<Done<{ id: string; tname: string; book: WfBook | null }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_workflow_clone', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The template could not be cloned. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; tname?: string }
  return { ok: true, id: String(r.id ?? ''), tname: String(r.tname ?? ''), book: await freshWorkflows(db) }
}

/** A template never published, deleted (the user's answer 8, mig 20261025004100) — refused while a product's draft links
 * it; the list as it now stands. */
export async function deleteMktWorkflow(id: string, rev: number): Promise<Done<{ book: WfBook | null }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const db = await client()
  const { error } = await db.rpc('mkt_workflow_delete', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The template could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, book: await freshWorkflows(db) }
}

/** A template renamed from the picker (mig 20261113200000) — its draft's next count. */
export async function renameMktWorkflow(id: string, tname: string): Promise<Done<{ rev: number }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_workflow_rename', { p_id: id, p_tname: String(tname ?? '').slice(0, 80) })
  if (error) return { ok: false, reason: words(error, 'The template could not be renamed. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, rev: Number((data as { rev?: number } | null)?.rev ?? 1) }
}

/** A category made with a Standard template of one stage (the prototype's commitAct) — refused when the name is there. */
export async function addMktWfCategory(name: string, emoji: string | null): Promise<Done<{ id: string; rev: number; category: string; book: WfBook | null }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  const db = await client()
  const { data, error } = await db.rpc('mkt_wf_category_add', { p_name: String(name ?? '').slice(0, 80), p_emoji: emoji })
  if (error) return { ok: false, reason: words(error, 'The category could not be added. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; rev?: number; category?: string }
  return { ok: true, id: String(r.id ?? ''), rev: Number(r.rev ?? 1), category: String(r.category ?? ''), book: await freshWorkflows(db) }
}

/** A category renamed (every template's action with it) or given another icon. */
export async function editMktWfCategory(id: string, change: { name: string } | { emoji: string }): Promise<Done<{ book: WfBook | null }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That category is not there any more.' }
  const db = await client()
  const { error } = 'name' in change
    ? await db.rpc('mkt_wf_category_rename', { p_id: id, p_name: String(change.name ?? '').slice(0, 80) })
    : await db.rpc('mkt_wf_category_icon', { p_id: id, p_emoji: String(change.emoji ?? '').slice(0, 16) })
  if (error) return { ok: false, reason: words(error, 'The category could not be changed. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, book: await freshWorkflows(db) }
}

/** A category deleted with its templates — refused while one was ever published or a product links one. */
export async function deleteMktWfCategory(id: string): Promise<Done<{ book: WfBook | null }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That category is not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_wf_category_delete', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The category could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, book: await freshWorkflows(db) }
}

/** + New group: Marketing's own, the next hue (mig 20261113200000). */
export async function addMktGroup(name: string): Promise<Done<{ group: WfGroup }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  const { data, error } = await (await client()).rpc('mkt_group_add', { p_name: String(name ?? '').slice(0, 80) })
  if (error) return { ok: false, reason: words(error, 'The group could not be added. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { key?: string; name?: string; hue?: number }
  return { ok: true, group: { key: String(r.key ?? ''), name: String(r.name ?? ''), hue: Number(r.hue ?? 60) } }
}

/** The Minutes Builder's templates as they now stand (mig 20261023235800); null when they cannot be read. */
async function freshMinutes(db: SupabaseClient): Promise<MinutesTemplate[] | null> {
  return (await freshMinutesBook(db))?.templates ?? null
}
/** …with their folders (v2, mig 20261112180000). */
async function freshMinutesBook(db: SupabaseClient): Promise<{ templates: MinutesTemplate[]; folders: MinutesFolder[] } | null> {
  const { data, error } = await db.rpc('mkt_minutes_templates')
  return error ? null : { templates: minutesTemplatesFromRow(data), folders: minutesFoldersFromRow(data) }
}

/** A minutes template made (`id` null: its name, first fields and rules), or what changed of its draft saved — `rev`,
 * the draft the builder last saw; a draft somebody saved since is not written over. */
export async function saveMktMinutes(id: string | null, rev: number | null, patch: Record<string, unknown>): Promise<Done<{ id: string; rev: number; templates: MinutesTemplate[] | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (id !== null && !isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (id !== null && !Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_save', { p_id: id, p_rev: id === null ? null : rev, p_patch: patch })
  if (error) return { ok: false, reason: words(error, 'The template could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; rev?: number }
  // A new template: the list again, so the builder shows it where it belongs.
  return { ok: true, id: String(r.id ?? ''), rev: Number(r.rev ?? 1), templates: id === null ? await freshMinutes(db) : null }
}

/** The minutes template's draft, as its publisher saw it, published as its next version. */
export async function publishMktMinutes(id: string, rev: number): Promise<Done<{ version: number }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const { data, error } = await (await client()).rpc('mkt_minutes_publish', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The template could not be published. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, version: Number((data as { version?: number } | null)?.version ?? 0) }
}

/** A minutes template never published, deleted (mig 20261025004100) — refused while a product takes it as its intake. */
export async function deleteMktMinutes(id: string, rev: number): Promise<Done<{ templates: MinutesTemplate[] | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_delete', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The template could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, templates: await freshMinutes(db) }
}

/** A minutes template copied as a new draft, never published — "<name> copy", after the original (v2). */
export async function duplicateMktMinutes(id: string): Promise<Done<{ id: string; name: string; templates: MinutesTemplate[] | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_duplicate', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The template could not be duplicated. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; name?: string }
  return { ok: true, id: String(r.id ?? ''), name: String(r.name ?? ''), templates: await freshMinutes(db) }
}

/** The draft put back to the version last published (v2) — `rev`, the draft the builder last saw. */
export async function discardMktMinutes(id: string, rev: number): Promise<Done<{ rev: number; templates: MinutesTemplate[] | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That template is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_discard', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The changes could not be discarded. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, rev: Number((data as { rev?: number } | null)?.rev ?? rev), templates: await freshMinutes(db) }
}

/** A minutes template moved into a folder, or out of every folder (`folder` null) — no new draft (v2). */
export async function moveMktMinutes(id: string, folder: string | null): Promise<Done<{ moved: true }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id) || (folder !== null && !isId(folder))) return { ok: false, reason: 'That template or folder is not there any more.' }
  const { error } = await (await client()).rpc('mkt_minutes_move', { p_id: id, p_folder: folder })
  if (error) return { ok: false, reason: words(error, 'The template could not be moved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, moved: true }
}

/** A minutes folder made (`id` null, inside `parent`) or renamed (v2). */
export async function saveMktMinutesFolder(id: string | null, parent: string | null, name: string): Promise<Done<{ folder: MinutesFolder }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if ((id !== null && !isId(id)) || (parent !== null && !isId(parent))) return { ok: false, reason: 'That folder is not there any more.' }
  if (typeof name !== 'string') return { ok: false, reason: 'Name the folder.' }
  const { data, error } = await (await client()).rpc('mkt_minutes_folder_save', { p_id: id, p_parent: parent, p_name: name })
  if (error) return { ok: false, reason: words(error, 'The folder could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const [folder] = minutesFoldersFromRow({ folders: [data] })
  return folder ? { ok: true, folder } : { ok: false, reason: 'The folder could not be saved. Please try again.' }
}

/** A minutes folder deleted — its folders and templates move up a level (v2). */
export async function deleteMktMinutesFolder(id: string): Promise<Done<{ book: { templates: MinutesTemplate[]; folders: MinutesFolder[] } | null }>> {
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That folder is not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_folder_delete', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'The folder could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, book: await freshMinutesBook(db) }
}

/** The Product Builder's book as it now stands (mig 20261023235900); null when it cannot be read. */
async function freshProducts(db: SupabaseClient): Promise<ProductBook | null> {
  const { data, error } = await db.rpc('mkt_products')
  return error ? null : productBookFromRow(data)
}

/** A product made (`id` null — its code made too), or what changed of its draft saved — `rev`, the draft the builder
 * last saw; a draft somebody saved since is not written over; a retired product is read-only. */
export async function saveMktProduct(id: string | null, rev: number | null, patch: Record<string, unknown>): Promise<Done<{ id: string; code: string; rev: number; book: ProductBook | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (id !== null && !isId(id)) return { ok: false, reason: 'That product is not there any more.' }
  if (id !== null && !Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_save', { p_id: id, p_rev: id === null ? null : rev, p_patch: patch })
  if (error) return { ok: false, reason: words(error, 'The product could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { id?: string; code?: string; rev?: number }
  // A new product: the book again, so the builder shows it where it belongs.
  return { ok: true, id: String(r.id ?? ''), code: String(r.code ?? ''), rev: Number(r.rev ?? 1), book: id === null ? await freshProducts(db) : null }
}

/** The product's draft, as its publisher saw it, published as its next version — on sale from the day it takes effect. */
export async function publishMktProduct(id: string, rev: number): Promise<Done<{ version: number; effectiveFrom: string | null; live: number; book: ProductBook | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That product is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_publish', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The product could not be published. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { version?: number; effectiveFrom?: string; live?: number }
  return { ok: true, version: Number(r.version ?? 0), effectiveFrom: r.effectiveFrom ? String(r.effectiveFrom) : null, live: Number(r.live ?? 0), book: await freshProducts(db) }
}

/** A product deleted (v2, mig 20261116200000): one never published is gone; one once on sale is soft-deleted — off the
 * list, the pickers and the packages, out of draft quotations; its versions stay for the projects and quotations on them. */
export async function deleteMktProduct(id: string, rev: number): Promise<Done<{ book: ProductBook | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That product is not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the builder and try again.' }
  const db = await client()
  const { error } = await db.rpc('mkt_product_delete', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The product could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, book: await freshProducts(db) }
}

/** A product retired (picked for no new project; those running keep their version) or reactivated. */
export async function setMktProductStatus(id: string, to: 'retire' | 'reactivate'): Promise<Done<{ status: ProductStatus; retiredOn: string | null; live: number; book: ProductBook | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That product is not there any more.' }
  if (to !== 'retire' && to !== 'reactivate') return { ok: false, reason: 'Retire or reactivate.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_status', { p_id: id, p_to: to })
  if (error) return { ok: false, reason: words(error, 'The product could not be changed. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { status?: string; retiredOn?: string; live?: number }
  return { ok: true, status: r.status === 'retired' ? 'retired' : 'active', retiredOn: r.retiredOn ? String(r.retiredOn) : null, live: Number(r.live ?? 0), book: await freshProducts(db) }
}

/** A product's revenue account (②b-2h): Finance's, picked from its list — set at once, no new version; null for none. */
export async function setMktProductAccount(id: string, code: string | null): Promise<Done<{ account: string | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: 'That product is not there any more.' }
  const c = typeof code === 'string' ? code.trim() : ''
  if (c.length > 20) return { ok: false, reason: 'Pick its revenue account from the list.' }
  const { data, error } = await (await client()).rpc('mkt_product_account', { p_product: id, p_code: c || null })
  if (error) return { ok: false, reason: words(error, 'The account could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  const r = (data ?? {}) as { account?: string | null }
  return { ok: true, account: typeof r.account === 'string' && r.account ? r.account : null }
}

/** A product project's page as it now stands, for the page that wrote it. */
async function freshProject(db: SupabaseClient, project: string): Promise<ProductProjectPage | null> {
  const { data, error } = await db.rpc('mkt_product_project', { p_key: project })
  return error ? null : productProjectFromRow(data)
}

/** New Project › 📦 Product project: made on the product's version in effect, its intake minutes ready to fill in — with
 * the manager's amount (②b-2b: a quote; the list price when none is typed). */
export async function startMktProduct(sub: string, product: string, amount?: number | null, from?: string | null, draft?: string | null): Promise<Done<{ id: string; track: string }>> {
  await requireActionOn('/marketing/new', 'marketing', 'manage')
  if (!isId(sub)) return { ok: false, reason: 'Pick who the project is for.' }
  if (!isId(product)) return { ok: false, reason: 'Pick a product.' }
  const a = amountOf(amount)
  if (a === undefined) return { ok: false, reason: 'An amount in ringgit above zero, at most two decimals.' }
  // Opened from another (④-4c — answer 23).
  if (from != null && !isId(from)) return { ok: false, reason: 'The project it is opened from is not there.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_start', {
    p_sub: sub, p_product: product, ...(a === null ? {} : { p_amount: a }), ...(from ? { p_source: from } : {}),
  })
  if (error) return { ok: false, reason: words(error, 'The project could not be started. Please try again.') }
  // The draft it was typed in (mig 20261025211000).
  await dropDraft(db, draft)
  freshen()
  const r = (data ?? {}) as { id?: string; track?: string }
  return { ok: true, id: String(r.id ?? ''), track: String(r.track ?? '') }
}

/** Minutes written: only what changed, on the minutes the page last saw. A change the PIC sees after they approved sends
 * the project back to them — the page then comes back as it now stands; so it does when the second PIC changed (their
 * own link made, or gone — mig 20261025034000). */
export async function fillMktMinutes(minutes: string, project: string, rev: number, patch: Record<string, unknown>): Promise<Done<{ rev: number; reapproval: boolean; page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the page and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_fill', { p_minutes: minutes, p_rev: rev, p_patch: patch })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be saved. Please try again.') }
  const r = (data ?? {}) as { rev?: number; reapproval?: boolean }
  const again = r.reapproval === true || 'pic2' in patch
  if (again) freshen()
  return { ok: true, rev: Number(r.rev ?? rev + 1), reapproval: r.reapproval === true, page: again ? await freshProject(db, project) : null }
}

/** An attendee signs the minutes, as themselves. */
export async function signMktMinutes(minutes: string, project: string): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_sign', { p_minutes: minutes })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be signed. Please try again.') }
  return { ok: true, page: await freshProject(db, project) }
}

/** A task's meeting minutes signed by an attendee, as themselves (②a-3) — the last signature completes them. Answered with
 * the task as it now stands. */
export async function signMktTaskMinutes(minutes: string, project: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_sign', { p_minutes: minutes })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be signed. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A task's meeting minutes written after (②a-3) — its owner's or a manager's (the database decides): only what changed,
 * on the minutes the page last saw. Its PICs too, when the PIC approves them (②a-4 — the database refuses them on a task
 * that does not ask the PIC); an edit the PIC sees after an approval sends them back — the task then comes back as it
 * now stands, as it does when the second PIC changed (their own link made, or gone). */
export async function fillMktTaskMinutes(minutes: string, project: string, rev: number, patch: Record<string, unknown>): Promise<Done<{ rev: number; reapproval: boolean; page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the page and try again.' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_minutes_fill', { p_minutes: minutes, p_rev: rev, p_patch: patch })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be saved. Please try again.') }
  const r = (data ?? {}) as { rev?: number; reapproval?: boolean }
  const again = r.reapproval === true || 'pic2' in patch
  if (again) freshen()
  return { ok: true, rev: Number(r.rev ?? rev + 1), reapproval: r.reapproval === true, page: again ? await fresh(db, project) : null }
}

/** A task's minutes sent to the PIC (②a-4) — its owner's or a manager's (the database decides): the tracking link made,
 * the task waiting for their approval. Answered with the task as it now stands. */
export async function sendMktTaskMinutes(minutes: string, project: string, rev: number): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the page and try again.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_send', { p_minutes: minutes, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be sent. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A task's minutes sent to the PIC again after the changes they asked for (②a-4) — its owner's or a manager's. */
export async function resendMktTask(project: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_project_resend', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'It could not be resent. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** A task started before the PIC approves its minutes (②a-4 — answer 53): the manager's, the reason kept in the trail — its
 * work starts that day. */
export async function overrideMktTask(project: string, reason: string): Promise<Done<{ page: MktTaskPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_project_override', { p_project: project, p_reason: String(reason ?? '') })
  if (error) return { ok: false, reason: words(error, 'It could not be started. Please try again.') }
  freshen()
  return { ok: true, page: await fresh(db, project) }
}

/** The intake minutes sent: the tracking link made, the project waits for the PIC (or, with no PIC sign-off, is approved). */
export async function sendMktMinutes(minutes: string, project: string, rev: number): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(minutes) || !isId(project)) return { ok: false, reason: 'Those minutes are not there any more.' }
  if (!Number.isInteger(rev)) return { ok: false, reason: 'Reload the page and try again.' }
  const db = await client()
  const { error } = await db.rpc('mkt_minutes_send', { p_minutes: minutes, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'The minutes could not be sent. Please try again.') }
  freshen()
  return { ok: true, page: await freshProject(db, project) }
}

/** Started before the PIC approves — the reason kept in the trail. */
export async function overrideMktProject(project: string, reason: string): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_project_override', { p_project: project, p_reason: String(reason ?? '') })
  if (error) return { ok: false, reason: words(error, 'It could not be started. Please try again.') }
  freshen()
  return { ok: true, page: await freshProject(db, project) }
}

/** Sent to the PIC again, after the changes they asked for. */
export async function resendMktProject(project: string): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_project_resend', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'It could not be resent. Please try again.') }
  freshen()
  return { ok: true, page: await freshProject(db, project) }
}

/** The work starts (②b-2a): the product's deliverables made — each action × its quantity — each to be planned; a
 * recurring one's every month after on its run day (②b-2f — the user's answer 12). */
export async function beginMktProduct(project: string, runDay?: number | null): Promise<Done<{ page: ProductProjectPage | null; deliverables: number }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_begin', { p_project: project, ...(Number.isInteger(runDay) ? { p_run_day: runDay } : {}) })
  if (error) return { ok: false, reason: words(error, 'The work could not be started. Please try again.') }
  freshen()
  const made = data && typeof data === 'object' ? Number((data as { deliverables?: unknown }).deliverables) || 0 : 0
  return { ok: true, page: await freshProject(db, project), deliverables: made }
}

/** A recurring product project's run day moved (②b-2f): the months not made yet are made on the new day. */
export async function setMktRunDay(project: string, day: number): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  if (!Number.isInteger(day) || day < 1 || day > 28) return { ok: false, reason: 'Pick a day from the 1st to the 28th.' }
  const { data, error } = await (await client()).rpc('mkt_product_run_day', { p_project: project, p_day: day })
  if (error) return { ok: false, reason: words(error, 'The run day could not be saved. Please try again.') }
  freshen()
  return { ok: true, page: productProjectFromRow(data) }
}

/** An option added to a shared list on the spot (③d-2 — the user's answer 9): whoever fills a choice in, or the manager
 * on the canvas. Answers the list, and the option as the list keeps it (one there already in other letters keeps its own
 * spelling). */
export async function addMktOption(list: string, option: string): Promise<Done<{ list: string; opts: string[]; option: string }>> {
  await requireActionOn(['/marketing/projects/[id]', '/marketing/workflows'], 'marketing', 'edit')
  if (typeof list !== 'string' || !/^[A-Z][A-Za-z ]{1,39}$/.test(list)) return { ok: false, reason: 'That list is not there.' }
  if (typeof option !== 'string' || !option.trim() || option.trim().length > 40) return { ok: false, reason: 'An option of 1 to 40 characters.' }
  const { data, error } = await (await client()).rpc('mkt_option_add', { p_list: list, p_option: option })
  if (error) return { ok: false, reason: words(error, 'The option could not be added. Please try again.') }
  const r = (data ?? {}) as { list?: unknown; opts?: unknown; option?: unknown }
  return { ok: true, list: String(r.list ?? list), opts: picksOf(r.opts), option: String(r.option ?? option.trim()) }
}

/** An option taken off a shared list — the manager's, on the canvas; an answer that picked it keeps it. */
export async function removeMktOption(list: string, option: string): Promise<Done<{ list: string; opts: string[] }>> {
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  if (typeof list !== 'string' || !/^[A-Z][A-Za-z ]{1,39}$/.test(list)) return { ok: false, reason: 'That list is not there.' }
  if (typeof option !== 'string' || !option) return { ok: false, reason: 'That option is not on the list.' }
  const { data, error } = await (await client()).rpc('mkt_option_remove', { p_list: list, p_option: option })
  if (error) return { ok: false, reason: words(error, 'The option could not be taken off. Please try again.') }
  const r = (data ?? {}) as { list?: unknown; opts?: unknown }
  return { ok: true, list: String(r.list ?? list), opts: picksOf(r.opts) }
}

/** A recurring project paused (②b-2g — no month's work made while it is paused; still billed, answer 51) or resumed
 * (from this month: a month whose run day came while it was paused is left out). */
export async function pauseMktProduct(project: string, pause: boolean): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  if (typeof pause !== 'boolean') return { ok: false, reason: 'Reload the page and try again.' }
  const { data, error } = await (await client()).rpc('mkt_product_pause', { p_project: project, p_pause: pause })
  if (error) return { ok: false, reason: words(error, `The project could not be ${pause ? 'paused' : 'resumed'}. Please try again.`) }
  freshen()
  return { ok: true, page: productProjectFromRow(data) }
}

/** A deliverable's Assignment Plan saved (②b-2a): its start day, each stage's person, approvals, days and subtasks —
 * and, once it has opened, why a stage changes hands. */
export async function planMktDeliverable(project: string, plan: Record<string, unknown>): Promise<Done<{ page: MktTaskPage | null; reassigned: number }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That deliverable is not there.' }
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.stages)) return { ok: false, reason: 'Reload the page and try again.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_deliverable_plan', { p_project: project, p_plan: plan })
  if (error) return { ok: false, reason: words(error, 'The plan could not be saved. Please try again.') }
  freshen()
  const moved = data && typeof data === 'object' ? Number((data as { reassigned?: unknown }).reassigned) || 0 : 0
  return { ok: true, page: await fresh(db, project), reassigned: moved }
}

/** An address as a form sent it: the six parts checked against Malaysia's list (the page asked first), tidied — null for
 * none; a refusal in words. */
function billAddress(v: unknown): { ok: true; address: ReturnType<typeof cleanAddress> | null } | { ok: false; reason: string } {
  if (v == null) return { ok: true, address: null }
  const a = addressFromParts(v)
  if (!a) return { ok: false, reason: 'An address in its parts.' }
  if (isEmptyAddress(a)) return { ok: true, address: null }
  const refused = addressRefusal(a, MALAYSIA_DATA)
  return refused ? { ok: false, reason: refused } : { ok: true, address: cleanAddress(a) }
}
const words200 = (v: unknown) => (v == null ? null : String(v).slice(0, 200))

/** Marketing's own client (+ Add subsidiary): its name and PIC, and its billing details when given (②b-2b — the user's
 * answer 50); its code made by the database. */
export async function addMktClient(name: string, pic: string, bill?: { name?: string | null; address?: unknown; phone?: string | null; email?: string | null } | null): Promise<Done<{ sub: MktSub }>> {
  await requireActionOn('/marketing/new', 'marketing', 'manage')
  const n = String(name ?? '').trim()
  if (!n) return { ok: false, reason: 'Name the company or client.' }
  let p_bill: Record<string, unknown> | null = null
  if (bill) {
    const a = billAddress(bill.address)
    if (!a.ok) return a
    p_bill = { name: words200(bill.name), address: a.address, phone: words200(bill.phone), email: words200(bill.email) }
  }
  const { data, error } = await (await client()).rpc('mkt_sub_add', {
    p_name: n.slice(0, 200), p_pic: String(pic ?? '').trim().slice(0, 200) || null, ...(p_bill ? { p_bill } : {}),
  })
  if (error || !data || typeof data !== 'object') return { ok: false, reason: words(error, 'The client could not be added. Please try again.') }
  freshen()
  return { ok: true, sub: subFromRow(data as Record<string, unknown>) }
}

const CLIENT_KEYS = ['name', 'pic', 'whatsapp', 'pic2', 'whatsapp2', 'billName', 'billPhone', 'billEmail'] as const
export type ClientPatchKey = (typeof CLIENT_KEYS)[number] | 'billAddress'

/** A client's details edited on its page (②b-2d-2a, mig 20261025034000): only the fields that changed — its name
 * (Marketing's own clients; a group company keeps its own), its PIC and their WhatsApp, its second PIC and theirs; an
 * outside client's billing details (②b-2b, mig 20261025121000 — its name, address, phone, email). */
export async function editMktClient(sub: string, patch: Partial<Record<ClientPatchKey, unknown>>): Promise<Done<{ sub: MktSub; bill: ReturnType<typeof clientBillFromRow> }>> {
  await requireActionOn('/marketing/subsidiaries/[code]', 'marketing', 'manage')
  if (!isId(sub)) return { ok: false, reason: 'That client is not there.' }
  const clean: Record<string, unknown> = {}
  for (const k of CLIENT_KEYS) if (patch && k in patch) clean[k] = words200(patch[k])
  if (patch && 'billAddress' in patch) {
    const a = billAddress(patch.billAddress)
    if (!a.ok) return a
    clean.billAddress = a.address
  }
  if (!Object.keys(clean).length) return { ok: false, reason: 'Nothing changed.' }
  const { data, error } = await (await client()).rpc('mkt_sub_edit', { p_sub: sub, p_patch: clean })
  if (error || !data || typeof data !== 'object') return { ok: false, reason: words(error, 'The client could not be saved. Please try again.') }
  freshen()
  return { ok: true, sub: subFromRow(data as Record<string, unknown>), bill: clientBillFromRow((data as Record<string, unknown>).bill) }
}

/** A PIC's calendar link (⑤-2, mig 20261025161000 — `PIC Calendar.dc.html`): the first PIC's or the second's — made when
 * there is none (or its PIC changed since), the same one otherwise; `renew` makes a new one and the old one stops
 * working. Nothing on any page changes with it. */
export async function mktCalendarLink(sub: string, slot: 1 | 2, renew = false): Promise<Done<{ code: string }>> {
  await requireActionOn('/marketing/subsidiaries/[code]', 'marketing', 'manage')
  if (!isId(sub)) return { ok: false, reason: 'That subsidiary is not there.' }
  if (slot !== 1 && slot !== 2) return { ok: false, reason: 'Pick its first PIC or its second.' }
  const { data, error } = await (await client()).rpc('mkt_sub_cal_link', { p_sub: sub, p_slot: slot, p_renew: renew === true })
  if (error || typeof data !== 'string' || !/^[0-9a-f]{32}$/.test(data)) {
    return { ok: false, reason: words(error, 'The calendar link could not be made. Please try again.') }
  }
  return { ok: true, code: data }
}

// ── A project's Ads report (mig 20261025235800 — the user's answer 57: from the CRM, set by the Ads person) ─────────

const AD_ID = /^\d{5,32}$/

/** The CRM's ads to pick from (name, Page, Meta's status, leads so far) — Marketing · Edit. */
export async function readMktAdsChoices(): Promise<Done<{ choices: AdsChoice[] }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  const { data, error } = await (await client()).rpc('mkt_ads_choices')
  if (error) return { ok: false, reason: words(error, 'The CRM’s ads could not be read. Please try again.') }
  return { ok: true, choices: choicesFromRow(data) }
}

/** Its Ads report set up, or changed — only what changed is sent. The page's part comes back. */
export async function saveMktAds(project: string, patch: AdsPatch): Promise<Done<{ ads: AdsPage }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const clean = adsPatchOf(patch)
  if (!clean) return { ok: false, reason: 'Nothing changed.' }
  const { data, error } = await (await client()).rpc('mkt_ads_save', { p_project: project, p_patch: clean })
  if (error) return { ok: false, reason: words(error, 'The Ads report could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, ads: adsPageFromRow(data) }
}

/**
 * A period's figures to publish: what the CRM counts for its ads over its days (the database's, counts only) and what
 * Meta's Ads Manager says — spend, impressions, reach, clicks, conversations — for the same days, read by the server
 * with the system user's token, as the CRM's Ads Performance reads them; *Spend so far* from its first day. Marketing ·
 * Edit; only the ads its setup picked; six asked of Meta at a time.
 */
export async function readMktAdsFigures(project: string, no: number): Promise<Done<{
  period: AdsPeriod; crm: AdsCrm | null; meta: AdsMeta | null; toDate: number | null; metaRead: number; metaOf: number; metaOff: boolean
}>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !Number.isInteger(no) || no < 1 || no > 1000) return { ok: false, reason: 'That report is not one of its periods.' }
  const db = await client()
  const page = await db.rpc('mkt_ads_page', { p_project: project })
  if (page.error) return { ok: false, reason: words(page.error, 'The Ads report could not be read. Please try again.') }
  const setup = adsPageFromRow(page.data).setup
  if (!setup) return { ok: false, reason: 'Set up its Ads report first.' }
  const period = adsPeriod(setup.every, setup.startsOn, no)
  const crm = await db.rpc('mkt_ads_crm', { p_project: project, p_from: period.from, p_until: period.until })
  if (crm.error) return { ok: false, reason: words(crm.error, 'The CRM’s figures could not be read. Please try again.') }
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const ads = setup.ads.filter(id => AD_ID.test(id)).slice(0, 40)
  if (!token || !ads.length) return { ok: true, period, crm: crmFromRow(crm.data), meta: null, toDate: null, metaRead: 0, metaOf: ads.length, metaOff: !token }
  const read = async (since: string, until: string) => {
    const figs: (MetaFig | null)[] = []
    for (let i = 0; i < ads.length; i += 6) figs.push(...(await Promise.all(ads.slice(i, i + 6).map(id => metaAdInsights(id, token, since, until)))))
    return figs
  }
  const figs = await read(period.from, period.until)
  const toDate = setup.figures.includes('spendToDate') ? metaSum(await read(setup.startsOn, period.until))?.spend ?? null : null
  return { ok: true, period, crm: crmFromRow(crm.data), meta: metaSum(figs), toDate, metaRead: figs.filter(Boolean).length, metaOf: ads.length, metaOff: false }
}

/** A period published to the PIC's link — each figure's value as the Ads person publishes it (worked out or typed),
 * a note; published again, it is replaced. The page's part comes back. */
export async function publishMktAds(project: string, no: number, values: AdsValues, note: string): Promise<Done<{ ads: AdsPage }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !Number.isInteger(no) || no < 1 || no > 1000) return { ok: false, reason: 'That report is not one of its periods.' }
  const clean = adsValuesOf(values)
  if (!clean) return { ok: false, reason: 'Nothing to publish.' }
  const { data, error } = await (await client()).rpc('mkt_ads_publish', {
    p_project: project, p_no: no, p_values: clean, p_note: typeof note === 'string' ? note.slice(0, 600) : '',
  })
  if (error) return { ok: false, reason: words(error, 'The report could not be published. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, ads: adsPageFromRow(data) }
}

// ── A subsidiary's key dates (mig 20261025235500 — the user: "Marketing 全员，可每年重复") ──────────────────────────

/** A key date added (`id` null — sent in full) or changed (only what changed is sent): Marketing · Edit. The
 * subsidiary's key dates come back, as they now stand. */
export async function saveMktKeyDate(sub: string, id: string | null, patch: KeyPatch): Promise<Done<{ keys: MktKeyDate[] }>> {
  await requireActionOn('/marketing/subsidiaries/[code]', 'marketing', 'edit')
  if (!isId(sub)) return { ok: false, reason: 'That subsidiary is not there.' }
  if (id !== null && !isId(id)) return { ok: false, reason: 'That key date is not there any more.' }
  const clean = keyPatchOf(patch)
  if (!clean) return { ok: false, reason: 'Nothing changed.' }
  const { data, error } = await (await client()).rpc('mkt_key_date_save', { p_sub: sub, p_id: id, p_patch: clean })
  if (error) return { ok: false, reason: words(error, 'The key date could not be saved. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, keys: keyDatesFromRow(data) }
}

/** A key date deleted (one already gone is no error): Marketing · Edit. The subsidiary's key dates come back. */
export async function deleteMktKeyDate(sub: string, id: string): Promise<Done<{ keys: MktKeyDate[] }>> {
  await requireActionOn('/marketing/subsidiaries/[code]', 'marketing', 'edit')
  if (!isId(sub) || !isId(id)) return { ok: false, reason: 'That key date is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_key_date_delete', { p_sub: sub, p_id: id })
  if (error) return { ok: false, reason: words(error, 'The key date could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true, keys: keyDatesFromRow(data) }
}

// ── Billing (②b-2b, mig 20261025121000 — the user's answers 43–48, 50, 51), the manager's ──────────────────────

/** A product project's amount changed on its page: a one-time project's until its billing is confirmed; a recurring
 * one's for the months not confirmed yet. */
export async function setMktProjectAmount(project: string, amount: number): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const a = amountOf(amount)
  if (a == null) return { ok: false, reason: 'An amount in ringgit above zero, at most two decimals.' }
  const { data, error } = await (await client()).rpc('mkt_project_bill_set', { p_project: project, p_amount: a })
  if (error) return { ok: false, reason: words(error, 'The amount could not be saved. Please try again.') }
  freshen()
  return { ok: true, page: productProjectFromRow(data) }
}

/** A recurring project stopped: this month its last billed; it closes once nothing of it is under way. */
export async function stopMktProduct(project: string): Promise<Done<{ page: ProductProjectPage | null }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'manage')
  if (!isId(project)) return { ok: false, reason: 'That project is not there.' }
  const { data, error } = await (await client()).rpc('mkt_product_stop', { p_project: project })
  if (error) return { ok: false, reason: words(error, 'The project could not be stopped. Please try again.') }
  freshen()
  return { ok: true, page: productProjectFromRow(data) }
}

/** A month's lines confirmed — these projects' (a client's *Confirm all*, or one line). */
export async function confirmMktBills(month: string, projects: readonly string[]): Promise<Done<{ page: BillingPage | null; confirmed: number }>> {
  await requireActionOn('/marketing/billing', 'marketing', 'manage')
  if (typeof month !== 'string' || !MONTH.test(month)) return { ok: false, reason: 'Pick the month.' }
  const ids = Array.isArray(projects) ? projects.filter(isId) : []
  if (!ids.length || ids.length !== projects.length || ids.length > 200) return { ok: false, reason: 'Pick what to confirm — at most 200 at once.' }
  const { data, error } = await (await client()).rpc('mkt_bill_confirm', { p_month: month, p_projects: ids })
  if (error) return { ok: false, reason: words(error, 'The billing could not be confirmed. Please try again.') }
  revalidatePath('/marketing/billing')
  const n = (data as Record<string, unknown> | null)?.confirmed
  return { ok: true, page: billingFromRow(data), confirmed: typeof n === 'number' ? n : 0 }
}

/** A confirmation taken back: the line is the month's to confirm again. */
export async function withdrawMktBill(bill: string): Promise<Done<{ page: BillingPage | null }>> {
  await requireActionOn('/marketing/billing', 'marketing', 'manage')
  if (!isId(bill)) return { ok: false, reason: 'That confirmation is not there.' }
  const { data, error } = await (await client()).rpc('mkt_bill_withdraw', { p_bill: bill })
  if (error) return { ok: false, reason: words(error, 'The confirmation could not be withdrawn. Please try again.') }
  revalidatePath('/marketing/billing')
  return { ok: true, page: billingFromRow(data) }
}

/** Replace Person (④-5, mig 20261025036000): one person for another in the places ticked, with the reason — the
 * database takes only those still theirs, and keeps the record. */
export async function replaceMktPerson(from: string, to: string, keys: readonly string[], reason: string): Promise<Done<{ done: ReplaceDone }>> {
  await requireActionOn('/marketing/replace', 'marketing', 'manage')
  if (!isId(from) || !isId(to)) return { ok: false, reason: 'Pick who is replaced and who takes over.' }
  const clean = [...new Set((Array.isArray(keys) ? keys : []).filter(k => typeof k === 'string' && k.length <= 120))].slice(0, 2000)
  if (!clean.length) return { ok: false, reason: 'Tick at least one place.' }
  const { data, error } = await (await client()).rpc('mkt_replace_person',
    { p_from: from, p_to: to, p_keys: clean, p_reason: String(reason ?? '').slice(0, 200) })
  const done = error ? null : replaceDoneFromRow(data)
  if (!done) return { ok: false, reason: words(error, 'The replacement could not be made. Please try again.') }
  freshen()
  return { ok: true, done }
}

/** The Free space: a block put (added, or its text and tick changed) or removed. */
export async function putMktFree(project: string, op: 'put' | 'remove', block: { id: string; type?: FreeType; text?: string; done?: boolean }): Promise<Done<{ free: FreeBlock[] }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project)) return { ok: false, reason: 'That task is not there.' }
  if (op !== 'put' && op !== 'remove') return { ok: false, reason: 'Put or remove.' }
  const { data, error } = await (await client()).rpc('mkt_free_block', { p_project: project, p_op: op, p_block: block })
  if (error) return { ok: false, reason: words(error, 'The free space could not be saved. Please try again.') }
  return { ok: true, free: freeFromRow(data) }
}


// ── The Library (⑥-1, mig 20261024007000) ─────────────────────────────────────
// Each answers with the Library as it now stands, for the page that wrote it.

async function library(db: SupabaseClient): Promise<Library | null> {
  const { data, error } = await db.rpc('mkt_library')
  return error ? null : libraryFromRow(data)
}

async function libraryAfter(db: SupabaseClient, error: { message?: string } | null, fallback: string): Promise<Done<{ library: Library }>> {
  if (error) return { ok: false, reason: words(error, fallback) }
  revalidatePath('/marketing/library')
  const lib = await library(db)
  return lib ? { ok: true, library: lib } : { ok: false, reason: 'Saved — the Library could not be read again. Refresh the page.' }
}

/** A new folder type, for every subsidiary — the manager's; a link type (as Raw footage) keeps each folder elsewhere. */
export async function addMktLibType(name: string, color: string, cat: string, link = false): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  const db = await client()
  const { error } = await db.rpc('mkt_lib_type_add', {
    p_name: String(name ?? '').slice(0, 80), p_color: String(color ?? ''), p_cat: String(cat ?? ''), p_link: link === true,
  })
  return libraryAfter(db, error, 'The folder type could not be added. Please try again.')
}

/** A subsidiary's folder of a type; a link type takes its https address. */
export async function addMktLibFolder(sub: string, type: string, url: string | null): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(sub) || !isId(type)) return { ok: false, reason: 'Pick a subsidiary and a folder type.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_folder_add', { p_sub: sub, p_type: type, p_url: url ? String(url).trim().slice(0, 1000) : null })
  return libraryAfter(db, error, 'The folder could not be added. Please try again.')
}

/** The file just put in the bucket, into a folder. */
export async function fileMktLib(folder: string, name: string, path: string): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(folder)) return { ok: false, reason: 'That folder is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_file_add', { p_folder: folder, p_name: String(name ?? '').slice(0, 300), p_path: String(path ?? '') })
  return libraryAfter(db, error, 'The file could not be added. Please try again.')
}

/** A file to another folder; a folder to another subsidiary. */
export async function moveMktLib(kind: 'file' | 'folder', id: string, to: string): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id) || !isId(to)) return { ok: false, reason: 'Pick where it goes.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_move', { p_kind: kind, p_id: id, p_to: to })
  return libraryAfter(db, error, 'It could not be moved. Please try again.')
}

/** To the Dustbin (a folder with its files), or out of it. */
export async function binMktLib(kind: 'file' | 'folder', id: string, restore = false): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: 'That is not there.' }
  const db = await client()
  const { error } = await db.rpc(restore ? 'mkt_lib_restore' : 'mkt_lib_bin', { p_kind: kind, p_id: id })
  return libraryAfter(db, error, restore ? 'It could not be restored. Please try again.' : 'It could not be moved to the Dustbin. Please try again.')
}

/** Gone for good, from the Dustbin — the manager's. */
export async function deleteMktLib(kind: 'file' | 'folder', id: string): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: 'That is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_delete', { p_kind: kind, p_id: id })
  return libraryAfter(db, error, 'It could not be deleted. Please try again.')
}

/** A file's or a folder's guest link (⑥-3, mig 20261024007300): made, or the live one's expiry and download changed. */
export async function shareMktLib(kind: 'file' | 'folder', id: string, expiry: ShareExpiry, download: boolean): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: 'That is not there.' }
  if (!SHARE_EXPIRIES.some(e => e.key === expiry)) return { ok: false, reason: 'Pick when the link expires.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_share', { p_kind: kind, p_id: id, p_expiry: expiry, p_download: download !== false })
  return libraryAfter(db, error, 'The link could not be made. Please try again.')
}

/** Library files onto a task (⑥-4, mig 20261024007400) — from the Library's *Attach to task* or the task's *Attach from
 * Library*: the task's files as they now stand. */
export async function attachMktTaskFiles(project: string, files: string[]): Promise<Done<{ files: TaskFile[]; attached: number }>> {
  await requireActionOn(['/marketing/library', '/marketing/projects/[id]'], 'marketing', 'edit')
  const ids = (Array.isArray(files) ? files : []).filter(isId).slice(0, 50)
  if (!isId(project) || !ids.length) return { ok: false, reason: 'Pick a file and a task.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_task_attach', { p_project: project, p_files: ids })
  if (error) return { ok: false, reason: words(error, 'The files could not be attached. Please try again.') }
  freshen()
  const row = (data ?? {}) as { attached?: unknown; files?: unknown }
  return { ok: true, files: taskFilesFromRow(row.files), attached: Number(row.attached) || 0 }
}

/** A Library file taken off a task — it stays in the Library. */
export async function detachMktTaskFile(project: string, file: string): Promise<Done<{ files: TaskFile[] }>> {
  await requireActionOn('/marketing/projects/[id]', 'marketing', 'edit')
  if (!isId(project) || !isId(file)) return { ok: false, reason: 'That file is not on the task.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_task_detach', { p_project: project, p_file: file })
  if (error) return { ok: false, reason: words(error, 'The file could not be taken off. Please try again.') }
  freshen()
  return { ok: true, files: taskFilesFromRow(data) }
}

/** A guest link stopped at once. */
export async function stopMktLibShare(kind: 'file' | 'folder', id: string): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: 'That is not there.' }
  const db = await client()
  const { error } = await db.rpc('mkt_lib_share_stop', { p_kind: kind, p_id: id })
  return libraryAfter(db, error, 'The link could not be stopped. Please try again.')
}

/** A subsidiary's brand profile, saved whole (⑥-2, mig 20261024007200) — Marketing · Edit's since 2026-10-24 (the user:
 * "人人都能改 · but with audit log"; mig 20261025004000), every change kept in its history. */
export async function saveMktLibProfile(sub: string, profile: LibProfile): Promise<Done<{ library: Library }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(sub)) return { ok: false, reason: 'That subsidiary is not on the list.' }
  const db = await client()
  // Whatever came in, read as a stored profile would be (only the handoff's colours and fonts, words as text).
  const p = profile ?? NO_PROFILE
  const clean = profileFromRow({ avatar: p.avatar, avatar_path: p.avatarPath, banner: p.banner, banner_path: p.bannerPath, font: p.font, name: p.name, caption: p.caption })
  const { error } = await db.rpc('mkt_lib_profile_save', { p_sub: sub, p_profile: profileToRow(clean) })
  return libraryAfter(db, error, 'The brand profile could not be saved. Please try again.')
}

/** My Space's own side (⑦-1, migs 20261024007500 and 20261024007600): only the parts sent — the layout, the look, the
 * cover, the avatar, the status, the notes, the photo. The page keeps what it drew; the space as saved comes back. */
export async function saveMktSpace(patch: SpacePatch): Promise<Done<{ space: Space }>> {
  await requireActionOn('/marketing', 'marketing', 'edit')
  const clean = spacePatchOf(patch ?? {})
  if (!Object.keys(clean).length) return { ok: false, reason: 'Nothing to save.' }
  const { data, error } = await (await client()).rpc('mkt_space_save', { p_patch: clean })
  if (error) return { ok: false, reason: words(error, 'Your space could not be saved. Please try again.') }
  revalidatePath('/marketing')
  return { ok: true, space: spaceFromRow(data) }
}

/** One's own Working Buddies (2026-12-23, mig 20261224170000): the choice whole — who, their names, when they speak, what
 * they remind of, one's birthday — or one snack eaten. Marketing · Edit; the database keeps the login's own row. */
export async function saveMktBuddy(patch: { set: BuddySet; bday: string } | { eat: string }): Promise<Done<{ buddy: unknown }>> {
  await requireActionOn('/marketing', 'marketing', 'edit')
  const row = 'eat' in patch ? { eat: String(patch.eat) } : { set: choiceToRow(patch.set, String(patch.bday ?? '')) }
  const { data, error } = await (await client()).rpc('mkt_buddy_save', { p_patch: row })
  if (error) return { ok: false, reason: words(error, 'Your buddies could not be saved. Please try again.') }
  // A snack changes nothing a page draws.
  if ('set' in row) revalidatePath('/marketing')
  return { ok: true, buddy: data }
}

/** A chat message (⑦-3, mig 20261025039000) to the lobby or a teammate — its words and/or a task attached. Marketing ·
 * Edit; the database asks that both are on the roster with a login. Nobody is told (the user's answer 39). */
export async function sendMktChat(to: string, body: string | null, project: string | null = null): Promise<Done<{ message: ChatMessage }>> {
  await requireActionOn('/marketing', 'marketing', 'edit')
  if (to !== 'lobby' && !isId(to)) return { ok: false, reason: 'A message goes to the lobby or to somebody on Marketing’s roster.' }
  const { data, error } = await (await client()).rpc('mkt_chat_send', { p_with: to.toLowerCase(), p_body: body ?? null, p_project: project && isId(project) ? project : null })
  if (error) return { ok: false, reason: words(error, 'Your message could not be sent. Please try again.') }
  const message = chatMessageFromRow(data)
  if (!message) return { ok: false, reason: 'Your message could not be sent. Please try again.' }
  return { ok: true, message }
}

/** A direct message opened on a complaint (⑦-3b, mig 20261025039500; the user's answer 35, amended): the two people and
 * the reason first, then the record of it, then their messages. A full-access title's own login only — the database asks
 * the login (never the shared Principal one) and keeps the record for good; nobody is told. */
export async function openMktChatReview(a: string, b: string, reason: string): Promise<Done<{ open: ChatReviewOpen }>> {
  await requireActionOn('/marketing/chat-review', 'accounts', 'manage')
  if (!isId(a) || !isId(b)) return { ok: false, reason: 'Pick the two people whose chat it is.' }
  const { data, error } = await (await client()).rpc('mkt_chat_review_open', { p_a: a.toLowerCase(), p_b: b.toLowerCase(), p_reason: reason })
  if (error) return { ok: false, reason: words(error, 'The chat could not be opened. Please try again.') }
  const open = reviewOpenFromRow(data)
  if (!open) return { ok: false, reason: 'The chat could not be opened. Please try again.' }
  // The page's records, fresh on the next visit too.
  revalidatePath('/marketing/chat-review')
  return { ok: true, open }
}

/** The caller has read a thread to there (⑦-3) — their own mark, forward only. */
export async function readMktChat(to: string, last: number): Promise<Done> {
  await requireActionOn('/marketing', 'marketing', 'edit')
  if ((to !== 'lobby' && !isId(to)) || !Number.isFinite(last)) return { ok: false, reason: 'Nothing to mark.' }
  const { error } = await (await client()).rpc('mkt_chat_read', { p_with: to.toLowerCase(), p_last: Math.floor(last) })
  if (error) return { ok: false, reason: words(error, 'Could not mark it read.') }
  return { ok: true }
}

/** Projects (2026-11-17, mig 20261117120000): a project or a task deleted — soft, a product project with its deliverables,
 * a series with its runs — by a manager, or a quick or recurring task by whoever opened it (2026-12-20, mig 20261220180000;
 * the database says whose). The batch comes back for Undo. */
export async function deleteMktProject(id: string): Promise<Done<{ batch: string; title: string }>> {
  await requireAnyActionOn(['/marketing/projects', '/marketing/projects/[id]'], ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(id)) return { ok: false, reason: 'That project is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_project_delete', { p_id: id })
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  const r = (data ?? {}) as { batch?: string; title?: string }
  freshen()
  return { ok: true, batch: String(r.batch ?? ''), title: String(r.title ?? '') }
}

/** Undo: the batch a delete made, put back as it was (within the hour; the page offers it for 6 seconds). */
export async function restoreMktProject(batch: string): Promise<Done> {
  await requireAnyActionOn('/marketing/projects', ['marketing', 'create'], ['marketing', 'edit'], ['marketing', 'manage'])
  if (!isId(batch)) return { ok: false, reason: 'It can no longer be put back.' }
  const { error } = await (await client()).rpc('mkt_project_restore', { p_batch: batch })
  if (error) return { ok: false, reason: words(error, 'It could not be put back. Please try again.') }
  freshen()
  return { ok: true }
}
