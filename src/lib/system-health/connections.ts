import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PAGE_FIELDS } from '@/lib/leads/pages-server'
import { accountsOf, BRAND_LABEL, BRAND_WHATSAPP, type SourceBrand } from '@/lib/member/crm-source'
import { graph } from '@/lib/meta/channels'
import { hand } from './check-in'
import { CONNECTIONS, isWrong, keyOf, KINDS, kindIs, MEANS, type KindKey, type Wrong } from './connection-list'

/**
 * Once an hour, beside the hourly job (`/api/member-queue`): is what Venture is connected to still there, and does it still send
 * (`.claude/rules/portal-wide/system-health.md` › THE CONNECTIONS). The watch is told, and keeps it.
 *
 * Only what the other side says outright is wrong. No answer, a busy one, or one nobody here knows is `skipped`: nothing is known of it
 * this hour. Of the database it asks a handful of rows by their index, and what it logs is a code, never a word of Meta's.
 */
type How = 'ok' | 'skipped' | 'mended' | Wrong
interface Link {
  key: string
  name: string
  how: How
}

const HOUR = 3_600_000
/** Of all that was asked of one: what is wrong, then what was put right, then that something is not known. Well is what has none of them. */
const sum = (...hows: How[]): How => hows.find(isWrong) ?? (['mended', 'skipped'] as const).find(h => hows.includes(h)) ?? 'ok'

// ── Meta ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ASK_MS = 8_000
/** What the CRM's webhook reads of a Page (lib/messenger/webhook.ts). Lead View's: PAGE_FIELDS. */
const CRM_FIELDS = ['messages', 'messaging_postbacks', 'messaging_referrals', 'message_deliveries', 'message_reads', 'messaging_handovers']

type Json = Record<string, unknown>
type Answer = { said: Json } | { no: 'skipped' | Wrong }
const its = (v: unknown): Json => (v !== null && typeof v === 'object' ? (v as Json) : {})
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(its) : [])

/**
 * What Meta's error says for sure (developers.facebook.com/docs/graph-api/guides/error-handling): 190, the key is no good; 3, 10 and
 * 200–299, no permission, or not any more; 100 with 33, it is gone or not ours to see; 368 and 131031, held for breaking its rules. The rest
 * are its own bad hours, too many questions, or a question of ours it does not know.
 */
function refusal({ code, error_subcode: sub }: Json): 'skipped' | Wrong {
  const n = Number(code)
  if (n === 190) return 'key-refused'
  if (n === 3 || n === 10 || (n >= 200 && n <= 299) || (n === 100 && Number(sub) === 33)) return 'no-access'
  return n === 368 || n === 131031 ? 'blocked' : 'skipped'
}

