import type { SupabaseClient } from '@supabase/supabase-js'
import { cardFrom, type Card, type ChangeStatus } from './card'
import type { Risk, Settled } from './change'
import { ToolProblem } from './tool'

/**
 * The changes a person's AI asked for, as the database keeps them (2026-12-26, mig 20261226040000): each its own person's
 * alone, each taken once. The same desk for an AI app's key and for the person at a browser — which of the two it is, the
 * database reads off the key itself, and refuses a high-risk one to the first.
 */

export interface FiledChange {
  id: string
  tool: string
  tab: string
  risk: Risk
  settled: Settled
  /** As it was shown when it was asked for. */
  card: Card
  status: ChangeStatus
  said: string | null
  created_at: string
  expires_at: string
  decided_at: string | null
}

export interface ChangeDesk {
  file: (what: { tool: string; tab: string; risk: Risk; settled: Settled; card: Card; asked: string | null }) => Promise<{ id: string; expires_at: string }>
  read: (id: string) => Promise<FiledChange | null>
  mine: () => Promise<{ waiting: FiledChange[]; decided: FiledChange[] }>
  /** Theirs to run now, and nobody's again. */
  take: (id: string) => Promise<FiledChange>
  end: (id: string, ok: boolean, said: string) => Promise<void>
  drop: (id: string) => Promise<void>
}

export function changeDesk(session: SupabaseClient): ChangeDesk {
  async function ask<T>(fn: string, args: Record<string, unknown>, options?: { get: true }): Promise<T> {
    const { data, error } = await session.rpc(fn, args, options)
    // The database's own words: too many today, not open any more, not waiting any more.
    if (error) throw new ToolProblem(['42501', 'P0001', 'P0002'].includes(error.code) ? error.message : 'The change could not be kept. Try again shortly.')
    return data as T
  }
  const filed = (row: FiledChange): FiledChange => ({ ...row, card: cardFrom(row.card) })
  return {
    file: w => ask('ai_connector_change_file', { p_tool: w.tool, p_tab: w.tab, p_risk: w.risk, p_settled: w.settled, p_card: w.card, p_asked: w.asked }),
    read: async id => {
      const row = await ask<FiledChange | null>('ai_connector_change_read', { p_id: id }, { get: true })
      return row && filed(row)
    },
    mine: async () => {
      const { waiting, decided } = await ask<{ waiting: FiledChange[]; decided: FiledChange[] }>('ai_connector_changes_mine', {}, { get: true })
      return { waiting: waiting.map(filed), decided: decided.map(filed) }
    },
    take: async id => filed(await ask<FiledChange>('ai_connector_change_take', { p_id: id })),
    end: async (id, ok, said) => { await ask('ai_connector_change_end', { p_id: id, p_ok: ok, p_said: said.slice(0, 500) }) },
    drop: async id => { await ask('ai_connector_change_drop', { p_id: id }) },
  }
}
