import { PACES } from './job-list'

/**
 * What Venture is connected to, and the words for it (`.claude/rules/portal-wide/system-health.md` › THE CONNECTIONS). connections.ts asks
 * each of them once an hour, and the watch keeps the answer as it keeps a job's: one job, `connections`, whose steps are the connections.
 *
 * Which Pages and numbers there are is the database's to say, so a key is a kind and, for those, Meta's id: `lead-page-123`. Their names go
 * with the report. What is connected in Lead View's Settings is here by itself an hour later.
 */
export const CONNECTIONS = 'connections'
/** Every job the watch hears of, and its pace in minutes: those of vercel.json, and this. */
export const EVERY: Readonly<Record<string, number>> = { ...PACES, [CONNECTIONS]: 60 }

/** Whose the connection is. */
type Whose = 'Meta' | 'Houzs ERP' | '2990 POS'
interface Kind {
  whose: Whose
  affects: string
  /** What the terminal is to read first. */
  read: string
  /** Of one there is no second of. The others' names are the database's. */
  name?: string
  /**
   * So many hours with nothing from it are too many: more than the longest of the 30 days before 2 January 2027, outages left out (Houzs
   * 12.6, 2990 20.4; the POS asks every 30 seconds). The lists come when somebody changes one, so a silent week says nothing of them.
   */
  quiet?: { hours: number; why: string; zh: string }
}

const LEAD = '.claude/rules/leads/lead-view.md'
const CRM = '.claude/rules/revenue/crm.md'
const ERP = 'docs/erp-sync/contract.md'
const inbox = (what: string): Kind => ({ whose: 'Meta', affects: `Customer Service. What customers write to this ${what} does not come into Lead View.`, read: LEAD })
const sales = (what: string): Kind => ({ whose: 'Meta', affects: `Salespeople. What customers write to this ${what} does not come into the CRM.`, read: CRM })

export const KINDS = {
  'lead-page': inbox('Page'),
  'lead-ig': inbox('Instagram account'),
  'lead-wa': inbox('number'),
  'crm-page': sales('Page'),
  'crm-wa': sales('number'),
  'orders-houzs': {
    whose: 'Houzs ERP', name: 'Houzs orders', affects: 'The Fair team. Commission Calculation misses orders.', read: ERP,
    quiet: { hours: 24, why: 'No order has come for a day. Possibly nobody was selling: a holiday.', zh: '24 小时没有一张 Houzs 的单进来，也可能只是放假' },
  },
  'orders-2990': {
    whose: 'Houzs ERP', name: '2990 orders', affects: 'The showrooms and Marketing. The Sales & Marketing Report misses orders.', read: ERP,
    quiet: { hours: 36, why: 'No order has come for a day and a half. Possibly nobody was selling: a holiday.', zh: '36 小时没有一张 2990 的单进来，也可能只是放假' },
  },
  'erp-lists': { whose: 'Houzs ERP', name: 'Products, prices, Sales Attending, photos', affects: 'Whoever works with them. They see what the ERP sent before.', read: ERP },
  pos: {
    whose: '2990 POS', name: 'Product stories', affects: 'The showrooms. Their tablets keep the stories they have, and get nothing new.', read: 'docs/pos-sync/contract.md',
    quiet: { hours: 2, why: 'The POS has not asked for two hours. It asks every 30 seconds.', zh: 'POS 两个小时没有来问有没有新的 product story，平时每 30 秒问一次' },
  },
} as const satisfies Record<string, Kind>

export type KindKey = keyof typeof KINDS
/** One of them, whatever it has. */
export const kindIs = (kind: KindKey): Kind => KINDS[kind]
/** The key of one: its kind, and Meta's id where there are many. */
export const keyOf = (kind: KindKey, id?: string): string => (id ? `${kind}-${id}` : kind)
export function kindOf(key: string): KindKey | null {
  const kind = key.replace(/-\d{5,30}$/, '')
  return Object.hasOwn(KINDS, kind) ? (kind as KindKey) : null
}

/** What is wrong with a connection. Each was said outright by the other side, or read off what it sent: a side that gives no answer is none of them. */
export type Wrong = 'not-set' | 'key-refused' | 'no-access' | 'switched-off' | 'number-off' | 'blocked' | 'refused' | 'quiet'
interface Means {
  /** Beside its name: “Carres · Messenger: cut off”. */
  title: string
  /** `quiet`: the kind's own. */
  why: string
  press: { words: string; href: string | null }[]
  /** For the prompt; null where nothing in the code repairs it. */
  zh: string | null
  /** Why, as the phone is told it: customers cannot reach us (the owner, 2 January 2027: "可以" to these alone). */
  ring?: string
}

