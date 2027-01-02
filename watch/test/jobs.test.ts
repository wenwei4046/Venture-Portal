import { beforeEach, describe, expect, it, vi } from 'vitest'
import { enough, patience } from '../src/jobs'
import { knock, sign, throughAccess } from './access'
import report from './job-report.sample.json'
import { everythingKept, late, makePhone, makeWorld, MIN, T0, WELL, type World } from './world'

// Venture's own work on a clock: each job says, once it has run, how its steps went. What the watch makes of it, and who may say so.

const CLAUDE = 'the-hourly-reading.access'
const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
/** As the portal has them: one every five minutes, one every hour. */
const LIST = { push: 5, hourly: 60 }
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_CLIENT_ID: CLAUDE, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
})

const token = (common_name = PORTAL) => sign({ common_name, sub: '' }, FEED)
const clock = (at: number) => vi.spyOn(Date, 'now').mockReturnValue(at)
const hand = async (body: unknown, at = w.now, jwt?: string | null) => {
  clock(at)
  return (await knock(w, '/feed/jobs', jwt === undefined ? await token() : jwt, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })).status
}
/** A job that began so many minutes after T0, and took two seconds. */
const ran = async (job: string, minute: number, steps: Record<string, string> = { send: 'ok' }, every: Record<string, number> = LIST, once: string[] = []) => {
  const began = T0 + minute * MIN
  expect(await hand({ job, began, ms: 2000, steps, once, every }, began + 2000)).toBe(204)
}
/** The same again, every five minutes, so many times. */
const often = async (from: number, times: number, steps?: Record<string, string>) => {
  for (let i = 0; i < times; i++) await ran('push', from + i * 5, steps)
}

interface Said {
  jobs: { job: string; every: number; came: number | null; began: number | null; ms: number | null; wrong: number | null; failing: string[]; links: unknown[]; late: number | null }[]
  troubles: { id: number; job: string; step: string | null; from: number; to: number | null; times: number | null; code: string | null; name: string | null; rang: boolean }[]
}
/** What the portal's page is told, so many minutes after T0. */
async function told(minute: number): Promise<Said> {
  clock(T0 + minute * MIN)
  const { jobs, troubles } = (await (await knock(w, '/feed', await token())).json()) as Said
  return { jobs, troubles }
}
const job = async (name: string, minute: number) => (await told(minute)).jobs.find((j) => j.job === name)
const at = (minute: number, ms = 0) => T0 + minute * MIN + ms
/** What the watch counts of a job's steps. */
const counted = async (name: string) => JSON.parse((await w.env.DB.prepare('SELECT failing FROM jobs WHERE job = ?').bind(name).first<string>('failing'))!) as Record<string, { times: number; since: number; code: string }>

describe('the door of /feed/jobs', () => {
  const good = () => ({ job: 'push', began: w.now, ms: 2000, steps: { send: 'ok' }, every: LIST })

  it('opens to the portal’s token alone: not to Claude’s, which only reads, nor to the owner’s sign-in', async () => {
    const before = await everythingKept(w.env.DB)
    const shut = [null, 'nonsense', await token(CLAUDE), await token('another-token.access'), await sign({ common_name: PORTAL, sub: '' }, 'the-status-page'), await sign({ email: 'owner@example.com' }, FEED)]
    for (const jwt of shut) expect(await hand(good(), w.now, jwt)).toBe(403)
    expect(await everythingKept(w.env.DB)).toBe(before)
    expect(await hand(good())).toBe(204)
    expect(await everythingKept(w.env.DB)).not.toBe(before)
  })

  it('takes a report and nothing else, and is shut where the watch does not know the portal', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'HEAD']) expect((await knock(w, '/feed/jobs', await token(), { method })).status).toBe(405)
    const env = { ...w.env, FEED_AUD: undefined }
    expect((await knock(w, '/feed/jobs', await token(), { method: 'POST', body: JSON.stringify(good()) }, env)).status).toBe(503)
  })

  it('a report that is none is refused, and nothing of it is kept', async () => {
    const before = await everythingKept(w.env.DB)
    const over = (o: object) => ({ ...good(), ...o })
    const none = [
      '', 'null', '[]', '{', '"push"', {}, over({ job: undefined }), over({ job: 'Push' }), over({ job: 'sheets' }),
      over({ began: w.now - 61 * MIN }), over({ began: w.now + 2 * MIN }), over({ began: 1.5 }), over({ began: String(w.now) }), over({ ms: -1 }), over({ ms: 61 * MIN }),
      over({ steps: undefined }), over({ steps: {} }), over({ steps: ['ok'] }), over({ steps: { 'Send now': 'ok' } }), over({ steps: { send: null } }),
      // An error's words, which a code never is.
      over({ steps: { send: 'duplicate key value violates "customers_phone_key"' } }), over({ steps: { send: 'a@b.com' } }), over({ steps: { send: '' } }), over({ steps: { send: 'x'.repeat(41) } }),
      over({ steps: Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`s${i}`, 'ok'])) }),
      over({ every: undefined }), over({ every: {} }), over({ every: { push: 0 } }), over({ every: { push: 5.5 } }), over({ every: { push: 5, '<b>': 5 } }),
      over({ words: 'x'.repeat(20_000) }), over({ once: 'send' }), over({ once: ['another'] }), over({ once: [7] }),
    ]
    for (const body of none) expect(await hand(body), JSON.stringify(body)).toBe(400)
    expect(await everythingKept(w.env.DB)).toBe(before)
  })
})

