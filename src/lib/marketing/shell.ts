// What Marketing's shell draws from the database (mig 20261023214100): `mkt_shell()` — who is signed in as Marketing
// knows them, the subsidiaries with the caller's own count on each, the counts beside My Space / Calendar / Projects /
// Tracking, the unread notices — `mkt_search(q)` for the top bar and `mkt_notices(n)` for the bell. Read from the
// browser on the person's own session (never a Server Action fired by a navigation — speed.md); parsed here, so a
// missing field draws as nothing rather than as a crash.

import type { IconName } from '@/components/mkt/frame/icons'
import { formatIntlDate } from '@/lib/utils'
import { calledName } from './called'
import type { MktCountKey } from './nav'

export { calledName }

export type MktTeam = 'manager' | 'content' | 'social' | 'design' | 'ads' | 'brand'

export interface MktShellMe {
  id: string
  full: string
  first: string
  title: string | null
  team: MktTeam | null
  role: string | null
  color: string | null
}

export interface MktShellSub {
  id: string
  code: string
  name: string
  dot: string
  emoji: string
  /** Marketing's own client, not one of the group's companies. */
  client: boolean
  /** What is on the caller's plate for it. */
  count: number
  /** The logo it was given in the Library, and that picture's width by its height. */
  logo?: string | null
  wide?: number | null
}

export interface MktShellData {
  today: string
  me: MktShellMe | null
  subs: MktShellSub[]
  counts: Record<MktCountKey, number>
  notices: number
}

export interface MktNotice {
  id: string
  title: string
  body: string
  /** The project it is about (`/marketing/projects/<id>`), when it is about one. */
  ref: string | null
  at: string
  read: boolean
  /** What it says: 'plan' (put on an Assignment plan), 'approve', 'changes' … (its data's `type`). */
  type: string | null
  /** What it opens: a project, a payment request on the Claim page (2026-10-29), a quotation, or a product (2026-12-27). */
  refKind: 'mkt_project' | 'payment_request' | 'mkt_quote' | 'mkt_product'
  /** A comment (2026-12-27): its conversation, which one of it, the page it stands on by its ID, what that page is called, and whose it is. */
  talk?: { thread: string; say: string; code: string; page: string; by: string | null }
}

export interface MktSearchHit {
  trackId: string
  title: string
  kind: string
  status: string
  sub: string | null
}

export interface MktSearchPerson {
  id: string
  first: string
  full: string
  title: string | null
  team: MktTeam | null
}

export interface MktSearchResult {
  projects: MktSearchHit[]
  people: MktSearchPerson[]
}

const TEAMS: readonly MktTeam[] = ['manager', 'content', 'social', 'design', 'ads', 'brand']
const OPENS: readonly MktNotice['refKind'][] = ['payment_request', 'mkt_quote', 'mkt_product']
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}
const team = (v: unknown): MktTeam | null => (TEAMS.includes(v as MktTeam) ? (v as MktTeam) : null)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

export const EMPTY_SHELL: MktShellData = {
  today: '',
  me: null,
  subs: [],
  counts: { myspace: 0, calendar: 0, projects: 0, tracking: 0, claims: 0, product: 0 },
  notices: 0,
}

export function mktShellFromRow(v: unknown): MktShellData {
  if (!isObj(v)) return EMPTY_SHELL
  const me = isObj(v.me) && str(v.me.id)
    ? {
        id: str(v.me.id),
        full: str(v.me.full),
        first: str(v.me.first) || str(v.me.full).split(/\s+/)[0] || '',
        title: strOrNull(v.me.title),
        team: team(v.me.team),
        role: strOrNull(v.me.role),
        color: strOrNull(v.me.color),
      }
    : null
  const subs = list(v.subs)
    .filter(isObj)
    .filter(s => str(s.id) && str(s.code))
    .map(s => ({
      id: str(s.id),
      code: str(s.code),
      name: str(s.name) || str(s.code),
      dot: str(s.dot) || 'rgb(160 150 140)',
      emoji: str(s.emoji) || '🏢',
      client: s.client === true,
      count: num(s.count),
      ...(str(s.logo) ? { logo: str(s.logo), wide: typeof s.wide === 'number' ? s.wide : null } : {}),
    }))
  const c = isObj(v.counts) ? v.counts : {}
  return {
    today: str(v.today),
    me,
    subs,
    counts: { myspace: num(c.myspace), calendar: num(c.calendar), projects: num(c.projects), tracking: num(c.tracking), claims: num(c.claims), product: num(c.product) },
    notices: num(v.notices),
  }
}

export function mktNoticesFromRow(v: unknown): MktNotice[] {
  return list(v)
    .filter(isObj)
    .filter(n => str(n.id))
    .map(n => ({
      id: str(n.id), title: str(n.title), body: str(n.body), ref: strOrNull(n.ref), at: str(n.at), read: n.read === true,
      type: isObj(n.data) ? strOrNull(n.data.type) : null,
      talk: isObj(n.data) && n.data.type === 'comment' && str(n.data.thread) && str(n.ref) ? { thread: str(n.data.thread), say: str(n.data.say), code: str(n.ref), page: str(n.data.name), by: strOrNull(n.data.by) } : undefined,
      refKind: OPENS.find(k => k === n.refKind) ?? 'mkt_project',
    }))
}

