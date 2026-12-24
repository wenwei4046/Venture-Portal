'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { TAB_BY_ID } from '@/lib/permission-tabs'
import { alsoReadOn, mineFrom, ownPages, type Holder } from '@/lib/mcp/scope'
import type { ConnectorPage } from '@/lib/mcp/people'

type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STALE = { ok: false, reason: 'Reload the page and try again.' } as const
const areTabs = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 300 && v.every(t => typeof t === 'string' && TAB_BY_ID.has(t))

async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient
}

/** The pages one person opens that an AI can read, and which are off. */
export async function loadConnectorPages(userId: string): Promise<Result<{ pages: ConnectorPage[]; off: string[] }>> {
  await requireActionOn('/ai-connector', 'settings', 'view')
  if (!UUID.test(userId)) return STALE
  const { data, error } = await (await db()).rpc('ai_connector_person', { p_user: userId })
  if (error || !data) return { ok: false, reason: error?.message ?? 'Their pages could not be read.' }
  const mine = mineFrom(data)
  const own = ownPages(data as Holder, mine.whole)
  return { ok: true, pages: own.map(id => ({ id, also: alsoReadOn(id, own) })), off: mine.off }
}

/** Let somebody's AI in, or block it — a block signs their AI apps out. */
export async function setConnectorAllowed(userId: string, allowed: boolean): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!UUID.test(userId) || typeof allowed !== 'boolean') return STALE
  const { error } = await (await db()).rpc('ai_connector_set', { p_user: userId, p_allowed: allowed })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** The pages that moved, and nothing else: somebody else's change to another page stays. */
export async function setConnectorPages(userId: string, close: string[], open: string[]): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!UUID.test(userId) || !areTabs(close) || !areTabs(open)) return STALE
  const { error } = await (await db()).rpc('ai_connector_set', { p_user: userId, p_close: close, p_open: open })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** Sign their AI apps out; they may connect again. */
export async function disconnectConnector(userId: string): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!UUID.test(userId)) return STALE
  const { error } = await (await db()).rpc('ai_connector_disconnect', { p_user: userId })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}
