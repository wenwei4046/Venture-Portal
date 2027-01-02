import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ContsError, contsFetch } from './erp'
import { orderFromErp, phonesFromErp, quotesFromErp, sellersFromErp, type ContsSeller } from './orders'

/**
 * One reading of The Conts ERP's sales orders (2026-12-25 — the user: "只针对我们 revenue team 的人；不是我们 revenue team 里面的
 * 人，就不需要把 sales order link 过来"). The database says whose emails to ask about, the ERP who sells there, the database whose
 * orders to read, and only theirs are asked for.
 */
export interface ContsOrdersSync { /** Orders the ERP has of our people's. */ orders: number; /** Written this time. */ changed: number; gone: number; held: number }
type Ask = (path: string, body: unknown) => Promise<Record<string, unknown>>

/** The ERP answers for 500 emails and 200 people at a time; the database takes 25 orders inside its 3 seconds. */
const EMAILS = 500, PEOPLE = 200, ROWS = 25
const chunks = <T,>(rows: T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size))

/**
 * A sync by the portal's server, for the scheduler (api/conts/orders-sync) and for Update now, whose action has asked who presses
 * first. Neither a session nor the service role: the publishable key, and functions that ask for the ERP's key (as
 * api/conts/skus). No browser holds that key, so none can hand in an order. Null: one is running already.
 */
export function readContsOrders(budgetMs: number): Promise<ContsOrdersSync | null> {
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: () => {} } }) as unknown as SupabaseClient
  return syncContsOrders(db, process.env.CONTS_ERP_KEY ?? '', { budgetMs })
}

export async function syncContsOrders(db: SupabaseClient, key: string, { budgetMs = 45_000, ask = (path, body) => contsFetch(path, { method: 'POST', body }) }: { budgetMs?: number; ask?: Ask } = {}): Promise<ContsOrdersSync | null> {
  const until = Date.now() + budgetMs
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, { ...args, p_key: key })
    // The database's own refusals are written for the reader; anything else is the log's.
    if (error) { console.error('[conts orders]', name, error.code, error.message); throw new ContsError(['22023', 'PT409'].includes(error.code) ? error.message : 'The orders could not be saved. Try again.') }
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
        // Made from a quotation of ours: linked to the chat it was made for (mig 20261226070000). The orders come in whatever becomes of it.
        const quoted = quotesFromErp(page.orders)
        if (quoted.length) await call('conts_orders_quotes', { p_run: run, p_rows: quoted }).catch(() => {})
        // Whose phone is a chat's: the CRM points it out, a person links it (mig 20270103150000). Nor does this stop the orders.
        const phones = phonesFromErp(page.orders)
        if (phones.length) await call('conts_orders_phones', { p_run: run, p_rows: phones }).catch(() => {})
        after = typeof page.next === 'string' && page.next !== '' && page.next !== after ? page.next : null
      }
    }
    const done = (await call('conts_orders_finish', { p_run: run, p_docs: docs })) as { orders: number; gone: number; held: number } | { short: string }
    // The database took nothing out, closed the run and kept why; the same answer next time is believed.
    if ('short' in done) throw new ContsError(done.short)
    return { ...done, changed }
  } catch (e) {
    const why = e instanceof Error ? e.message : 'It did not finish'
    await call('conts_orders_stop', { p_run: run, p_error: why }).catch(() => {})
    throw e
  }
}
