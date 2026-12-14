// Lead View › WhatsApp (2026-12-14, mig 20261214200000): a brand's own number, answered by Customer Service by hand. The
// app has ONE WhatsApp webhook, the CRM's; a delivery is split here, before anything reaches the CRM, by the number (and
// the WhatsApp Business Account) it came to. Pure: the shapes and the rules. What asks Meta is whatsapp-server.ts.

import { parseDelivery, type WaDelivery, type WaInboundMessage, type WaStatusUpdate } from '@/lib/whatsapp/webhook'
import type { MetaTemplateRow } from '@/lib/whatsapp/template-import'

/** Lead View's numbers (Meta's phone number ids) and WhatsApp Business Accounts — lead_whatsapp_lines(). */
export interface WhatsAppLines { numbers: string[]; accounts: string[] }

interface Change { field?: string; value?: { metadata?: { phone_number_id?: string } } }
interface Entry { id?: string; changes?: Change[] }

/**
 * One delivery into the CRM's half and Lead View's, each in Meta's own shape (null = nothing for it). Lead View's is a
 * change to one of its numbers, and everything of an account that is its own (a template's review names no number).
 */
export function splitDelivery(body: unknown, lines: WhatsAppLines): { crm: unknown | null; lead: unknown | null } {
  const entries = (body as { entry?: Entry[] } | null)?.entry
  if (!Array.isArray(entries) || (!lines.numbers.length && !lines.accounts.length)) return { crm: body, lead: null }
  const ours = (e: Entry, c: Change) => lines.accounts.includes(e?.id ?? '') || lines.numbers.includes(c?.value?.metadata?.phone_number_id ?? '')
  const half = (want: boolean) => entries
    .map(e => ({ ...e, changes: (e?.changes ?? []).filter(c => ours(e, c) === want) }))
    .filter(e => e.changes.length)
  const lead = half(true)
  if (!lead.length) return { crm: body, lead: null }
  const crm = half(false)
  return { crm: crm.length ? { ...(body as object), entry: crm } : null, lead: { ...(body as object), entry: lead } }
}

export type LeadWaMessage = WaInboundMessage & { replyToMid: string | null }

/** Lead View's half as the ingest takes it: which message a reply quotes, and a file by its own name. */
export function leadWhatsAppRows(body: unknown): { messages: LeadWaMessage[]; statuses: WaStatusUpdate[]; reactions: WaDelivery['reactions'] } {
  const d = parseDelivery(body)
  const quotes = new Map<string, string>()
  for (const e of (body as { entry?: Array<{ changes?: Array<{ value?: { messages?: Array<{ id?: string; context?: { id?: string } }> } }> }> } | null)?.entry ?? []) {
    for (const c of e?.changes ?? []) for (const m of c?.value?.messages ?? []) if (m?.id && m.context?.id) quotes.set(m.id, m.context.id)
  }
  const files = new Map(d.names.map(n => [n.id, n.name]))
  return {
    messages: d.messages.map(m => {
      const file = files.get(m.externalId)
      // With no caption the parser reads a document as its name; Lead View writes a file "[File] name".
      return { ...m, body: m.kind === 'document' && file && m.body === file ? `[File] ${file}` : m.body, replyToMid: quotes.get(m.externalId) ?? null }
    }),
    statuses: d.statuses,
    reactions: d.reactions,
  }
}

const MB = 1024 * 1024
/** How WhatsApp takes a file: shown in place only for the types and sizes it names, anything else as a document. */
export function waMediaKind(mime: string, size: number): 'image' | 'video' | 'audio' | 'document' {
  const type = mime.split(';')[0].trim().toLowerCase()
  if (/^image\/(jpeg|png)$/.test(type) && size <= 5 * MB) return 'image'
  // An iPhone's QuickTime video holds what an MP4 does: it goes as one (the CRM's rule).
  if (/^video\/(mp4|3gpp|quicktime)$/.test(type) && size <= 16 * MB) return 'video'
  if (/^audio\/(aac|amr|mpeg|mp4|ogg)$/.test(type) && size <= 16 * MB) return 'audio'
  return 'document'
}

/** An approved template Lead View can send: words, with {{1}}, {{2}} … filled in by the person sending it. */
export interface LeadWaTemplate { name: string; language: string; text: string; params: number; header: string; footer: string; buttons: string[] }

/**
 * The account's templates that can be sent with words alone: approved, a body of at most 2,000 characters, numbered
 * variables in the body only. One with a picture header, a named variable, or a variable in its header or a button needs
 * more than Lead View asks for, so it is not offered.
 */
export function sendableTemplates(rows: MetaTemplateRow[]): LeadWaTemplate[] {
  return rows.flatMap(t => {
    if (t.status !== 'APPROVED' || t.category === 'AUTHENTICATION') return []
    const parts = t.components ?? []
    const of = (type: string) => parts.find(c => c.type === type)
    const text = of('BODY')?.text ?? ''
    const header = of('HEADER')
    if (!text.trim() || text.length > 2000) return []
    if (header && ((header.format && header.format !== 'TEXT') || /\{\{/.test(header.text ?? ''))) return []
    const buttons = of('BUTTONS')?.buttons ?? []
    if (buttons.some(b => /\{\{/.test(b.url ?? '') || ['OTP', 'FLOW', 'COPY_CODE', 'CATALOG', 'MPM'].includes(b.type ?? ''))) return []
    const marks = text.match(/\{\{[^}]*\}\}/g) ?? []
    if (marks.some(m => !/^\{\{\s*\d+\s*\}\}$/.test(m))) return []
    if (parts.some(c => !['BODY', 'HEADER', 'FOOTER', 'BUTTONS'].includes(c.type))) return []
    return [{
      name: t.name, language: t.language, text, params: new Set(marks.map(m => m.replace(/\D/g, ''))).size,
      header: header?.text ?? '', footer: of('FOOTER')?.text ?? '', buttons: buttons.map(b => b.text ?? '').filter(Boolean),
    }]
  })
}
