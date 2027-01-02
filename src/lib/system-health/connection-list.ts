import { PACES } from './job-list'
import { PAGES } from './page-list'

/**
 * What Venture is connected to, and the words for it (`.claude/rules/portal-wide/system-health.md` › THE CONNECTIONS). connections.ts asks
 * each of them once an hour, and the watch keeps the answer as it keeps a job's: one job, `connections`, whose steps are the connections.
 *
 * Which Pages and numbers there are is the database's to say, so a key is a kind and, for those, Meta's id: `lead-page-123`. Their names go
 * with the report. What is connected in Lead View's Settings, or switched on in the CRM's, is here by itself within the hour.
 */
export const CONNECTIONS = 'connections'
/** Every job the watch hears of, and its pace in minutes: those of vercel.json, this, and the look at the pages (page-list.ts). */
export const EVERY: Readonly<Record<string, number>> = { ...PACES, [CONNECTIONS]: 60, [PAGES]: 60 }

interface Press {
  words: string
  href: string | null
}
/** What a wrong connection does: `off`, nothing of it comes in by itself; `shut`, we cannot use it at all; `mute`, nothing goes out; `blind`, nothing today, but the next time nobody sees it. */
type Hurt = 'off' | 'shut' | 'mute' | 'blind'
const BLIND = 'Nobody today. If Meta switches this off, the portal can neither see it nor switch it on again.'
interface Kind {
  whose: 'Meta' | 'Houzs ERP' | '2990 POS'
  /** Of one there is no second of. The others' names are the database's. */
  name?: string
  affects: { off: string } & Partial<Record<Hurt, string>>
  /** What the terminal is to read first. */
  read: string
  /** What it does not hand over is fetched all the same (Lead View's sweep, every five minutes): no phone rings for that. */
  fetched?: true
  /**
   * So many hours with nothing from it are too many: more than the longest before 2 January 2027, outages left out (Houzs 12.6 and 2990 20.4
   * in 30 days, Messenger 4.7 in 60, WhatsApp 12.5 since 14 November; the POS asks every 30 seconds). Without it silence says nothing: a
   * list comes when somebody changes it. `ring`: after so many more it is so sure that the phone is told.
   */
  quiet?: { hours: number; why: string; zh: string; ring?: { hours: number; words: string } }
}

const LEAD = '.claude/rules/leads/lead-view.md'
const CRM = '.claude/rules/revenue/crm.md'
const ERP = 'docs/erp-sync/contract.md'
const shut = (who: string, where: string) => `${who}. Nobody can answer its customers from ${where}, and what they write may not come in.`
const mute = (who: string, where: string) => `${who}. What they answer its customers from ${where} does not go out.`
const inbox = (what: string): Kind => ({
  whose: 'Meta', read: LEAD, fetched: true,
  affects: { off: `Customer Service. What customers write to this ${what} comes into Lead View up to five minutes late.`, shut: shut('Customer Service', 'Lead View'), mute: mute('Customer Service', 'Lead View'), blind: BLIND },
})
const number = (who: string, where: string, read: string): Kind => ({
  whose: 'Meta', read, affects: { off: `${who}. What customers write to this number does not come into ${where}.`, shut: shut(who, where), mute: mute(who, where), blind: BLIND },
})
const FORMS = 'Salespeople. Whoever fills in a form on this Page does not come into the CRM.'

