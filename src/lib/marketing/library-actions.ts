'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { requireActionOn } from '@/lib/auth'
import { prepareUpload, type UploadPlan } from '@/lib/storage/server'
import { createClient } from '@/lib/supabase/server'
import { subFromRow } from './board'
import {
  coFromRow, fileFromRow, filesFromRows, isShareCode, LIB_BATCH, LIB_DIRS, READ_KEYS, SHARE_FOR, type LibCo, type LibFile, type LibShare, type ReadKey, type ShareExpiry,
} from './library'

/**
 * The Library's writes (Marketing View v2, 2026-12-27 — note 14; mig 20261227090000): folders made, files filed, both
 * named, moved, deleted and put back; what an AI reads in a file; a company's page. Marketing · Edit; a client is added,
 * renamed and taken off, and a thing deleted goes for good, by a manager (Marketing · Manage). Each asks its gate here and
 * its cell again in the database. A refusal answers `{ ok: false, reason }` in words (production masks a thrown message).
 * The picker files what is uploaded in it from a task's page, a campaign's and New Campaign, so those gates name them too.
 */
export type Done<T = object> = ({ ok: true } & T) | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const idsOf = (v: unknown, most: number) => [...new Set((Array.isArray(v) ? v : []).filter(isId))].slice(0, most)
const words = (error: { message?: string } | null, fallback: string) => (error?.message?.trim() ? error.message.trim() : fallback)
const GONE = 'That is not there any more.'

async function client(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient
}
/** What asks an AI, loaded only where one is asked: the browser's pages name this file too, and it is the server's alone. */
const ai = () => import('./library-ai')
const freshen = () => revalidatePath('/marketing/library')
/** A company's name, logo and colour are on every page of the view. */
const freshenAll = () => revalidatePath('/marketing', 'layout')

// ── Files on their way in ─────────────────────────────────────────────────────────

/** Several files about to go up at once: where each goes, or why not. One question for all of them — the browser's actions
 * wait for one another — and their bytes go from the browser straight to R2 (lib/storage). */
export async function prepareMktFiles(list: { path: string; size: number; type: string }[]): Promise<Done<{ plans: UploadPlan[] }>> {
  await requireActionOn(['/marketing/library', '/marketing/projects/[id]', '/marketing/campaigns/[id]', '/marketing/campaigns/new', '/marketing/product'], 'marketing', 'edit')
  const files = (Array.isArray(list) ? list : []).slice(0, LIB_BATCH * 2)
  if (!files.length || files.some(f => !/^(library|brand)\/[0-9a-f-]{36}\/[^/]+$/.test(String(f?.path)))) return { ok: false, reason: 'Pick a file.' }
  const db = await client()
  const plans = await Promise.all(files.map(f => prepareUpload(db, 'marketing', { path: f.path, size: Number(f.size), contentType: String(f.type ?? '') || null })))
  return { ok: true, plans }
}

/** What goes with a file as it is filed. */
export interface LibNew { name: string; path?: string; preview?: string | null; look?: string | null; shape?: number | null; text?: string | null; url?: string }

/** Files just sent, or links, into a folder — then read by an AI, once this has answered. */
export async function fileMktLib(folder: string, list: LibNew[]): Promise<Done<{ files: LibFile[] }>> {
  await requireActionOn(['/marketing/library', '/marketing/projects/[id]', '/marketing/campaigns/[id]', '/marketing/campaigns/new', '/marketing/product'], 'marketing', 'edit')
  if (!isId(folder)) return { ok: false, reason: 'That folder is not there any more.' }
  const clean = (Array.isArray(list) ? list : []).slice(0, LIB_BATCH).map(f => ({
    name: String(f.name ?? '').slice(0, 300),
    ...(f.url ? { url: String(f.url).slice(0, 1200) } : {
      path: String(f.path ?? ''), preview: f.preview ?? null, look: f.look ?? null, shape: typeof f.shape === 'number' ? f.shape : null,
      ...(f.text ? { text: String(f.text).slice(0, 4000) } : {}),
    }),
  }))
  if (!clean.length) return { ok: false, reason: 'Pick a file.' }
  const db = await client()
  const { data, error } = await db.rpc('mkt_lib_files_new', { p_folder: folder, p_files: clean })
  if (error) return { ok: false, reason: words(error, 'It could not be added. Please try again.') }
  const files = filesFromRows(data)
  freshen()
  // On this session, held here: nobody waits for it, and nothing it meets reaches the upload.
  after(async () => (await ai()).readFiles(db, files))
  return { ok: true, files }
}

