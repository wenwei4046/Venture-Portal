import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PAGE_FIELDS } from '@/lib/leads/pages-server'
import { accountsOf, BRAND_LABEL, BRAND_WHATSAPP, type SourceBrand } from '@/lib/member/crm-source'
import { graph } from '@/lib/meta/channels'
import { hand } from './check-in'
import { CONNECTIONS, isWrong, keyOf, KINDS, kindIs, ringOf, type KindKey, type Wrong } from './connection-list'

/**
 * Once an hour, beside the hourly job (`/api/member-queue`): is what Venture is connected to still there, and does it still send
 * (`.claude/rules/portal-wide/system-health.md` › THE CONNECTIONS). The watch is told, and keeps it.
 *
 * Only what the other side says outright is wrong, and only when it says so twice. No answer, a busy one, or one nobody here knows is
 * `skipped`: nothing is known of it this hour. Of the database it asks a handful of rows by their index, and what it logs is a code, never a
 * word of Meta's.
 */
type How = 'ok' | 'skipped' | 'mended' | Wrong
interface One {
  id: string
  kind: KindKey
  name: string
}
interface Link extends Omit<One, 'id'> {
  key: string
  how: How
  /** Of one that is wrong by its silence: for how many hours. */
  silent?: number
}
/** The ways out, for a test to stand in for. */
export interface Ways {
  fetchImpl: typeof fetch
  pause: (ms: number) => Promise<void>
}
const REAL: Ways = { fetchImpl: (...args) => fetch(...args), pause: ms => new Promise(go => setTimeout(go, ms)) }

const HOUR = 3_600_000
/** Of all that was asked of one: what is wrong, then what was put right, then that something is not known. Well is what has none of them. */
const sum = (...hows: How[]): How => hows.find(isWrong) ?? (['mended', 'skipped'] as const).find(h => hows.includes(h)) ?? 'ok'

// ── Meta ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ASK_MS = 8_000
/** What is wrong is asked again after this: one slip of Meta's is no reason to ring a phone at night. */
const AGAIN_MS = 15_000

type Json = Record<string, unknown>
type Answer = { said: Json } | { no: 'skipped' | Wrong }
const its = (v: unknown): Json => (v !== null && typeof v === 'object' ? (v as Json) : {})
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(its) : [])
const hownot = (a: Answer): How => ('no' in a ? a.no : 'ok')

/**
 * What Meta's error says for sure (developers.facebook.com/docs/graph-api/guides/error-handling): 190, the key is no good; 3, 10 and
 * 200–299, no permission, or not any more; 100 with 33, it is gone or not ours to see; 368 and 131031, held for breaking its rules. The rest
 * are its own bad hours, too many questions, or a question of ours it does not know.
 */
function refusal({ code, error_subcode: sub }: Json): 'skipped' | Wrong {
  const n = Number(code)
  if (n === 190) return 'key-refused'
  if (n === 3 || n === 10 || (n >= 200 && n <= 299) || (n === 100 && Number(sub) === 33)) return 'no-access'
  return n === 368 || n === 131031 ? 'held' : 'skipped'
}

async function ask(path: string, token: string, { fetchImpl }: Ways, body?: Json): Promise<Answer> {
  try {
    const res = await fetchImpl(graph(path), {
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, cache: 'no-store', signal: AbortSignal.timeout(ASK_MS),
    })
    const said = its(await res.json())
    if (res.ok && !said.error) return { said }
    const error = its(said.error)
    console.warn('[connections] Meta said no', path.split('?')[0], res.status, Number(error.code), Number(error.error_subcode))
    return { no: refusal(error) }
  } catch (e) {
    console.warn('[connections] no answer from Meta', path.split('?')[0], e instanceof Error ? e.name : 'unknown')
    return { no: 'skipped' }
  }
}