const TOKEN = { words: 'Meta Business Settings › Users › System users: make a new token for the portal’s system user', href: 'https://business.facebook.com/settings/system-users' }
const VERCEL = { words: 'Vercel › venture-portal › Settings › Environment Variables: put it into META_SYSTEM_USER_TOKEN, then redeploy', href: 'https://vercel.com' }
const PASTE = { words: 'Copy the prompt and paste it into the terminal', href: null }
const FEED_PAGE = { words: 'Houzs ERP › Venture Portal Feed: test the connection, and see what waits in its list', href: null }

export const MEANS: Readonly<Record<Wrong, Means>> = {
  'not-set': { title: 'cut off', why: 'The portal has no key for Meta.', press: [TOKEN, VERCEL], zh: null, ring: 'Venture 里没有 Meta 的 key' },
  'key-refused': { title: 'cut off', why: 'Meta does not take the portal’s key any more.', press: [TOKEN, VERCEL], zh: null, ring: 'Meta 不收我们的 key 了' },
  'no-access': {
    title: 'cut off',
    why: 'Meta does not let the portal at it any more: it was taken from the portal’s system user, its messages were closed to apps, or it is gone.',
    press: [{ words: 'Meta Business Settings › Accounts: is it still there, and given to the portal’s system user', href: 'https://business.facebook.com/settings' }],
    zh: null, ring: 'Meta 不再让我们看',
  },
  'switched-off': { title: 'cut off', why: 'Meta stopped handing its messages over, and did not take that up again when the portal asked.', press: [PASTE], zh: 'Meta 不再把讯息送过来，系统自己开过一次，Meta 没有答应', ring: 'Meta 关掉了讯息通知，系统开不回' },
  'number-off': { title: 'cut off', why: 'WhatsApp says that this number is off: banned, disconnected, or not in the account any more.', press: [{ words: 'WhatsApp Manager › Phone numbers: how it stands, and what WhatsApp asks for', href: 'https://business.facebook.com/wa/manage/phone-numbers/' }], zh: null, ring: 'WhatsApp 号码被停了' },
  blocked: { title: 'cannot send', why: 'WhatsApp does not let this number send.', press: [{ words: 'WhatsApp Manager: what it says of this number and of the account', href: 'https://business.facebook.com/wa/manage/phone-numbers/' }], zh: null },
  refused: { title: 'refused', why: 'Something it sent was refused here, and has not come again.', press: [PASTE, FEED_PAGE], zh: '送来的资料被 Venture 拒绝，之后没有再收到' },
  quiet: { title: 'nothing came', why: 'Nothing has come for a long while.', press: [FEED_PAGE, PASTE], zh: '太久没有资料进来，也可能只是放假' },
}
/** On the account's own phone: nobody else can press it (Meta's words for the way there). */
export const INSTAGRAM_SWITCH = { words: 'In the Instagram app: Settings › Messages and story replies › Message controls › Connected Tools: allow access to messages', href: null }
/** What it is told by once it is over, and the portal had put it right by itself. */
export const MENDED = 'Meta had stopped handing its messages over. The portal switched that on again by itself.'
export const isWrong = (code: string | null): code is Wrong => code !== null && Object.hasOwn(MEANS, code)

/** What the jobs look after already (job-list.ts), by the steps that do: a row of its own beside the others, and its card stays the job's. */
export const BY_JOBS: readonly { key: string; name: string; whose: string; job: string; steps: readonly string[] }[] = [
  { key: 'conts-orders', name: 'The Conts · orders', whose: 'The Conts ERP', job: 'conts-orders', steps: ['read'] },
  { key: 'conts-skus', name: 'The Conts · products and prices', whose: 'The Conts ERP', job: 'hourly', steps: ['conts-skus'] },
  { key: 'sheets', name: 'Showroom sheets', whose: 'Google', job: 'sheets', steps: ['read'] },
  { key: 'ads', name: 'Ads, and which still run', whose: 'Meta', job: 'hourly', steps: ['ad-status'] },
  { key: 'voices', name: 'Voice notes in words', whose: 'ElevenLabs', job: 'chats', steps: ['voices'] },
  { key: 'phones', name: 'Phone notifications', whose: 'Apple and Google', job: 'push', steps: ['outbox', 'send'] },
]