/** One file read again by an AI, asked from its window. */
export async function readMktFile(id: string): Promise<Done<{ file: LibFile }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(id)) return { ok: false, reason: GONE }
  const db = await client()
  const one = async () => {
    const { data } = await db.rpc('mkt_lib_list', { p_ask: { in: 'ids', ids: [id] } })
    return filesFromRows((data as { files?: unknown } | null)?.files)[0] ?? null
  }
  const file = await one()
  if (!file || file.gone) return { ok: false, reason: GONE }
  await (await ai()).readFiles(db, [file])
  const now = await one()
  if (!now) return { ok: false, reason: GONE }
  if (!now.reads || JSON.stringify(now.reads) === JSON.stringify(file.reads)) return { ok: false, reason: 'AI could not read it' }
  freshen()
  return { ok: true, file: now }
}

// ── Folders ───────────────────────────────────────────────────────────────────────

export interface NewDir { id: string; name: string; color: string; sub: string; parent: string | null }

/** A folder of a company, or in another folder. */
export async function newMktFolder(sub: string, parent: string | null, name: string): Promise<Done<{ folder: NewDir }>> {
  await requireActionOn(['/marketing/library', '/marketing/projects/[id]', '/marketing/campaigns/[id]', '/marketing/campaigns/new', '/marketing/product'], 'marketing', 'edit')
  if (!isId(sub) || (parent != null && !isId(parent))) return { ok: false, reason: 'That folder is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_lib_folder_new', { p_sub: sub, p_parent: parent, p_name: String(name ?? '').slice(0, 200) })
  if (error || !data) return { ok: false, reason: words(error, 'The folder could not be made. Please try again.') }
  freshen()
  return { ok: true, folder: dirOf(data as Partial<NewDir>) }
}
const dirOf = (d: Partial<NewDir>): NewDir => ({ id: String(d.id), name: String(d.name), color: String(d.color), sub: String(d.sub), parent: d.parent ?? null })

/** A folder from somebody's disk with the folders in it, all in one go. `ways`: the names down to each, one after the one it
 * stands in; it answers in that order. One that is there by that name is that one, so it may be asked twice. */
export async function newMktFolders(sub: string, parent: string | null, ways: string[][]): Promise<Done<{ folders: NewDir[] }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(sub) || (parent != null && !isId(parent))) return { ok: false, reason: 'That folder is not there any more.' }
  const clean = (Array.isArray(ways) ? ways : []).filter(w => Array.isArray(w) && w.length > 0).map(w => w.map(n => String(n ?? '').slice(0, 200)))
  if (!clean.length || clean.length > LIB_DIRS) return { ok: false, reason: `Up to ${LIB_DIRS} folders at a time.` }
  const { data, error } = await (await client()).rpc('mkt_lib_folders_make', { p_sub: sub, p_parent: parent, p_ways: clean })
  const made = (data as { folders?: unknown } | null)?.folders
  if (error || !Array.isArray(made) || made.length !== clean.length) return { ok: false, reason: words(error, 'The folders could not be made. Please try again.') }
  freshen()
  return { ok: true, folders: made.map(d => dirOf(d as Partial<NewDir>)) }
}

/** *Usual folders*: those a company has not yet; `back` takes the ones just made off again while they are empty. */
export async function usualMktFolders(sub: string, back: string[] | null = null): Promise<Done<{ ids: string[] }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(sub)) return { ok: false, reason: 'That company is not there any more.' }
  const db = await client()
  const { data, error } = back ? await db.rpc('mkt_lib_unmake', { p_ids: idsOf(back, 100) }) : await db.rpc('mkt_lib_usual', { p_sub: sub })
  if (error) return { ok: false, reason: words(error, 'The folders could not be made. Please try again.') }
  freshen()
  return { ok: true, ids: idsOf((data as { ids?: unknown } | null)?.ids, 100) }
}