/**
 * Does Meta hand over what comes in? Where Venture does not answer for an hour it stops ("your app will be unsubscribed from the webhooks
 * for the Page": developers.facebook.com/docs/messenger-platform/webhooks), and does not begin again by itself. So it is asked to (the
 * owner, 2 January 2027: "can"): for what is connected here alone, and only for what its list lacks (`needs`). Put right is what the list
 * then has: that Meta said yes is not enough. Answers how each field is.
 */
async function handedOver(what: string, needs: readonly string[], listed: () => Promise<string[] | 'skipped' | Wrong>, ask: (had: readonly string[]) => Promise<Answer>, { pause }: Ways): Promise<(field: string) => How> {
  const had = await listed()
  if (!Array.isArray(had)) return () => had
  const lacks = needs.filter(field => !had.includes(field))
  const so = (how: How) => (field: string): How => (lacks.includes(field) ? how : 'ok')
  if (!lacks.length) return so('ok')
  if ('no' in (await ask(had))) return so('switched-off')
  for (const wait of [0, 2_000]) {
    await pause(wait)
    const now = await listed()
    if (Array.isArray(now) && lacks.every(field => now.includes(field))) {
      console.info('[connections] switched on again', what, lacks.join())
      return so('mended')
    }
  }
  // It took an app on, and its list does not show ours: META_APP_ID is another one's.
  console.error('[connections] Meta took on what its list does not show: is META_APP_ID ours?', what)
  return so('skipped')
}

/** What a Page is used for here: the field of its that brings it, and the chats to read, to see that we may. */
interface Use extends One {
  field: 'messages' | 'leadgen'
  platform?: 'messenger' | 'instagram'
}
/** Refused the list, though all else of it is open to us: the key may not see it. */
const unseen = (no: 'skipped' | Wrong) => (no === 'no-access' ? 'unseen' : no)

interface Page {
  id: string
  uses: Use[]
  /** All that whoever uses it reads of it. */
  fields: Set<string>
}

async function askPage({ id, uses, fields }: Page, system: string, app: string, ways: Ways): Promise<Link[]> {
  const at = encodeURIComponent(id)
  const link = ({ id: own, kind, name }: Use, how: How): Link => ({ key: keyOf(kind, own), kind, name, how })
  const instagram = uses.some(use => use.platform === 'instagram')
  const own = await ask(`${at}?fields=access_token${instagram ? ',instagram_business_account{id}' : ''}`, system, ways)
  if ('no' in own) return uses.map(use => link(use, own.no))
  const token = own.said.access_token
  if (typeof token !== 'string' || !token) return uses.map(use => link(use, 'no-access'))

  const listed = async () => {
    const r = await ask(`${at}/subscribed_apps`, token, ways)
    if ('no' in r) return unseen(r.no)
    const ours = list(r.said.data).find(a => a.id === app)
    return !ours ? [] : Array.isArray(ours.subscribed_fields) ? ours.subscribed_fields.map(String) : 'skipped'
  }
  // Whatever else it was given stays.
  const begin = (had: readonly string[]) => ask(`${at}/subscribed_apps`, token, ways, { subscribed_fields: [...new Set([...fields, ...had])].join() })
  const linked = its(own.said.instagram_business_account).id
  const may = async ({ id: account, platform }: Use): Promise<How> => {
    // A form comes as its number alone: whether it can be opened is the key's to say.
    if (!platform) {
      const r = await ask('me/permissions', system, ways)
      const may = 'said' in r ? list(r.said.data).filter(p => p.status === 'granted').map(p => p.permission) : []
      return 'no' in r ? r.no : !may.length ? 'skipped' : may.includes('leads_retrieval') ? 'ok' : 'no-permission'
    }
    const how = hownot(await ask(`${at}/conversations?platform=${platform}&fields=id&limit=1`, token, ways))
    return platform === 'instagram' && how !== 'ok' && linked !== account ? sum(how, 'no-access') : how
  }
  const [over, ...reads] = await Promise.all([
    app ? handedOver(id, [...new Set(uses.map(use => use.field))], listed, begin, ways) : () => 'skipped' as const,
    ...uses.map(may),
  ])
  return uses.map((use, i) => link(use, sum(reads[i]!, over(use.field))))
}

