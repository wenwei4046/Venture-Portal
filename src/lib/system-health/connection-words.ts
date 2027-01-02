import { officeTime } from '@/lib/office-time'
import { BY_JOBS, CONNECTIONS, isWrong, kindIs, kindOf, MEANS, MENDED, pressOf, ringOf, type KindKey, type Wrong } from './connection-list'
import { jobRows } from './job-words'
import type { JobNow, Said, Trouble } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of what Venture is connected to. The watch keeps the keys, the names and a code each; what those mean is connection-list.ts's.

const MINUTE = 60_000
const DAY = 1440 * MINUTE
/** Looked at every hour, give or take: later than this, its last answer says nothing of now. */
const GOOD_FOR = 65 * MINUTE

/** Something of a connection's, with its kind and its name; none where nothing here knows the kind any more. */
interface Of extends Trouble {
  step: string
  kind: KindKey
  called: string
}
const ofConnection = (t: Trouble): Of[] => {
  const kind = t.job === CONNECTIONS && t.step !== null ? kindOf(t.step) : null
  return kind ? [{ ...t, step: t.step!, kind, called: t.name ?? t.step! }] : []
}
interface Cut extends Of {
  code: Wrong
}
const cutOf = (t: Of): Cut[] => (isWrong(t.code) ? [{ ...t, code: t.code }] : [])
const whyOf = (kind: KindKey, code: Wrong) => (code === 'quiet' ? kindIs(kind).quiet?.why : undefined) ?? MEANS[code].why

// ── What is to be fixed ──────────────────────────────────────────────────────────────────────────────────────────────

const full = (at: number) => officeTime(at).format('D MMM YYYY HH:mm')
const WHERE = {
  Meta: 'Vercel log 里 [connections] 开头的几行有 Meta 的错误代号；进来的东西记在 crm_channel_events',
  'Houzs ERP': 'erp_sync_events 里 status 是 rejected 或 error 的几行有原因，Houzs ERP › Venture Portal Feed 有它那边还没送到的',
  '2990 POS': 'erp_sync_events，和 POS 资料库的 vp_feed.portal_products_state（最后问的时间和错误）',
} as const

/** What Copy prompt copies, in Chinese as the others. */
function promptOf(list: readonly Of[], code: string, zh: string, from: number, at: number): string {
  const { whose, read } = kindIs(list[0]!.kind)
  return [
    `Venture 跟 ${whose} 的连接有问题：${list.map(c => c.called).join('、')}`,
    '',
    `哪一条：${list.map(c => c.step).join('、')}（是什么在 src/lib/system-health/connection-list.ts，怎样查在 connections.ts，每小时一次）`,
    `第一次看到：${full(from)}（马来西亚时间）`,
    `到 ${full(at)} 为止还没好。先查现在好了没有。`,
    '',
    `证据（只有时间和代号，没有原文）：代号 ${code}，${zh}`,
    '',
    '请做：',
    `1. 先读 CLAUDE.md、.claude/rules/portal-wide/system-health.md 和 ${read}。`,
    `2. 自己查证原因，不要猜：${WHERE[whose]}。也看开始之前有什么刚上线。`,
    '3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。',
    '4. 要换 key、改 production 资料库或 env、重送资料，或在对方那边按东西之前，先停下来问我。',
    '',
    '最后用华文告诉我：真正的原因、修了什么、这段时间漏掉的要不要补、还要我按什么。',
  ].join('\n')
}

/** More that are wrong in the same way at once than this, and it is the side they have in common that is: one card of it. */
const MANY = 3
const row = (n: number) => (n === 1 ? 'seen once' : `seen ${n} times in a row`)

