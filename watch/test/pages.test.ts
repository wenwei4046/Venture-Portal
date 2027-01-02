import { beforeEach, describe, expect, it, vi } from 'vitest'
import { knock, sign, throughAccess } from './access'
import report from './pages-report.sample.json'
import { makePhone, makeWorld, MIN, T0, type World } from './world'

// How long Venture's pages take to open, counted by the portal once an hour and told as one more job whose steps are the pages.

const CLAUDE = 'the-hourly-reading.access'
const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_CLIENT_ID: CLAUDE, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
})

const token = (common_name = PORTAL) => sign({ common_name, sub: '' }, FEED)
const at = (minute: number) => T0 + minute * MIN
const hand = async (body: object, now: number) => {
  vi.spyOn(Date, 'now').mockReturnValue(now)
  return (await knock(w, '/feed/jobs', await token(), { method: 'POST', body: JSON.stringify({ every: { pages: 60 }, ...body }) })).status
}
/** So many minutes after T0: what is not named is well. */
const count = async (minute: number, how: Record<string, string> = {}, once: string[] = []) => {
  const steps = { 'every-page': 'ok', payments: 'ok', ...how }
  expect(await hand({ job: 'pages', began: at(minute), ms: 300, steps, once, names: Object.fromEntries(Object.keys(steps).map((key) => [key, `Name of ${key}`])), notes: { payments: `${minute} s` } }, at(minute) + 300)).toBe(204)
}
interface Said {
  jobs: { job: string; links: { key: string; how: string; note: string | null }[] }[]
  troubles: { step: string; from: number; to: number | null; times: number; code: string; rang: boolean }[]
}
const told = async (minute: number, who = PORTAL) => {
  vi.spyOn(Date, 'now').mockReturnValue(at(minute))
  return (await (await knock(w, '/feed', await token(who))).json()) as Said & { jobs: { wrong: Record<string, unknown>[] } }
}

describe('the pages', () => {
  // The same file is what the portal says (src/lib/system-health/pages.test.ts): neither half changes alone.
  it('the sample both halves are held to is taken, each by its name and with what was measured of it', async () => {
    expect(await hand(report, report.began + 300)).toBe(204)
    const { jobs, troubles } = await told((report.began - T0) / MIN + 1)
    const names: Record<string, string> = report.names, steps: Record<string, string> = report.steps, notes: Record<string, string> = report.notes
    expect(jobs[0]!.links).toEqual(Object.keys(names).map((key) => ({ key, name: names[key], how: steps[key], note: notes[key], well: steps[key] === 'ok' ? report.began : null })))
    // What breaks is one at once. What is slow must be so an hour later too.
    expect(troubles.map((t) => [t.step, t.code])).toEqual([['marketing-calendar', 'crashed']])
  })

  it('slow twice in a row is a problem, until it is well; opened too seldom to say, it stays as it was', async () => {
    await count(0, { payments: 'slow' })
    expect((await told(1)).troubles).toEqual([])
    await count(60, { payments: 'slow' })
    await count(120, { payments: 'skipped' })
    expect((await told(121)).troubles).toMatchObject([{ step: 'payments', from: at(0), to: null, times: 2, code: 'slow', rang: false }])
    await count(180)
    expect((await told(181)).troubles).toMatchObject([{ to: at(180) }])
  })

  it('what is measured is the last count’s, and is words of one line', async () => {
    await count(0)
    await count(60)
    expect((await told(61)).jobs[0]!.links.map((l) => l.note)).toEqual([null, '60 s'])
    const good = { job: 'pages', began: at(120), ms: 300, steps: { payments: 'ok' }, names: { payments: 'Payments' } }
    for (const note of ['', 'x'.repeat(81), 'two\nlines', '<b>', 7, null]) expect(await hand({ ...good, notes: { payments: note } }, at(120)), String(note)).toBe(400)
    for (const notes of [null, [], { another: 'its own' }]) expect(await hand({ ...good, notes }, at(120)), JSON.stringify(notes)).toBe(400)
  })

  it('no phone rings, and Claude is told', async () => {
    await w.accepted(await makePhone())
    await count(0, { payments: 'crashed' }, ['payments'])
    await w.minutes(5)
    expect(w.rang).toEqual([])
    expect((await told(6, CLAUDE)).jobs.wrong).toMatchObject([{ job: 'pages', step: 'payments', name: 'Name of payments', code: 'crashed', rang: false, new: true }])
  })
})
