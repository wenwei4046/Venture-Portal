'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { letGoOfRows } from '@/lib/marketing/performance-kept'
import { createClient } from '@/lib/supabase/server'
import type { Counted, FieldDraft } from './admin'
import { LOG_ID, visitFromRow, type LogVisit } from './model'

/**
 * Marketing › Showroom Link's writes (2026-12-30, mig 20261231090000): a showroom by its link or by its
 * Google Sheet, its link by another name, a new branch of a brand; a salesperson; a product; a field of its form. Marketing · Manage, asked here and again in the database, with the page.
 */
export type SetupDone<T = object> = ({ ok: true } & T) | { ok: false; reason: string }
const client = async () => (await createClient()) as unknown as SupabaseClient
const words = (e: { message?: string }) => e.message?.trim() || 'It could not be saved. Please try again.'
const idOf = (id: string | null) => (id && LOG_ID.test(id) ? id : null)

/** A new branch of a brand, with its link and its people. */
export async function addLogShop(p: { brand: string; name: string; staff: string[]; counted: Counted }): Promise<SetupDone<{ id: string }>> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { data, error } = await (await client()).rpc('showroom_log_shop_add', 
    { p_brand: idOf(p.brand), p_name: String(p.name).slice(0, 120), p_staff: p.staff.slice(0, 60).map(x => String(x).slice(0, 120)), p_to: String(p.counted.to), p_perf: String(p.counted.brand) })
  if (error) return { ok: false, reason: words(error) }
  letGoOfRows(0)
  revalidatePath('/marketing/showroom')
  return { ok: true, id: String(data) }
}
export async function nameLogShop(branch: string, name: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_shop_name', { p_branch: String(branch), p_name: String(name).slice(0, 120) })
  if (error) return { ok: false, reason: words(error) }
  letGoOfRows(0)
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** Which showroom of Performance counts its visits, or none. */
export async function connectLogShop(branch: string, { brand, to }: Counted): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_shop_connect', { p_branch: String(branch), p_to: String(to), p_brand: String(brand) })
  if (error) return { ok: false, reason: words(error) }
  letGoOfRows(0)
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function dropLogShop(branch: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_shop_drop', { p_branch: String(branch) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** Its link by another name: the old one stops working. */
export async function nameLogLink(branch: string, slug: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_link_name', { p_branch: String(branch), p_slug: String(slug).slice(0, 80) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function setLogShop(branch: string, log: 'sheet' | 'link'): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_shop_set', { p_branch: String(branch), p_log: log })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** Why said aloud: taken on its link, or not. */
export async function setLogVoice(branch: string, on: boolean): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_voice_set', { p_branch: String(branch), p_on: on === true })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** Who is booked, on its link or not; and whether its salespeople add one there. */
export async function setLogCalendar(branch: string, on: boolean, adds: boolean): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_calendar_set', { p_branch: String(branch), p_on: on === true, p_adds: adds === true })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function saveLogStaff(p: { id: string | null; branch: string; name: string; active: boolean }): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_staff_save', 
    { p_id: idOf(p.id), p_branch: String(p.branch), p_name: String(p.name).slice(0, 120), p_active: p.active === true })
  if (error) return { ok: false, reason: words(error) }
  // A name changed is their visits' too, in Performance.
  letGoOfRows(0)
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function dropLogStaff(branch: string, id: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_staff_drop', { p_branch: String(branch), p_id: idOf(id) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function dropLogProduct(branch: string, id: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_product_drop', { p_branch: String(branch), p_id: idOf(id) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** One of Marketing › Product, offered in this showroom or not. */
export async function showLogGood(branch: string, key: string, on: boolean): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_good_set', { p_branch: String(branch), p_key: String(key).slice(0, 80), p_on: on === true })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** The parts of one showroom’s form, the whole list as it is to be. */
export async function saveLogSections(branch: string, list: { v?: string; label: string }[]): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_sections_save', { p_branch: String(branch), p: list.slice(0, 40).map(x => ({ ...(x.v ? { v: String(x.v) } : {}), label: String(x.label).slice(0, 120) })) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function saveLogProduct(p: { id: string | null; branch: string; name: string; category: string; active: boolean }): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_product_save', 
    { p_id: idOf(p.id), p_branch: String(p.branch), p_name: String(p.name).slice(0, 120), p_active: p.active === true, p_category: String(p.category).slice(0, 80) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** A field of one showroom’s form, new or changed. */
export async function saveLogField(branch: string, { id, ...p }: FieldDraft): Promise<SetupDone<{ id: string }>> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { data, error } = await (await client()).rpc('showroom_log_field_save', { p_id: idOf(id), p_branch: String(branch), p })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true, id: String(data) }
}
export async function orderLogFields(branch: string, ids: string[]): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_fields_order', { p_branch: String(branch), p_ids: ids.filter(x => LOG_ID.test(x)) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
export async function dropLogField(branch: string, id: string): Promise<SetupDone> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { error } = await (await client()).rpc('showroom_log_field_drop', { p_branch: String(branch), p_id: idOf(id) })
  if (error) return { ok: false, reason: words(error) }
  revalidatePath('/marketing/showroom')
  return { ok: true }
}
/** One showroom's visits of the last 90 days, as a table; null: not read just now. */
export async function readLogCustomers(branch: string): Promise<LogVisit[] | null> {
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  const { data, error } = await (await client()).rpc('showroom_log_customers', { p_branch: String(branch) })
  return error ? null : (data as unknown[]).map(visitFromRow)
}