function fix(cuts: readonly Cut[], job: JobNow | undefined, at: number, today: number): Fix {
  const first = cuts[0]!
  const { kind, code } = first
  const { whose, quiet } = kindIs(kind)
  const { title, hurt, zh } = MEANS[code]
  const from = Math.min(...cuts.map(c => c.from))
  const many = cuts.length > 1
  const loud = cuts.some(c => ringOf(c.kind, code))
  return {
    key: many ? `connections-${whose}-${code}` : `trouble-${first.id}`,
    title: many ? `${whose}: ${cuts.length} connections ${title}` : `${first.called}: ${title}`,
    chip: job?.began ? `Last check ${stamp(job.began, today)}` : 'Not checked since',
    tone: loud ? 'danger' : 'alert',
    since: from,
    why: [whyOf(kind, code)],
    affects: [...new Set(cuts.map(c => kindIs(c.kind).affects[hurt] ?? kindIs(c.kind).affects.off))].join(' '),
    press: [...new Map(cuts.flatMap(c => pressOf(c.kind, code)).map(p => [p.words, p])).values()],
    evidence: [
      { what: whose, words: `checked every hour · ${row(first.times ?? 1)} · code ${code}` },
      ...(many ? [{ what: 'Which', words: cuts.map(c => c.called).join(', ') }] : []),
    ],
    prompt: zh && promptOf(cuts, code, (code === 'quiet' ? quiet?.zh : undefined) ?? zh, from, at),
  }
}

/** Put right by itself, and again within a day: it does not stay so, and that is for somebody to look into. */
function again(list: readonly Of[], at: number, today: number): Fix[] {
  const late = list.filter(t => t.code === 'mended' && t.to !== null && at - t.to < DAY)
  const last = late[0]
  if (!last || late.length < 2) return []
  const from = Math.min(...late.map(t => t.from))
  return [{
    key: `again-${last.step}`, title: `${last.called}: keeps being switched off`, chip: `${late.length} times in a day`, tone: 'alert', since: from,
    why: ['Meta stops handing over what comes in. The portal switches it on again each time, and it does not stay so.'],
    affects: kindIs(last.kind).affects.off,
    press: [...pressOf(last.kind, 'switched-off')],
    evidence: [{ what: 'Meta', words: `last switched on again ${stamp(last.to!, today)}` }],
    prompt: promptOf([last], 'mended', `一天里 Meta 关掉了 ${late.length} 次，系统每次都自己开回，可是留不住`, from, at),
  }]
}

const UNSEEN = [
  '请做：',
  '1. 先读 CLAUDE.md 和 .claude/rules/portal-wide/system-health.md。',
  '2. 自己查证原因：Vercel log 里 [connections] not looked at 后面是错误代号。',
  '3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。',
  '4. 改 production 资料库或 env 之前，先停下来问我。',
  '',
  '最后用华文告诉我：真正的原因、修了什么、还要我按什么。',
]

/** The connections that are wrong now, the longest first; `danger` where customers and we cannot reach each other. */
export function connectionFixes({ jobs, troubles }: Said, at: number, today: number): Fix[] {
  const job = jobs.find(j => j.job === CONNECTIONS)
  const ours = troubles.flatMap(ofConnection)
  const open = ours.filter(t => t.to === null).flatMap(cutOf)
  const alike = new Map<string, Cut[]>()
  for (const c of open) {
    const key = `${kindIs(c.kind).whose} ${c.code}`
    alike.set(key, [...(alike.get(key) ?? []), c])
  }
  const steps = [...new Set(ours.map(t => t.step))].filter(step => !open.some(c => c.step === step))
  const late = job?.late ?? null
  // What looks at them is the hourly job. Not heard of itself, it has its own card.
  const unseen: Fix[] = late === null || jobs.find(j => j.job === 'hourly')?.late !== null ? [] : [{
    key: 'connections', title: 'Connections: not checked', chip: job!.came === null ? 'Not yet' : `Last check ${stamp(job!.came, today)}`, tone: 'alert', since: late,
    why: ['The hourly work ran, and said nothing of them. Possibly it could not read which Pages there are.'],
    affects: 'If a Page or a number is cut off now, nobody is told.',
    press: [{ words: 'Copy the prompt and paste it into the terminal', href: null }],
    evidence: [],
    prompt: [
      'Venture 每小时查连接的那一步没有报到（src/lib/system-health/connections.ts，跟 /api/member-queue 一起跑）',
      '',
      `从 ${full(late)}（马来西亚时间）开始，到 ${full(at)} 为止。每小时的工作本身有报到。先查现在好了没有。`,
      '',
      ...UNSEEN,
    ].join('\n'),
  }]
  return [
    ...[...alike.values()].flatMap(list => (list.length > MANY ? [fix(list, job, at, today)] : list.map(c => fix([c], job, at, today)))),
    ...steps.flatMap(step => again(ours.filter(t => t.step === step), at, today)),
    ...unseen,
  ].sort((a, b) => a.since! - b.since!)
}

