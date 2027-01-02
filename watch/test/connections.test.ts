import { beforeEach, describe, expect, it, vi } from 'vitest'
import { knock, sign, throughAccess } from './access'
import report from './connections-report.sample.json'
import { everythingKept, late, makePhone, makeWorld, MIN, T0, WELL, type World } from './world'

// What Venture is connected to, told once an hour as one more job whose steps are the connections: their names, what the portal put right by
// itself, and the one thing of all the jobs a phone is told of — that customers cannot reach us through one.

const CLAUDE = 'the-hourly-reading.access'
const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
const PAGE = 'lead-page-1000001', CHATS = 'crm-page-1000003', ORDERS = 'orders-2990'
const NAMES: Record<string, string> = { [PAGE]: 'Carres · Messenger', [CHATS]: 'The Conts · Messenger', [ORDERS]: '2990 orders' }
const WHY = 'Meta 不再让我们用'
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_CLIENT_ID: CLAUDE, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
  await w.accepted(await makePhone())
})

const token = (common_name = PORTAL) => sign({ common_name, sub: '' }, FEED)
const clock = (at: number) => vi.spyOn(Date, 'now').mockReturnValue(at)
const at = (minute: number, ms = 0) => T0 + minute * MIN + ms
const hand = async (body: unknown, now: number) => {
  clock(now)
  return (await knock(w, '/feed/jobs', await token(), { method: 'POST', body: JSON.stringify(body) })).status
}
/** What was found, so many minutes after T0: whatever is not named is well. Of what is in `ring` the phone is told. */
const look = async (minute: number, wrong: Record<string, string> = {}, ring: Record<string, string> = {}, names = NAMES, quiet: Record<string, number> = {}) => {
  const steps = { ...Object.fromEntries(Object.keys(names).map((key) => [key, 'ok'])), ...wrong }
  expect(await hand({ job: 'connections', began: at(minute), ms: 2000, steps, once: Object.keys(steps), every: { connections: 60 }, names, ring, quiet }, at(minute, 2000))).toBe(204)
}
interface Said {
  jobs: { job: string; wrong: number; links: { key: string; name: string; how: string }[] }[]
  troubles: { id: number; step: string; from: number; to: number | null; times: number; code: string; name: string | null; rang: boolean }[]
}
async function told(minute: number): Promise<Said> {
  clock(at(minute))
  return (await (await knock(w, '/feed', await token())).json()) as Said
}
const claude = async (minute: number) => {
  clock(at(minute))
  return ((await (await knock(w, '/feed', await token(CLAUDE))).json()) as { jobs: { wrong: Record<string, unknown>[]; mended: Record<string, unknown>[] } }).jobs
}
const heard = () => w.rang.map((r) => [r.message.title, r.message.body])
/** On to so many minutes after T0. */
const on = (minute: number) => w.minutes(minute - Math.round((w.now - T0) / MIN))
const CUT = '跟客人的连接断了', BACK = '跟客人的连接恢复了'

