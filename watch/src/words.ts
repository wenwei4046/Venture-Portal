import { causeWords, newBuildBefore, type Cause } from './cause'
import { NAME, PATH, PLACES, names } from './places'
import { placesOf, type Part, type Problem, type Saw } from './problem'

// The office's clock (UTC+8, no daylight saving): the Worker's own is UTC. A month is three letters, as the portal writes it.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const office = (at: number) => new Date(at + 8 * 3_600_000)
const two = (n: number) => String(n).padStart(2, '0')

/** 10:43 */
export const clock = (at: number) => `${two(office(at).getUTCHours())}:${two(office(at).getUTCMinutes())}`
/** 1 Jan 2027 */
export const day = (at: number) => `${office(at).getUTCDate()} ${MONTHS[office(at).getUTCMonth()]} ${office(at).getUTCFullYear()}`
/** 10:43 today, else 12 Dec 14:12 — with its year once that is another one. */
export function stamp(at: number, now: number): string {
  if (day(at) === day(now)) return clock(at)
  const sameYear = office(at).getUTCFullYear() === office(now).getUTCFullYear()
  return `${sameYear ? day(at).replace(/ \d{4}$/, '') : day(at)} ${clock(at)}`
}

export function span(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return '不到 1 分钟'
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  return [d && `${d} 天`, h && `${h} 小时`, !d && m && `${m} 分钟`].filter(Boolean).join(' ')
}

function sawWords(s: Saw): string {
  if (s.why === 'timeout') return '5 秒没有回答'
  if (s.why === 'unreachable') return '连不上'
  if (s.why === 'body') return '回了 200，但内容不对'
  if (s.why === 'key') return '没有去问：看守的 key 不能用'
  return `HTTP ${s.status}${s.code ? ` ${s.code}` : ''}`
}

const partWords = (p: Part, now: number) =>
  `${p.saw.map((s) => `${stamp(s.at, now)} ${sawWords(s)}`).join('，')}；${p.lastOk === null ? '之前没有正常过' : `停之前最后一次正常 ${stamp(p.lastOk, now)}（${p.lastOkMs} ms）`}${p.endedAt === null ? '' : `；${stamp(p.endedAt, now)} 恢复`}`

/** The evidence, a line a place — and what else was true then. */
export function evidence(problem: Problem, now: number): { what: string; words: string }[] {
  const stopped = placesOf(problem)
  return [
    ...PLACES.filter((p) => stopped.includes(p)).map((p) => ({ what: NAME[p], words: partWords(problem.parts.find((x) => x.place === p)!, now) })),
    ...(stopped.length < PLACES.length ? [{ what: names(PLACES.filter((p) => !stopped.includes(p))), words: '没有停' }] : []),
    ...(newBuildBefore(problem) ? [{ what: '新 build', words: `停之前 ${span(problem.startedAt - problem.buildAt!)}刚上线（${problem.build}）` }] : []),
  ]
}

/** How long it has been, or was. */
export const lasted = (problem: Problem, now: number) => span((problem.endedAt ?? now) - problem.startedAt)

/** What Copy prompt copies: for the terminal, where Claude Code opens the repo. */
export function promptOf(problem: Problem, causes: Cause[], now: number): string {
  const facts = evidence(problem, now).map((e) => `- ${e.what}：${e.words}`)
  const asked = placesOf(problem).map((p) => `- ${NAME[p]} = GET ${PATH[p]}`)
  return [
    `Venture 停机：${names(placesOf(problem))}`,
    '',
    `开始：${day(problem.startedAt)} ${clock(problem.startedAt)}（马来西亚时间）`,
    `现在：${problem.closedAt === null ? '还没好' : `${stamp(problem.endedAt ?? problem.closedAt, now)} 好了，停了 ${lasted(problem, now)}`}`,
    '',
    '证据（看守每分钟问一次，只记时间、状态码和错误码）：',
    ...facts,
    ...asked,
    '',
    ...causes.map((c) => `原因：${causeWords(c)}${c.sure ? '' : '（没有证实）'}`),
    '',
    '请做：',
    '1. 先读 CLAUDE.md 和 .claude/rules/portal-wide/watch.md。自己查证原因，不要照上面的猜测直接改。',
    ...causes.map((c, i) => `${i + 2}. ${c.look}`),
    `${causes.length + 2}. 是 code 的问题：开 worktree 修，加 regression test，开 PR。`,
    `${causes.length + 3}. 要 restart、rollback、改 production 资料库或 env 之前，先停下来问我。`,
    '',
    '最后用华文告诉我：真正的原因、修了什么、还要我按什么。',
  ].join('\n')
}