// ── What was ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What was wrong and is over: which, and why. `most`: what the portal put right by itself was off at some time between the two, and where it
 * had never been seen well before, for nobody knows how long.
 */
export function connectionHistory(troubles: readonly Trouble[]): (Trouble & { to: number; what: string; why: string; long: 'exact' | 'most' | 'unknown' })[] {
  return troubles.flatMap(ofConnection).flatMap(t => {
    const why = t.code === 'mended' ? MENDED : isWrong(t.code) ? whyOf(t.kind, t.code) : null
    return why && t.to !== null ? [{ ...t, to: t.to, what: t.called, why, long: t.code !== 'mended' ? 'exact' as const : t.to > t.from ? 'most' as const : 'unknown' as const }] : []
  }).sort((a, b) => b.from - a.from)
}

// ── How each is now ──────────────────────────────────────────────────────────────────────────────────────────────────

export type ConnectionState = 'well' | 'cut' | 'failing' | 'quiet' | 'missed' | 'unknown' | 'none'
export interface ConnectionRow {
  key: string
  name: string
  whose: string
  state: ConnectionState
  checked: number | null
}
const stateOf = (kind: KindKey, code: string | null): ConnectionState => (!isWrong(code) ? 'failing' : ringOf(kind, code) ? 'cut' : code === 'quiet' ? 'quiet' : 'failing')

/**
 * Each connection there is, what is wrong first: those looked at every hour, and those the jobs look after. `known`: the reading is good.
 * One that did not answer this hour is not known, whatever it was an hour ago; what was wrong is so until it is seen to be well.
 */
export function connectionRows(said: Said | null, known: boolean, at: number): ConnectionRow[] {
  const open = (job: string, steps: readonly string[]) => said?.troubles.find(t => t.job === job && t.to === null && t.step !== null && steps.includes(t.step))
  const job = said?.jobs.find(j => j.job === CONNECTIONS)
  const fresh = !!job?.came && job.late === null && at - job.came <= GOOD_FOR
  const own = (job?.links ?? []).flatMap(({ key, name, how }): ConnectionRow[] => {
    const kind = kindOf(key)
    if (!kind) return []
    const t = open(CONNECTIONS, [key])
    const state = !known ? 'unknown' : t ? stateOf(kind, t.code) : !fresh || how === 'skipped' ? 'unknown' : how === 'ok' || how === 'mended' ? 'well' : stateOf(kind, how)
    return [{ key, name, whose: kindIs(kind).whose, state, checked: job!.began }]
  })
  const ran = jobRows(said, known, at)
  const theirs = BY_JOBS.map(({ key, name, whose, job: its, steps }): ConnectionRow => {
    const now = ran.find(r => r.key === its)
    const j = said?.jobs.find(x => x.job === its)
    // With a next run to come it ran when it should have; without one its last says nothing of now. Nor does one that failed, of a watch that does not say where.
    const sure = (now?.next ?? null) !== null && !(j!.failing === null && j!.wrong)
    const state = known && open(its, steps) ? 'failing' : !sure ? 'unknown' : j!.failing?.some(step => steps.includes(step)) ? 'missed' : 'well'
    return { key, name, whose, state, checked: now?.ran ?? null }
  })
  const none: ConnectionRow = { key: 'none', name: 'Messenger, Instagram, WhatsApp, Houzs ERP, 2990 POS', whose: '', state: known ? 'none' : 'unknown', checked: null }
  const bad = ({ state }: ConnectionRow) => (state === 'cut' ? 0 : ['failing', 'quiet', 'missed'].includes(state) ? 1 : 2)
  return [...(own.length ? own : [none]), ...theirs].sort((a, b) => bad(a) - bad(b))
}
