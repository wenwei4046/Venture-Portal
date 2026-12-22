import type { SupabaseClient } from '@supabase/supabase-js'
import { sendWhatsApp, templateMessage } from '../whatsapp/send'
import type { TemplateParts } from '../whatsapp/template-import'
import { formTemplateSend } from './crm-form-template'

/**
 * Day 3 and day 5 follow-up templates (2026-12-22; the owner: "自动可以让系统发Day3 Day5 template"; mig 20261222080000).
 * The scheduler asks who is due (`crm_follow_up_due` — a customer who has not written since our first message, 10 am to
 * 7 pm), claims each (`crm_follow_up_claim`, once a customer and day), sends it, then keeps Meta's id or why it failed.
 * What an Instant Form lead's template cannot be sent with (a file header, a missing first name) is not sent here either.
 */
interface DueRow {
  contact_id: string; account_id: string; customer: string; first_name: string | null; day: number
  template_id: string; meta_name: string; language: string; body: string; parts: TemplateParts | null
}

export interface FollowUpResult { due: number; sent: number; failed: number }

/** `until` (ms) stops in time: whoever is left is still due at the next run. */
export async function sendFollowUps(db: SupabaseClient, token: string, until = Infinity, fetchImpl: typeof fetch = fetch): Promise<FollowUpResult> {
  const { data, error } = await db.rpc('crm_follow_up_due')
  if (error) throw new Error(`crm_follow_up_due: ${error.message}`)
  const rows = (Array.isArray(data) ? data : []) as DueRow[]
  const out: FollowUpResult = { due: rows.length, sent: 0, failed: 0 }
  for (const row of rows) {
    if (Date.now() > until) break
    const plan = formTemplateSend(row)
    if (!plan.ok) { console.warn(`crm follow-up: ${row.meta_name} not sent to ${row.contact_id} — ${plan.why}`); continue }
    const { data: claimed, error: ce } = await db.rpc('crm_follow_up_claim', { p_contact: row.contact_id, p_day: row.day, p_template: row.template_id, p_body: plan.recorded })
    if (ce || typeof claimed !== 'string') continue
    const r = await sendWhatsApp({ phoneNumberId: row.account_id, token,
      message: templateMessage(row.customer, row.meta_name, row.language, plan.params, plan.named ? { named: plan.named } : {}) }, fetchImpl)
    await db.rpc('crm_auto_reply_done', { p_id: claimed, p_external_id: r.ok ? r.wamid : null, p_error: r.ok ? null : r.error })
    if (r.ok) out.sent++
    else { out.failed++; console.warn(`crm follow-up: ${row.meta_name} refused for ${row.contact_id} — ${r.error}`) }
  }
  return out
}
