'use server'

import { revalidatePath } from 'next/cache'
import { requireActionOn, requireAuth } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { READ_ONLY_MESSAGE } from '@/lib/supabase/read-only'
import { PR_BUCKET, parseContext, parseRequest, parseRequests, type PaymentRequest, type RequestContext } from './model'
import { cleanPayload, isStamp } from './payload'

// One's own payment requests (2026-10-29, PR ② of docs/module-spec-payment-requests.md): the Claim page's steps — the
// New request window's lists, a request saved or sent, withdrawn, and its files opened. Under the caller's own session:
// the database decides who may (mig 20261029180000 — Claims · Create at Own, one's own requests only). Each answers in
// words: production hides a thrown Server Action message behind a digest.

/** `stale`: somebody — or oneself in another window — changed it since it was read; what was typed stays with whoever asked. */
type Refused = { ok: false; reason: string; stale?: true }
type Answer<T> = { ok: true; data: T } | Refused

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
/** The database's own refusals are said in words (nothing typed, not yours, thirty a day); anything else is not. */
const SAID = new Set(['22023', '42501', '54000', 'PT409'])
const words = (error: { code?: string; message?: string } | null, fallback: string) =>
  error?.message?.trim() && ((error.code && SAID.has(error.code)) || error.message.startsWith('Read-only')) ? error.message.trim() : fallback

/** The New request window's lists — who sends it, the department's pool, HR's salary account — read when it opens. */
export async function openNewRequest(): Promise<Answer<RequestContext>> {
  const user = await requireAuth()
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('payment_request_context')
  if (error) return { ok: false, reason: words(error, 'The window could not be opened. Please try again.') }
  const ctx = parseContext(data)
  return ctx ? { ok: true, data: ctx } : { ok: false, reason: 'The window could not be opened. Please try again.' }
}

/**
 * Save one's own request — new, a draft, or a rejected one being fixed — and with `submit`, send it to Finance. The
 * database checks it whole first (the items, a receipt, who is paid, the shares under the total) and refuses in words.
 * `already` (2026-12-27): it had been sent, or cancelled, before this — nothing of the payload went in; as it stands.
 * One that was sent and is edited (`edit`, the same day) goes in on the version it was read on, or not at all: refused, it is
 * answered with the request as it stands `now` — approved a moment ago, sent back, in a voucher.
 */
export async function saveRequest(id: string | null, payload: unknown, submit: boolean): Promise<{ ok: true; data: PaymentRequest; already?: true } | (Refused & { now?: PaymentRequest })> {
  const user = await requireActionOn('/claims', 'claims', 'create', 'own')
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  if (id !== null && !isId(id)) return { ok: false, reason: 'Which request? Reload the page and try again.' }
  const data = cleanPayload(payload)
  if (!data) return { ok: false, reason: 'Pick what it is first.' }

  const supabase = await createClient()
  const { data: saved, error } = await supabase.rpc('payment_request_save', { p_request: id, p_data: data as never, p_submit: submit === true })
  if (error) {
    const now = data.edit && data.id ? parseRequests((await supabase.rpc('my_payment_requests')).data).find((r) => r.id === data.id) : undefined
    return { ok: false, reason: words(error, 'The request could not be saved. Please try again.'), ...(error.code === 'PT409' ? { stale: true as const } : {}), ...(now ? { now } : {}) }
  }
  const request = parseRequest(saved)
  if (!request) return { ok: false, reason: 'The request could not be saved. Please try again.' }

  revalidatePath('/claims')
  if (submit) revalidatePath('/payments/requests')
  return { ok: true, data: request, ...((saved as { already?: unknown }).already === true ? { already: true as const } : {}) }
}