/** WhatsApp's words for a number that is off. FLAGGED, RATE_LIMITED and the like still send and receive. */
const OFF = ['BANNED', 'DISCONNECTED', 'DELETED', 'MIGRATED']

async function askNumbers(account: string, numbers: One[], system: string, app: string, ways: Ways): Promise<Link[]> {
  const at = encodeURIComponent(account)
  const listed = async () => {
    const r = await ask(`${at}/subscribed_apps`, system, ways)
    return 'no' in r ? unseen(r.no) : list(r.said.data).some(a => its(a.whatsapp_business_api_data).id === app) ? ['messages'] : []
  }
  const [there, over] = await Promise.all([
    ask(`${at}/phone_numbers?fields=id,status&limit=100`, system, ways),
    app ? handedOver(account, ['messages'], listed, () => ask(`${at}/subscribed_apps`, system, ways, {}), ways) : () => 'skipped' as const,
  ])
  return Promise.all(numbers.map(async ({ id, kind, name }): Promise<Link> => {
    const number = 'said' in there ? list(there.said.data).find(n => n.id === id) : undefined
    const state: How = 'no' in there ? there.no : !number || OFF.includes(String(number.status)) ? 'number-off' : 'ok'
    // A part of the way out that is shut: the number, the account, the business or the app. Not told, it is not held against it.
    const health = isWrong(state) ? null : await ask(`${encodeURIComponent(id)}?fields=health_status`, system, ways)
    const mute = health !== null && 'said' in health && list(its(health.said.health_status).entities).some(e => e.can_send_message === 'BLOCKED')
    return { key: keyOf(kind, id), kind, name, how: sum(state, over('messages'), mute ? 'blocked' : 'ok') }
  }))
}

/** What the CRM's webhook reads of a Page's chats (lib/messenger/webhook.ts). Lead View's: PAGE_FIELDS. */
const CRM_FIELDS = ['messages', 'messaging_postbacks', 'messaging_referrals', 'message_deliveries', 'message_reads', 'messaging_handovers']
/** As the watch takes a name, and no longer than a line. */
const plain = (name: string) => name.replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim().slice(0, 50)

/**
 * What is connected in Lead View's Settings and not paused, and the CRM's own, but for what is switched off on its Connections page: there a
 * row says so, and no row is on. Throws where that cannot be read: a list with one missing would say that it was taken off.
 */