describe('what is kept of a run', () => {
  // The same file is what the portal's own test says (src/lib/system-health/check-in.test.ts): neither half changes alone.
  it('takes the sample both halves are held to', async () => {
    expect(await hand(report, report.began + report.ms)).toBe(204)
    const { jobs } = await told((report.began - T0) / MIN + 1)
    expect(jobs.map((j) => [j.job, j.every])).toEqual(Object.entries(report.every).sort())
    expect(jobs[0]).toMatchObject({ job: 'chats', began: report.began, ms: 21_000, wrong: 1 })
    expect(await counted('chats')).toMatchObject({ chats: { times: 1, code: '57014' } })
  })

  it('when it came, when it began, how long it took and how many of its steps went wrong', async () => {
    await ran('hourly', 0, { 'crm-due': 'ok', 'conts-skus': 'skipped', 'ads-due': 'timeout' })
    expect(await told(1)).toEqual({
      jobs: [
        { job: 'hourly', every: 60, came: at(0, 2000), began: at(0), ms: 2000, wrong: 1, failing: ['ads-due'], links: [], late: null },
        // Named, and not heard of yet.
        { job: 'push', every: 5, came: null, began: null, ms: null, wrong: null, failing: [], links: [], late: null },
      ],
      troubles: [],
    })
  })

  it('the list is the portal’s, as each report brings it: a job that is new, gone, or at another pace', async () => {
    await often(0, 3, { send: '57014' })
    expect((await told(11)).troubles).toHaveLength(1)
    await ran('hourly', 12, { 'crm-due': 'ok' }, { hourly: 30, sheets: 5 })
    const { jobs, troubles } = await told(13)
    expect(jobs.map((j) => [j.job, j.every])).toEqual([['hourly', 30], ['sheets', 5]])
    // What was wrong with the one that is gone is over.
    expect(troubles).toMatchObject([{ job: 'push', to: at(12, 2000) }])
  })

  it('one that began before the last it told of says nothing: Vercel may hand a job over twice, or late', async () => {
    await ran('push', 5)
    const before = await everythingKept(w.env.DB)
    await ran('push', 5, { send: '57014' })
    await ran('push', 0, { send: '57014' })
    expect(await everythingKept(w.env.DB)).toBe(before)
  })
})

