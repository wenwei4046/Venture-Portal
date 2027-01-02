import { officeTime } from '@/lib/office-time'
import type { Fault, Said } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of what the server could not finish. How often is too often, and when it is over, is the watch's to say (watch/src/faults.ts).

const KINDS = {
  page: { title: 'does not open', tone: 'danger', affects: 'Whoever opens it. They see that the page did not load.', zh: '打不开', press: '打开这一页' },
  route: { title: 'fails', tone: 'alert', affects: 'Whoever asks for it: a file, a photo, or another system.', zh: '出错', press: '叫这个地址' },
  action: { title: 'a button on it fails', tone: 'alert', affects: 'Whoever presses it. What they did may not be saved.', zh: '有一个按钮出错', press: '在这一页按会保存的按钮' },
} as const

/** Meta's two webhooks: what those refuse is a customer's message. */
const MESSAGES = /^\/api\/(messenger|whatsapp)\//

/** What the code says for anybody. The code itself stands below it. */
const CODES: readonly (readonly [RegExp, string])[] = [
  [/^(timeout|57014)$/, 'what it asked did not answer in time'],
  [/^(unreachable|E[A-Z_]+|UND_ERR_\w+|08\w{3}|PGRST00\d)$/, 'what it asked could not be reached'],
  [/^answered-/, 'it answered with an error'],
  [/^(database|PGRST\w+|\d\w{4})$/, 'the database did not take the question'],
  [/^(Type|Range|Reference|Syntax)Error$/, 'its own code broke'],
]
const time = (at: number) => officeTime(at).format('D MMM YYYY HH:mm')
/** At least: a server that breaks everywhere stops saying so. */
const often = (f: Fault) => `At least ${f.times} times: ${CODES.find(([code]) => code.test(f.code))?.[1] ?? 'no reason was given'}`

/** The pages that do not open before what fails on them; the longest first. */
export const faultFixes = ({ faults }: Said, at: number, today: number): Fix[] => faults.filter(f => f.to === null).sort((a, b) => a.from - b.from).map((f): Fix => {
  const { title, zh, press, ...kind } = KINDS[f.kind]
  const { tone, affects } = MESSAGES.test(f.name) ? { tone: 'danger' as const, affects: 'Customers. What they write does not come in. Meta sends it again, for a while only.' } : kind
  return {
    key: `fault-${f.id}`, title: `${f.name}: ${title}`, chip: `Last at ${stamp(f.last, today)}`, tone, since: f.from, affects,
    why: [`${often(f)}.`],
    press: [{ words: 'Copy the prompt and paste it into the terminal', href: null }],
    evidence: [{ what: 'Error', words: [f.code, ...(f.digest ? [`reference ${f.digest}`] : []), ...(f.build ? [`first in version ${f.build}`] : [])].join(' · ') }],
    prompt: [
      `Venture ${f.kind === 'route' ? '有一个地址' : '有一页'}${zh}`,
      '',
      `哪里：${f.name}`,
      `第一次：${time(f.from)}（马来西亚时间）；最后一次：${time(f.last)}；至少 ${f.times} 次`,
      `现在是 ${time(at)}。可能已经有人修了：先查现在好了没有。`,
      '',
      '证据（Venture 的 server 自己报的）：',
      `- 错误：${f.code}`,
      ...(f.digest ? [`- Reference（Vercel log 里的 digest）：${f.digest}`] : []),
      ...(f.build ? [`- 第一次发生时的版本：commit ${f.build}`] : []),
      '',
      '请做：',
      '1. 先读 CLAUDE.md，和这个 tab 的 .claude/rules。',
      `2. 自己查证原因：Vercel 的 runtime errors 和 log${f.digest ? '（照 digest 找）' : ''}，那个版本改过什么。先重现（${press}），再改。`,
      '3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。',
      '4. 改 production 资料库或 env 之前，先停下来问我。',
      '',
      '最后用华文告诉我：真正的原因、改了什么、怎样证明好了、还要我按什么。',
    ].join('\n'),
  }
})

export const faultHistory = (faults: readonly Fault[]): { id: number; from: number; to: number; what: string; why: string; long: 'exact' }[] =>
  faults.flatMap(f => (f.to === null ? [] : [{ id: f.id, from: f.from, to: f.to, what: f.name, why: `${f.kind === 'page' ? 'It did not open' : f.kind === 'route' ? 'It failed' : 'A button on it failed'}: ${often(f)}`, long: 'exact' as const }]))