// ── Files and folders together ────────────────────────────────────────────────────

export type LibPatch = Partial<Record<'name' | 'color' | ReadKey, string>>

/** Somebody else was faster: the page comes back with what is there now, so that it can be looked at and written over. */
const meanwhile = (error: { code?: string } | null) => error?.code === 'PT409'

/** A name, a folder's colour, or one part of what an AI reads in a file — on what it was as it was read. */
export async function editMktLib(id: string, patch: LibPatch, was: LibPatch): Promise<Done<{ file: LibFile | null }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(id)) return { ok: false, reason: GONE }
  const keys = ['name', 'color', ...READ_KEYS] as const
  const only = (v: LibPatch) => Object.fromEntries(keys.filter(k => typeof v?.[k] === 'string').map(k => [k, v[k]!.slice(0, 5000)]))
  const { data, error } = await (await client()).rpc('mkt_lib_edit', { p_id: id, p_patch: only(patch), p_was: only(was) })
  if (!error || meanwhile(error)) freshen()
  if (error) return { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
  return { ok: true, file: (data as { kind?: unknown } | null)?.kind ? fileFromRow(data) : null }
}

/** Where each goes: into a folder, or — no folder — a folder to the top of a company. `tasks`, on the way back: it was the
 * folder of what the company's tasks were sent. */
export interface LibMove { id: string; folder: string | null; sub?: string | null; tasks?: boolean }

/** Files and folders somewhere else; it answers where each was, which sent back is its Undo. */
export async function moveMktLib(moves: LibMove[]): Promise<Done<{ was: LibMove[] }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  const clean = (Array.isArray(moves) ? moves : []).filter(m => isId(m?.id) && (m.folder == null || isId(m.folder)) && (m.sub == null || isId(m.sub))).slice(0, 500)
  if (!clean.length) return { ok: false, reason: GONE }
  const { data, error } = await (await client()).rpc('mkt_lib_put_in', { p_moves: clean.map(m => ({ id: m.id, folder: m.folder, sub: m.sub ?? null, ...(m.tasks === true ? { tasks: true } : {}) })) })
  if (error) return { ok: false, reason: words(error, 'It could not be moved. Please try again.') }
  const was = (data as { was?: unknown } | null)?.was
  freshen()
  return { ok: true, was: (Array.isArray(was) ? was : []) as LibMove[] }
}

/** Into *Recently deleted*, for 60 days — a folder with all that is in it. What an open task still needs stays. */
export async function deleteMktLib(ids: string[]): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  const clean = idsOf(ids, 500)
  if (!clean.length) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_lib_gone', { p_ids: clean })
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  freshen()
  return { ok: true }
}

/** Put back where it was. */
export async function restoreMktLib(ids: string[]): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  const clean = idsOf(ids, 500)
  if (!clean.length) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_lib_back', { p_ids: clean })
  if (error) return { ok: false, reason: words(error, 'It could not be put back. Please try again.') }
  freshen()
  return { ok: true }
}

/** Gone for good, from *Recently deleted* — a manager's. */
export async function wipeMktLib(kind: 'file' | 'folder', id: string): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_lib_delete', { p_kind: kind, p_id: id })
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  freshen()
  return { ok: true }
}

/** A file's or a folder's guest link: made, or the live one's end and whether it may be saved changed. */
export async function shareMktLib(kind: 'file' | 'folder', id: string, expiry: ShareExpiry, download: boolean): Promise<Done<{ share: LibShare }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: GONE }
  if (!SHARE_FOR.some(e => e.key === expiry)) return { ok: false, reason: 'Pick how long the link works.' }
  const { data, error } = await (await client()).rpc('mkt_lib_share', { p_kind: kind, p_id: id, p_expiry: expiry, p_download: download !== false })
  const r = (data ?? {}) as { code?: unknown; download?: unknown; expires?: unknown }
  if (error || !isShareCode(String(r.code))) return { ok: false, reason: words(error, 'The link could not be made. Please try again.') }
  freshen()
  return { ok: true, share: { kind, id, code: String(r.code), download: r.download !== false, expiry, expires: typeof r.expires === 'string' ? r.expires : null } }
}

