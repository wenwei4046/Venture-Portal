import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getUser } from '@/lib/auth'
import { agentSession } from '@/lib/mcp/session'
import { opensPage, type PageRoute } from '@/lib/page-tabs'
import { createClient } from '@/lib/supabase/server'

/**
 * What the database answered for Performance, kept five minutes in this server's memory (27 Dec 2026: the pages went from two
 * people to all of Marketing, and the database's machine has 1.8 GB). One opening asks for the same rows several times over —
 * warmed under the pointer, read anew behind itself, the next of the four pages over the same days — and so does the next person.
 * They are asked for once, and whoever comes while they are on their way waits for them. *Read again* lets go of them
 * (performance-actions.ts); how old they are the page says.
 *
 * Handed to several, so nobody changes them. What the database refused or did not answer is not kept, and a database that stands
 * still is not waited for: after twenty seconds nobody waits any more, and the next to come has it asked anew.
 *
 * In THIS server's memory: Vercel runs several, and what one lets go of another still has. *Read again*, and the writes that let
 * go of the rows, reach their own; a page another one draws may show rows up to five minutes old.
 */
const KEEP_MS = 5 * 60_000
/** Pressed twice, *Read again* asks once: what is younger than this stays. */
const NEW_MS = 30_000
const MOST = 16
const END_MS = 20_000

const held = new Map<string, { at: number; got: Promise<unknown> }>()

const MONEY: readonly PageRoute[] = ['/marketing/performance', '/marketing/performance/ads', '/marketing/performance/products']
/**
 * Whom the database answers as it does the one who asks: everybody of Marketing with the same pages of money open. Whoever holds
 * anything of the CRM's or Lead View's may be told more (`report_scope`: who sold an order, what was in their showroom's), and
 * whoever has none of these pages is not known by them: what was read for them stays theirs — as it does for somebody of whom
 * the database did not say what they may do, who may hold the CRM for all anybody knows. Null, asked each time: an AI's
 * question — its pages may be fewer than the answer is made for — and whoever views as somebody, whom the database answers as
 * themselves.
 */
async function alike(): Promise<string | null> {
  const user = await getUser()
  if (!user || user.viewingAs || agentSession()) return null
  const holds = Object.keys(user.actions ?? {})
  if (!holds.length || holds.some(a => /^(crm|leads)\./.test(a))) return user.id
  return MONEY.filter(p => opensPage(user.tabs, p)).join(' ') || user.id
}

/** `read`'s answer, or `none` when it has not come in time. */
function inTime<T>(read: PromiseLike<T>, none: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([read, new Promise<T>(done => { timer = setTimeout(() => done(none), END_MS) })]).finally(() => clearTimeout(timer))
}

/** What `read` gives, or gave somebody the database answers alike in the last five minutes; and when that was. `good`: worth
 * keeping; `none`, which is not: what there is when the database does not answer in time. */
export async function kept<T>(what: string, read: () => PromiseLike<T>, good: (got: T) => boolean, none: T): Promise<{ got: T; at: number }> {
  const who = await alike()
  const now = Date.now()
  if (who === null) return { got: await read(), at: now }
  for (const [k, h] of held) if (now - h.at >= KEEP_MS) held.delete(k)
  const key = `${who} | ${what}`
  const had = held.get(key)
  if (had) return { got: (await had.got) as T, at: had.at }
  const mine = { at: now, got: inTime(read(), none) }
  held.set(key, mine)
  if (held.size > MOST) held.delete(held.keys().next().value!)
  const forget = () => { if (held.get(key) === mine) held.delete(key) }
  try {
    const got = await mine.got
    if (!good(got)) forget()
    return { got, at: now }
  } catch (e) {
    forget()
    throw e
  }
}

/** *Read again*: the next to ask has the database asked. A write they are made of lets go of them all, however new (`young` 0). */
export function letGoOfRows(young = NEW_MS): void {
  const now = Date.now()
  for (const [k, h] of held) if (now - h.at >= young) held.delete(k)
}

const client = async () => (await createClient()) as unknown as SupabaseClient
interface Answer { data: unknown; error: { code: string; message: string } | null }
const rows = (what: string, ask: () => PromiseLike<Answer>) => kept<Answer>(what, ask, r => !r.error, { data: null, error: { code: '57014', message: 'The database did not answer in time.' } })
/** The outlets with their ad accounts and, from a day on, the rows they are counted from (mig 20261227203000). */
export const outletRows = (from: string | null) => rows(`outlets ${from ?? ''}`, async () => (await client()).rpc('mkt_perf_outlets', from ? { p_from: from } : undefined))
/** 2990's orders from a day on. */
export const orderRows = (from: string) => rows(`orders ${from}`, async () => (await client()).rpc('report_erp_read', { p_from: from }))
/** What the showrooms' visit logs say was bought from a day on. */
export const soldRows = (from: string) => rows(`sold ${from}`, async () => (await client()).rpc('mkt_perf_goods', { p_from: from }))
