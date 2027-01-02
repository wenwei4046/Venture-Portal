import { NextResponse, after } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { pushSoon } from '@/lib/push/outbox'
import { adIdsOf, nameAdsFromMeta } from '@/lib/member/crm-ad-names-meta'
import { sendAutoReplies } from '@/lib/member/crm-auto-reply'
import { sendFormTemplates } from '@/lib/member/crm-form-template'
import { keepCustomerMedia } from '@/lib/member/crm-media-keep'
import { signatureValid, verifyHandshake } from '@/lib/whatsapp/webhook'
import { parseMessengerDelivery } from '@/lib/messenger/webhook'
import { pageToken, postPermalink, profileName, reelOf } from '@/lib/messenger/send'
import { messengerLeadRow, readInstantLead, withInstantAdLink } from '@/lib/messenger/lead-forms'
import { sendLeadOutbox } from '@/lib/leads/messenger-outbox'
import { answerLeads } from '@/lib/leads/ai-answer'
import { adAccountName } from '@/lib/leads/ad-account'
import { parseInstagramDelivery, takeInstagram } from '@/lib/leads/instagram'
import { leadPageEvents } from '@/lib/leads/page-events'
import { fillHistory, keepMore } from '@/lib/leads/meta-sync'
import { eachAlone, metaMid } from '@/lib/leads/more-files'
import { keepAndHear } from '@/lib/leads/voice/hear'
import { heard } from '@/lib/system-health/faults'

