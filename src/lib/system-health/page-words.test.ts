import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVERY_PAGE, PAGES } from './page-list'
import { pageFixes, pageHistory, pageRows } from './page-words'
import { readSaid, type JobNow, type Said, type Trouble } from './reading'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, at) as Said
const MIN = 60_000
const SLOW = 'hr-costing-payroll-period'
const pages = (over: Partial<JobNow>, more: Partial<Said> = {}): Said => ({ ...said, jobs: said.jobs.map(j => (j.job === PAGES ? { ...j, ...over } : j)), ...more })
const wrong = (step: string, code: string, over: Partial<Trouble> = {}): Trouble => ({ id: 77, job: PAGES, step, from: at - 90 * MIN, to: null, times: 2, code, name: 'Payments · /payments', rang: false, ...over })

describe('a page', () => {
  it('that is slow is said with its name, since when, what slow is, and what was measured', () => {
    const [fix, ...none] = pageFixes(said, at, at)
    expect(none).toEqual([])
    expect(fix).toMatchObject({
      title: 'Payroll · /hr-costing/payroll/[period]: slow', chip: 'Since 10:01', tone: 'alert', affects: 'Whoever opens it. They wait.',
      why: ['More than half of its last 20 openings took over 3 seconds, or 6 as the first page of a window.'],
      evidence: [{ what: 'Measured', words: 'usually 4.2 s · 1 in 10 over 9.8 s · opened 31 times in 24 hours' }],
    })
    for (const words of ['Venture 有一页很慢：最近 20 次打开，超过一半站内点开超过 3 秒', '哪一页：Payroll · /hr-costing/payroll/[period]\n第一次看到：1 Jan 2027 10:01（马来西亚时间）\n到 1 Jan 2027 11:18 为止还没好。', '：usually 4.2 s', '.claude/rules/portal-wide/speed.md', '先停下来问我']) {
      expect(fix.prompt).toContain(words)
    }
  })

  it('that breaks in the browser comes as what it is, and every page slow at once as everybody’s', () => {
    const [crashed, every] = pageFixes({ ...said, troubles: [wrong(EVERY_PAGE, 'slow', { from: at - MIN, name: 'Every page' }), wrong('payments', 'crashed')] }, at, at)
    expect(crashed.affects).toContain('or presses something on it')
    expect([crashed.title, crashed.tone, crashed.evidence]).toEqual(['Payments · /payments: breaks in the browser', 'danger', []])
    expect(crashed.prompt).toContain('一天里至少 3 次')
    expect(crashed.prompt).not.toContain('证据')
    expect([every.title, every.affects]).toEqual(['Every page: slow', 'Everybody. They wait.'])
    expect(every.why[0]).toContain('the last 100 openings')
    expect(every.prompt).toMatch(/^Venture 每一页都很慢/)
    expect(every.prompt).not.toContain('哪一页：')
  })

  it('and many that break at once as what stands around them all', () => {
    const [fix] = pageFixes({ ...said, troubles: [wrong(EVERY_PAGE, 'crashed', { name: 'Every page' })] }, at, at)
    expect([fix.title, fix.tone, fix.affects]).toEqual(['Every page: breaks in the browser', 'danger', 'Everybody. They see that the page did not load, wherever they go.'])
    expect(fix.prompt).toMatch(/^Venture 很多页一起在浏览器里坏掉/)
    expect(fix.prompt).not.toContain('哪一页：')
  })

  it('of another job, or wrong in a way nobody here knows, is no card', () => {
    expect(pageFixes({ ...said, troubles: [wrong('payments', 'slow', { job: 'push' }), wrong('payments', 'melted'), wrong('payments', 'slow', { to: at })] }, at, at)).toEqual([])
  })

  it('that was wrong and is well again is History’s, for so long at the least', () => {
    expect(pageHistory([...said.troubles, wrong('payments', 'crashed', { to: at - MIN })])).toEqual([
      { id: 77, from: at - 90 * MIN, to: at - MIN, what: 'Payments · /payments', why: 'It broke 3 times or more within a day, in people’s own browsers.', long: 'least' },
    ])
  })
})

describe('the count itself', () => {
  it('that did not come, though the hourly job ran, is a card of its own; where that did not run either, it is the job’s', () => {
    const late = pages({ late: at - 40 * MIN }, { troubles: [] })
    expect(pageFixes(late, at, at)).toMatchObject([{ key: 'pages', title: 'Pages: not counted', chip: 'Last count 11:01', since: at - 40 * MIN, tone: 'alert' }])
    expect(pageFixes(late, at, at)[0].prompt).toContain('从 1 Jan 2027 10:38（马来西亚时间）开始，到 1 Jan 2027 11:18 为止')
    expect(pageFixes({ ...late, jobs: late.jobs.map(j => ({ ...j, late: at - 40 * MIN })) }, at, at)).toEqual([])
    expect(pageFixes(pages({ late: at - 40 * MIN, came: null }, { troubles: [] }), at, at)[0].chip).toBe('Not yet')
  })

  const row = (s: Said | null, known = true, now = at) => pageRows(s, known, now).map(r => [r.key, r.state])
  it('every page first, then what is wrong, then the rest as they came', () => {
    expect(row(said)).toEqual([[EVERY_PAGE, 'well'], [SLOW, 'slow'], ['payments', 'well']])
    expect(row({ ...said, troubles: [wrong('payments', 'crashed')] })).toEqual([[EVERY_PAGE, 'well'], ['payments', 'crashed'], [SLOW, 'slow']])
    expect(pageRows(said, true, at)[1].note).toContain('usually 4.2 s')
  })

  // "Well" stood beside "usually 9.0 s": of forty openings nothing had been said.
  it('where too few were measured, it is not known how all of them are', () => {
    const links = [{ key: EVERY_PAGE, name: 'Every page', how: 'skipped', note: 'usually 9.0 s' }]
    expect(pageRows(pages({ links }), true, at)).toEqual([{ key: EVERY_PAGE, name: 'Every page', state: 'unknown', note: 'usually 9.0 s' }])
    // What was wrong with it before is so still.
    expect(row(pages({ links }, { troubles: [wrong(EVERY_PAGE, 'slow')] }))).toEqual([[EVERY_PAGE, 'slow']])
  })

  it('says nothing of now where it is old, late, or the reading is', () => {
    for (const states of [row(said, false), row(said, true, at + 90 * MIN), row(pages({ late: at }))]) expect(states.map(([, s]) => s)).toEqual(['unknown', 'unknown', 'unknown'])
    expect(row(null, false)).toEqual([])
  })
})