async function ask(path: string, token: string, fetchImpl: typeof fetch, body?: Json): Promise<Answer> {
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
 * Does Meta hand its messages to our app? Where Venture does not answer for an hour it stops ("your app will be unsubscribed from the
 * webhooks for the Page": developers.facebook.com/docs/messenger-platform/webhooks), and does not begin again by itself. So it is asked to
 * (the owner, 2 January 2027: "可以"): only for what is connected here, and only where its list has not got us. `mended` once it has: that
 * Meta said yes is not enough. A list it does not show us says nothing of the messages.
 */
async function handedOver(listed: () => Promise<boolean | null>, ask: () => Promise<Answer>): Promise<How> {
  const had = await listed()
  if (had !== false) return had ? 'ok' : 'skipped'
  if ('no' in (await ask())) return 'switched-off'
  for (const wait of [0, 2_000]) {
    await new Promise(go => setTimeout(go, wait))
    if (await listed()) return 'mended'
  }
  // It took an app on, and its list does not have ours: META_APP_ID is another one's.
  console.error('[connections] Meta took an app on that is not META_APP_ID')
  return 'skipped'
}

interface One {
  id: string
  key: string
  name: string
}
interface Page {
  id: string
  /** Connected here itself; and the Instagram accounts of its that are. */
  page?: One
  instagram: One[]
  fields: readonly string[]
}

async function askPage({ id, page, instagram, ...of }: Page, system: string, app: string, fetchImpl: typeof fetch): Promise<Link[]> {
  const at = encodeURIComponent(id)
  const link = ({ key, name }: One, how: How): Link => ({ key, name, how })
  // Its trouble is its Instagram's too, and is told once.
  const all = (how: How) => [...(page ? [link(page, how)] : []), ...instagram.map(one => link(one, page && isWrong(how) ? 'skipped' : how))]
  const own = await ask(`${at}?fields=access_token${instagram.length ? ',instagram_business_account{id}' : ''}`, system, fetchImpl)
  if ('no' in own) return all(own.no)
  const token = own.said.access_token
  if (typeof token !== 'string' || !token) return all('no-access')

  const reads = (platform: string) => ask(`${at}/conversations?platform=${platform}&fields=id&limit=1`, token, fetchImpl)
  let fields = of.fields
  const listed = async () => {
    const r = await ask(`${at}/subscribed_apps`, token, fetchImpl)
    if ('no' in r) return null
    const ours = list(r.said.data).find(a => a.id === app)
    if (!ours) return false
    if (!Array.isArray(ours.subscribed_fields)) return null
    // Whatever else it was given stays.
    fields = [...new Set([...of.fields, ...ours.subscribed_fields.map(String)])]
    return ours.subscribed_fields.includes('messages')
  }
  const [read, over] = await Promise.all([
    reads('messenger'),
    app ? handedOver(listed, () => ask(`${at}/subscribed_apps`, token, fetchImpl, { subscribed_fields: fields.join(',') })) : ('skipped' as const),
  ])
  const how = sum('no' in read ? read.no : 'ok', over)
  if (isWrong(how)) return all(how)
  const linked = its(own.said.instagram_business_account).id
  return [
    ...(page ? [link(page, how)] : []),
    ...(await Promise.all(instagram.map(async one => {
      const got = await reads('instagram')
      return link(one, 'said' in got ? (how === 'mended' ? 'ok' : how) : sum(got.no, linked === one.id ? 'ok' : 'no-access'))
    }))),
  ]
}

/** WhatsApp's words for a number that is off. FLAGGED, RATE_LIMITED and the like still send and receive. */
const OFF = ['BANNED', 'DISCONNECTED', 'DELETED', 'MIGRATED']

async function askNumbers(account: string, numbers: One[], system: string, app: string, fetchImpl: typeof fetch): Promise<Link[]> {
  const at = encodeURIComponent(account)
  const listed = async () => {
    const r = await ask(`${at}/subscribed_apps`, system, fetchImpl)
    return 'no' in r ? null : list(r.said.data).some(a => its(a.whatsapp_business_api_data).id === app)
  }
  const [there, over] = await Promise.all([
    ask(`${at}/phone_numbers?fields=id,status&limit=100`, system, fetchImpl),
    app ? handedOver(listed, () => ask(`${at}/subscribed_apps`, system, fetchImpl, {})) : ('skipped' as const),
  ])
  return Promise.all(numbers.map(async ({ id, key, name }): Promise<Link> => {
    if ('no' in there) return { key, name, how: there.no }
    const number = list(there.said.data).find(n => n.id === id)
    if (!number || OFF.includes(String(number.status))) return { key, name, how: 'number-off' }
    // A part of the way out that is shut: the number, the account, the business or the app. Not told, it is not held against it.
    const health = await ask(`${encodeURIComponent(id)}?fields=health_status`, system, fetchImpl)
    const shut = 'said' in health && list(its(health.said.health_status).entities).some(e => e.can_send_message === 'BLOCKED')
    return { key, name, how: sum(over, shut ? 'blocked' : 'ok') }
  }))
}

/** As the watch takes a name, and no longer than a line. */
const plain = (name: string) => name.replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim().slice(0, 50)

/** What is connected in Lead View's Settings, and the CRM's own. Throws where it cannot be read: a list with a Page missing would say that it was taken off. */
async function ofMeta(db: SupabaseClient, fetchImpl: typeof fetch): Promise<Link[]> {
  const [rows, brands, forms] = await Promise.all([
    db.from('lead_pages').select('brand_id, channel, external_id, page_id, name').eq('paused', false),
    db.from('lead_brands').select('id, name'),
    db.from('crm_channels').select('external_id').eq('kind', 'form').eq('linked', true),
  ])
  const failed = rows.error ?? brands.error ?? forms.error
  if (failed) throw new Error(failed.code ?? 'unknown')
  const brand = new Map((brands.data as { id: string; name: string }[]).map(b => [b.id, b.name]))
  const takesForms = new Set((forms.data as { external_id: string }[]).map(f => f.external_id))

  const pages = new Map<string, Page>()
  const accounts = new Map<string, One[]>()
  const pageOf = (id: string) => pages.get(id) ?? pages.set(id, { id, instagram: [], fields: PAGE_FIELDS }).get(id)!
  const numbersOf = (id: string) => accounts.get(id) ?? accounts.set(id, []).get(id)!

  for (const { channel, external_id: id, page_id, ...r } of rows.data as { brand_id: string; channel: string; external_id: string; page_id: string | null; name: string }[]) {
    const one = (kind: KindKey, what: string): One => ({ id, key: keyOf(kind, id), name: `${plain(r.name || brand.get(r.brand_id) || '') || 'Lead View'} · ${what}` })
    if (channel === 'messenger') pageOf(id).page = one('lead-page', 'Messenger')
    else if (channel === 'instagram' && page_id) pageOf(page_id).instagram.push(one('lead-ig', 'Instagram'))
    else if (channel === 'whatsapp' && page_id) numbersOf(page_id).push(one('lead-wa', 'WhatsApp'))
  }
  const waba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() ?? ''
  for (const b of Object.keys(BRAND_WHATSAPP) as SourceBrand[]) {
    const one = (kind: KindKey, id: string, what: string): One => ({ id, key: keyOf(kind, id), name: `${BRAND_LABEL[b]} · ${what}` })
    for (const id of accountsOf(b)) {
      if (id === BRAND_WHATSAPP[b]) numbersOf(waba).push(one('crm-wa', id, 'WhatsApp'))
      else pages.set(id, { id, instagram: [], page: one('crm-page', id, 'Messenger'), fields: [...CRM_FIELDS, ...(takesForms.has(id) ? ['leadgen'] : [])] })
    }
  }

  const system = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const app = process.env.META_APP_ID?.trim() ?? ''
  const none = (how: How, of: (One | undefined)[]): Link[] => of.flatMap(one => (one ? [{ key: one.key, name: one.name, how }] : []))
  return (await Promise.all([
    ...[...pages.values()].map(p => (system ? askPage(p, system, app, fetchImpl) : none('not-set', [p.page, ...p.instagram]))),
    ...[...accounts].map(([id, numbers]) => (!system ? none('not-set', numbers) : id ? askNumbers(id, numbers, system, app, fetchImpl) : none('skipped', numbers))),
  ])).flat()
}

// ── What sends to Venture by itself ──────────────────────────────────────────────────────────────────────────────────

/** What a delivery that was not taken is written down as; whatever else it says, it was. */
const NOT_TAKEN = ['rejected', 'error']
const LISTS = ['catalogue', 'retail-prices', 'sales-attending', 'commission', 'staff', 'delivery-photos']
const kindOfDoc = (doc: string | null): KindKey =>
  doc === 'product-stories' || doc === 'products-to-pos' ? 'pos' : doc !== null && LISTS.includes(doc) ? 'erp-lists' : doc?.startsWith('2990-') ? 'orders-2990' : 'orders-houzs'

async function whoSends(db: SupabaseClient, now: number): Promise<Link[]> {
  const week = new Date(now - 7 * 24 * HOUR).toISOString()
  const events = () => db.from('erp_sync_events')
  const last = (docs: string) => events().select('received_at').like('doc_no', docs).order('received_at', { ascending: false }).limit(1)
  const [houzs, two, pos, refused] = await Promise.all([
    last('HC-SO-%'), last('2990-SO-%'),
    db.from('pos_feed_state').select('received_at:read_at').eq('feed', 'product-stories').limit(1),
    events().select('doc_no, received_at').in('status', NOT_TAKEN).gt('received_at', week).order('received_at', { ascending: false }).limit(100),
  ])
  interface Event { doc_no: string | null; received_at: string }
  const bad = (refused.data ?? []) as Event[]
  const docs = [...new Set(bad.flatMap(e => e.doc_no ?? []))]
  const since = docs.length
    ? await events().select('doc_no, received_at').in('doc_no', docs).not('status', 'in', `(${NOT_TAKEN.join()})`).gt('received_at', week).order('received_at', { ascending: false }).limit(1000)
    : { data: [], error: null }
  const taken = (since.data ?? []) as Event[]
  // Refused, and not taken since. One that gave no number cannot be looked for: it is told for a day.
  const open = bad.filter(e => (e.doc_no === null ? now - Date.parse(e.received_at) < 24 * HOUR : !taken.some(t => t.doc_no === e.doc_no && t.received_at > e.received_at)))
  const unread = refused.error ?? since.error

  const at = { 'orders-houzs': houzs, 'orders-2990': two, pos, 'erp-lists': null }
  return (Object.keys(at) as (keyof typeof at)[]).map((kind): Link => {
    const link = (how: How) => ({ key: keyOf(kind), name: KINDS[kind].name, how })
    if (unread || at[kind]?.error) return link('skipped')
    if (open.some(e => kindOfDoc(e.doc_no) === kind)) return link('refused')
    const { quiet } = kindIs(kind)
    if (!quiet) return link('ok')
    const came = (at[kind]?.data as { received_at: string | null }[] | undefined)?.[0]?.received_at
    return link(!came ? 'skipped' : now - Date.parse(came) > quiet.hours * HOUR ? 'quiet' : 'ok')
  })
}

// ── The whole ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Asks, and says it to the watch. Never throws; with the list unread it says nothing, and the watch sees that nothing came. */
export async function lookAtConnections(db: SupabaseClient, fetchImpl: typeof fetch = fetch): Promise<void> {
  const began = Date.now()
  try {
    const links = (await Promise.all([ofMeta(db, fetchImpl), whoSends(db, began)])).flat()
    const of = (value: (l: Link) => string | undefined) => Object.fromEntries(links.flatMap(l => { const v = value(l); return v === undefined ? [] : [[l.key, v]] }))
    await hand({
      job: CONNECTIONS, began, ms: Date.now() - began,
      steps: of(l => l.how), once: links.map(l => l.key), names: of(l => l.name), ring: of(l => (isWrong(l.how) ? MEANS[l.how].ring : undefined)),
    })
  } catch (e) {
    console.error('[connections] not looked at', e instanceof Error ? e.message : 'unknown')
  }
}
