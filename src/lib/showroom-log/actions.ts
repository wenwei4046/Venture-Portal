'use server'

import { cookies } from 'next/headers'
import { guestClient } from '@/lib/guest/client'
import { prepareUpload } from '@/lib/storage/server'
import { homeFromRow, isLogCode, LOG_ID, visitFromRow, type LogFieldDef, type LogForm, type LogHome, type LogSales, type LogTeam, type LogVisit, formPayload, teamFromRow } from './model'
import { LOG_COOKIE, LOG_COOKIE_OPTIONS, logToken } from './session'
import { isSound, VOICE_BUCKET, VOICE_BYTES, VOICE_KINDS, VOICE_PATH, VOICE_SECONDS } from './voice'

/**
 * The showroom link's calls (2026-12-30, mig 20261231090000). No portal sign-in: the link's code and a name picked open it (no PIN, on the owner's word), and
 * the database checks both — the code and the sign-in's token — in every function. These only tidy what is sent, with the publishable
 * key and no session (`guestClient`, as the guest link's), and keep the token in a cookie the page cannot read.
 */
export type LogDone<T = object> = ({ ok: true } & T) | { ok: false; reason: string; /** The sign-in is over. */ out?: boolean }
const CLOSED = { ok: false, reason: 'This link is closed.' } as const
const OURS = ['22023', '42501', 'P0002']
const refused = (e: { code?: string; message?: string }, fallback: string): { ok: false; reason: string; out?: boolean } =>
  (e.code === '28000' ? { ok: false, reason: 'Please choose your name again.', out: true } : { ok: false, reason: (OURS.includes(e.code ?? '') && e.message) || fallback })

export async function logSignIn(code: string, staff: string): Promise<LogDone<{ home: LogHome }>> {
  if (!isLogCode(code)) return CLOSED
  if (!LOG_ID.test(String(staff))) return { ok: false, reason: 'Choose your name.' }
  const db = guestClient()
  const { data, error } = await db.rpc('showroom_log_sign_in', { p_code: code, p_staff: staff })
  if (error) return refused(error, 'It could not be opened. Please try again.')
  const got = data as { ok: boolean; reason?: string; token?: string }
  if (!got.ok || !got.token) return { ok: false, reason: got.reason ?? 'It could not be opened. Please try again.' }
  const home = await db.rpc('showroom_log_home', { p_code: code, p_token: got.token })
  if (home.error) return refused(home.error, 'Your customers could not be read. Please try again.')
  ;(await cookies()).set(LOG_COOKIE, got.token, LOG_COOKIE_OPTIONS)
  return { ok: true, home: homeFromRow(home.data) }
}

/** A visit, new (its id made by the page, so that a tap sent twice is one visit) or changed. */
export async function logSave(code: string, id: string, form: LogForm, fields: LogFieldDef[]): Promise<LogDone<{ visit: LogVisit; /** A colleague's name: it went on their list, not on this one. */ given: string; /** The month's, with it counted; null: not read just now. */ sales: LogSales | null }>> {
  if (!isLogCode(code)) return CLOSED
  if (!LOG_ID.test(String(id)) || !form || typeof form !== 'object') return { ok: false, reason: 'Nothing to save.' }
  const { data, error } = await guestClient().rpc('showroom_log_save', { p_code: code, p_token: await logToken(), p_id: id, p: formPayload(form, Array.isArray(fields) ? fields : []) })
  if (error) return refused(error, 'It could not be saved. Please try again.')
  const home = await guestClient().rpc('showroom_log_home', { p_code: code, p_token: await logToken() })
  return { ok: true, visit: visitFromRow(data), given: String((data as { for?: string }).for ?? ''), sales: home.error ? null : homeFromRow(home.data).sales }
}

/** That it was not kept the page says itself. */
const NOT_KEPT = { ok: false, reason: '' } as const
/** Why, said aloud (mig 20270102180000): its visit is saved already. Where the page puts the file — one place, for that file alone, good for minutes and
 *  read back by nobody here; or, sent a second time, the visit that has it. */
export async function logVoiceAsk(code: string, visit: string, status: string, take: { type: string; size: number; seconds: number }): Promise<LogDone<{ put: { path: string; url: string; headers: Record<string, string> } } | { visit: LogVisit }>> {
  if (!isLogCode(code)) return CLOSED
  const kind = VOICE_KINDS[String(take?.type)]
  if (!LOG_ID.test(String(visit)) || !kind || !(take.size > 0 && take.size <= VOICE_BYTES)) return NOT_KEPT
  const db = guestClient()
  const { data, error } = await db.rpc('showroom_log_voice_ask', { p_code: code, p_token: await logToken(), p_visit: visit, p_status: String(status), p_kind: kind, p_seconds: Math.min(VOICE_SECONDS, Math.max(1, Math.round(Number(take.seconds)) || 1)) })
  if (error) return refused(error, '')
  const got = data as { path?: string; visit?: unknown }
  if (!got.path) return { ok: true, visit: visitFromRow(got.visit) }
  const plan = await prepareUpload(db, VOICE_BUCKET, { path: got.path, size: take.size, contentType: take.type })
  return plan.ok && plan.backend === 'r2' ? { ok: true, put: { path: got.path, url: plan.url, headers: plan.headers } } : NOT_KEPT
}
/** It has arrived: looked at, whether it is sound at all, and kept with its visit. */
export async function logVoiceKept(code: string, path: string): Promise<LogDone<{ visit: LogVisit }>> {
  if (!isLogCode(code)) return CLOSED
  if (!VOICE_PATH.test(String(path))) return NOT_KEPT
  const db = guestClient()
  // The database says it is a name it gave, and only then is the file store asked.
  const awaited = await db.rpc('showroom_voice_awaited', { p_path: path })
  if (awaited.error || awaited.data !== true) return NOT_KEPT
  const { r2Get, r2Location } = await import('@/lib/storage/r2')
  const file = await r2Get(r2Location(VOICE_BUCKET, path, false), 'bytes=0-15').catch(() => null)
  if (!file?.ok || !isSound(new Uint8Array(await file.arrayBuffer()))) return NOT_KEPT
  const { data, error } = await db.rpc('showroom_log_voice_kept', { p_code: code, p_token: await logToken(), p_path: path })
  return error ? refused(error, '') : { ok: true, visit: visitFromRow(data) }
}

/** Everybody's figures at the link's showroom, each by name. */
export async function logTeam(code: string): Promise<LogDone<{ team: LogTeam }>> {
  if (!isLogCode(code)) return CLOSED
  const { data, error } = await guestClient().rpc('showroom_log_team', { p_code: code })
  return error ? refused(error, 'It could not be read. Please try again.') : { ok: true, team: teamFromRow(data) }
}
