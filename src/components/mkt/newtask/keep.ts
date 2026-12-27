'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { dropMktDraft, saveMktDraft } from '@/lib/marketing/actions'
import { openDraftFromRow, type OpenDraft } from '@/lib/marketing/drafts'
import { ideasFromRow, type Idea } from '@/lib/marketing/ideas'
import { blankForm, draftOf, sameForm, sheetFromRow, typedIn, type NewTaskSheet, type TaskForm } from '@/lib/marketing/new-task'
import type { TaskLinks } from '@/lib/marketing/new-task-links'
import { createClient } from '@/lib/supabase/client'

// What New Task reads, and what it keeps (note 08): what was typed stays until the task is made, also when the window closes
// in between or the page goes. It is a draft of one's own login (mkt_new_drafts), saved a moment after the typing stops, one
// save after another; this browser remembers which one it was typing in — two PCs on one login keep each its own. One changed
// in another window meanwhile is never written over: what stands here goes on as a draft of its own.

export type Say = (text: string, undo?: () => void, word?: string, stay?: boolean) => void
export interface Kept {
  /** Whose: a login. */
  who: string
  form: TaskForm
  /** As its draft holds it. */
  saved: TaskForm | null
  draft: { id: string | null; rev: number }
  /** What each task of it was first asked to be made from. */
  asked: Record<string, string>
  /** That it cannot be kept was said already. */
  told: boolean
}
export const freshKept = (who: string, form: TaskForm = blankForm(), draft: OpenDraft | null = null): Kept =>
  ({ who, form, saved: draft ? form : null, draft: { id: draft?.id ?? null, rev: draft?.rev ?? 0 }, asked: {}, told: false })
/** What a task of it is made from: the draft it is typed in, or an id of this window's own. The same however often it is asked for,
 * whatever was typed since: one of them makes one task (mkt_task_make). */
export const askedFrom = (k: Kept, key: string, draft: string | null) => (k.asked[key] ??= draft ?? crypto.randomUUID())

const db = () => createClient() as unknown as SupabaseClient

// ── The one being typed ──

let typing: Kept | null = null
export const keptFor = (who: string) => (typing?.who === who ? typing : null)
export const setKept = (k: Kept | null) => { typing = k }

/** Which draft this browser was typing in: the draft itself is the database's. */
const spot = (who: string) => `mkt-new-task:${who}`
export function draftHere(who: string): string | null {
  try { return localStorage.getItem(spot(who)) } catch { return null }
}
function pointAt(who: string, id: string | null) {
  try {
    if (id) localStorage.setItem(spot(who), id)
    else localStorage.removeItem(spot(who))
  } catch { /* a private window: it is on the list of drafts all the same */ }
}

// ── Kept as it is typed ──

const WAIT = 700
const UNSAVED = 'The draft could not be saved. Please try again.'
let line: Promise<boolean> = Promise.resolve(true)
let timer = 0

/** The same, in whatever order its keys come back. */
const plain = (v: unknown): unknown => (Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, plain(x)])) : v)
const sameData = (a: unknown, b: unknown) => JSON.stringify(plain(JSON.parse(JSON.stringify(a)))) === JSON.stringify(plain(b))

async function save(k: Kept, id: string | null, form: TaskForm) {
  const data = draftOf(form)
  const r = await saveMktDraft(id, id ? k.draft.rev : null, data).catch(() => null)
  if (r) return r
  // No answer: it may have been kept all the same, and is then the draft one goes on from.
  const there = id ? await readDraft(id) : null
  return there && there.rev === k.draft.rev + 1 && sameData(data, there.data) ? { ok: true as const, id: there.id, rev: there.rev, at: there.at } : { ok: false as const, reason: UNSAVED }
}

