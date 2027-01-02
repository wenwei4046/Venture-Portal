import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JOBS } from './job-list'
import { jobFixes, jobHistory, jobRows, next, pace, took } from './job-words'
import { readSaid, type JobNow, type Said, type Trouble } from './reading'
import { toFix } from './to-fix'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, at) as Said
const MIN = 60_000
const job = (key: string, over: Partial<JobNow> = {}): JobNow => ({ ...said.jobs.find(j => j.job === key)!, wrong: 0, late: null, ...over })
const trouble = (over: Partial<Trouble>): Trouble => ({ id: 1, job: 'hourly', step: 'terms', from: at - 120 * MIN, to: null, times: 3, code: '42883', name: null, rang: false, ...over })
const fixes = (jobs: JobNow[], troubles: Trouble[] = []) => jobFixes({ ...said, jobs, troubles }, at, at)

describe('a job nothing is heard of', () => {
  it('is said with when it last was, whom it touches if it does not run, and a prompt that names its route', () => {
    const [fix] = fixes([job('push', { came: at - 40 * MIN, late: at - 35 * MIN })])
    expect(fix).toMatchObject({
      title: 'Phone notifications: no report', chip: 'Last one 10:38', since: at - 35 * MIN, tone: 'alert',
      affects: 'If it does not run: Everybody with the app. What the portal tells their phones comes late, or never.',
      why: [expect.stringMatching(/^Possibly /)],
      evidence: [{ what: 'Phone notifications', words: 'runs every 5 minutes · last report 10:38' }],
    })
    expect(fix.prompt).toContain('工作：/api/push-flush，每 5 分钟跑一次\n开始：1 Jan 2027 10:43（马来西亚时间）\n到 1 Jan 2027 11:18 为止还没好。')
    expect(fix.prompt).toContain('最后一次报到 1 Jan 2027 10:38')
    expect(fix.prompt).toContain('src/app/api/push-flush/route.ts')
  })

  it('one that never did says so', () => {
    const [fix] = fixes([job('hourly', { came: null, began: null, late: at - 30 * MIN })])
    expect(fix).toMatchObject({ title: 'Hourly work: no report', chip: 'None yet' })
    expect(fix.prompt).toContain('从来没有报到过')
  })

  it('what its steps did before is not said beside it', () => {
    expect(fixes([job('hourly', { late: at - 30 * MIN })], [trouble({})]).map(f => f.title)).toEqual(['Hourly work: no report'])
  })
})

describe('a step that keeps failing', () => {
  it('is said by its own name, with what the code means and whom it touches', () => {
    const [fix] = fixes([job('hourly')], [trouble({})])
    expect(fix).toMatchObject({
      key: 'trouble-1', title: 'Probation and contract ends: failing', chip: '3 times in a row', since: at - 120 * MIN,
      why: ['The database has no such function.'], affects: 'HR. Nobody is reminded of an end that comes near.',
      evidence: [{ what: 'Hourly work', words: 'runs every hour · last ran 11:00 · code 42883' }],
    })
    for (const words of ['Venture 的定时工作坏了：试用期或合约快到期，提醒 HR', '坏的小步：terms', '连续失败 3 次，工作最后一次跑 1 Jan 2027 11:00，代号 42883']) expect(fix.prompt).toContain(words)
  })

  it('a code nobody has words for is said as it is, and none at all sends to the log', () => {
    const why = (code: string | null) => fixes([job('hourly')], [trouble({ code })])[0].why
    expect(why('22P02')).toEqual(['The error was 22P02.'])
    for (const none of ['failed', null]) expect(why(none)).toEqual(['It gave no code. Vercel’s log may say more.'])
  })

  it('the longest comes first, after what nothing is heard of; what is over, or has a name nobody knows here, is not to be fixed', () => {
    const list = fixes([job('hourly'), job('push', { late: at - 5 * MIN })], [
      trouble({ id: 1, step: 'leave', from: at - 60 * MIN }), trouble({ id: 2, step: 'terms', from: at - 180 * MIN }), trouble({ id: 3, step: 'files', to: at }), trouble({ id: 4, step: 'gone' }), trouble({ id: 5, job: 'gone' }),
    ])
    expect(list.map(f => f.title)).toEqual(['Phone notifications: no report', 'Probation and contract ends: failing', 'Leave that has begun: failing'])
  })
})

describe('what is tried once', () => {
  it('says that the last try failed, and where to put right by hand what it left', () => {
    const [fix] = fixes([job('follow-ups')], [trouble({ job: 'follow-ups', step: 'follow-ups-sent', times: 1, code: 'refused' })])
    expect(fix).toMatchObject({ title: 'Lead follow-ups: failing', chip: 'The last try failed', why: ['Not one of them went.'] })
    expect(fix.press.map(p => p.words)).toEqual([expect.stringMatching(/^Lead View › Reply rules › Follow-up/), 'Copy the prompt and paste it into the terminal'])
  })
})