async function ofMeta(db: SupabaseClient, ways: Ways): Promise<Link[]> {
  const [rows, brands, switched] = await Promise.all([
    db.from('lead_pages').select('brand_id, channel, external_id, page_id, name').eq('paused', false),
    db.from('lead_brands').select('id, name'),
    db.from('crm_channels').select('kind, external_id').eq('linked', false),
  ])
  const failed = rows.error ?? brands.error ?? switched.error
  if (failed) throw new Error(failed.code ?? 'unknown')
  const brand = new Map((brands.data as { id: string; name: string }[]).map(b => [b.id, b.name]))
  const off = new Set((switched.data as { kind: string; external_id: string }[]).map(s => `${s.kind} ${s.external_id}`))

  const pages = new Map<string, Page>()
  const accounts = new Map<string, One[]>()
  const usedFor = (page: string, it: Use, fields: readonly string[]) => {
    const p = pages.get(page) ?? pages.set(page, { id: page, uses: [], fields: new Set() }).get(page)!
    p.uses.push(it)
    for (const field of fields) p.fields.add(field)
  }
  const number = (account: string, it: One) => accounts.set(account, [...(accounts.get(account) ?? []), it])

  for (const { channel, external_id: id, page_id, ...r } of rows.data as { brand_id: string; channel: string; external_id: string; page_id: string | null; name: string }[]) {
    const called = plain(r.name || brand.get(r.brand_id) || '') || 'Lead View'
    if (channel === 'messenger') usedFor(id, { id, kind: 'lead-page', name: `${called} · Messenger`, field: 'messages', platform: 'messenger' }, PAGE_FIELDS)
    else if (channel === 'instagram' && page_id) usedFor(page_id, { id, kind: 'lead-ig', name: `${called} · Instagram`, field: 'messages', platform: 'instagram' }, PAGE_FIELDS)
    else if (channel === 'whatsapp' && page_id) number(page_id, { id, kind: 'lead-wa', name: `${called} · WhatsApp` })
  }
  const waba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() ?? ''
  for (const b of Object.keys(BRAND_WHATSAPP) as SourceBrand[]) {
    for (const id of accountsOf(b)) {
      const on = (kind: string) => !off.has(`${kind} ${id}`)
      if (id === BRAND_WHATSAPP[b]) {
        if (on('wa')) number(waba, { id, kind: 'crm-wa', name: `${BRAND_LABEL[b]} · WhatsApp` })
        continue
      }
      if (on('page')) usedFor(id, { id, kind: 'crm-page', name: `${BRAND_LABEL[b]} · Messenger`, field: 'messages', platform: 'messenger' }, CRM_FIELDS)
      if (on('form')) usedFor(id, { id, kind: 'crm-form', name: `${BRAND_LABEL[b]} · Facebook forms`, field: 'leadgen' }, ['leadgen'])
    }
  }

  const system = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const app = process.env.META_APP_ID?.trim() ?? ''
  const all = (of: readonly One[], how: How): Link[] => of.map(({ id, kind, name }) => ({ key: keyOf(kind, id), kind, name, how }))
  const twice = async (look: () => Promise<Link[]>): Promise<Link[]> => {
    const first = await look()
    if (!first.some(l => isWrong(l.how))) return first
    await ways.pause(AGAIN_MS)
    return (await look()).map((l, i) => {
      const was = first[i]!.how
      // Said once, and only now, it is not sure; and what was put right the first time was.
      return { ...l, how: isWrong(l.how) && !isWrong(was) ? 'skipped' : l.how === 'ok' && was === 'mended' ? was : l.how }
    })
  }
  return (await Promise.all([
    ...[...pages.values()].map(p => (system ? twice(() => askPage(p, system, app, ways)) : all(p.uses, 'not-set'))),
    ...[...accounts].map(([id, numbers]) => (!system ? all(numbers, 'not-set') : id ? twice(() => askNumbers(id, numbers, system, app, ways)) : all(numbers, 'skipped'))),
  ])).flat()
}

// ── What sends to Venture by itself ──────────────────────────────────────────────────────────────────────────────────

/** What a delivery that was not taken is written down as; whatever else it says, it was. */
const NOT_TAKEN = ['rejected', 'error']
/** Each a whole list, so the next one makes good for the last. Not the drivers' photos: one that is no picture is refused for good. */
const LISTS = ['catalogue', 'retail-prices', 'sales-attending', 'commission', 'staff']
/** An order without a number is somebody's order all the same. */
const kindOfDoc = (doc: string | null): KindKey | null =>
  doc === null || doc.startsWith('HC-') ? 'orders-houzs' : doc.startsWith('2990-') ? 'orders-2990' : LISTS.includes(doc) ? 'erp-lists' : doc === 'product-stories' ? 'pos' : null

/** No answer of the database's is longer (PostgREST's own limit). */
const MOST = 1000

