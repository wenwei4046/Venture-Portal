'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { contsConfigured } from '@/lib/conts/erp'
import { readContsOrders, type ContsOrdersSync } from '@/lib/conts/orders-sync'
import { refuseWhileViewingAs } from '@/lib/view-as-person'

/**
 * IR's and DC's Commission Calculation › The Conts ERP (2026-12-25): read the orders now, say who a salesperson of theirs is,
 * change what is billed, record what was claimed. Every rule is the database's (mig 20261225235500), asked under the caller's
 * own session: Revenue · Edit on this page's tab, and Revenue · Manage for the terms. A refusal is RETURNED: production hands
 * the browser only a digest of what an action throws.
 */
export type ContsOutcome<T = null> = { ok: true; data: T } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient

/** The bills count on the month, the ledgers and the Revenue app alike. */
function refresh() {
  revalidatePath('/revenue', 'layout')
  revalidatePath('/member')
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<ContsOutcome<T>> {
  const { data, error } = await (await client()).rpc(name, args)
  if (!error) return { ok: true, data: data as T }
  if (['42501', '22023', 'PT409'].includes(error.code) || error.message?.startsWith('Read-only')) return { ok: false, reason: error.message }
  console.error('[conts orders]', name, error.code, error.message)
  return { ok: false, reason: 'That did not save. Try again.' }
}

/** Null: an update is already running. It goes round the session (readContsOrders), so whoever only views as somebody is refused here. */
async function read(): Promise<ContsOutcome<ContsOrdersSync | null>> {
  if (!contsConfigured()) return { ok: false, reason: 'The Conts ERP is not connected yet.' }
  try {
    await refuseWhileViewingAs()
    return { ok: true, data: await readContsOrders(50_000) }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'The Conts ERP did not answer. Try again.' }
  }
}

export async function updateContsOrders(): Promise<ContsOutcome<ContsOrdersSync | null>> {
  await requireActionOn('/revenue/[sub]', 'revenue', 'edit')
  const done = await read()
  refresh()
  return done
}

/** Somebody of the Revenue department, nobody of ours, or (both blank) not answered yet. Their orders are read at once. */
export async function answerContsSalesperson(erpId: string, staffId: string | null, notOurs: boolean): Promise<ContsOutcome<ContsOrdersSync | null>> {
  await requireActionOn('/revenue/[sub]', 'revenue', 'edit')
  if (typeof erpId !== 'string' || !erpId || (staffId !== null && !UUID.test(staffId))) return { ok: false, reason: 'Pick somebody first.' }
  const said = await call<number>('conts_salesperson_decide', { p_erp_id: erpId, p_staff_id: staffId, p_not_ours: notOurs === true })
  if (!said.ok) return said
  // The answer is kept whatever the ERP says now; the next update brings their orders if this one cannot.
  const done = staffId ? await read() : null
  refresh()
  return { ok: true, data: done?.ok ? done.data : null }
}

export async function saveContsTerms(subDepartmentId: string, billPct: number, firstPart: number, fromDate: string): Promise<ContsOutcome> {
  await requireActionOn('/revenue/[sub]', 'revenue', 'manage')
  if (!UUID.test(subDepartmentId) || ![billPct, firstPart].every(n => typeof n === 'number' && n >= 0 && n <= 1)) return { ok: false, reason: 'A share is between 0% and 100%.' }
  if (!isDay(fromDate)) return { ok: false, reason: 'Pick the first day.' }
  const saved = await call<null>('conts_feed_save', { p_sub_department_id: subDepartmentId, p_bill_pct: billPct, p_first_part: firstPart, p_from_date: fromDate })
  if (!saved.ok) return saved
  // An earlier first day: the orders it opens to come in at once.
  await read()
  refresh()
  return { ok: true, data: null }
}

/** `total` is what the page showed for these orders: the database refuses when they come to anything else now. */
export async function recordContsClaim(subDepartmentId: string, docs: string[], total: number, on: string, invoiceNo: string, note: string): Promise<ContsOutcome<string>> {
  await requireActionOn('/revenue/[sub]', 'revenue', 'edit')
  if (!UUID.test(subDepartmentId) || !Array.isArray(docs) || docs.length === 0 || docs.length > 1000 || !docs.every(d => typeof d === 'string')) return { ok: false, reason: 'Tick the orders first.' }
  if (typeof total !== 'number' || !Number.isFinite(total)) return { ok: false, reason: 'Tick the orders first.' }
  if (!isDay(on)) return { ok: false, reason: 'Pick the day it was claimed.' }
  const no = String(invoiceNo ?? '').trim(), why = String(note ?? '').trim()
  if (no.length > 60) return { ok: false, reason: 'Keep the invoice number to 60 characters.' }
  if (why.length > 300) return { ok: false, reason: 'Keep the note to 300 characters.' }
  const saved = await call<string>('conts_claim_save', { p_sub_department_id: subDepartmentId, p_docs: docs, p_total: total, p_claimed_on: on, p_invoice_no: no || null, p_note: why || null })
  revalidatePath('/revenue', 'layout')
  return saved
}

export async function takeBackContsClaim(claimId: string): Promise<ContsOutcome> {
  await requireActionOn('/revenue/[sub]', 'revenue', 'edit')
  if (!UUID.test(claimId)) return { ok: false, reason: 'That claim is not there.' }
  const done = await call<null>('conts_claim_cancel', { p_claim_id: claimId })
  revalidatePath('/revenue', 'layout')
  return done
}
