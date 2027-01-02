/**
 * Who Facebook says the CRM's Pages can no longer reply to — the people a Page blocked (the owner, 2026-11-08: "若我在 fb
 * 已经 block 了这个人，对话框写 block，并放到 block 分类里"). Meta sends no webhook for a block; a conversation's `can_reply`
 * turns false instead. The hourly sweep reads every Page's conversations (newest first, a bounded number of pages) and
 * hands the blocked PSIDs to `crm_set_messenger_blocked` (mig 20261108150000). Read-only towards Meta.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { crmPages } from '@/lib/member/crm-ad-names-meta'
import { pageToken } from './send'

const GRAPH = 'https://graph.facebook.com/v21.0'
/** At most this many pages of 100 conversations a Page each hour; past it nobody is unblocked (the list was not whole). */
export const MAX_PAGES = 30

interface ConversationPage {
  data?: { can_reply?: boolean; participants?: { data?: { id?: string }[] } }[]
  paging?: { next?: string }
  error?: unknown
}

/**
 * Every folder a Page's conversations sit in. The list reads the inbox alone unless a folder is named, and a person blocked
 * from Business Suite is moved to its spam ("垃圾信息"), which the API calls `other` (the owner, 2026-11-09: Bailan Apo,
 * blocked and moved to spam, never reached the CRM — `can_reply` false, in `other`, outside the inbox the sweep read).
 */
export const FOLDERS = ['inbox', 'other', 'spam', 'page_done'] as const

/** The PSIDs a Page cannot reply to, from its conversations in every folder; `complete` when every one was read. */
export async function blockedOnPage(pageId: string, token: string, fetchImpl: typeof fetch = fetch, maxPages = MAX_PAGES, until = Infinity): Promise<{ psids: string[]; complete: boolean } | null> {
  const psids = new Set<string>()
  let complete = true
  for (const folder of FOLDERS) {
    // Out of time (2026-12-09): the rest is not read, so the list is not whole and nobody is unblocked this hour.
    if (Date.now() >= until) { complete = false; break }
    const got = await blockedInFolder(pageId, token, folder, fetchImpl, maxPages, until)
    if (!got) return null
    got.psids.forEach(p => psids.add(p))
    complete &&= got.complete
  }
  return { psids: [...psids], complete }
}

async function blockedInFolder(pageId: string, token: string, folder: string, fetchImpl: typeof fetch, maxPages: number, until = Infinity): Promise<{ psids: string[]; complete: boolean } | null> {
  const psids = new Set<string>()
  let url: string | undefined = `${GRAPH}/${pageId}/conversations?platform=messenger&folder=${folder}&fields=can_reply,participants&limit=100`
  for (let n = 0; url && n < maxPages && Date.now() < until; n++) {
    const r = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
    const j = (await r.json().catch(() => null)) as ConversationPage | null
    if (!r.ok || !j || j.error) return null
    for (const c of j.data ?? []) {
      if (c.can_reply !== false) continue
      for (const p of c.participants?.data ?? []) if (p.id && p.id !== pageId && /^\d+$/.test(p.id)) psids.add(p.id)
    }
    url = j.paging?.next
  }
  return { psids: [...psids], complete: !url }
}

/** The sweep: every CRM Page, its blocked people kept on their customers. A count of customers changed. */
/**
 * `budgetMs` (2026-12-09): reading every folder of every Page had grown past the hourly sweep's whole minute. Past the
 * budget it stops; a Page read only in part keeps what it found blocked and unblocks nobody. `wrong` is told what the database
 * refused, and where Meta answered for no Page at all.
 */
export async function refreshMessengerBlocked(db: SupabaseClient, systemToken: string | undefined, fetchImpl: typeof fetch = fetch, budgetMs?: number, wrong?: (error: unknown) => void): Promise<number> {
  if (!systemToken) {
    wrong?.('not-set')
    return 0
  }
  let changed = 0
  let [asked, read] = [0, 0]
  const until = budgetMs ? Date.now() + budgetMs : Infinity
  for (const page of crmPages()) {
    if (Date.now() >= until) break
    asked++
    try {
      const token = await pageToken(page, systemToken, fetchImpl)
      if (!token) continue
      const got = await blockedOnPage(page, token, fetchImpl, MAX_PAGES, until)
      if (!got) continue
      read++
      const { data, error } = await db.rpc('crm_set_messenger_blocked', { p_page: page, p_psids: got.psids, p_complete: got.complete })
      if (error) wrong?.(error)
      else if (typeof data === 'number') changed += data
    } catch {
      // Best effort: the next hour asks again.
    }
  }
  if (asked && !read) wrong?.('no-answer')
  return changed
}