export function mktSearchFromRow(v: unknown): MktSearchResult {
  if (!isObj(v)) return { projects: [], people: [] }
  return {
    projects: list(v.projects)
      .filter(isObj)
      .filter(p => str(p.trackId))
      .map(p => ({ trackId: str(p.trackId), title: str(p.title), kind: str(p.kind), status: str(p.status), sub: strOrNull(p.sub) })),
    people: list(v.people)
      .filter(isObj)
      .filter(p => str(p.id))
      .map(p => ({ id: str(p.id), first: calledName(str(p.first)), full: calledName(str(p.full)), title: strOrNull(p.title), team: team(p.team) })),
  }
}

/** "now", "5m ago", "2h ago", "3d ago", then the date — a notice's age as the handoff's bell writes it. */
export function noticeAge(at: string, now: Date): string {
  const t = Date.parse(at)
  if (!Number.isFinite(t)) return ''
  const min = Math.floor((now.getTime() - t) / 60000)
  if (min < 1) return 'now'
  if (min < 60) return `${min}m ago`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d}d ago`
  return formatIntlDate(new Date(t), { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })
}

export type NoticeTone = 'late' | 'wait' | 'redo' | 'done' | 'plain'

/** A notice as the bell draws it: who did it and what — or, when nobody is named, its sign — and what it is about. */
export interface NoticeWords {
  who: string | null
  did: string
  what: string
  icon: IconName
  tone: NoticeTone
}

const SIGN: Readonly<Record<string, [IconName, NoticeTone]>> = {
  overdue: ['late', 'late'], changes: ['back', 'redo'], pic_changes: ['back', 'redo'], review: ['stamp', 'wait'], approve: ['stamp', 'wait'],
  done: ['check', 'done'], pic_approved: ['check', 'done'], accepted: ['bill', 'done'], ads_due: ['ads', 'plain'], plan: ['cal', 'plain'], nudge: ['bell', 'plain'], comment: ['talk', 'plain'], helped: ['user', 'plain'], minutes_sign: ['sign', 'plain'],
  chat: ['talk', 'plain'], tag: ['talk', 'plain'], published: ['sofa', 'done'],
}
/** "Mei nudged you: …", "Kelvin Tan (PIC) approved Design", "Carres accepted QT-2612-001", "Mei published 2392": the database's own words. */
const ACTED = /^([^:"“]+?) ((?:\(PIC\) )?(?:nudged you|submitted|approved|asked for changes|accepted|gave you a sub-?task|sent .+ for your review|delivered|returned your|took back|commented on|replied on|started|handed in|filled in|gave out|marked|finished the minutes|added you to the minutes|named you in|published)\b.*)$/

export function noticeWords(n: Pick<MktNotice, 'title' | 'body' | 'type' | 'refKind'>): NoticeWords {
  const title = n.title.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')
  const acted = ACTED.exec(title)
  const [icon, tone]: [IconName, NoticeTone] = n.refKind === 'payment_request' ? ['claim', 'plain'] : SIGN[n.type ?? ''] ?? ['task', 'plain']
  // The Track ID goes: what the notice opens says it. The words of a comment and of a message are their writer's own.
  const what = n.type === 'comment' || n.type === 'chat' ? n.body : n.body.replace(/^[A-Z]{3}(?:-[A-Z0-9]+)+ · /, '')
  const did = acted ? acted[2] : title
  return {
    who: acted ? calledName(acted[1]) : null,
    // What stands under it is not said in it too: "Done: Raya visual" over "Raya visual" (Loo, 28 Dec 2026).
    did: what && did.endsWith(`: ${what}`) ? did.slice(0, -what.length - 2) : did,
    what,
    icon,
    tone,
  }
}

/** A stage overdue is told again every day, a conversation and the team's chat go on: the latest stands for all of them, and
 * reading it reads them all. Where one was written to and has not read it comes first (note 07), then everything, the latest first. */
export function foldNotices(list: readonly MktNotice[]): (MktNotice & { ids: string[] })[] {
  const out: (MktNotice & { ids: string[] })[] = []
  const first = new Map<string, MktNotice & { ids: string[] }>()
  for (const n of list) {
    const key = n.type === 'overdue' ? `${n.ref} ${n.title.replace(/\d+d overdue/, '')}` : n.talk ? `talk ${n.talk.thread}` : n.type === 'chat' ? 'chat' : n.id
    const kept = first.get(key)
    if (kept) {
      kept.ids.push(n.id)
      kept.read &&= n.read
      continue
    }
    const row = { ...n, ids: [n.id] }
    first.set(key, row)
    out.push(row)
  }
  const waits = (n: MktNotice) => (!!n.talk || n.type === 'chat') && !n.read
  return [...out.filter(waits), ...out.filter(n => !waits(n))]
}

/** A steady hue for a person's avatar (the prototype's soft oklch circles), from their id. */
export function personHue(id: string | null | undefined): number {
  if (!id) return 60
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/** A title written in capitals, as People keeps it, in a sentence's letters: "MARKETING MANAGER" is Marketing manager. */
export const titleWords = (t: string) => (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t)

/** The avatar's letter: the first name's first letter. */
export function initialOf(name: string | null | undefined): string {
  return (name ?? '').trim().charAt(0).toUpperCase() || '·'
}
