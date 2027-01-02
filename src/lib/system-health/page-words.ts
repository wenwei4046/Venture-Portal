import { officeTime } from '@/lib/office-time'
import { CRASHES, EVERY_PAGE, LATEST, LATEST_OF_ALL, PAGES, SLOW_FIRST_MS, SLOW_MS } from './page-list'
import type { Said, Trouble } from './reading'
import type { Fix } from './to-fix'
import { stamp } from './words'

// What the page says of the pages: which is slow, and which breaks in the browser. The watch keeps the keys, the names and the numbers; what is slow is page-list.ts's.

const MINUTE = 60_000
/** Counted every hour, give or take: later than this, it says nothing of now. */
const GOOD_FOR = 65 * MINUTE
const LIMIT = `${SLOW_MS / 1000} seconds, or ${SLOW_FIRST_MS / 1000} as the first page of a window`
const LIMIT_ZH = `站内点开超过 ${SLOW_MS / 1000} 秒，或第一次打开超过 ${SLOW_FIRST_MS / 1000} 秒`

const MEANS = {
  slow: {
    title: 'slow', tone: 'alert', affects: 'Whoever opens it. They wait.',
    why: `More than half of its last ${LATEST} openings took over ${LIMIT}.`,
    zh: `有一页很慢：最近 ${LATEST} 次打开，超过一半${LIMIT_ZH}`,
    read: '.claude/rules/portal-wide/speed.md',
    look: '自己量：这一页向资料库问了几次、哪一个 function 最久（pg_stat_statements、EXPLAIN）、有没有一个等一个地问。也看开始之前有什么刚上线。改之前和改之后都量一次。',
  },
  every: {
    title: 'slow', tone: 'alert', affects: 'Everybody. They wait.',
    why: `More than half of the last ${LATEST_OF_ALL} openings, of all pages together, took over ${LIMIT}.`,
    zh: `每一页都很慢：最近 ${LATEST_OF_ALL} 次打开，超过一半${LIMIT_ZH}`,
    read: '.claude/rules/portal-wide/speed.md',
    look: '每一页都慢，通常不是哪一页的问题。先查资料库忙不忙（pg_stat_activity、pg_stat_statements）、Vercel 和 Supabase 的 status、每一页都会问的 current_caller()。也看开始之前有什么刚上线。',
  },
  crashed: {
    title: 'breaks in the browser', tone: 'danger', affects: 'Whoever opens it, or presses something on it. They see that the page did not load.',
    why: `It broke ${CRASHES} times or more within a day, in people’s own browsers.`,
    zh: `有一页在浏览器里坏掉：一天里至少 ${CRASHES} 次，大家看到的是这一页没有打开`,
    read: 'src/lib/page-crash.ts',
    look: '自己查证原因：坏在浏览器里，Vercel 的 log 多半没有。看这一页的 client component（打开时，和按下去之后），开始之前有什么刚上线。用 Playwright 打开，看 console，先重现再改。',
  },
  frame: {
    title: 'breaks in the browser', tone: 'danger', affects: 'Everybody. They see that the page did not load, wherever they go.',
    why: 'Many pages broke within a day, in people’s own browsers. Likely it is what stands around them all: a menu, a bar, a shell.',
    zh: '很多页一起在浏览器里坏掉，大家看到的是这一页没有打开',
    read: 'src/app/global-error.tsx',
    look: '很多页一起坏，多半不是哪一页的问题，是每一页外面都有的（menu、bar、shell、layout）。查开始之前有什么刚上线。用 Playwright 打开几页，看 console，先重现再改。',
  },
} as const
const meansOf = ({ step, code }: { step: string | null; code: string | null }) => {
  const all = step === EVERY_PAGE
  return code === 'crashed' ? (all ? MEANS.frame : MEANS.crashed) : code !== 'slow' ? null : all ? MEANS.every : MEANS.slow
}

