import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { officeTime } from '@/lib/office-time'
import { createClient } from '@/lib/supabase/server'
import { filterArgs, lineOf, type ActivityFilter, type ActivityPage, type AskedRow } from '@/lib/mcp/activity'
import { offered, type Catalogue } from '@/lib/mcp/catalogue'
import { CHANGES } from '@/lib/mcp/changes'
import { CHANGE_TOOLS } from '@/lib/mcp/changing'
import { READ_ON, REPORTS } from '@/lib/mcp/page-data'
import type { ConnectorPerson } from '@/lib/mcp/people'
import { dataRows, toolRows, type DataRow, type LetIn, type ToolRow, type Usage } from '@/lib/mcp/tool-list'
import { TOOLKIT } from '@/lib/mcp/toolkit'
import { TOOLS } from '@/lib/mcp/tools'

/** What AI Connector shows, read as whoever opens it (mig 20261225200000): each function asks Settings · View itself. */

/** The days "how often" counts. */
export const USAGE_DAYS = 30
const TITLES: ReadonlyMap<string, string> = new Map([...TOOLKIT, ...CHANGES, ...CHANGE_TOOLS].map(t => [t.name, t.title]))

const client = async () => (await createClient()) as unknown as SupabaseClient

async function ask<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await client()).rpc(fn, args)
  if (error) throw new Error(`Could not load AI Connector: ${error.message}`)
  return data as T
}

const usageSince = () => ask<Usage[]>('ai_connector_usage', { p_from: officeTime().subtract(USAGE_DAYS - 1, 'day').startOf('day').toISOString() })

export const loadPeople = () => ask<ConnectorPerson[]>('ai_connector_people')

/** The main switch: may anybody's AI change anything? */
export const loadMain = () => ask<boolean>('ai_connector_main')

/** The tools off for everybody's AI. */
export const loadToolsOff = () => ask<string[]>('ai_connector_tools')

/** The questions, newest first; `after`: the last line of the page before. */
export async function loadActivity(filter: ActivityFilter, after?: { at: string; id: string }, limit = 60): Promise<ActivityPage> {
  const page = await ask<{ more: boolean; rows: AskedRow[] }>('ai_connector_activity', {
    ...filterArgs(filter), ...(after ? { p_before: after.at, p_before_id: after.id } : {}), p_limit: limit,
  })
  return { more: page.more, lines: page.rows.map(r => lineOf(r, TITLES)) }
}

/** Every tool, on or off, and whose AI has it. */
export async function loadTools(): Promise<ToolRow[]> {
  const [people, usage, off] = await Promise.all([ask<LetIn[]>('ai_connector_persons'), usageSince(), loadToolsOff()])
  return toolRows({ toolkit: TOOLKIT, changes: CHANGES, general: TOOLS, withChanges: CHANGE_TOOLS, people, usage, off })
}

/** The reports and tables the general tools reach. Answers only somebody whose own AI is let in. */
export async function loadData(): Promise<DataRow[]> {
  const [catalogue, usage] = await Promise.all([ask<Catalogue>('ai_connector_catalogue'), usageSince()])
  return dataRows(offered(catalogue, REPORTS, READ_ON), usage)
}