/** A guest's link stopped at once. */
export async function stopMktLibShare(kind: 'file' | 'folder', id: string): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if ((kind !== 'file' && kind !== 'folder') || !isId(id)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_lib_share_stop', { p_kind: kind, p_id: id })
  if (error) return { ok: false, reason: words(error, 'The link could not be stopped. Please try again.') }
  freshen()
  return { ok: true }
}

// ── A company's page ──────────────────────────────────────────────────────────────

/** What changes on it: null takes one off. A background is a picture of the Library ({ file }) or one just sent ({ path }). */
export interface CoPatch {
  dot?: string
  logo?: { path: string; wide: number | null } | null
  cover?: { file?: string; path?: string; at: number } | null
  vision?: string
  mission?: string
  book?: string | null
}

/** A company's colour, logo, background, vision, mission or brand book, one at a time as it is changed. */
export async function saveMktCompany(sub: string, patch: CoPatch, was: Partial<Record<'vision' | 'mission', string>> | null = null): Promise<Done<{ co: LibCo }>> {
  await requireActionOn('/marketing/library', 'marketing', 'edit')
  if (!isId(sub) || !patch || typeof patch !== 'object') return { ok: false, reason: 'That company is not there any more.' }
  const { data, error } = await (await client()).rpc('mkt_sub_brand', { p_sub: sub, p_patch: patch, p_was: was })
  const co = error ? null : coFromRow(data)
  if (co || meanwhile(error)) freshenAll()
  return co ? { ok: true, co } : { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
}

/** A client of Marketing's own, outside the group: its code and its colour the database's. */
export async function newMktCompany(name: string): Promise<Done<{ id: string; code: string; name: string }>> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  const n = String(name ?? '').trim().slice(0, 200)
  if (!n) return { ok: false, reason: 'Name the company.' }
  const { data, error } = await (await client()).rpc('mkt_sub_add', { p_name: n, p_pic: null })
  if (error || !data || typeof data !== 'object') return { ok: false, reason: words(error, 'The company could not be added. Please try again.') }
  const sub = subFromRow(data as Record<string, unknown>)
  freshenAll()
  return { ok: true, id: sub.id, code: sub.code, name: sub.name }
}

/** A client called something else; the group's own companies keep their names. */
export async function renameMktCompany(sub: string, name: string): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  if (!isId(sub)) return { ok: false, reason: 'That company is not there any more.' }
  const { error } = await (await client()).rpc('mkt_sub_edit', { p_sub: sub, p_patch: { name: String(name ?? '').slice(0, 200) } })
  if (error) return { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
  freshenAll()
  return { ok: true }
}

/** Whether something new may be for a company, the group's own too (mkt_offered): every page that lists them follows. */
export async function offerMktCompany(sub: string, on: boolean): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  if (!isId(sub) || typeof on !== 'boolean') return { ok: false, reason: 'That company is not there any more.' }
  const { error } = await (await client()).rpc('mkt_sub_offer', { p_sub: sub, p_on: on })
  if (error) return { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
  freshenAll()
  return { ok: true }
}

/** A client nothing stands on taken off the list, or put back on it. */
export async function dropMktCompany(sub: string, back = false): Promise<Done> {
  await requireActionOn('/marketing/library', 'marketing', 'manage')
  if (!isId(sub)) return { ok: false, reason: 'That company is not there any more.' }
  const { error } = await (await client()).rpc('mkt_sub_drop', { p_sub: sub, p_back: back === true })
  if (error) return { ok: false, reason: words(error, back ? 'It could not be put back. Please try again.' : 'It could not be deleted. Please try again.') }
  freshenAll()
  return { ok: true }
}