/** Withdraw one's own request while Finance has no voucher for it. */
export async function cancelRequest(id: string): Promise<Answer<PaymentRequest>> {
  const user = await requireActionOn('/claims', 'claims', 'create', 'own')
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  if (!isId(id)) return { ok: false, reason: 'Which request? Reload the page and try again.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('payment_request_cancel', { p_request: id })
  if (error) return { ok: false, reason: words(error, 'The request could not be cancelled. Please try again.') }
  const request = parseRequest(data)
  if (!request) return { ok: false, reason: 'The request could not be cancelled. Please try again.' }

  revalidatePath('/claims')
  revalidatePath('/payments/requests')
  return { ok: true, data: request }
}

/**
 * Throw one's own draft away (2026-12-27). A draft alone: one that was sent meanwhile — from another window, another
 * computer — stays sent, and is answered as it stands.
 */
export async function discardDraft(id: string): Promise<Answer<PaymentRequest>> {
  const user = await requireActionOn('/claims', 'claims', 'create', 'own')
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  if (!isId(id)) return { ok: false, reason: 'Which request? Reload the page and try again.' }
  const { data } = await (await createClient()).rpc('my_payment_requests')
  const now = parseRequests(data).find(r => r.id === id)
  if (!now) return { ok: false, reason: 'The draft could not be read. Please try again.' }
  return now.status === 'draft' ? cancelRequest(id) : { ok: true, data: now }
}

/** The ids a bar or a drawer acts on: requests, at most 50 — none when one is not an id. */
const idList = (ids: unknown): string[] | null => {
  const list = Array.isArray(ids) ? [...new Set(ids)] : []
  return list.length > 0 && list.length <= 50 && list.every(isId) ? (list as string[]) : null
}

const which = (ids: unknown) => (Array.isArray(ids) && ids.length > 50 ? 'Up to 50 at once. Tick fewer.' : 'Which requests? Reload the page and try again.')

/** Each on the version it was read: one whose version is not a version has not been read, and the database refuses it. */
const seenOf = (ids: readonly string[], read?: Record<string, string>) => (read ? { p_seen: Object.fromEntries(ids.map((id) => [id, isStamp(read[id]) ? read[id] : null])) } : {})

/**
 * Claim & approve (2026-10-29, PR ③): their department's requests waiting for approval, sent to Finance — several at
 * once. The database asks Claims · Approve at Dept, the department theirs, none their own (mig 20261029200000).
 * `read` (2026-12-27): the version of each as whoever says yes read it — sent back meanwhile, changed and sent again, it is
 * another amount, and wants reading first: the database asks under its lock.
 */
export async function approveRequests(ids: string[], read?: Record<string, string>): Promise<Answer<{ approved: number }>> {
  const user = await requireActionOn('/claims', 'claims', 'approve', 'dept')
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  const list = idList(ids)
  if (!list) return { ok: false, reason: which(ids) }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('payment_request_approve', { p_ids: list, ...seenOf(list, read) })
  if (error) return { ok: false, reason: error.message?.trim() || 'They could not be approved. Please try again.', ...(error.code === 'PT409' ? { stale: true as const } : {}) }

  revalidatePath('/claims')
  revalidatePath('/payments/requests')
  return { ok: true, data: { approved: typeof data === 'number' ? data : list.length } }
}

/** …or back to their senders with one reason for all, to fix and send again — each, too, as it was `read`. */
export async function sendBackRequests(ids: string[], reason: string, read?: Record<string, string>): Promise<Answer<{ sentBack: number }>> {
  const user = await requireActionOn('/claims', 'claims', 'approve', 'dept')
  if (user.viewingAs) return { ok: false, reason: READ_ONLY_MESSAGE }
  const list = idList(ids)
  if (!list) return { ok: false, reason: which(ids) }
  const why = typeof reason === 'string' ? reason.trim().slice(0, 500) : ''
  if (!why) return { ok: false, reason: 'Say what to fix — they read it to send the request again.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('payment_request_send_back', { p_ids: list, p_reason: why, ...seenOf(list, read) })
  if (error) return { ok: false, reason: error.message?.trim() || 'They could not be sent back. Please try again.', ...(error.code === 'PT409' ? { stale: true as const } : {}) }

  revalidatePath('/claims')
  return { ok: true, data: { sentBack: typeof data === 'number' ? data : list.length } }
}

/**
 * A request's file, by a five-minute link: for whoever sent it, for their department's Claim & approve, and for Finance
 * (Treasury) once it is sent — the database names the file (`payment_request_file`) and the bucket's policy lets the
 * link be signed.
 */
export async function openRequestFile(fileId: string): Promise<Answer<{ url: string; name: string }>> {
  await requireAuth()
  if (!isId(fileId)) return { ok: false, reason: 'That file is not there.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('payment_request_file', { p_file: fileId })
  const f = (data ?? {}) as { path?: unknown; name?: unknown }
  if (error || typeof f.path !== 'string') return { ok: false, reason: words(error, 'The file could not be opened. Please try again.') }
  const name = typeof f.name === 'string' ? f.name : 'file'
  const signed = await supabase.storage.from(PR_BUCKET).createSignedUrl(f.path, 300)
  if (signed.error || !signed.data) return { ok: false, reason: 'The file could not be opened. Please try again.' }
  return { ok: true, data: { url: signed.data.signedUrl, name } }
}