describe('a step that goes wrong', () => {
  it('three times in a row where it runs every five minutes, and it is a problem; one good run, and it is over', async () => {
    expect([enough(5), enough(60)]).toEqual([3, 2])
    await often(0, 1)
    await often(5, 2, { send: 'timeout' })
    expect(await told(11)).toMatchObject({ jobs: [{}, { wrong: 1 }], troubles: [] })
    expect(await counted('push')).toMatchObject({ send: { times: 2, since: at(5), code: 'timeout' } })
    await often(15, 3, { send: '57014' })
    expect((await told(26)).troubles).toEqual([{ id: 1, job: 'push', step: 'send', from: at(5), to: null, times: 5, code: '57014', name: null, rang: false }])
    await often(30, 1)
    expect(await told(31)).toMatchObject({ jobs: [{}, { wrong: 0 }], troubles: [{ id: 1, from: at(5), to: at(30), times: 5 }] })
    expect(await counted('push')).toEqual({})
    // And it begins to count again.
    await often(35, 2, { send: 'timeout' })
    expect((await told(41)).troubles).toHaveLength(1)
    await often(45, 1, { send: 'timeout' })
    expect((await told(46)).troubles).toMatchObject([{ id: 2, from: at(35), to: null }, { id: 1 }])
  })

  it('twice in a row where it runs every hour; and each step for itself', async () => {
    await ran('hourly', 0, { 'crm-due': '42883', 'ads-due': 'ok' })
    await ran('hourly', 60, { 'crm-due': '42883', 'ads-due': 'timeout' })
    expect((await told(61)).troubles).toMatchObject([{ step: 'crm-due', times: 2, to: null }])
    await ran('hourly', 120, { 'crm-due': 'ok', 'ads-due': 'timeout' })
    expect((await told(121)).troubles).toMatchObject([{ step: 'ads-due', from: at(60), to: null }, { step: 'crm-due', from: at(0), to: at(120) }])
  })

  // Vercel may hand a job over twice, and seconds apart: one hiccup of the hourly one was a problem at once.
  it('a run handed over twice counts once, and is well if either was', async () => {
    await ran('hourly', 0, { 'ad-status': 'no-answer' })
    await ran('hourly', 0.01, { 'ad-status': 'no-answer' })
    expect((await told(1)).troubles).toEqual([])
    await ran('hourly', 60, { 'ad-status': 'no-answer' })
    expect((await told(61)).troubles).toMatchObject([{ step: 'ad-status', times: 2, to: null }])
    await ran('hourly', 60.01, { 'ad-status': 'ok' })
    expect((await told(61)).troubles).toMatchObject([{ step: 'ad-status', to: at(60.01) }])
  })

  // A reminder is sent once: refused at ten, it is not tried at five past, and by then there was "nothing wrong".
  it('one that tries each thing once is a problem at its first failure, and until something goes: that there was nothing to do says nothing', async () => {
    const reminders = (minute: number, how: string) => ran('push', minute, { send: how, due: 'ok' }, LIST, ['send'])
    await reminders(0, 'refused')
    expect((await told(1)).troubles).toMatchObject([{ step: 'send', from: at(0), to: null, times: 1, code: 'refused' }])
    for (const minute of [5, 10, 15, 20]) await reminders(minute, 'skipped')
    expect((await told(21)).troubles).toMatchObject([{ step: 'send', to: null, times: 1 }])
    await reminders(25, 'ok')
    expect((await told(26)).troubles).toMatchObject([{ step: 'send', to: at(25) }])
  })

  it('and where nothing comes that would prove it well again, it is told for a day', async () => {
    const reminders = (minute: number, how: string) => ran('push', minute, { send: how }, LIST, ['send'])
    const card = async (minute: number) => (await told(minute)).troubles.find((t) => t.step === 'send')
    await reminders(0, 'refused')
    for (const minute of [700, 1435]) await reminders(minute, 'skipped')
    expect(await card(1436)).toMatchObject({ to: null })
    await reminders(1440, 'skipped')
    expect(await card(1441)).toMatchObject({ from: at(0), to: at(0) })
    expect(await counted('push')).toEqual({})
  })

  it('two reports at once open one thing once, and one good run ends it', async () => {
    await often(0, 2, { send: 'timeout' })
    clock(at(10.1))
    const jwt = await token()
    const both = [10, 10.05].map((minute) => knock(w, '/feed/jobs', jwt, { method: 'POST', body: JSON.stringify({ job: 'push', began: at(minute), ms: 1, steps: { send: 'timeout' }, every: LIST }) }))
    expect((await Promise.all(both)).map((r) => r.status)).toEqual([204, 204])
    expect((await told(11)).troubles).toHaveLength(1)
    await often(15, 1)
    expect((await told(16)).troubles).toMatchObject([{ to: at(15) }])
  })

  it('one the job did not come to is neither well nor wrong', async () => {
    await often(0, 2, { send: 'timeout' })
    await often(10, 2, { send: 'skipped' })
    expect((await told(16)).troubles).toEqual([])
    await often(20, 1, { send: 'timeout' })
    expect((await told(21)).troubles).toMatchObject([{ from: at(0), times: 3 }])
  })

  // Three runs refused; then somebody's own write pushed what was left, and the job had nothing to send: the card stood for days.
  it('what is tried again and is not there to do any more has been done: three runs without it, and it is over with the last that went wrong', async () => {
    await often(0, 3, { send: 'refused' })
    await often(15, 2, { send: 'skipped' })
    expect((await told(21)).troubles).toMatchObject([{ step: 'send', to: null }])
    await often(25, 1, { send: 'skipped' })
    expect((await told(26)).troubles).toMatchObject([{ step: 'send', from: at(0), to: at(10) }])
    // While it is still there, every other run has it: a refused notice waits five minutes.
    for (const from of [30, 40, 50, 60]) await ran('push', from, { send: 'refused' }).then(() => ran('push', from + 5, { send: 'skipped' }))
    expect((await told(66)).troubles).toMatchObject([{ from: at(30), to: null, times: 4 }, {}])
  })

  it('one the job no longer has is over', async () => {
    await often(0, 3, { send: 'timeout', old: 'timeout' })
    await ran('push', 15, { send: 'timeout' })
    expect(Object.keys(await counted('push'))).toEqual(['send'])
    expect(await told(16)).toMatchObject({ troubles: [{ step: 'send', to: null }, { step: 'old', to: at(15, 2000) }] })
  })
})

