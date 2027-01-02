import { NextResponse, after } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { pushSoon } from '@/lib/push/outbox'
import { adIdsOf, nameAdsFromMeta } from '@/lib/member/crm-ad-names-meta'
import { sendAutoReplies } from '@/lib/member/crm-auto-reply'
import { keepCustomerMedia } from '@/lib/member/crm-media-keep'
import { parseDelivery, signatureValid, verifyHandshake } from '@/lib/whatsapp/webhook'
import { splitDelivery } from '@/lib/leads/whatsapp'
import { takeLeadWhatsApp, whatsAppLines } from '@/lib/leads/whatsapp-server'
import { heard } from '@/lib/system-health/faults'

/**
 * /api/whatsapp/v1/webhook — the WhatsApp Cloud API's Callback URL.
 *
 * THE SECOND MACHINE-INGEST SYSTEM (Meta; the user approved 2026-10-01 for
 * Messenger and 2026-10-02 for WhatsApp under the same approval). Same narrow
 * exception as the Houzs ERP receiver, every part of it required:
 *
 *   - GET is Meta's one-time handshake: answer hub.challenge only when
 *     hub.verify_token equals WHATSAPP_VERIFY_TOKEN (constant time). Unset → 503.
 *   - POST is authenticated by Meta's signature, X-Hub-Signature-256 = HMAC
 *     of the RAW body with META_APP_SECRET (constant time), never a session or
 *     a query param. Unset secret or wrong signature → refused and logged.
 *   - the service-role client is used for ONE thing: the ingest RPC
 *     `crm_ingest_whatsapp`, which owns every write (and the delivery log);
 *     a refused delivery is logged straight to crm_channel_events; after the answer, an ad with no name yet is
 *     named from Ads Manager through crm_ads_unnamed / crm_meta_name_ad (service role only, mig 20261019100000), and
 *     the chat's person's auto-replies go through crm_auto_reply_due / _claim / _done (mig 20261019120000).
 *   - after the answer, each customer file is copied into the private bucket crm-media and recorded through
 *     crm_media_to_keep / crm_keep_in_media (service role only, mig 20261110140000 — the owner, 2026-11-10: "Yes, copy
 *     on arrival"; Meta keeps a media id 7 days). A copy that fails is logged and retried by the hourly sweep.
 *   - Lead View's numbers (2026-12-14, mig 20261214200000) never reach the CRM: the delivery is split by the number and
 *     the WhatsApp Business Account it came to (`lead_whatsapp_lines`), and Lead View's half goes to its own ingest
 *     (`lead_ingest_whatsapp`, `lead_ingest_whatsapp_status` — service role only, lib/leads/whatsapp-server.ts). Not
 *     knowing whose a number is (the database did not answer) is a 500: Meta sends it again.
 *   - the path is excluded from the session middleware.
 *   - a delivery that brought customers' messages is pushed to the phones of whoever has those chats once Meta has
 *     its answer (`pushSoon`, mig 20261014030000 wrote the notices beside the messages) — through the outbox's own
 *     secret and the publishable key, never this route's service role.
 *
 * ANSWERS 200 FOR EVERY SIGNED DELIVERY IT CHOSE NOT TO APPLY (a duplicate,
 * a field we do not read). Meta retries non-2xx with backoff for hours and
 * then disables the webhook, so non-2xx is kept for what a retry can fix
 * (500) or a human must fix (401 / 503).
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// The customer files copied after the answer (`after`, 20 s a file at most) need the time.
export const maxDuration = 60

// The crm_* tables / RPC postdate database.types.ts — untyped-client convention.
function client(): SupabaseClient {
  return adminClient() as unknown as SupabaseClient
}

export async function GET(request: Request) {
  const outcome = verifyHandshake(new URL(request.url).searchParams, process.env.WHATSAPP_VERIFY_TOKEN)
  if (!outcome.ok) return NextResponse.json({ error: outcome.reason }, { status: outcome.status })
  // Meta expects the challenge back verbatim, as plain text.
  return new Response(outcome.challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

export const POST = heard('/api/whatsapp/v1/webhook', receive)

async function receive(request: Request): Promise<Response> {
  const appSecret = process.env.META_APP_SECRET
  if (!appSecret) return NextResponse.json({ error: 'whatsapp webhook not configured' }, { status: 503 })

  // The signature covers the exact bytes Meta sent, so read the body as text first.
  const raw = await request.text()
  if (!signatureValid(raw, request.headers.get('x-hub-signature-256'), appSecret)) {
    await client().from('crm_channel_events').insert({
      channel: 'whatsapp', status: 'rejected', message: 'signature did not match', payload: null,
    })
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    await client().from('crm_channel_events').insert({ channel: 'whatsapp', status: 'rejected', message: 'invalid JSON', payload: null })
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  // Lead View's numbers first: what is theirs never goes on to the CRM below.
  const lines = await whatsAppLines(client())
  if (!lines) return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 })
  const halves = splitDelivery(body, lines)
  if (halves.lead) {
    const taken = await takeLeadWhatsApp(client(), halves.lead, process.env.META_SYSTEM_USER_TOKEN?.trim(), job => after(job))
    if (!taken.ok) {
      console.error('lead_ingest_whatsapp failed:', taken.error)
      return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 })
    }
    if (!halves.crm) return NextResponse.json({ ok: true, result: { leadView: taken.messages } })
  }

  const delivery = parseDelivery(halves.crm)
  const { data, error } = await client().rpc('crm_ingest_whatsapp', {
    p_messages: delivery.messages,
    p_statuses: delivery.statuses,
    p_ignored: delivery.ignored,
    p_payload: halves.crm,
  })
  if (error) {
    // Logged by Supabase; Meta retries a 500, which is what a passing outage needs.
    console.error('crm_ingest_whatsapp failed:', error.message)
    return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 })
  }
  // A customer's reactions onto the messages they react to (service role only, mig 20261025050000); a failure only warns.
  if (delivery.reactions.length) {
    const { error: rxError } = await client().rpc('crm_their_reactions', { p_reactions: delivery.reactions })
    if (rxError) console.error('crm_their_reactions failed:', rxError.message)
  }
  // A document's own file name beside its caption (service role only, mig 20261027100000); a failure only warns.
  if (delivery.names.length) {
    const { error: nmError } = await client().rpc('crm_document_names', { p_names: delivery.names })
    if (nmError) console.error('crm_document_names failed:', nmError.message)
  }
  // Meta's verdict on a template, the moment it is decided (service role only, mig 20261104110000); a failure only warns —
  // the templates page asks Meta again whenever it opens.
  if (delivery.templates?.length) {
    const { error: tplError } = await client().rpc('crm_template_status_hook', { p_rows: delivery.templates })
    if (tplError) console.error('crm_template_status_hook failed:', tplError.message)
  }
  // Only a delivery with new messages can have told somebody something (a receipt-only one never does).
  if (Number((data as { messages?: unknown } | null)?.messages) > 0) pushSoon()
  // An ad with no name yet: Ads Manager's, asked once Meta has its answer (lib/member/crm-ad-names-meta.ts).
  const ads = adIdsOf(delivery.messages)
  if (ads.length) after(() => nameAdsFromMeta(client(), ads, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => undefined))
  // The auto-replies of whoever the chat is given to (lib/member/crm-auto-reply.ts), once Meta has its answer.
  const said = delivery.messages.map(m => m.externalId)
  if (said.length) after(() => sendAutoReplies(client(), 'whatsapp', said, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => undefined))
  // Each customer file copied into crm-media once Meta has its answer (2026-11-10, the owner: "Yes, copy on arrival" —
  // WhatsApp keeps a media id 7 days; lib/member/crm-media-keep.ts). Never fails the delivery; the hourly sweep retries.
  const withMedia = delivery.messages.filter(m => m.mediaId).map(m => m.externalId)
  if (withMedia.length) after(() => keepCustomerMedia(client(), { externalIds: withMedia, budgetMs: 40_000, token: process.env.META_SYSTEM_USER_TOKEN?.trim() }).then(() => undefined))
  return NextResponse.json({ ok: true, result: data })
}
