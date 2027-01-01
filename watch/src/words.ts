import { causeWords, newBuildBefore, type Cause } from './cause'
import { NAME, PATH, PLACES, names } from './places'
import { partsDown, placesOf, stillDown, type Part, type Problem, type Saw } from './problem'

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

/** How long it has been, or was. */
export const lasted = (problem: Problem, now: number) => span((problem.endedAt ?? now) - problem.startedAt)

// ── What the phone is told ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface Words {
  title: string
  body: string
}
/** 10:43 开始 — or, where they did not stop together: 登入 10:47，资料库 10:43 开始. */
function since(problem: Problem, at: number): string {
  const down = partsDown(problem).sort((a, b) => PLACES.indexOf(a.place) - PLACES.indexOf(b.place))
  const together = down.every((p) => p.startedAt === down[0]!.startedAt)
  return `${together ? stamp(down[0]!.startedAt, at) : down.map((p) => `${NAME[p.place]} ${stamp(p.startedAt, at)}`).join('，')} 开始`
}

// Each is made as it is sent, of how things stand then: a phone may be told hours late, and must not be told what has changed.

export const downWords = (problem: Problem, causes: readonly Cause[], at: number): Words => ({
  title: `Venture ${names(stillDown(problem))}停了`,
  body: `${since(problem, at)}。${causes.map(causeWords).join('；')}。`,
})

export const againWords = (problem: Problem, at: number): Words => ({
  title: `还没好：Venture ${names(stillDown(problem))}`,
  body: `${since(problem, at)}，还没有人按「收到」。`,
})

/** What is back; and what, in another problem, is not. Null while all of it is down again: then nothing is, and it waits. */
export function upWords(problem: Problem, open: readonly Problem[], at: number): Words | null {
  const down = open.flatMap(stillDown)
  const back = problem.parts.filter((p) => !down.includes(p.place))
  if (!back.length) return null
  // The whole problem's time; or, where one of its places is down again, the time of those that are back.
  const whole = back.length === problem.parts.length
  const from = whole ? problem.startedAt : Math.min(...back.map((p) => p.startedAt))
  const to = Math.max(...back.map((p) => p.endedAt ?? at))
  return {
    title: `Venture ${names(back.map((p) => p.place))}恢复了`,
    body: `停了 ${span(to - from)}（${stamp(from, at)}–${stamp(to, at)}）。${down.length ? `${names(down)}还停着。` : ''}`,
  }
}

export const TEST_WORDS: Words = { title: 'Venture 看守 · 测试', body: '这支手机收得到停机通知。' }
/** Seen for a blink, if at all (public/watch-sw.js). */
export const CHECK_WORDS: Words = { title: 'Venture 看守', body: '还在看着。' }

// ── What the page and the prompt say ─────────────────────────────────────────────────────────────────────────────────────────

function sawWords(s: Saw): string {
  if (s.why === 'timeout') return '5 秒没有回答'
  if (s.why === 'unreachable') return '连不上'
  if (s.why === 'body') return '回了 200，但内容不对'
  if (s.why === 'key') return '没有去问：看守的 key 不能用'
  return `HTTP ${s.status}${s.code ? ` ${s.code}` : ''}`
}

const partWords = (p: Part, now: number) =>
  `${p.saw.map((s) => `${stamp(s.at, now)} ${sawWords(s)}`).join('，')}；${p.lastOk === null ? '之前没有正常过' : `停之前最后一次正常 ${stamp(p.lastOk, now)}（${p.lastOkMs} ms）`}${p.endedAt === null ? '' : `；${stamp(p.endedAt, now)} 恢复`}`

/** The evidence, a line a place: its own, what was down beside it in another problem (`also`), and what was not. */
export function evidence(problem: Problem, now: number, also: readonly Part[] = []): { what: string; words: string }[] {
  const stopped = placesOf(problem)
  const others = PLACES.flatMap((place) => also.filter((p) => p.place === place).slice(-1))
  const well = PLACES.filter((p) => !stopped.includes(p) && !others.some((o) => o.place === p))
  return [
    ...PLACES.filter((p) => stopped.includes(p)).map((p) => ({ what: NAME[p], words: partWords(problem.parts.find((x) => x.place === p)!, now) })),
    ...others.map((o) => ({ what: NAME[o.place], words: `另外停了，${stamp(o.startedAt, now)}${o.endedAt === null ? ' 到现在' : `–${stamp(o.endedAt, now)}`}` })),
    ...(well.length ? [{ what: names(well), words: '没有停' }] : []),
    ...(newBuildBefore(problem) ? [{ what: '新 build', words: `停之前 ${span(problem.startedAt - problem.buildAt!)}刚上线（${problem.build}）` }] : []),
  ]
}

/** How it stood at the watch's last look: the prompt may be pasted hours later, and then what was down is to be asked again first. */
function stood(problem: Problem, now: number, looked: number): string {
  if (problem.closedAt !== null) return `现在：${stamp(problem.endedAt ?? problem.closedAt, now)} 好了，停了 ${lasted(problem, now)}`
  const down = stillDown(problem)
  return `到 ${day(looked)} ${clock(looked)} 为止：${down.length ? `${names(down)}还没好` : '都恢复了，还在确认'}。先查现在好了没有。`
}

/** What Copy prompt copies: for the terminal, where Claude Code opens the repo. */
export function promptOf(problem: Problem, causes: readonly Cause[], now: number, looked: number, also: readonly Part[] = []): string {
  const facts = evidence(problem, now, also).map((e) => `- ${e.what}：${e.words}`)
  const asked = placesOf(problem).map((p) => `- ${NAME[p]} = GET ${PATH[p]}`)
  return [
    `Venture 停机：${names(placesOf(problem))}`,
    '',
    `开始：${day(problem.startedAt)} ${clock(problem.startedAt)}（马来西亚时间）`,
    stood(problem, now, looked),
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