async function whoSends(db: SupabaseClient, now: number): Promise<Link[]> {
  const week = new Date(now - 7 * 24 * HOUR).toISOString()
  const events = () => db.from('erp_sync_events')
  const from = (channel: string) => db.from('crm_channel_events').select('received_at').eq('channel', channel).neq('status', 'rejected').order('received_at', { ascending: false }).limit(1)
  const last = (docs: string) => events().select('received_at').like('doc_no', docs).order('received_at', { ascending: false }).limit(1)
  const [messenger, whatsapp, houzs, two, lists, pos, refused] = await Promise.all([
    from('messenger'), from('whatsapp'), last('HC-SO-%'), last('2990-SO-%'),
    events().select('received_at').in('doc_no', LISTS).order('received_at', { ascending: false }).limit(1),
    db.from('pos_feed_state').select('received_at:read_at').eq('feed', 'product-stories').limit(1),
    events().select('doc_no, received_at').in('status', NOT_TAKEN).gt('received_at', week).order('received_at', { ascending: false }).limit(MOST),
  ])
  interface Event { doc_no: string | null; received_at: string }
  // Those that count, the latest first: a thousand photos taken since stood before the one order that was.
  const bad = ((refused.data ?? []) as Event[]).filter(e => kindOfDoc(e.doc_no) !== null)
  const docs = [...new Set(bad.flatMap(e => e.doc_no ?? []))].slice(0, 200)
  const since = docs.length
    ? await events().select('doc_no, received_at').in('doc_no', docs).not('status', 'in', `(${NOT_TAKEN.join()})`).gt('received_at', week).order('received_at', { ascending: false }).limit(MOST)
    : { data: [], error: null }
  const taken = (since.data ?? []) as Event[]
  // As far back as the answer goes, where there was more than it can hold.
  const back = taken.length === MOST ? taken.at(-1)!.received_at : week
  // Refused, and not taken since. One that gave no number cannot be looked for: it is told for a day.
  const open = bad.filter(e => (e.doc_no === null
    ? now - Date.parse(e.received_at) < 24 * HOUR
    : docs.includes(e.doc_no) && e.received_at >= back && !taken.some(t => t.doc_no === e.doc_no && t.received_at > e.received_at)))
  const unread = refused.error ?? since.error

  const came = { 'from-messenger': messenger, 'from-whatsapp': whatsapp, 'orders-houzs': houzs, 'orders-2990': two, 'erp-lists': lists, pos }
  return (Object.keys(came) as (keyof typeof came)[]).map((kind): Link => {
    const link = (how: How): Link => ({ key: keyOf(kind), kind, name: KINDS[kind].name, how })
    if ((unread && kindIs(kind).whose !== 'Meta') || came[kind].error) return link('skipped')
    if (open.some(e => kindOfDoc(e.doc_no) === kind)) return link('refused')
    const at = (came[kind].data as { received_at: string | null }[] | null)?.[0]?.received_at
    const { quiet } = kindIs(kind)
    const hours = at ? (now - Date.parse(at)) / HOUR : Infinity
    // Nothing at all is none of its silences; and of a list that did not come this week nothing is known.
    return { ...link(!at ? 'skipped' : quiet ? (hours > quiet.hours ? 'quiet' : 'ok') : hours > 7 * 24 ? 'skipped' : 'ok'), silent: hours }
  })
}

// ── The whole ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Asks, and says it to the watch. Never throws; with the list unread it says nothing, and the watch sees that nothing came. */
export async function lookAtConnections(db: SupabaseClient, ways: Ways = REAL): Promise<void> {
  const began = Date.now()
  try {
    const links = (await Promise.all([ofMeta(db, ways), whoSends(db, began)])).flat()
    const of = <T>(value: (l: Link) => T | undefined): Record<string, T> => Object.fromEntries(links.flatMap(l => { const v = value(l); return v === undefined ? [] : [[l.key, v]] }))
    await hand({
      job: CONNECTIONS, began, ms: Date.now() - began,
      steps: of(l => l.how), once: links.map(l => l.key), names: of(l => l.name),
      ring: of(l => (isWrong(l.how) ? ringOf(l.kind, l.how, l.silent) : undefined)), quiet: of(l => (l.how === 'quiet' ? kindIs(l.kind).quiet?.hours : undefined)),
    })
  } catch (e) {
    console.error('[connections] not looked at', e instanceof Error ? e.message : 'unknown')
  }
}
