'use server'

import { cookies } from 'next/headers'
import { guestClient } from '@/lib/guest/client'
import { readShopAds } from '@/lib/marketing/ads-server'
import { homeFromRow, isLogCode, LOG_ID, visitFromRow, type LogAd, type LogFieldDef, type LogForm, type LogHome, type LogSales, type LogTeam, type LogVisit, formPayload, teamFromRow } from './model'
import { LOG_COOKIE, LOG_COOKIE_OPTIONS, logToken } from './session'

/**
 * The showroom link's calls (2026-12-30, mig 20261230150000). No portal sign-in: the link's code and a name picked open it (no PIN, on the owner's word), and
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

/** Everybody's figures at the link's showroom, each by name. */
export async function logTeam(code: string): Promise<LogDone<{ team: LogTeam }>> {
  if (!isLogCode(code)) return CLOSED
  const { data, error } = await guestClient().rpc('showroom_log_team', { p_code: code })
  return error ? refused(error, 'It could not be read. Please try again.') : { ok: true, team: teamFromRow(data) }
}

/** What runs for their showroom just now, the most asked by first; null: Meta or the database did not say. */
export async function logAds(code: string): Promise<LogAd[] | null> {
  if (!isLogCode(code)) return null
  const { data, error } = await guestClient().rpc('showroom_log_ads', { p_code: code, p_token: await logToken() })
  if (error) return null
  const { today, shop, accounts } = data as { today: string; shop: string; accounts: string[] }
  return readShopAds(shop, accounts, today)
}
