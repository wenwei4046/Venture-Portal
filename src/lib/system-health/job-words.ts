import { officeTime } from '@/lib/office-time'
import { JOBS, jobOf, stepOf, type Job, type JobKey, type JobStep } from './job-list'
import type { JobNow, Said, Trouble } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of the portal's own jobs on a clock. The watch keeps their keys, times and codes alone; what they mean is job-list.ts's.

const MINUTE = 60_000

/** every 5 minutes · every hour */
export const pace = (every: number): string => (every === 60 ? 'every hour' : every % 60 ? `every ${every} minutes` : `every ${every / 60} hours`)
const paceZh = (every: number): string => (every === 60 ? '每小时' : every % 60 ? `每 ${every} 分钟` : `每 ${every / 60} 小时`)

/** 0.4 s · 41 s · 2 min */
export const took = (ms: number): string => (ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / MINUTE)} min`)

/** So many minutes more than its pace, for a run that takes long: then it is overdue. */
const GRACE = 5
/** When it is next due: its pace after the minute its last run began in. */
export const next = (began: number, every: number): number => (Math.floor(began / MINUTE) + every) * MINUTE

/** Each is true whatever lay behind it: what is not known for sure is not said. */
const MEANS: Readonly<Record<string, string>> = {
  'not-reached': 'The job broke off, or ran out of time, before it came to this.',
  timeout: 'It was not answered in time.',
  unreachable: 'What it asks could not be reached.',
  'no-answer': 'Meta gave nothing it could use, for any of them.',
  refused: 'Not one of them went.',
  'not-read': 'Google did not give a showroom’s sheet.',
  'not-copied': 'Not one of the files could be put away.',
  'not-deleted': 'Not one of the files could be deleted.',
  'not-complete': 'It did not get through all of it.',
  'not-set': 'A key or a setting it needs is missing.',
  'key-refused': 'Its key was not taken.',
  'no-credit': 'The credits it is paid with are used up.',
  down: 'What it asks gave no answer it could use.',
  '57014': 'The database took too long, and gave up.',
  PGRST000: 'The database could not be reached.',
  PGRST001: 'The database could not be reached.',
  PGRST002: 'The database could not be reached.',
  PGRST003: 'The database had no connection free.',
  PGRST202: 'The database has no such function.',
  '42883': 'The database has no such function.',
  '42501': 'The database does not allow it.',
}
/** What the last error was. Its words stay in Vercel's log, where it wrote any: a code is all that leaves the portal. */
const codeWords = (code: string | null): string =>
  code === null || code === 'failed' ? 'It gave no code. Vercel’s log may say more.' : MEANS[code] ?? `The error was ${code}.`

// ── The prompt ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const full = (at: number) => officeTime(at).format('D MMM YYYY HH:mm')

/** What Copy prompt copies, for the terminal: in Chinese, as the watch's own. `steps`: which of its steps; none, where it is the job. `at`: when this was known. */
function promptOf(job: Job, steps: readonly string[], zh: string, from: number, at: number, evidence: string): string {
  return [
    `Venture 的定时工作坏了：${zh}`,
    '',
    `工作：${job.path}，${paceZh(job.every)}跑一次${steps.length ? `。坏的小步：${steps.join('、')}` : ''}`,
    `开始：${full(from)}（马来西亚时间）`,
    `到 ${full(at)} 为止还没好。先查现在好了没有。`,
    '',
    `证据（工作跑完自己报到的，只有时间和错误代号，没有原文）：${evidence}`,
    '',
    '请做：',
    `1. 先读 CLAUDE.md 和 .claude/rules/portal-wide/system-health.md，再读 src/app${job.path}/route.ts${steps.length ? '，找坏的那几步叫到的 code' : ''}。`,
    '2. 自己查证原因，不要猜：那几次的 Vercel log、资料库的 log、对方有没有回答、开始之前有什么刚上线。',
    '3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。',
    '4. 自己跑一次这个工作，或改 production 资料库、env 之前，先停下来问我：有些会送讯息给真的顾客和同事。',
    '',
    '最后用华文告诉我：真正的原因、修了什么、这段时间漏掉的要不要补、还要我按什么。',
  ].join('\n')
}

// ── What is to be fixed, and what was ────────────────────────────────────────────────────────────────────────────────────────

const TO_DO = [{ words: 'Copy the prompt and paste it into the terminal', href: null }]

/** That it says nothing is all that is known: that it does not run is the likeliest, and no more than that. */
function notHeard(j: JobNow, job: Job, late: number, at: number, today: number): Fix {
  return {
    key: `job-${j.job}`, title: `${job.name}: no report`, chip: j.came === null ? 'None yet' : `Last one ${stamp(j.came, today)}`, tone: 'alert', since: late,
    why: ['Possibly it does not run: Vercel does not start it, or cuts it off before it ends.'],
    affects: `If it does not run: ${job.affects}`,
    press: TO_DO,
    evidence: [{ what: job.name, words: `runs ${pace(j.every)} · ${j.came === null ? 'never reported' : `last report ${stamp(j.came, today)}`}` }],
    prompt: promptOf(job, [], `${Object.values(job.steps).length > 1 ? job.name : Object.values(job.steps)[0]!.zh}，没有报到`, late, at,
      j.came === null ? '从来没有报到过' : `最后一次报到 ${full(j.came)}，可能是没有跑，也可能是跑到一半被切断`),
  }
}

interface Failing extends Trouble {
  step: string
  is: JobStep
}
const only = (words: readonly string[]) => [...new Set(words)]
const lastRan = (j: JobNow | undefined, today: number) => (j?.came ? [`last ran ${stamp(j.came, today)}`] : [])

function failing(t: Failing, j: JobNow | undefined, job: Job, at: number, today: number): Fix {
  const times = t.times ?? 1
  return {
    key: `trouble-${t.id}`, title: `${t.is.name}: failing`, chip: times > 1 ? `${times} times in a row` : 'The last try failed', tone: 'alert', since: t.from,
    why: [codeWords(t.code)],
    affects: t.is.affects,
    press: [...(t.is.byHand ? [{ words: t.is.byHand, href: null }] : []), ...TO_DO],
    evidence: [{ what: job.name, words: [`runs ${pace(job.every)}`, ...lastRan(j, today), `code ${t.code ?? 'none'}`].join(' · ') }],
    prompt: promptOf(job, [t.step], t.is.zh, t.from, at, `连续失败 ${times} 次${j?.came ? `，工作最后一次跑 ${full(j.came)}` : ''}，代号 ${t.code ?? '没有'}`),
  }
}

/** More of one job's steps than this, and it is the job that fails: one card of it, not nineteen. */
const MANY = 3

function allFailing(list: readonly Failing[], j: JobNow | undefined, job: Job, at: number, today: number): Fix {
  const of = Object.keys(job.steps).length
  const from = Math.min(...list.map(t => t.from))
  const whom = only(list.map(t => t.is.affects))
  const hurts = (words: string) => !words.startsWith('Nobody today')
  return {
    key: `job-${list[0]!.job}`, title: `${job.name}: failing`, chip: `${list.length} of ${of} steps`, tone: 'alert', since: from,
    why: only(list.map(t => codeWords(t.code))),
    affects: list.length === of ? job.affects : (whom.some(hurts) ? whom.filter(hurts) : whom).join(' '),
    press: TO_DO,
    evidence: [{ what: job.name, words: [`runs ${pace(job.every)}`, ...lastRan(j, today)].join(' · ') }, { what: 'Failing', words: list.map(t => `${t.is.name} (${t.code ?? 'no code'})`).join(', ') }],
    prompt: promptOf(job, list.map(t => t.step), `${job.name}，${of} 小步里有 ${list.length} 步失败`, from, at,
      list.map(t => `${t.step} 连续 ${t.times ?? 1} 次，代号 ${t.code ?? '没有'}`).join('；')),
  }
}

/** The jobs nothing is heard of, and the steps that keep failing of the others: the longest first. */
export function jobFixes({ jobs, troubles }: Said, at: number, today: number): Fix[] {
  const late = jobs.flatMap(j => {
    const job = jobOf(j.job)
    return job && j.late !== null ? [notHeard(j, job, j.late, at, today)] : []
  })
  const wrong = only(troubles.map(t => t.job)).flatMap(key => {
    const job = jobOf(key)
    const now = jobs.find(j => j.job === key)
    // Of a job nothing is heard of nobody knows how its steps go.
    if (!job || now?.late) return []
    const list = troubles.flatMap(t => {
      const is = t.job === key && t.to === null && t.step !== null ? stepOf(key, t.step) : undefined
      return is ? [{ ...t, step: t.step!, is }] : []
    })
    return list.length > MANY ? [allFailing(list, now, job, at, today)] : list.map(t => failing(t, now, job, at, today))
  })
  const longest = (a: Fix, b: Fix) => a.since! - b.since!
  return [...late.sort(longest), ...wrong.sort(longest)]
}

/** What was wrong and is over, by its name: what went on, and why. A key that nothing here has any more is left out. */
export function jobHistory(troubles: readonly Trouble[]): (Trouble & { to: number; what: string; why: string })[] {
  return troubles.flatMap(t => {
    const name = t.step === null ? jobOf(t.job)?.name : stepOf(t.job, t.step)?.name
    return name && t.to !== null ? [{ ...t, to: t.to, what: name, why: t.step === null ? 'No report came. Possibly it did not run.' : codeWords(t.code) }] : []
  }).sort((a, b) => b.from - a.from)
}

export type JobState = 'unknown' | 'none' | 'late' | 'due' | 'failing' | 'missed' | 'well'
/**
 * Each job there is, in the list's order, and how it stands `at` that time. `known`: the reading is good, and so are its words. One whose next
 * run is overdue is not called well by its last, though nobody blames it yet: after an outage it was so for an hour and a half.
 */
export function jobRows(said: Said | null, known: boolean, at: number): { key: JobKey; name: string; every: number; state: JobState; wrong: number; of: number; ms: number | null; ran: number | null; next: number | null }[] {
  return (Object.keys(JOBS) as JobKey[]).map(key => {
    const { name, every, steps } = JOBS[key]
    const j = said?.jobs.find(x => x.job === key)
    const open = said?.troubles.filter(t => t.job === key && t.to === null && t.step !== null).length ?? 0
    const overdue = !!j?.came && at > j.came + (j.every + GRACE) * MINUTE
    const state: JobState = !known ? 'unknown' : !j || j.came === null ? (j?.late ? 'late' : 'none') : j.late !== null ? 'late' : open ? 'failing' : overdue ? 'due' : j.wrong ? 'missed' : 'well'
    return {
      key, name, every, state, wrong: open || (j?.wrong ?? 0), of: Object.keys(steps).length, ms: j?.ms ?? null, ran: j?.began ?? null,
      next: known && j?.began && j.late === null && !overdue ? next(j.began, j.every) : null,
    }
  })
}
