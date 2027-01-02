import 'server-only'
import { cookies } from 'next/headers'
import { guestClient } from '@/lib/guest/client'
import { readShopAds } from '@/lib/marketing/ads-server'
import type { CalendarAnswer } from './booked'
import { homeFromRow, isLogCode, pageFromRow, type LogAd, type LogHome, type LogPage } from './model'

/** The token of the name picked, out of the page's own reach: for 90 days. On every path: a link has two addresses, /marketing/showroom/<name> and /v/<code>. */
export const LOG_COOKIE = 'showroom-log'
export const LOG_COOKIE_OPTIONS = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 90 * 86400 } as const
export const logToken = async (): Promise<string> => (await cookies()).get(LOG_COOKIE)?.value ?? ''

/** What the link draws: the link's showroom, who serves there and, once a name was picked, that salesperson's page. */
export async function readLogPage(code: string): Promise<{ page: LogPage; home: LogHome | null }> {
  const shut = { page: { shop: null }, home: null }
  if (!isLogCode(code)) return shut
  const token = await logToken()
  const db = guestClient()
  const [page, home] = await Promise.all([db.rpc('showroom_log_page', { p_code: code }), token ? db.rpc('showroom_log_home', { p_code: code, p_token: token }) : null])
  if (page.error) throw new Error('The showroom link could not be read')
  // A sign-in that is over is the sign-in page again; anything else is trouble, and is not taken for one.
  if (home?.error && !['28000', '42501'].includes(home.error.code)) throw new Error('The visits could not be read')
  return { page: pageFromRow(page.data), home: home && !home.error ? homeFromRow(home.data) : null }
}

/** What runs for their showroom just now, the most asked by first; null: Meta or the database did not say. */
export async function readLogAds(code: string): Promise<LogAd[] | null> {
  if (!isLogCode(code)) return null
  const { data, error } = await guestClient().rpc('showroom_log_ads', { p_code: code, p_token: await logToken() })
  if (error) return null
  const { today, shop, accounts } = data as { today: string; shop: string; accounts: string[] }
  return readShopAds(shop, accounts, today)
}

/** Who is booked to their showroom (mig 20270107100000), or "the same" as what the page has (`seen`, the mark of it). It throws when the database does not answer: the page keeps what it has. */
export async function readLogCalendar(code: string, seen: string): Promise<CalendarAnswer> {
  if (!isLogCode(code)) return { out: 'This link is closed.' }
  const { data, error } = await guestClient().rpc('showroom_log_calendar', { p_code: code, p_token: await logToken(), p_seen: seen || null })
  if (!error) return (data as { same?: boolean }).same ? { same: true } : { calendar: data as Extract<CalendarAnswer, { calendar: unknown }>['calendar'] }
  if (error.code === '28000') return { out: 'Please choose your name again.' }
  if (error.code === '42501') return { out: 'This link is closed.' }
  if (error.code === '22023') return { off: true }
  throw new Error('The calendar could not be read')
}