const full = (at: number) => officeTime(at).format('D MMM YYYY HH:mm')
const TO_DO = [{ words: 'Copy the prompt and paste it into the terminal', href: null }]
/** What Copy prompt copies, in Chinese as the others. */
const promptOf = (zh: string, facts: readonly string[], read: string, look: string) => [
  `Venture ${zh}`, '', ...facts, '', '请做：', `1. 先读 CLAUDE.md、.claude/rules/portal-wide/system-health.md 和 ${read}。`, `2. ${look}`,
  '3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。',
  '4. 改 production 资料库（index、function、设定）或 env 之前，先停下来问我。',
  '', '最后用华文告诉我：真正的原因、改了什么、怎样证明好了、还要我按什么。',
].join('\n')

/** The pages that break, and those that are slow; the longest first. And that nobody counts them any more, though the hourly job runs. */
export function pageFixes({ jobs, troubles }: Said, at: number, today: number): Fix[] {
  const job = jobs.find(j => j.job === PAGES)
  const wrong = troubles.filter(t => t.job === PAGES && t.to === null).sort((a, b) => a.from - b.from).flatMap((t): Fix[] => {
    const means = meansOf(t)
    if (!means) return []
    const { title, tone, affects, why, zh, read, look } = means
    const name = t.name ?? t.step!
    const note = job?.links.find(l => l.key === t.step)?.note ?? null
    return [{
      key: `trouble-${t.id}`, title: `${name}: ${title}`, chip: `Since ${stamp(t.from, today)}`, tone, since: t.from, why: [why], affects, press: TO_DO,
      evidence: note ? [{ what: 'Measured', words: note }] : [],
      prompt: promptOf(zh, [
        ...(t.step === EVERY_PAGE ? [] : [`哪一页：${name}`]), `第一次看到：${full(t.from)}（马来西亚时间）`, `到 ${full(at)} 为止还没好。先查现在好了没有。`,
        ...(note ? ['', `证据（大家真的打开它的时候，浏览器自己记的）：${note}`] : []),
      ], read, look),
    }]
  })
  const late = jobs.find(j => j.job === 'hourly')?.late === null ? job?.late ?? null : null
  return late === null ? wrong : [...wrong, {
    key: 'pages', title: 'Pages: not counted', chip: job!.came === null ? 'Not yet' : `Last count ${stamp(job!.came, today)}`, tone: 'alert', since: late,
    why: ['The hourly job ran, and did not say how long the pages took.'], affects: 'This page alone: a slow page, or one that breaks in the browser, is not seen.', press: TO_DO, evidence: [],
    prompt: promptOf('每小时数一次「哪一页慢」，没有报到', [`从 ${full(late)}（马来西亚时间）开始，到 ${full(at)} 为止。每小时的工作本身有报到。先查现在好了没有。`],
      'src/lib/system-health/pages.ts', '自己查证原因：Vercel log 里 [pages] 开头的几行有错误代号，access_log 读不读得到。'),
  }]
}

/** What was slow or broke, and is well again. Counted once an hour, it was so for as long at the least. */
export function pageHistory(troubles: readonly Trouble[]): { id: number; from: number; to: number; what: string; why: string; long: 'least' }[] {
  return troubles.flatMap(t => {
    const means = t.job === PAGES && t.to !== null ? meansOf(t) : null
    return means ? [{ id: t.id, from: t.from, to: t.to!, what: t.name ?? t.step!, why: means.why, long: 'least' as const }] : []
  })
}

export type PageState = 'well' | 'slow' | 'crashed' | 'unknown'
/** Every page together, then what is wrong, then the slowest: as the report has them. An old count says nothing of now. */
export function pageRows(said: Said | null, known: boolean, at: number): { key: string; name: string; state: PageState; note: string | null }[] {
  const job = said?.jobs.find(j => j.job === PAGES)
  const fresh = known && !!job?.came && job.late === null && at - job.came <= GOOD_FOR
  const rows = (job?.links ?? []).map(({ key, name, how, note }) => {
    const code = said!.troubles.find(t => t.job === PAGES && t.to === null && t.step === key)?.code ?? how
    // `skipped`: too few openings with a time to say anything of all of them.
    return { key, name, note, state: (!fresh || code === 'skipped' ? 'unknown' : code === 'slow' || code === 'crashed' ? code : 'well') as PageState }
  })
  const order = (r: { key: string; state: PageState }) => (r.key === EVERY_PAGE ? 0 : r.state === 'crashed' ? 1 : r.state === 'slow' ? 2 : 3)
  return rows.sort((a, b) => order(a) - order(b))
}
