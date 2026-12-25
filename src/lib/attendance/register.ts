import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { registerOf, type Ctx } from './engine'
import { otHoursOf } from './payroll'
import { loadBoard, loadRequests, type Read } from './server'
import type { AttRequest } from './types'

/**
 * A month's statutory register (2026-12-25 — moved out of its CSV route, so the AI connector's tool reads the same one):
 * the rows frozen on close (`att_register`, mig 20261015040000), or, while the month is open or before that reader
 * exists, as reckoned now from the same facts. `facts`: the month already read, for a caller that has it.
 */
export async function readRegister(month: string, facts?: { ctx: Ctx; requests: readonly AttRequest[] }): Promise<Read<{ frozen: boolean; rows: Array<Record<string, unknown>> }>> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const frozen = await supabase.rpc('att_register', { p_month: month })
  if (!frozen.error && Array.isArray(frozen.data)) return { ok: true, data: { frozen: true, rows: frozen.data as Array<Record<string, unknown>> } }
  if (facts) return { ok: true, data: { frozen: false, rows: registerOf(facts.ctx, otHoursOf(facts.ctx, facts.requests)) } }
  const [board, requests] = await Promise.all([loadBoard(month), loadRequests()])
  if (!board.ok) return board
  const { config, month: read } = board.data
  const ctx = { config, month: read, today: config.today, now: config.now }
  return { ok: true, data: { frozen: false, rows: registerOf(ctx, requests.ok ? otHoursOf(ctx, requests.data) : undefined) } }
}