describe('a job that fails as a whole', () => {
  const steps = Object.keys(JOBS.hourly.steps)
  const all = (n: number) => steps.slice(0, n).map((step, i) => trouble({ id: i + 1, step, from: at - (200 - i) * MIN, code: i ? 'not-reached' : 'PGRST002' }))

  // With the key gone it did nothing at all, every hour: nineteen cards, or as it was before, none.
  it('is one card, with each reason once, and every step in the prompt', () => {
    const [fix, ...more] = fixes([job('hourly')], all(19))
    expect(more).toEqual([])
    expect(fix).toMatchObject({
      title: 'Hourly work: failing', chip: '19 of 19 steps', since: at - 200 * MIN, affects: 'Salespeople, HR and Marketing. Nobody is reminded of anything, and nothing old is cleared.',
      why: ['The database could not be reached.', 'The job broke off, or ran out of time, before it came to this.'],
    })
    expect(fix.prompt).toContain('19 小步里有 19 步失败')
    for (const step of steps) expect(fix.prompt).toContain(step)
  })

  it('of four of them it says whom those four touch; three stay three cards', () => {
    const [four] = fixes([job('hourly')], all(4))
    expect(four.chip).toBe('4 of 19 steps')
    expect(four.affects).toContain('Salespeople. Nobody is told of a customer who waits, or of tomorrow’s visits.')
    expect(four.affects).not.toContain('nothing old is cleared')
    // Nobody is not named beside somebody.
    expect(four.affects).not.toContain('Nobody today')
    expect(fixes([job('hourly')], all(3))).toHaveLength(3)
  })
})

describe('among what is to be fixed', () => {
  it('a job comes after what is down', () => {
    expect(toFix({ at, state: 'said', said }, null, '').map(f => f.title)).toEqual(['Database is down', 'Carres · Messenger: cut off', '2990 orders: nothing came', 'Messenger and Instagram chats: failing'])
  })
})

describe('how each job stands', () => {
  const states = (jobs: JobNow[], troubles: Trouble[] = [], known = true) => Object.fromEntries(jobRows({ ...said, jobs, troubles }, known, at).map(r => [r.key, r.state]))

  it('is every job there is, in one order, whatever the watch has heard of', () => {
    expect(jobRows(null, false, at).map(r => [r.name, r.state])).toEqual([
      ['Phone notifications', 'unknown'], ['Showroom sheets', 'unknown'], ['Lead View messages', 'unknown'], ['Lead follow-ups', 'unknown'], ['The Conts orders', 'unknown'], ['Hourly work', 'unknown'],
    ])
    const well = job('push')
    expect(states([
      well, job('sheets', { late: at - MIN }), job('chats', { wrong: 1 }),
      job('conts-orders', { wrong: 1 }), job('hourly', { came: null, began: null }),
    ], [trouble({ job: 'chats', step: 'chats' })])).toEqual({ push: 'well', sheets: 'late', chats: 'failing', 'follow-ups': 'none', 'conts-orders': 'missed', hourly: 'none' })
    expect(states([well], [], false).push).toBe('unknown')
  })

  it('says when it is next due, by the minute its last run began in', () => {
    const began = Date.UTC(2027, 0, 1, 3, 4, 31)
    expect(next(began, 5)).toBe(Date.UTC(2027, 0, 1, 3, 9))
    const row = (over: Partial<JobNow>, now = began) => jobRows({ ...said, jobs: [job('push', { began, came: began, ...over })] }, true, now)[0]
    expect([row({}).next, row({ late: at }).next]).toEqual([next(began, 5), null])
  })

  // After a long outage a job has its time anew; but what it did hours before says nothing of now.
  it('once its next run is overdue it is not well by its last, though nobody blames it yet', () => {
    const came = Date.UTC(2027, 0, 1, 3, 0, 40)
    const how = (key: string, minutes: number) => jobRows({ ...said, jobs: [job(key, { began: came, came })] }, true, came + minutes * MIN).find(r => r.key === key)!
    expect([how('push', 10).state, how('push', 10.1).state, how('hourly', 65).state, how('hourly', 66).state]).toEqual(['well', 'due', 'well', 'due'])
    expect([how('push', 10).next, how('push', 11).next]).toEqual([next(came, 5), null])
  })

  it('in words', () => {
    expect([pace(5), pace(60), pace(90), pace(1440)]).toEqual(['every 5 minutes', 'every hour', 'every 90 minutes', 'every 24 hours'])
    expect([took(400), took(2100), took(41_000), took(89_400), took(240_000)]).toEqual(['0.4 s', '2.1 s', '41 s', '89 s', '4 min'])
  })
})

describe('what went wrong before', () => {
  it('is what is over, the latest first, by names that are still known', () => {
    expect(jobHistory(said.troubles).map(t => [t.what, t.to - t.from, t.why])).toEqual([['Phone notifications', 15 * MIN, 'The database had no connection free.']])
    const over = [trouble({ id: 1, step: null, to: at }), trouble({ id: 2, from: at - 10 * MIN, to: at }), trouble({ id: 3, step: 'gone', to: at }), trouble({ id: 4 })]
    expect(jobHistory(over).map(t => [t.id, t.what, t.why])).toEqual([[2, 'Probation and contract ends', 'The database has no such function.'], [1, 'Hourly work', 'No report came. Possibly it did not run.']])
  })
})