async function send(k: Kept, say: Say): Promise<boolean> {
  const { form } = k
  if (sameForm(form, k.saved)) return true
  if (!typedIn(form)) {
    // Everything was taken out again: nothing is worth keeping.
    if (k.draft.id) await dropMktDraft(k.draft.id).catch(() => undefined)
    if (k.draft.id && typing === k) pointAt(k.who, null)
    k.draft = { id: null, rev: 0 }
    k.saved = form
    return true
  }
  let r = await save(k, k.draft.id, form)
  if (!r.ok && k.draft.id && /another window|not there any more/.test(r.reason)) r = await save(k, null, form)
  if (!r.ok) {
    if (!k.told) say(r.reason)
    k.told = true
    return false
  }
  k.told = false
  k.draft = { id: r.id, rev: r.rev }
  k.saved = form
  if (typing === k) pointAt(k.who, r.id)
  return true
}

export function keepNow(k: Kept, say: Say): Promise<boolean> {
  window.clearTimeout(timer)
  line = line.then(() => send(k, say))
  return line
}
export function keepSoon(k: Kept, say: Say) {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void keepNow(k, say), WAIT)
}
/** Thrown away, once whatever was on its way is kept. */
export function dropKept(k: Kept) {
  window.clearTimeout(timer)
  if (typing === k) { typing = null; pointAt(k.who, null) }
  line = line.then(async () => {
    if (k.draft.id) await dropMktDraft(k.draft.id).catch(() => undefined)
    k.draft = { id: null, rev: 0 }
    k.saved = null
    return true
  })
}
/** A task is made: what was read before it is not so any more — a line sold offers what is left of it. */
export function forget() {
  read = null
  going = null
}
/** Made into its task, which took its draft with it. */
export function madeKept(k: Kept) {
  window.clearTimeout(timer)
  if (typing === k) { typing = null; pointAt(k.who, null) }
  forget()
}
/** Something typed that no draft holds yet. */
export const unkept = (k: Kept) => !sameForm(k.form, k.saved) && typedIn(k.form)
/** Another draft than the one its task was made from: it held the same. */
export const dropLeft = (id: string) => void dropMktDraft(id).catch(() => undefined)

// ── What it reads ──

const STALE = 5 * 60_000
const PLAIN = '{}'
let read: { who: string; at: number; sheet: NewTaskSheet } | null = null
let going: { who: string; ask: string; at: number; answer: Promise<NewTaskSheet | null> } | null = null
/** What the database answers for of what it is opened with: what it comes from, what it is made for. */
const askOf = ({ from, campaign, minutes, sold, product }: TaskLinks) => JSON.stringify({ from, campaign, minutes, sold, product })

/** What it read a moment ago, to stand there at once while it is read again. */
export const sheetNow = (who: string, links: TaskLinks = {}) => (askOf(links) === PLAIN && read?.who === who && Date.now() - read.at < STALE ? read.sheet : null)

/** mkt_new_task on one's own session, from the browser (a Server Action would wait in line behind a save). */
export function readSheet(who: string, links: TaskLinks = {}): Promise<NewTaskSheet | null> {
  const ask = askOf(links)
  if (going && going.who === who && going.ask === ask && Date.now() - going.at < 3000) return going.answer
  const answer = (async () => {
    try {
      const { data, error } = await db().rpc('mkt_new_task', { p_links: JSON.parse(ask) })
      const sheet = error ? null : sheetFromRow(data)
      if (sheet && ask === PLAIN) read = { who, at: Date.now(), sheet }
      if (sheet) return sheet
    } catch { /* no answer: it is asked again */ }
    going = null
    return null
  })()
  going = { who, ask, at: Date.now(), answer }
  return answer
}
/** Read before it is asked for: somebody is about to open it. */
export const warm = (who: string) => { if (!sheetNow(who)) void readSheet(who) }
export async function readDraft(id: string): Promise<OpenDraft | null> {
  try {
    const { data, error } = await db().rpc('mkt_new_draft', { p_id: id })
    return error ? null : openDraftFromRow(data)
  } catch {
    return null
  }
}
export async function readIdea(id: string): Promise<Idea | null> {
  try {
    const { data, error } = await db().rpc('mkt_ideas_list')
    return error ? null : ideasFromRow(data).ideas.find(i => i.id === id) ?? null
  } catch {
    return null
  }
}