describe('a connection', () => {
  // The same file is what the portal says (src/lib/system-health/connections.test.ts): neither half changes alone.
  it('the sample both halves are held to is taken, and each is there by its name and how it was', async () => {
    expect(await hand(report, report.began + report.ms)).toBe(204)
    const { jobs, troubles } = await told((report.began - T0) / MIN + 1)
    expect(jobs.find((j) => j.job === 'connections')!.links).toEqual(Object.entries(report.names).map(([key, name]) => {
      const how = (report.steps as Record<string, string>)[key]
      return { key, name, how, note: null, well: how === 'ok' ? report.began : null }
    }))
    expect(troubles.filter((t) => t.rang).map((t) => t.step).sort()).toEqual(Object.keys(report.ring).sort())
  })

  it('that is wrong is a problem at once, with its name; and until it is well again', async () => {
    await look(0, { [ORDERS]: 'quiet' })
    expect(await told(1)).toMatchObject({ jobs: [{ wrong: 1 }], troubles: [{ step: ORDERS, name: '2990 orders', from: at(0), to: null, times: 1, code: 'quiet', rang: false }] })
    await look(60, { [ORDERS]: 'refused' })
    // No answer that hour says nothing of it.
    await look(120, { [ORDERS]: 'skipped' })
    expect((await told(121)).troubles).toMatchObject([{ times: 2, code: 'refused', to: null }])
    await look(180)
    expect((await told(181)).troubles).toMatchObject([{ id: 1, to: at(180) }])
  })

  it('is told by the names of its last report, and one taken off keeps its own in what was', async () => {
    await look(0, { [CHATS]: 'no-access' })
    await look(60, {}, {}, { [PAGE]: 'Carres KL · Messenger' })
    const { jobs, troubles } = await told(61)
    expect(jobs[0]!.links).toEqual([{ key: PAGE, name: 'Carres KL · Messenger', how: 'ok', note: null, well: at(60) }])
    expect(troubles).toMatchObject([{ name: 'The Conts · Messenger', to: at(60, 2000) }])
  })

  // Nothing heard of it for a day, and its card was closed and the phone told that it was back.
  it('no answer ends nothing, however long: it is as it was', async () => {
    await look(0, { [CHATS]: 'switched-off' }, { [CHATS]: WHY })
    for (let h = 1; h <= 50; h++) {
      await w.work(at(h * 60 - 1))
      await look(h * 60, { [CHATS]: 'skipped' })
    }
    await w.work(at(50 * 60 + 1))
    expect((await told(50 * 60 + 1)).troubles).toMatchObject([{ step: CHATS, to: null }])
    expect(heard().map(([title]) => title)).toEqual([CUT])
  })

  it('what the other side says is so whether or not Venture is down', async () => {
    await look(0)
    w.answers.web = late
    await on(60)
    await look(60, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    expect((await told(61)).troubles).toMatchObject([{ step: PAGE, from: at(60), to: null }])
    await on(63)
    expect(heard().at(-1)![0]).toBe(CUT)
  })

  it('a report without names is a job like any other', async () => {
    expect(await hand({ job: 'push', began: at(0), ms: 2000, steps: { send: 'ok' }, every: { push: 5 } }, at(0, 2000))).toBe(204)
    expect((await told(1)).jobs).toMatchObject([{ links: [] }])
  })

  it('a name or a reason that is none, or of no step, is refused with the whole report', async () => {
    const before = await everythingKept(w.env.DB)
    const good = { job: 'connections', began: at(0), ms: 2000, steps: { pos: 'ok' }, every: { connections: 60 } }
    for (const bad of ['', 'x'.repeat(81), 'two\nlines', '<b>', 'hidden\u200b', 7, null]) {
      for (const where of ['names', 'ring']) expect(await hand({ ...good, [where]: { pos: bad } }, at(0, 2000)), `${where} ${bad}`).toBe(400)
    }
    for (const bad of [0, 1.5, 169, '6', null]) expect(await hand({ ...good, quiet: { pos: bad } }, at(0, 2000)), `quiet ${bad}`).toBe(400)
    for (const bad of [null, [], 'pos', { another: 'Its name' }]) expect(await hand({ ...good, names: bad }, at(0, 2000)), JSON.stringify(bad)).toBe(400)
    expect(await everythingKept(w.env.DB)).toBe(before)
  })
})

// Venture stopped at one in the morning and was back at ten past eight. Meta hands nothing over after an hour of that, so at nine "six hours
// without a message" rang a phone that had been told of the stop, and that it was over.
describe('a silence', () => {
  const FROM = 'from-messenger'
  const names = { [FROM]: 'Messenger · what comes in', [PAGE]: 'Carres · Messenger' }
  const silent = (minute: number, hours = 6) => look(minute, { [FROM]: 'quiet' }, { [FROM]: '12 小时没有一个讯息进来' }, names, { [FROM]: hours })
  const stop = async (minutes: number) => {
    w.answers.web = late
    await w.minutes(minutes)
    w.answers.web = WELL.web
    await w.minutes(5)
  }

  it('after a long stop of ours counts from when Venture was back: until then nothing is known of it', async () => {
    await stop(120)
    await silent(130)
    expect(await told(131)).toMatchObject({ jobs: [{ wrong: 0, links: [{ key: FROM, how: 'skipped' }, { how: 'ok' }] }], troubles: [] })
    await w.minutes(10)
    expect(heard().filter(([title]) => title === CUT)).toEqual([])
    expect(heard().at(-1)![0]).toBe('Venture 网页恢复了')
    await silent(120 + 5 * 60)
    expect((await told(421)).troubles).toEqual([])
    await silent(120 + 6 * 60 + 5)
    expect((await told(486)).troubles).toMatchObject([{ step: FROM, code: 'quiet', to: null, rang: true }])
  })
  it('while Venture is down says nothing either, and what goes on already goes on', async () => {
    await silent(0)
    w.answers.web = late
    await w.minutes(30)
    await silent(60)
    expect((await told(61)).troubles).toMatchObject([{ step: FROM, from: at(0), to: null, times: 1 }])
  })
  it('is not made by a stop of less than an hour, nor is anything else excused by one', async () => {
    await stop(40)
    await silent(60)
    expect((await told(61)).troubles).toMatchObject([{ step: FROM, code: 'quiet' }])
    await stop(100)
    await look(190, { [PAGE]: 'no-access' }, {}, names)
    expect((await told(191)).troubles).toMatchObject([{ step: PAGE, code: 'no-access' }, { step: FROM }])
  })
})

describe('what the portal put right by itself', () => {
  it('was wrong at some time since its last look, and is over: no card, and no phone', async () => {
    await look(0)
    await look(60, { [CHATS]: 'mended' })
    expect(await told(61)).toMatchObject({ jobs: [{ wrong: 0, links: [{}, { how: 'mended' }, {}] }], troubles: [{ step: CHATS, from: at(0), to: at(60), code: 'mended', rang: false }] })
    await w.minutes(63)
    expect(w.rang).toEqual([])
    // The same run handed over twice, and the next, which finds it well.
    await look(61, { [CHATS]: 'mended' })
    await look(120)
    expect((await told(121)).troubles).toHaveLength(1)
  })
  it('is told though Venture was down by then', async () => {
    await look(0)
    w.answers.web = late
    await w.minutes(3)
    await look(60, { [CHATS]: 'mended' })
    expect((await told(61)).troubles).toMatchObject([{ step: CHATS, code: 'mended' }])
  })
  it('was last seen well before the hours in which nothing was known: from then on something may be missing', async () => {
    await look(0)
    await look(60, { [CHATS]: 'skipped' })
    await look(120, { [CHATS]: 'skipped' })
    await look(180, { [CHATS]: 'mended' })
    await look(240, { [CHATS]: 'mended' })
    expect((await told(241)).troubles).toMatchObject([{ code: 'mended', from: at(180), to: at(240) }, { code: 'mended', from: at(0), to: at(180) }])
  })
  it('on the first look of all it has no before', async () => {
    await look(0, { [CHATS]: 'mended' })
    expect((await told(1)).troubles).toMatchObject([{ from: at(0), to: at(0) }])
  })
  it('after it could not be, ends what was told', async () => {
    await look(0, { [CHATS]: 'switched-off' }, { [CHATS]: WHY })
    await look(60, { [CHATS]: 'mended' })
    expect((await told(61)).troubles).toMatchObject([{ code: 'switched-off', from: at(0), to: at(60) }])
  })
  it('Claude is told it for an hour, with the two times something may be missing between', async () => {
    await look(0)
    await look(60, { [CHATS]: 'mended' })
    expect(await claude(64)).toEqual({ wrong: [], mended: [{ job: 'connections', step: CHATS, name: 'The Conts · Messenger', from: '2027-01-01T10:43:00+08:00', to: '2027-01-01T11:43:00+08:00' }] })
    await look(120)
    expect((await claude(124)).mended).toEqual([])
  })
})

describe('the phone', () => {
  it('is told that we and customers cannot reach each other, once; and that we can again, once', async () => {
    await look(0, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    await on(5)
    expect(heard()).toEqual([[CUT, 'Carres · Messenger：Meta 不再让我们用。10:43 发现。怎样做，看 System Health。']])
    await on(60)
    await look(60, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    await on(120)
    expect(w.rang).toHaveLength(1)
    await look(120)
    await on(180)
    // When it was found is all that is known: it may have begun long before.
    expect(heard().slice(1)).toEqual([[BACK, 'Carres · Messenger。10:43 发现，12:43 恢复。发现之前进来的也可能有漏。']])
    await on(210)
    expect(w.rang).toHaveLength(2)
  })

  it('of nothing else: orders that do not come, a number that may not send', async () => {
    await look(0, { [ORDERS]: 'quiet', [CHATS]: 'blocked' })
    await look(60)
    await on(70)
    expect(w.rang).toEqual([])
  })

  it('of several at once in one notice: three by name, and how many; each reason once', async () => {
    const names = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`lead-page-100000${i}`, `Page ${i}`]))
    const all = (how: string) => Object.fromEntries(Object.keys(names).map((key) => [key, how]))
    await look(0, all('key-refused'), { ...all('Meta 不收我们的 key'), 'lead-page-1000004': '号码被停了' }, names)
    await on(3)
    expect(heard().map(([, body]) => body)).toEqual(['Page 0、Page 1、Page 2 等 4 条：Meta 不收我们的 key；Page 4：号码被停了。10:43 发现。怎样做，看 System Health。'])
    await on(60)
    await look(60, {}, {}, names)
    await on(65)
    expect(heard().slice(1).map(([, body]) => body)).toEqual(['Page 0、Page 1、Page 2 等 5 条。10:43 发现，11:43 恢复。发现之前进来的也可能有漏。'])
  })

  // The phone keeps the last notice alone: "8 are back" stood where the ninth was still cut, and "back" took the place of a new cut.
  it('always of how all of it stands: what is still cut is named with what is back, and what was told before with what is new', async () => {
    const names = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`lead-page-100000${i}`, `Page ${i}`]))
    const all = (how: string) => Object.fromEntries(Object.keys(names).map((key) => [key, how]))
    await look(0, all('key-refused'), all('Meta 不收我们的 key'), names)
    await on(60)
    // A new key, and one Page forgotten in it.
    await look(60, { 'lead-page-1000008': 'no-access' }, { 'lead-page-1000008': WHY }, names)
    await on(65)
    // By the reason it has now: for another key there would be no need.
    expect(heard().slice(1)).toEqual([[CUT, 'Page 8：Meta 不再让我们用。10:43 发现。恢复了：Page 0、Page 1、Page 2 等 8 条。怎样做，看 System Health。']])
    await on(120)
    await look(120, { 'lead-page-1000008': 'no-access', 'lead-page-1000000': 'no-access' }, { 'lead-page-1000008': WHY, 'lead-page-1000000': WHY }, names)
    await on(125)
    expect(heard().slice(2)).toEqual([[CUT, 'Page 0、Page 8：Meta 不再让我们用。最早 10:43 发现。怎样做，看 System Health。']])
    expect(new Set(w.rang.map((r) => r.message.tag)).size).toBe(1)
    await on(180)
    await look(180, {}, {}, names)
    await on(185)
    expect(heard().slice(3)).toEqual([[BACK, 'Page 8、Page 0。最早 10:43 发现，13:43 恢复。发现之前进来的也可能有漏。']])
  })

  it('names what is new before what was told: of many only three are named', async () => {
    const names = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`lead-page-100000${i}`, `Page ${i}`]))
    const some = (from: number, to: number, how: string) => Object.fromEntries(Object.keys(names).slice(from, to).map((key) => [key, how]))
    await look(0, some(0, 3, 'no-access'), some(0, 3, WHY), names)
    await on(60)
    await look(60, some(0, 5, 'no-access'), some(0, 5, WHY), names)
    await on(65)
    expect(heard().at(-1)![1]).toContain('Page 3、Page 4、Page 0 等 5 条：Meta 不再让我们用。最早 10:43 发现。')
  })

  it('once it has become one: what was only a card before is told then', async () => {
    await look(0, { [CHATS]: 'blocked' })
    await on(3)
    expect(w.rang).toEqual([])
    await on(60)
    await look(60, { [CHATS]: 'number-off' }, { [CHATS]: WHY })
    await on(65)
    expect(heard().map(([, body]) => body)).toEqual(['The Conts · Messenger：Meta 不再让我们用。11:43 发现。怎样做，看 System Health。'])
    // From then, and not from when it was only a card: that one is over.
    expect((await told(66)).troubles).toMatchObject([{ code: 'number-off', from: at(60), to: null, times: 1, rang: true }, { code: 'blocked', from: at(0), to: at(60), rang: false }])
    await on(120)
    await look(120, { [CHATS]: 'number-off' }, { [CHATS]: WHY })
    expect((await told(121)).troubles).toMatchObject([{ code: 'number-off', from: at(60), times: 2 }, { code: 'blocked' }])
  })

  it('each minute again until one has taken it, and as the same notice', async () => {
    await look(0, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    const push = w.push.reply
    w.push.reply = () => new Response(null, { status: 503 })
    await w.minutes(3)
    w.push.reply = push
    await w.minutes(3)
    expect((await w.env.DB.prepare('SELECT told_at FROM job_troubles').first<number>('told_at'))).toBe(at(3))
    // Taken, and that it was never heard of here: it goes out again, and the phone knows it by its number and its minute.
    await w.env.DB.prepare('UPDATE job_troubles SET told_at = NULL').run()
    await w.minutes(1)
    const notices = w.rang.map((r) => `${r.message.id} ${r.message.watch.made}`)
    expect([notices.length, new Set(notices).size]).toEqual([2, 1])
  })

  it('is not told that it is back where it never heard that it was gone, nor of a Page taken off the list', async () => {
    const push = w.push.reply
    w.push.reply = () => new Response(null, { status: 503 })
    await look(0, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    await on(2)
    w.push.reply = push
    await look(60)
    await on(65)
    expect(w.rang).toEqual([])
    await look(120, { [PAGE]: 'no-access' }, { [PAGE]: WHY })
    await on(125)
    expect(w.rang).toHaveLength(1)
    // Disconnected in Settings.
    await on(180)
    await look(180, {}, {}, { [CHATS]: 'The Conts · Messenger' })
    await on(185)
    expect(w.rang).toHaveLength(1)
  })

  it('and what goes wrong with it keeps the watch from nothing', async () => {
    await w.env.DB.prepare('DROP INDEX job_troubles_ring').run()
    await w.env.DB.prepare('ALTER TABLE job_troubles DROP COLUMN eased_at').run()
    w.answers.web = late
    await w.minutes(3)
    expect(heard().map(([title]) => title)).toEqual(['Venture 网页停了'])
  })
})
