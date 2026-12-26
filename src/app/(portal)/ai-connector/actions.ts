'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { TAB_BY_ID } from '@/lib/permission-tabs'
import { CHANGES } from '@/lib/mcp/changes'
import { CHANGE_TOOLS } from '@/lib/mcp/changing'
import { filterFrom, isUuid, type ActivityFilter, type ActivityPage } from '@/lib/mcp/activity'
import { pagesWithTools, toolByName } from '@/lib/mcp/named'
import { alsoReadOn, dataPages, heldPages, mineFrom, type Holder } from '@/lib/mcp/scope'
import type { Level, PageLevel } from '@/lib/mcp/level'
import type { ConnectorPage } from '@/lib/mcp/people'
import type { DataRow } from '@/lib/mcp/tool-list'
import { TOOLS } from '@/lib/mcp/tools'
import { loadActivity, loadData, loadMain, loadToolsOff } from './_lib/load'

type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; reason: string }

const STALE = { ok: false, reason: 'Reload the page and try again.' } as const
const LEVELS: readonly unknown[] = ['off', 'read', 'normal', 'high'] satisfies PageLevel[]
const areLevels = (v: unknown): v is Record<string, PageLevel> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.entries(v).every(([tab, level]) => TAB_BY_ID.has(tab) && LEVELS.includes(level))
const CHANGED_ON: ReadonlySet<string> = new Set(CHANGES.flatMap(c => c.tabs))
const areTools = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 1000 && v.every(n => toolByName.has(n) || [...CHANGES, ...CHANGE_TOOLS, ...TOOLS].some(t => t.name === n))

async function db(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient
}

/** The pages one person opens that an AI can be given, with what it was given on each. */
export async function loadConnectorPages(userId: string): Promise<Result<{ pages: ConnectorPage[]; off: string[]; changes: Record<string, Level> }>> {
  await requireActionOn('/ai-connector', 'settings', 'view')
  if (!isUuid(userId)) return STALE
  const { data, error } = await (await db()).rpc('ai_connector_person', { p_user: userId })
  if (error || !data) return { ok: false, reason: error?.message ?? 'Their pages could not be read.' }
  const mine = mineFrom(data)
  const withData = dataPages(data as Holder, mine.whole)
  // A page with neither a tool nor a table of its own is nothing to set.
  const own = heldPages(data as Holder).filter(id => withData.includes(id) || pagesWithTools.has(id) || CHANGED_ON.has(id))
  return { ok: true, pages: own.map(id => ({ id, also: withData.includes(id) ? alsoReadOn(id, withData) : [] })), off: mine.off, changes: { ...mine.changes } }
}

/** The main switch, and the tools that are off, as they are saved now. */
export async function loadConnectorSwitches(): Promise<Result<{ main: boolean; off: string[] }>> {
  await requireActionOn('/ai-connector', 'settings', 'view')
  try {
    const [main, off] = await Promise.all([loadMain(), loadToolsOff()])
    return { ok: true, main, off }
  } catch {
    return { ok: false, reason: 'They could not be read. Try again.' }
  }
}

/** The questions a filter finds, newest first; the next page after the last line shown. */
export async function loadConnectorActivity(filter: ActivityFilter, after: { at: string; id: string } | null): Promise<Result<ActivityPage>> {
  await requireActionOn('/ai-connector', 'settings', 'view')
  if (after && (!isUuid(after.id) || Number.isNaN(Date.parse(after.at)))) return STALE
  try {
    return { ok: true, ...(await loadActivity(filterFrom(filter), after ?? undefined)) }
  } catch {
    return { ok: false, reason: 'The questions could not be read. Try again.' }
  }
}

/** The reports and tables the general tools reach. */
export async function loadConnectorData(): Promise<Result<{ rows: DataRow[] }>> {
  await requireActionOn('/ai-connector', 'settings', 'view')
  try {
    return { ok: true, rows: await loadData() }
  } catch {
    return { ok: false, reason: 'They could not be read. Try again.' }
  }
}

/** Let somebody's AI in, or block it — a block signs their AI apps out. */
export async function setConnectorAllowed(userId: string, allowed: boolean): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!isUuid(userId) || typeof allowed !== 'boolean') return STALE
  const { error } = await (await db()).rpc('ai_connector_set', { p_user: userId, p_allowed: allowed })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** What one person's AI may do on the pages that moved, and nothing else: somebody else's change to another page stays. */
export async function setConnectorLevels(userId: string, levels: Record<string, PageLevel>): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!isUuid(userId) || !areLevels(levels)) return STALE
  const { error } = await (await db()).rpc('ai_connector_level', { p_user: userId, p_levels: levels })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** The main switch: off, nobody's AI changes anything, whatever its pages say. */
export async function setConnectorMain(on: boolean): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (typeof on !== 'boolean') return STALE
  const { error } = await (await db()).rpc('ai_connector_main', { p_on: on })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** Tools off, or on again, for everybody's AI: the ones that moved. */
export async function setConnectorTools(off: string[], on: string[]): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!areTools(off) || !areTools(on)) return STALE
  const { error } = await (await db()).rpc('ai_connector_tools', { p_off: off, p_on: on })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}

/** Sign their AI apps out; they may connect again. */
export async function disconnectConnector(userId: string): Promise<Result> {
  await requireActionOn('/ai-connector', 'settings', 'manage')
  if (!isUuid(userId)) return STALE
  const { error } = await (await db()).rpc('ai_connector_disconnect', { p_user: userId })
  if (error) return { ok: false, reason: error.message }
  revalidatePath('/ai-connector')
  return { ok: true }
}