export const KINDS = {
  'lead-page': inbox('Page'),
  'lead-ig': inbox('Instagram account'),
  'lead-wa': number('Customer Service', 'Lead View', LEAD),
  // The CRM takes a Page's chats and its forms by two switches (Channels › Connections): each is one of these, while it is on.
  'crm-page': { whose: 'Meta', read: CRM, affects: { off: 'Salespeople. What customers write to this Page does not come into the CRM.', shut: shut('Salespeople', 'the CRM'), mute: mute('Salespeople', 'the CRM'), blind: BLIND } },
  'crm-form': { whose: 'Meta', read: CRM, affects: { off: FORMS, shut: FORMS, mute: FORMS, blind: BLIND } },
  'crm-wa': number('Salespeople', 'the CRM', CRM),
  // All of them together: a message turned away at our own door, or not sent at all, shows in nothing Meta says of a Page.
  'from-messenger': {
    whose: 'Meta', name: 'Messenger · what comes in', read: CRM,
    affects: { off: 'Customer Service and the salespeople. Chats come into Lead View up to five minutes late, and forms do not come into the CRM.' },
    quiet: {
      hours: 6, why: 'Nothing at all has come from Messenger for six hours or more. In two months it was never five. Possibly nobody wrote: a holiday.',
      zh: '6 小时以上完全没有东西从 Messenger 进来，之前两个月最久 4.7 小时，也可能只是放假', ring: { hours: 12, words: '12 小时没有一个讯息进来，平时最久不到 5 小时' },
    },
  },
  'from-whatsapp': {
    whose: 'Meta', name: 'WhatsApp · what comes in', read: CRM, affects: { off: 'Salespeople. What customers write on WhatsApp does not come into the CRM.' },
    quiet: { hours: 16, why: 'Nothing at all has come from WhatsApp for 16 hours or more. Possibly nobody wrote: a holiday.', zh: '16 小时以上完全没有东西从 WhatsApp 进来，平时最久 12.5 小时，也可能只是放假' },
  },
  'orders-houzs': {
    whose: 'Houzs ERP', name: 'Houzs orders', read: ERP, affects: { off: 'The Fair team. Commission Calculation misses orders.' },
    quiet: { hours: 24, why: 'No order has come for a day or more. Possibly nobody was selling: a holiday.', zh: '24 小时以上没有一张 Houzs 的单进来，也可能只是放假' },
  },
  'orders-2990': {
    whose: 'Houzs ERP', name: '2990 orders', read: ERP, affects: { off: 'The showrooms and Marketing. The Sales & Marketing Report misses orders.' },
    quiet: { hours: 36, why: 'No order has come for a day and a half or more. Possibly nobody was selling: a holiday.', zh: '36 小时以上没有一张 2990 的单进来，也可能只是放假' },
  },
  'erp-lists': { whose: 'Houzs ERP', name: 'Products, prices, Sales Attending', read: ERP, affects: { off: 'Whoever works with them. They see what the ERP sent before.' } },
  pos: {
    whose: '2990 POS', name: 'Product stories', read: 'docs/pos-sync/contract.md', affects: { off: 'The showrooms. Their tablets keep the stories they have, and get nothing new.' },
    quiet: { hours: 2, why: 'The POS has not asked for two hours or more. It asks every 30 seconds.', zh: 'POS 两个小时以上没有来问有没有新的 product story，平时每 30 秒问一次' },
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
export type Wrong = 'not-set' | 'key-refused' | 'no-access' | 'no-permission' | 'unseen' | 'switched-off' | 'number-off' | 'blocked' | 'held' | 'refused' | 'quiet'
interface Means {
  /** Beside its name: “2990 orders: nothing came”. */
  title: string
  hurt: Hurt
  /** `quiet`: the kind's own. */
  why: string
  /** Before the prompt, where there is one. */
  press: readonly Press[]
  /** For the prompt; null where nothing in the code repairs it. */
  zh: string | null
  /** Why, as the phone is told it: customers and we cannot reach each other through this (the owner, 2 January 2027: "can"). */
  ring?: string
}

const KEY = [
  { words: 'Meta Business Settings › Users › System users: make a new token for the portal’s system user, with every permission the last one had', href: 'https://business.facebook.com/settings/system-users' },
  { words: 'Vercel › venture-portal › Settings › Environment Variables: put it into META_SYSTEM_USER_TOKEN, then redeploy', href: 'https://vercel.com' },
]
const NUMBERS = { words: 'WhatsApp Manager › Phone numbers: how it stands, and what WhatsApp asks for', href: 'https://business.facebook.com/wa/manage/phone-numbers/' }

export const MEANS: Readonly<Record<Wrong, Means>> = {
  'not-set': { title: 'cut off', hurt: 'shut', why: 'The portal has no key for Meta.', press: KEY, zh: null, ring: 'Venture 里没有 Meta 的 key，回不了客人' },
  'key-refused': { title: 'cut off', hurt: 'shut', why: 'Meta does not take the portal’s key any more.', press: KEY, zh: null, ring: 'Meta 不收我们的 key，回不了客人' },
  'no-access': {
    title: 'cut off', hurt: 'shut', why: 'Meta does not let the portal at it any more: it was taken from the portal’s system user, its messages were closed to apps, or it is gone.',
    press: [{ words: 'Meta Business Settings › Accounts: is it still there, and given to the portal’s system user', href: 'https://business.facebook.com/settings' }],
    zh: null, ring: 'Meta 不再让我们用',
  },
  'no-permission': { title: 'cannot be read', hurt: 'off', why: 'The portal’s key lacks Meta’s permission leads_retrieval: a form that comes in cannot be opened.', press: KEY, zh: null },
  unseen: { title: 'cannot be checked', hurt: 'blind', why: 'Meta does not tell the portal whether it still hands over what comes in: the key lacks a permission (pages_manage_metadata; for WhatsApp, whatsapp_business_management).', press: KEY, zh: null },
  'switched-off': {
    title: 'switched off by Meta', hurt: 'off', why: 'Meta stopped handing over what comes in, and did not take that up again when the portal asked.',
    press: [], zh: 'Meta 不再把进来的东西送过来，系统自己开过两次，Meta 没有答应', ring: 'Meta 不再把进来的送过来，系统开不回',
  },
  'number-off': { title: 'switched off by WhatsApp', hurt: 'shut', why: 'WhatsApp says that this number is off: banned, disconnected, or not in the account any more.', press: [NUMBERS], zh: null, ring: 'WhatsApp 停了这个号码' },
  blocked: { title: 'cannot send', hurt: 'mute', why: 'WhatsApp does not let this number send.', press: [NUMBERS], zh: null },
  held: { title: 'held back by Meta', hurt: 'mute', why: 'Meta has blocked it for a while, for breaking its rules.', press: [{ words: 'Meta Business Suite › Business support home: what it was blocked for, and for how long', href: null }], zh: null },
  refused: { title: 'refused', hurt: 'off', why: 'Something it sent was refused here, and has not come again.', press: [], zh: '送来的资料被 Venture 拒绝，之后没有再收到' },
  quiet: { title: 'nothing came', hurt: 'off', why: 'Nothing has come for a long while.', press: [], zh: '很久没有资料进来' },
}
export const isWrong = (code: string | null): code is Wrong => code !== null && Object.hasOwn(MEANS, code)

/** The words the phone is told, or none: of what is fetched all the same, and of a silence that may be a holiday, it is not. `silent`: for how many hours. */
export function ringOf(kind: KindKey, code: Wrong, silent = 0): string | undefined {
  const { fetched, quiet } = kindIs(kind)
  if (code === 'quiet') return quiet?.ring && silent > quiet.ring.hours ? quiet.ring.words : undefined
  return code === 'switched-off' && fetched ? undefined : MEANS[code].ring
}

const PASTE: Press = { words: 'Copy the prompt and paste it into the terminal', href: null }
/** Where to look on the other side, before the code. */
const THERE: Readonly<Record<Kind['whose'], readonly Press[]>> = {
  Meta: [{ words: 'Meta for Developers › the app › Webhooks: is it still active', href: 'https://developers.facebook.com/apps' }],
  'Houzs ERP': [{ words: 'Houzs ERP › Venture Portal Feed: press Test connection, and look under Not delivered', href: null }],
  '2990 POS': [],
}
/** What there is to do, in its order. */
export const pressOf = (kind: KindKey, code: Wrong): readonly Press[] => [
  // Its owner alone can press it, on their own phone (Meta's words for the way there).
  ...(kind === 'lead-ig' && code === 'no-access' ? [{ words: 'In the Instagram app: Settings › Messages and story replies › Message controls › Connected Tools: allow access to messages', href: null }] : []),
  ...MEANS[code].press,
  ...(code === 'refused' || code === 'quiet' ? THERE[kindIs(kind).whose] : []),
  ...(MEANS[code].zh ? [PASTE] : []),
  ...(kind === 'crm-form' ? [{ words: 'Meta Business Suite › Leads Center: whoever filled in a form meanwhile is kept there', href: null }] : []),
]

/** Told once it is over, where the portal had put it right by itself. */
export const MENDED = 'Meta had stopped handing over what comes in. The portal switched that on again by itself.'

/** What the jobs look after already (job-list.ts), by the steps that do: a row of its own beside the others, and its card stays the job's. */
export const BY_JOBS: readonly { key: string; name: string; whose: string; job: string; steps: readonly string[] }[] = [
  { key: 'conts-orders', name: 'The Conts · orders', whose: 'The Conts ERP', job: 'conts-orders', steps: ['read'] },
  { key: 'conts-skus', name: 'The Conts · products and prices', whose: 'The Conts ERP', job: 'hourly', steps: ['conts-skus'] },
  { key: 'sheets', name: 'Showroom sheets', whose: 'Google', job: 'sheets', steps: ['read'] },
  { key: 'ads', name: 'Ads, and which still run', whose: 'Meta', job: 'hourly', steps: ['ad-status'] },
  { key: 'voices', name: 'Voice notes in words', whose: 'ElevenLabs', job: 'chats', steps: ['voices'] },
  { key: 'phones', name: 'Phone notifications', whose: 'Apple and Google', job: 'push', steps: ['outbox', 'send'] },
]
