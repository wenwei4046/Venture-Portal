import type { SupabaseClient } from '@supabase/supabase-js'
import { ContsError, contsFetch } from './erp'
import { orderFromErp, sellersFromErp, type ContsSeller } from './orders'

/**
 * One reading of The Conts ERP's sales orders (2026-12-25 — the user: "只针对我们 revenue team 的人；不是我们 revenue team 里面的
 * 人，就不需要把 sales order link 过来"). The database says whose emails to ask about, the ERP who sells there, the database whose
 * orders to read, and only theirs are asked for. Run by the scheduler with the ERP's key and no session (api/conts/orders-sync),
 * or by somebody pressing Update now under their own.
 */
export interface ContsOrdersSync { /** Orders the ERP has of our people's. */ orders: number; /** Written this time. */ changed: number; gone: number; held: number }
type Ask = (path: string, body: unknown) => Promise<Record<string, unknown>>

/** The ERP answers for 500 emails and 200 people at a time; the database takes 25 orders inside its 3 seconds. */
const EMAILS = 500, PEOPLE = 200, ROWS = 25
const chunks = <T,>(rows: T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size))

export async function syncContsOrders(db: SupabaseClient, { key = null, budgetMs = 50_000, ask = (path, body) => contsFetch(path, { method: 'POST', body }) }: { key?: string | null; budgetMs?: number; ask?: Ask } = {}): Promise<ContsOrdersSync | null> {
  const until = Date.now() + budgetMs
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, { ...args, p_key: key })
    // The database's own refusals are written for the reader; anything else is the log's.
    if (error) { console.error('[conts orders]', name, error.code, error.message); throw new ContsError(['42501', '22023', 'PT409'].includes(error.code) || error.message.startsWith('Read-only') ? error.message : 'The orders could not be saved. Try again.') }
    return data as unknown
  }
  const started = (await call('conts_orders_start', {})) as { run: string; emails: string[] } | null
  if (!started) return null
  const { run, emails } = started
  try {
    const sellers = new Map<string, ContsSeller>()
    let unnamed = 0
    for (const some of emails.length ? chunks(emails, EMAILS) : [[]]) {
      const answer = await ask('/salespeople', { emails: some })
      if (!Array.isArray(answer.people)) throw new ContsError('The Conts ERP could not answer. Try again.')
      for (const s of sellersFromErp(answer.people)) sellers.set(s.id, { ...s, email: s.email ?? sellers.get(s.id)?.email ?? null })
      unnamed = Number(answer.unnamed) || 0
    }
    const ours = (await call('conts_orders_people', { p_run: run, p_people: [...sellers.values()], p_unnamed: unnamed })) as string[]

    const docs: string[] = []
    let changed = 0
    for (const some of chunks(ours, PEOPLE)) {
      let after: string | null = ''
      while (after !== null) {
        if (Date.now() > until) throw new ContsError('The Conts ERP took too long. Try again.')
        const page: Record<string, unknown> = await ask('/sales-orders', { salespeople: some, after })
        if (!Array.isArray(page.orders)) throw new ContsError('The Conts ERP could not answer. Try again.')
        const rows: Record<string, unknown>[] = []
        for (const raw of page.orders) {
          const order = orderFromErp(raw), named = (raw as { docNo?: unknown } | null)?.docNo
          // One the portal cannot read stays as it is: still in the ERP, only not followed. The log names it.
          if (typeof named === 'string') docs.push(named)
          if (order) rows.push(order); else console.error('[conts orders] cannot be read', named)
        }
        for (const part of chunks(rows, ROWS)) changed += Number(await call('conts_orders_ingest', { p_run: run, p_rows: part })) || 0
        after = typeof page.next === 'string' && page.next !== '' && page.next !== after ? page.next : null
      }
    }
    const done = (await call('conts_orders_finish', { p_run: run, p_docs: docs })) as { orders: number; gone: number; held: number }
    return { ...done, changed }
  } catch (e) {
    const why = e instanceof Error ? e.message : 'It did not finish'
    await call('conts_orders_stop', { p_run: run, p_error: why }).catch(() => {})
    throw e
  }
}
