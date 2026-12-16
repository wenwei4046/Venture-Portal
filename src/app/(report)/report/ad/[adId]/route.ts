import type { SupabaseClient } from '@supabase/supabase-js'
import { getUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { metaAdAccount, metaAdPermalink } from '@/lib/member/crm-ad-names-meta'
import { officeToday } from '@/lib/office-time'

/**
 * GET /report/ad/<ad id> — opens the ad itself from the report's Ads performance (2026-12-16, the owner: "点开之后可以去看到广告").
 * A read-only redirect: the ad must be of an ad account of a branch the database lets this person read (`report_read`). Meta
 * is asked with the server's token, which never leaves the server, for the ad's own post; else Ads Manager with it picked.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const deny = (status: number, message: string) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } })

export async function GET(_request: Request, { params }: { params: Promise<{ adId: string }> }) {
  const { adId } = await params
  if (!(await getUser())) return deny(401, 'Sign in first.')
  if (!/^\d{5,32}$/.test(adId)) return deny(400, 'Not an ad.')
  const db = (await createClient()) as unknown as SupabaseClient
  const { data, error } = await db.rpc('report_read', { p_from: officeToday() })
  if (error) return deny(403, 'You may not see this ad.')
  const mine = new Set(((data as { branches?: { type: string; adAccounts: string[] }[] }).branches ?? []).filter((b) => b.type === 'Revenue Team').flatMap((b) => b.adAccounts))
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!token) return deny(503, 'Meta is not connected on this server.')
  const account = await metaAdAccount(adId, token)
  if (!account || !mine.has(account)) return deny(404, 'Not found.')
  const url = (await metaAdPermalink(adId, token)) || `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${account}&selected_ad_ids=${adId}`
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } })
}
