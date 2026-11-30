import type { SupabaseClient } from '@supabase/supabase-js'
import { fillTemplate, metaTemplateBody, sendWhatsApp, templateMessage } from '../whatsapp/send'
import { headerKind, templateTail, type TemplateParts } from '../whatsapp/template-import'

/**
 * Form leads get their template at once (2026-11-30; the owner: reply rates fall from 64% for a template within 5 minutes
 * to 8% after 6 hours, so the CRM sends it itself; mig 20261130041254). When an Instant Form lead has been taken in, the
 * Messenger webhook (after Meta has its answer) hands its lead ids here: the database says who is due which template
 * (`crm_form_template_due` — the customer's answer to "Preferred language", their sub-department's own setting, an
 * Approved WhatsApp template, within the hour, nothing of ours sent yet but auto-replies), each is claimed first (kept as
 * ours, once — `crm_form_template_claim`), sent from the number the customer is kept on, then given Meta's id or why it
 * failed (`crm_auto_reply_done`). Never throws.
 */

export type FormLanguage = 'zh' | 'en' | 'other'

/**
 * Which slot a form's answers pick — the twin of the database's crm_form_language: the answer to the language question
 * (Meta's "preferred_language" reads "Preferred language") naming Chinese → zh, English → en, anything else → other.
 */
export function formLanguage(answers: { q?: string | null; a?: string | null }[] | null | undefined): FormLanguage {
  const a = (answers ?? []).find(x => /(language|语言|語言|bahasa)/i.test(x?.q ?? ''))?.a ?? ''
  if (/(chin|中|华|華|mandarin)/i.test(a)) return 'zh'
  if (/(eng|英)/i.test(a)) return 'en'
  return 'other'
}

interface DueRow {
  contact_id: string; account_id: string; customer: string; first_name: string | null; lang: FormLanguage
  template_id: string; meta_name: string; language: string; body: string; parts: TemplateParts | null
}

/** What goes and what the chat keeps, or why this template cannot go by itself. */
export function formTemplateSend(row: Pick<DueRow, 'first_name' | 'meta_name' | 'body' | 'parts'>):
  { ok: true; params: string[]; named?: string; recorded: string } | { ok: false; why: string } {
  const parts = row.parts ?? {}
  if (headerKind(parts.header?.format)) return { ok: false, why: 'its header is a picture, video or PDF — not sent by itself' }
  const text = metaTemplateBody(row.body ?? '')
  const needs = /\{\{\s*1\s*\}\}/.test(text)
  if (/\{\{\s*([2-9]|\d{2,})\s*\}\}/.test(text)) return { ok: false, why: 'it needs more than the first name' }
  const first = (row.first_name ?? '').trim()
  if (needs && !first) return { ok: false, why: 'it needs the first name and the form gave none' }
  const params = needs ? [first] : []
  const recorded = (fillTemplate(text, params) || row.meta_name) + templateTail({ footer: parts.footer, buttons: parts.buttons?.map(b => b.text) })
  return { ok: true, params, ...(parts.param ? { named: parts.param } : {}), recorded }
}

export async function sendFormTemplates(db: SupabaseClient, leadIds: string[], token: string | undefined,
  fetchImpl: typeof fetch = fetch): Promise<number> {
  const ids = [...new Set(leadIds.filter(Boolean))]
  if (!token || !ids.length) return 0
  let sent = 0
  try {
    const { data, error } = await db.rpc('crm_form_template_due', { p_lead_ids: ids })
    if (error) { console.error('crm form template: due failed:', error.message); return 0 }
    if (!Array.isArray(data)) return 0
    for (const row of data as DueRow[]) {
      const plan = formTemplateSend(row)
      if (!plan.ok) { console.warn(`crm form template: ${row.meta_name} not sent to ${row.contact_id} — ${plan.why}`); continue }
      const { data: claimed, error: ce } = await db.rpc('crm_form_template_claim', { p_contact: row.contact_id, p_template: row.template_id, p_body: plan.recorded })
      if (ce || typeof claimed !== 'string') continue
      const r = await sendWhatsApp({ phoneNumberId: row.account_id, token,
        message: templateMessage(row.customer, row.meta_name, row.language, plan.params, plan.named ? { named: plan.named } : {}) }, fetchImpl)
      await db.rpc('crm_auto_reply_done', { p_id: claimed, p_external_id: r.ok ? r.wamid : null, p_error: r.ok ? null : r.error })
      if (r.ok) sent++
      else console.warn(`crm form template: ${row.meta_name} refused for ${row.contact_id} — ${r.error}`)
    }
  } catch (e) {
    console.error('crm form template failed:', e instanceof Error ? e.message : 'unknown')
  }
  return sent
}