/**
 * /api/messenger/v1/webhook — the Callback URL for our Facebook Pages'
 * Messenger. A second endpoint of THE SECOND MACHINE-INGEST SYSTEM, Meta
 * (user-approved 2026-10-01 for Messenger), under the same narrow exception as
 * /api/whatsapp/v1/webhook, every part of it required:
 *
 *   - GET is Meta's one-time handshake: answer hub.challenge only when
 *     hub.verify_token equals MESSENGER_VERIFY_TOKEN (or WHATSAPP_VERIFY_TOKEN
 *     — one Meta app), in constant time. Unset → 503.
 *   - POST is authenticated by X-Hub-Signature-256 = HMAC of the RAW body with
 *     META_APP_SECRET, in constant time. Unset secret or wrong signature →
 *     refused and logged.
 *   - the CRM's Pages (META_PAGE_IDS) go to the CRM; any other Page's messages go to Lead View
 *     (`lead_ingest_messenger`, mig 20261026110000), which keeps only a Page a brand names (`lead_brands.fb_page_id`)
 *     and ignores the rest; after the answer, the templates' messages it wrote are sent (`lead_outbox` /
 *     `lead_outbox_done`, service role only — lib/leads/messenger-outbox.ts).
 *   - the service-role client is used for ONE thing: the ingest RPC
 *     `crm_ingest_messenger`, which owns every write and the delivery log; a
 *     refused delivery is logged straight to crm_channel_events; after the answer, an ad with no name yet is named
 *     from Ads Manager through crm_ads_unnamed / crm_meta_name_ad (service role only, mig 20261019100000), and the
 *     chat's person's auto-replies go through crm_auto_reply_due / _claim / _done (mig 20261019120000); an Instant
 *     Form lead taken in is sent its sub-department's WhatsApp template for the language it picked through
 *     crm_form_template_due / _claim and crm_auto_reply_done (service role only, mig 20261130041254).
 *   - after the answer, each customer attachment is copied into the private bucket crm-media and recorded through
 *     crm_media_to_keep / crm_keep_in_media (service role only, mig 20261110140000 — the owner, 2026-11-10: "Yes, copy
 *     on arrival"; Meta's signed address expires). A copy that fails is logged and retried by the hourly sweep.
 *   - before it, the customer's name is asked of Meta with the Page's token
 *     (best effort, 3 s): Messenger, unlike WhatsApp, does not send it.
 *   - excluded from the session middleware.
 *   - a delivery that brought customers' messages is pushed to the phones of whoever has those chats once Meta has
 *     its answer (`pushSoon`, mig 20261014030000) — the outbox's own secret and the publishable key, never the
 *     service role.
 *
 * 200 for every signed delivery it chose not to apply; non-2xx only for what a
 * retry can fix (500) or a human must (401 / 503).
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// The AI Agent answers after the delivery (`after`, lib/leads/ai-answer.ts): the model can take a while.
export const maxDuration = 60

function client(): SupabaseClient {
  return adminClient() as unknown as SupabaseClient
}

const verifyToken = () => process.env.MESSENGER_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN

export async function GET(request: Request) {
  const outcome = verifyHandshake(new URL(request.url).searchParams, verifyToken())
  if (!outcome.ok) return NextResponse.json({ error: outcome.reason }, { status: outcome.status })
  return new Response(outcome.challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

export const POST = heard('/api/messenger/v1/webhook', receive)

async function receive(request: Request): Promise<Response> {
  const appSecret = process.env.META_APP_SECRET
  if (!appSecret) return NextResponse.json({ error: 'messenger webhook not configured' }, { status: 503 })

  const raw = await request.text()
  if (!signatureValid(raw, request.headers.get('x-hub-signature-256'), appSecret)) {
    await client().from('crm_channel_events').insert({ channel: 'messenger', status: 'rejected', message: 'signature did not match', payload: null })
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    await client().from('crm_channel_events').insert({ channel: 'messenger', status: 'rejected', message: 'invalid JSON', payload: null })
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  // Instagram Direct (object "instagram") is Lead View's alone — the CRM takes no Instagram (lib/leads/instagram.ts).
  if ((body as { object?: string } | null)?.object === 'instagram') {
    const { messages: said, replies, more } = parseInstagramDelivery(body, process.env.META_APP_ID?.trim())
    const taken = await takeInstagram(client(), said, process.env.META_SYSTEM_USER_TOKEN?.trim(), job => after(() => job().then(() => undefined)), replies, more)
    if (!taken.ok) {
      console.error('lead_ingest_instagram failed:', taken.error)
      return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, result: taken.data })
  }

  const delivery = parseMessengerDelivery(body)
  // Our Pages only.
  const pages = new Set((process.env.META_PAGE_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean))
  const ours = <T extends { pageId: string }>(rows: T[]) => (pages.size ? rows.filter(r => pages.has(r.pageId)) : rows)
  // A message that came with several files: each after the first is one of its own (lib/leads/more-files.ts).
  const messages = eachAlone(ours(delivery.messages), body)
  const reads = ours(delivery.reads)
  // Every other Page's messages are Lead View's (a brand's Page) — standby ones too, and the Page's own replies sent from
  // Business Suite (lib/leads/page-events.ts); with no CRM Pages set, the CRM takes them all, as before.
  const leadEvents = pages.size ? leadPageEvents(body, pages, process.env.META_APP_ID?.trim()) : { messages: [], replies: [], receipts: { delivered: [], reads: [] }, returns: [], more: [] }
  const leadMessages = leadEvents.messages
  const ignored = delivery.ignored + (delivery.reads.length - reads.length)

  // Names: Messenger does not send them. Asked once per customer per delivery, best effort.
  const systemToken = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (systemToken && (messages.length || leadMessages.length)) {
    const tokens = new Map<string, string | null>()
    const names = new Map<string, string | null>()
    for (const m of [...messages, ...leadMessages]) {
      if (!tokens.has(m.pageId)) tokens.set(m.pageId, await pageToken(m.pageId, systemToken))
      const token = tokens.get(m.pageId)
      if (token && !names.has(m.psid)) names.set(m.psid, await profileName(m.pageId, m.psid, token))
      m.name = names.get(m.psid) ?? null
    }
    // A CRM customer's video ad opens as its reel. adPostUrl's `<page>/posts/<post>` opens an image or carousel ad (the
    // owner's phone, 2026-11-13), but Facebook shows a video ad's post as a reel, which only Meta can name: its
    // `permalink_url` is taken when it is one (`reelOf`) — for a carousel that permalink is an address Facebook will not
    // open, so anything else keeps adPostUrl's. Asked once per post.
    const reels = new Map<string, string | null>()
    for (const m of messages) {
      const at = m.ad?.sourceUrl?.match(/^https:\/\/www\.facebook\.com\/(\d{5,30})\/posts\/(\d{1,30})$/)
      const token = tokens.get(m.pageId)
      if (!at || !token || !m.ad) continue
      const key = `${at[1]}_${at[2]}`
      if (!reels.has(key)) reels.set(key, reelOf(await postPermalink(key, token)))
      m.ad.sourceUrl = reels.get(key) ?? m.ad.sourceUrl
    }
  }

  // Lead View's own function and answer. A failure there answers 500 after the CRM's are kept: Meta retries the whole
  // delivery, and both sides keep a message by Meta's id, so a retry takes nothing twice.
  let leadsFailed = false
  // A customer back from an ad (a referral on its own): the ad kept, the reply rules asked again on their next message
  // (lead_ingest_ad_return, mig 20261029170010) — before the messages, which may come in the same delivery. Only warns.
  if (leadEvents.returns.length) {
    const back = await client().rpc('lead_ingest_ad_return', { p_returns: leadEvents.returns })
    if (back.error) console.warn('lead_ingest_ad_return failed:', back.error.message)
  }
  if (leadMessages.length) {
    // Which brand an ad's customer is: the ad account's name decides 2990s mini (lib/leads/ad-account.ts).
    const forLeads = await Promise.all(leadMessages.map(async m => m.ad?.sourceId
      ? { ...m, ad: { ...m.ad, account: await adAccountName(m.ad.sourceId, systemToken) } }
      : m))
    const lead = await client().rpc('lead_ingest_messenger', { p_messages: forLeads })
    if (lead.error) {
      console.error('lead_ingest_messenger failed:', lead.error.message)
      leadsFailed = true
    } else {
      const contacts = ((lead.data as { contacts?: string[] } | null)?.contacts ?? []).filter(Boolean)
      // …then the AI Agent answers the conversations in its hands (lib/leads/ai-answer.ts, mig 20261102170000).
      if (contacts.length) after(() => sendLeadOutbox(client(), contacts, process.env.META_SYSTEM_USER_TOKEN?.trim())
        .then(() => answerLeads(client(), contacts, process.env.META_SYSTEM_USER_TOKEN?.trim())).then(() => undefined))
      // A conversation Lead View has never filled in gets its earlier messages from Meta (lib/leads/meta-sync.ts).
      // …then the other files of a message that came with several; then every photo, video and file still only at Meta's
      // address is copied into lead-media (lib/leads/media-keep.ts), and a voice note written down (lib/leads/voice/hear.ts).
      if (contacts.length) after(() => fillHistory(client(), contacts, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => keepMore(client(), leadEvents.more)).then(() => keepAndHear(client())).then(() => undefined))
    }
  }
  // The Page's own replies, after its customers' messages (a reply joins a conversation Lead View already has).
  if (!leadsFailed && leadEvents.replies.length) {
    const replies = await client().rpc('lead_ingest_page_replies', { p_messages: leadEvents.replies })
    if (replies.error) {
      console.error('lead_ingest_page_replies failed:', replies.error.message)
      leadsFailed = true
    } else after(() => keepAndHear(client()).then(() => undefined))
  }

  // Delivered / read ticks (mig 20261027190000): worth no retry, so a failure only warns.
  if (leadEvents.receipts.delivered.length || leadEvents.receipts.reads.length) {
    const receipts = await client().rpc('lead_ingest_receipts', { p_receipts: leadEvents.receipts })
    if (receipts.error) console.warn('lead_ingest_receipts failed:', receipts.error.message)
  }

  const { data, error } = await client().rpc('crm_ingest_messenger', {
    p_messages: messages, p_delivered: delivery.delivered, p_reads: reads, p_ignored: ignored, p_payload: body,
  })
  if (error) {
    console.error('crm_ingest_messenger failed:', error.message)
    return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 })
  }
  // Lead form ads (2026-10-30): a Messenger lead ad's answers, and Instant Form leads read from Meta with the Page's
  // token (lib/messenger/lead-forms.ts) — one ingest, crm_ingest_lead (service role only), which logs every delivery.
  // A failure answers 500: Meta retries, and the ingest keeps an Instant Form lead once.
  const formLeads = ours(delivery.leads ?? []), instant = ours(delivery.instant ?? [])
  if (formLeads.length || instant.length) {
    const tokens = new Map<string, string | null>()
    const tokenOf = async (pageId: string) => {
      if (!systemToken) return null
      if (!tokens.has(pageId)) tokens.set(pageId, await pageToken(pageId, systemToken))
      return tokens.get(pageId) ?? null
    }
    for (const l of formLeads) {
      const token = await tokenOf(l.pageId)
      if (token) l.name = await profileName(l.pageId, l.psid, token)
    }
    // An Instant Form lead's ad keeps its link (2026-11-13; lib/messenger/lead-forms.ts instantAdLink).
    const rows = [...formLeads.map(messengerLeadRow), ...(await Promise.all(instant.map(async ref => {
      const token = await tokenOf(ref.pageId)
      return withInstantAdLink(await readInstantLead(ref, token), systemToken, token)
    })))]
    const { error: leadError } = await client().rpc('crm_ingest_lead', { p_leads: rows, p_payload: body })
    if (leadError) {
      console.error('crm_ingest_lead failed:', leadError.message)
      return NextResponse.json({ ok: false, error: 'lead form ingest failed' }, { status: 500 })
    }
    pushSoon()
    // Its WhatsApp template at once, by the form's "Preferred language" (2026-11-30, lib/member/crm-form-template.ts) —
    // the database decides who is due (within the hour, nothing of ours sent yet), so a retried delivery sends nothing.
    const instantIds = rows.flatMap(r => (r.kind === 'instant' && !('error' in r) ? [r.leadId] : []))
    if (instantIds.length) after(() => sendFormTemplates(client(), instantIds, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => undefined))
    // Its ad's name from Ads Manager too, as a chat's ad gets below (crm-ad-names-meta.ts).
    const formAds = adIdsOf(rows.map(r => ('ad' in r ? { ad: r.ad } : {})))
    if (formAds.length) after(() => nameAdsFromMeta(client(), formAds, systemToken).then(() => undefined))
  }
  if (leadsFailed) return NextResponse.json({ ok: false, error: 'lead ingest failed' }, { status: 500 })
  // A file's own name beside the message (service role only, mig 20261027100000); a failure only warns.
  const fileNames = messages.flatMap(m => (m.fileName ? [{ id: m.externalId, name: m.fileName }] : []))
  if (fileNames.length) {
    const { error: nmError } = await client().rpc('crm_document_names', { p_names: fileNames })
    if (nmError) console.error('crm_document_names failed:', nmError.message)
  }
  // Only a delivery with new messages can have told somebody something (a receipt-only one never does).
  if (Number((data as { messages?: unknown } | null)?.messages) > 0) pushSoon()
  // An ad with no name yet: Ads Manager's, asked once Meta has its answer (lib/member/crm-ad-names-meta.ts).
  const ads = adIdsOf(messages)
  if (ads.length) after(() => nameAdsFromMeta(client(), ads, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => undefined))
  // The auto-replies of whoever the chat is given to (lib/member/crm-auto-reply.ts), once Meta has its answer.
  // Of several files sent together, the first alone.
  const said = messages.map(m => m.externalId).filter(id => metaMid(id) === id)
  if (said.length) after(() => sendAutoReplies(client(), 'messenger', said, process.env.META_SYSTEM_USER_TOKEN?.trim()).then(() => undefined))
  // Each customer file copied into crm-media once Meta has its answer (2026-11-10, the owner: "Yes, copy on arrival" —
  // Messenger's signed address dies in ~10–30 days; lib/member/crm-media-keep.ts). Never fails the delivery.
  const withMedia = messages.filter(m => m.mediaUrl).map(m => m.externalId)
  if (withMedia.length) after(() => keepCustomerMedia(client(), { externalIds: withMedia, budgetMs: 40_000 }).then(() => undefined))
  return NextResponse.json({ ok: true, result: data })
}