describe('a job that does not come', () => {
  it('is late once it has been waited for three times, and since when it should have come; once it is there again, that is kept', async () => {
    expect([patience(5), patience(60)]).toEqual([15 * MIN, 90 * MIN])
    await ran('push', 0)
    expect((await job('push', 15))!.late).toBeNull()
    expect(await told(16)).toMatchObject({ jobs: [{}, { job: 'push', late: at(5, 2000) }], troubles: [] })
    await ran('push', 40)
    expect(await told(41)).toMatchObject({ jobs: [{}, { late: null }], troubles: [{ job: 'push', step: null, from: at(5, 2000), to: at(40), times: null, code: null }] })
  })

  it('an hourly one after an hour and a half', async () => {
    await ran('hourly', 0)
    expect((await job('hourly', 90))!.late).toBeNull()
    expect((await job('hourly', 91))!.late).toBe(at(60, 2000))
  })

  it('one that never came since the portal named it is late too', async () => {
    await ran('push', 0)
    expect((await job('hourly', 89))!.late).toBeNull()
    expect((await job('hourly', 91))!.late).toBe(at(60, 2000))
  })
})

describe('while Venture itself is down', () => {
  it('nothing is late, nothing more is counted, and afterwards every job has its time anew', async () => {
    await ran('push', 0, { send: 'timeout' })
    w.answers.db = late
    await w.minutes(40)
    await often(5, 7, { send: 'PGRST002' })
    // Not counted, and not called well either.
    expect(await told(39)).toMatchObject({ jobs: [{ job: 'hourly', late: null }, { job: 'push', wrong: 1 }], troubles: [] })
    expect(await counted('push')).toMatchObject({ send: { times: 1, since: at(0), code: 'timeout' } })
    w.answers.db = WELL.db
    await w.minutes(3)
    // Back at 42. What is wrong still, is from then on.
    await often(45, 1, { send: 'PGRST002' })
    expect((await told(46)).troubles).toEqual([])
    await often(50, 1, { send: 'PGRST002' })
    expect((await told(51)).troubles).toMatchObject([{ step: 'send', times: 3, to: null }])
  })

  it('a job that could not come is not late for it, and that it did not is not kept', async () => {
    await ran('push', 0)
    w.answers.web = late
    await w.minutes(40)
    expect((await job('push', 39))!.late).toBeNull()
    w.answers.web = WELL.web
    await w.minutes(3)
    expect((await job('push', 56))!.late).toBeNull()
    await ran('push', 56)
    expect((await told(57)).troubles).toEqual([])
  })

  it('but one that stays away afterwards is', async () => {
    await ran('push', 0)
    w.answers.web = late
    await w.minutes(10)
    w.answers.web = WELL.web
    await w.minutes(19)
    expect((await job('push', 28))!.late).toBe(at(15))
  })

  // Both fell together, and only the database came back: for four hours nothing of any job was counted.
  it('each place by itself: with the sign-in still away, the database that is back holds nothing up', async () => {
    await ran('push', 0)
    w.answers.db = w.answers.auth = late
    await w.minutes(10)
    w.answers.db = WELL.db
    await w.minutes(20)
    expect((await job('push', 29))!.late).toBe(at(15))
    await often(30, 3, { send: '57014' })
    expect((await told(41)).troubles).toMatchObject([{ step: 'send', times: 3 }, { step: null }])
  })

  // Dead since 9:45, the hourly one was "well" for the time of a hiccup at 15:43 and an hour and a half after.
  it('one that was late before it began stays late, meanwhile and afterwards', async () => {
    await ran('push', 0)
    await w.minutes(30)
    expect((await job('push', 29))!.late).toBe(at(5, 2000))
    w.answers.db = late
    await w.minutes(5)
    expect((await job('push', 34))!.late).toBe(at(5, 2000))
    w.answers.db = WELL.db
    await w.minutes(3)
    expect((await job('push', 38))!.late).toBe(at(5, 2000))
    await ran('push', 40)
    expect((await told(41)).troubles).toMatchObject([{ step: null, from: at(5, 2000), to: at(40) }])
  })

  it('the sign-in alone holds nothing up: what fails then is counted, and what stays away is late', async () => {
    await ran('push', 0)
    w.answers.auth = late
    await w.minutes(30)
    expect((await job('push', 29))!.late).toBe(at(5, 2000))
    await often(30, 3, { send: '42501' })
    expect((await told(41)).troubles).toMatchObject([{ step: 'send', times: 3 }, { step: null }])
  })

  it('what it kept a job from says nothing of what was wrong before', async () => {
    await often(0, 3, { send: 'refused' })
    await w.minutes(12)
    w.answers.db = late
    await w.minutes(25)
    await often(15, 4, { send: 'skipped' })
    w.answers.db = WELL.db
    await w.minutes(3)
    await often(45, 2, { send: 'skipped' })
    expect((await told(51)).troubles).toMatchObject([{ step: 'send', to: null }])
    await often(55, 1, { send: 'skipped' })
    expect((await told(56)).troubles).toMatchObject([{ step: 'send', to: at(10) }])
  })

  it('what goes well meanwhile is over', async () => {
    await often(0, 3, { send: 'timeout' })
    w.answers.db = late
    await w.minutes(20)
    await often(15, 1)
    expect((await told(16)).troubles).toMatchObject([{ step: 'send', to: at(15) }])
  })
})

describe('while the watch itself stood still', () => {
  // Away for forty minutes, it wrote of every job that no report had come: they had all run.
  it('nobody is blamed for what it did not hear, and every job has its time anew', async () => {
    await w.minutes(10)
    await ran('push', 8)
    await w.work(at(50))
    expect((await job('push', 51))!.late).toBeNull()
    await ran('push', 53)
    expect((await told(54)).troubles).toEqual([])
  })

  it('nor where a job is there before its own first minute back', async () => {
    await w.minutes(10)
    await ran('push', 8)
    await ran('push', 50)
    expect((await told(50)).troubles).toEqual([])
  })

  it('but one that was late before, or stays away afterwards, is', async () => {
    await ran('push', 0)
    await w.minutes(20)
    await w.work(at(60))
    expect((await job('push', 61))!.late).toBe(at(5, 2000))
    await ran('hourly', 15)
    for (let minute = 61; minute < 170; minute++) await w.work(at(minute))
    expect((await job('hourly', 149))!.late).toBeNull()
    expect((await job('hourly', 151))!.late).toBe(at(120))
  })
})

describe('who is told', () => {
  const claude = async (minute: number) => {
    clock(T0 + minute * MIN)
    return ((await (await knock(w, '/feed', await token(CLAUDE))).json()) as { jobs: { wrong: { job: string; step: string | null; from: string; times: number | null; code: string | null; new: boolean }[] } }).jobs.wrong
  }

  it('Claude, once an hour: what is wrong now, and once only that it is new', async () => {
    await often(0, 3, { send: '57014' })
    expect(await claude(11)).toEqual([{ job: 'push', step: 'send', name: null, from: '2027-01-01T10:43:00+08:00', times: 3, code: '57014', rang: false, new: true }])
    await often(15, 12, { send: '57014' })
    expect(await claude(75)).toMatchObject([{ job: 'push', times: 15, new: false }])
    // Every job that does not come.
    expect(await claude(100)).toMatchObject([{ job: 'hourly', step: null, from: '2027-01-01T11:43:02+08:00', times: null, code: null, rang: false, new: true }, { job: 'push', step: null, new: true }, { job: 'push', step: 'send', new: false }])
    await often(105, 1)
    await ran('hourly', 106)
    expect(await claude(107)).toEqual([])
  })

  it('no phone rings', async () => {
    await w.accepted(await makePhone())
    await often(0, 4, { send: 'timeout' })
    await w.minutes(60)
    expect(w.rang).toEqual([])
  })

  it('the portal’s page: what goes on, and the latest fifty that are over', async () => {
    await ran('push', 0)
    await w.env.DB.prepare(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < 60)
      INSERT INTO job_troubles (job, step, started_at, opened_at, ended_at) SELECT 'push', 'send', i, i, i FROM k`).run()
    await w.env.DB.prepare(`INSERT INTO job_troubles (id, job, step, started_at, opened_at) VALUES (-1, 'push', 'send', 7, 7)`).run()
    const { troubles } = await told(1)
    expect(troubles).toHaveLength(51)
    expect([troubles[0]!.to, troubles[1]!.from, troubles[50]!.from]).toEqual([null, 60, 11])
  })
})
