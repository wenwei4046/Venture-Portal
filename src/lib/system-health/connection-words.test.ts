import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BY_JOBS, CONNECTIONS, EVERY, isWrong, keyOf, kindOf, KINDS, MEANS, type KindKey, type Wrong } from './connection-list'
import { connectionFixes, connectionHistory, connectionRows } from './connection-words'
import { jobFixes, jobHistory } from './job-words'
import { JOBS, PACES, stepOf } from './job-list'
import { readSaid, type JobNow, type Link, type Said, type Trouble } from './reading'
import { toFix } from './to-fix'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, at) as Said
const MIN = 60_000
const job = (key: string, over: Partial<JobNow> = {}): JobNow => ({ ...said.jobs.find(j => j.job === key)!, ...over })
const jobs = (over: Partial<JobNow> = {}) => said.jobs.map(j => (j.job === CONNECTIONS ? { ...j, ...over } : j))
let id = 0
const cut = (step: string, code: Wrong, over: Partial<Trouble> = {}): Trouble => ({ id: ++id, job: CONNECTIONS, step, from: at - 18 * MIN, to: null, times: 1, code, name: `Name of ${step}`, ...over })
const fixes = (troubles: Trouble[], list = jobs()) => connectionFixes({ ...said, jobs: list, troubles }, at, at)
const WRONG = Object.keys(MEANS) as Wrong[]
const KIND = Object.keys(KINDS) as KindKey[]

describe('the list of what Venture is connected to', () => {
  it('a key says its kind, with Meta’s id or without one; what is no kind of ours is none', () => {
    for (const kind of KIND) expect([kindOf(keyOf(kind)), kindOf(keyOf(kind, '123456789'))]).toEqual([kind, kind])
    for (const key of ['lead-page-', 'lead-page-12x45', 'page-123456', 'constructor', '', 'toString']) expect(kindOf(key), key).toBeNull()
    expect(kindOf('orders-2990')).toBe('orders-2990')
    for (const code of ['constructor', 'mended', 'ok', null]) expect(isWrong(code)).toBe(false)
  })

  it('the watch is told of it beside every job of vercel.json, and it is none of those', () => {
    expect(EVERY).toEqual({ ...PACES, connections: 60 })
    expect(Object.keys(JOBS)).not.toContain(CONNECTIONS)
  })

  it('what the jobs look after is a step there is', () => {
    for (const { job: its, steps } of BY_JOBS) for (const step of steps) expect(stepOf(its, step), `${its} ${step}`).toBeDefined()
  })

  it('each has its words, and each thing wrong with one', () => {
    for (const kind of KIND) expect(KINDS[kind].affects, kind).toMatch(/^[A-Z].*\.$/)
    for (const code of WRONG) {
      const { title, why, press, ring } = MEANS[code]
      expect([title, why], code).toEqual([expect.stringMatching(/^[a-z]/), expect.stringMatching(/^[A-Z].*\.$/)])
      expect(press.length, code).toBeGreaterThan(0)
      // As the watch takes the words a phone is told (watch/src/jobs.ts).
      if (ring) expect(ring).toMatch(/^[^\p{Cc}\p{Cf}<>]{1,80}$/u)
    }
    // A customer cannot reach us: of these alone the phone is told.
    expect(WRONG.filter(code => MEANS[code].ring)).toEqual(['not-set', 'key-refused', 'no-access', 'switched-off', 'number-off'])
  })
})

describe('a connection that is wrong', () => {
  it('is said with its name, since when, why, whom it touches, and what to do', () => {
    const [fix] = fixes([cut('lead-page-1000001', 'switched-off', { name: 'Carres · Messenger', times: 2 })])
    expect(fix).toMatchObject({
      title: 'Carres · Messenger: cut off', chip: 'Last check 11:00', tone: 'danger', since: at - 18 * MIN,
      why: ['Meta stopped handing its messages over, and did not take that up again when the portal asked.'],
      affects: 'Customer Service. What customers write to this Page does not come into Lead View.',
      evidence: [{ what: 'Meta', words: 'checked every hour · 2 checks in a row · code switched-off' }],
    })
    expect(fix.prompt).toContain('哪一条：lead-page-1000001（')
    expect(fix.prompt).toContain('第一次看到：1 Jan 2027 11:00（马来西亚时间）\n到 1 Jan 2027 11:18 为止还没好。')
    expect(fix.prompt).toContain('.claude/rules/leads/lead-view.md')
    expect(fix.prompt).toContain('先停下来问我')
  })

  it.each(['not-set', 'key-refused', 'no-access', 'number-off', 'blocked'] as const)('%s is nothing code repairs: there is no prompt, and where to press', code => {
    const [fix] = fixes([cut('crm-wa-1000004', code)])
    expect(fix.prompt).toBeNull()
    expect(fix.press.some(p => p.href?.startsWith('https://'))).toBe(true)
  })

  it('why nothing came, and what Instagram’s owner alone can press, are each one’s own', () => {
    const [houzs, pos, ig, page] = fixes([cut('orders-houzs', 'quiet'), cut('pos', 'quiet'), cut('lead-ig-1000002', 'no-access'), cut('crm-page-1000003', 'no-access')])
    expect([houzs.why, pos.why]).toEqual([['No order has come for a day. Possibly nobody was selling: a holiday.'], ['The POS has not asked for two hours. It asks every 30 seconds.']])
    expect(houzs.prompt).toContain('24 小时没有一张 Houzs 的单进来')
    expect(pos.prompt).toContain('docs/pos-sync/contract.md')
    expect(ig.press[0].words).toMatch(/^In the Instagram app: Settings /)
    expect(page.press[0].words).toMatch(/^Meta Business Settings/)
    expect([houzs.tone, ig.tone]).toEqual(['alert', 'danger'])
    // Of a key Meta does not take its owner knows nothing.
    expect(fixes([cut('lead-ig-1000002', 'key-refused')])[0].press.map(p => p.words).join()).not.toContain('Instagram')
  })

  it('more than three in the same way are one card, of the side they have in common; the others stay by themselves', () => {
    const many = ['lead-page-1000001', 'lead-page-1000005', 'crm-page-1000003', 'crm-wa-1000004'].map((key, i) => cut(key, 'key-refused', { from: at - (30 - i) * MIN }))
    const [all, ...rest] = fixes([...many, cut('orders-2990', 'quiet')])
    expect(all).toMatchObject({
      title: 'Meta: 4 connections cut off', since: at - 30 * MIN, tone: 'danger', prompt: null,
      affects: 'Customer Service and the salespeople. What customers write to these does not come into Venture.',
    })
    expect(all.evidence[1]).toEqual({ what: 'Which', words: many.map(t => t.name).join(', ') })
    expect(rest.map(f => f.title)).toEqual(['Name of orders-2990: nothing came'])
    expect(fixes(many.slice(0, 3)).map(f => f.title)).toHaveLength(3)
    expect(new Set([all, ...rest].map(f => f.key)).size).toBe(2)
  })

  it('what is over, and a key or a code nothing here knows, is no card; and no job’s card tells it a second time', () => {
    const odd = [cut('pos', 'quiet', { to: at }), cut('lead-tiktok-1000009', 'no-access'), { ...cut('pos', 'quiet'), code: 'new-word' }, { ...cut('pos', 'quiet'), step: null }]
    expect(fixes(odd)).toEqual([])
    expect(jobFixes({ ...said, troubles: [cut('pos', 'quiet')] }, at, at)).toEqual([])
    expect(jobHistory([cut('pos', 'quiet', { to: at })])).toEqual([])
  })

  it('comes after what is down; what customers cannot reach us through before the watch itself, the rest after it', () => {
    const order = toFix({ at, state: 'said', said: { ...said, watch: { ...said.watch, phones: 0 } } }, null, '').map(f => f.title)
    expect(order).toEqual(['Database is down', 'Carres · Messenger: cut off', 'No phone would ring', '2990 orders: nothing came', 'Messenger and Instagram chats: failing'])
  })

  it('the hourly look that says nothing is told by itself, unless the hourly work says nothing either', () => {
    const late = jobs({ late: at - 20 * MIN })
    const [fix] = fixes([], late)
    expect(fix).toMatchObject({ title: 'Connections: not checked', chip: 'Last check 11:00', since: at - 20 * MIN })
    expect(fix.prompt).toContain('从 1 Jan 2027 10:58（马来西亚时间）开始')
    expect(fixes([], late.map(j => (j.job === 'hourly' ? { ...j, late: at - 20 * MIN } : j)))).toEqual([])
    // What was cut off is so until it is seen to be well.
    expect(fixes([cut('crm-page-1000003', 'no-access')], late)).toHaveLength(2)
  })
})

describe('how each is now', () => {
  const links = (how: string, key = 'crm-page-1000003'): Link[] => [{ key, name: 'The Conts · Messenger', how }]
  const state = (list: Link[], troubles: Trouble[] = [], over: Partial<JobNow> = {}, known = true) => connectionRows({ ...said, jobs: jobs({ links: list, ...over }), troubles }, known, at).find(r => r.key === list[0].key)?.state
  it('well by this hour’s answer alone: without one it is not known, whatever it was', () => {
    expect([state(links('ok')), state(links('mended')), state(links('skipped')), state(links('ok'), [], {}, false)]).toEqual(['well', 'well', 'unknown', 'unknown'])
    expect(state(links('ok'), [], { came: at - 65 * MIN })).toBe('well')
    expect(state(links('ok'), [], { came: at - 65 * MIN - 1 })).toBe('unknown')
    expect(state(links('ok'), [], { late: at - MIN })).toBe('unknown')
  })
  it('what was wrong stays so while nothing is known, and says what it is', () => {
    const known = (code: Wrong, how = 'skipped') => state(links(how), [cut('crm-page-1000003', code)])
    expect([known('no-access'), known('number-off'), known('blocked'), known('refused'), known('quiet')]).toEqual(['cut', 'cut', 'failing', 'failing', 'quiet'])
    expect(state(links('no-access'))).toBe('cut')
    expect(state(links('no-access'), [cut('crm-page-1000003', 'no-access')], {}, false)).toBe('unknown')
  })
  it('what the jobs look after, by the job that does: wrong as it is, and never well by a run that is overdue', () => {
    const conts = (over: Partial<JobNow>, troubles: Trouble[] = []) => connectionRows({ ...said, jobs: [job('conts-orders', over)], troubles }, true, at).find(r => r.key === 'conts-orders')!.state
    expect([conts({ failing: [] }), conts({}), conts({ failing: [], came: at - 11 * MIN }), conts({ came: null, began: null, failing: [] })]).toEqual(['well', 'missed', 'unknown', 'unknown'])
    expect(conts({}, [{ ...cut('read', 'quiet'), job: 'conts-orders', code: '57014' }])).toBe('failing')
    expect(connectionRows({ ...said, jobs: [job('conts-orders')], troubles: [{ ...cut('read', 'quiet'), job: 'conts-orders' }] }, false, at).find(r => r.key === 'conts-orders')!.state).toBe('unknown')
    // Another step of the same job says nothing of it.
    const voices = connectionRows({ ...said, jobs: [job('chats', { came: at - MIN, began: at - 2 * MIN, failing: ['comments'] })], troubles: [] }, true, at)
    expect(voices.find(r => r.key === 'voices')!.state).toBe('well')
  })
  it('before the first look there is one line that says so', () => {
    const rows = connectionRows({ ...said, jobs: said.jobs.filter(j => j.job !== CONNECTIONS), troubles: [] }, true, at)
    expect(rows.filter(r => r.state === 'none').map(r => [r.key, r.checked])).toEqual([['none', null]])
    expect(rows).toHaveLength(1 + BY_JOBS.length)
  })
})

describe('what was', () => {
  it('each that is over, the latest first: what was put right by itself says so, and an old key no longer on the list keeps its name', () => {
    const list = [cut('lead-page-1000001', 'no-access', { from: at - 300 * MIN, to: at - 60 * MIN }), { ...cut('crm-page-1000003', 'quiet', { to: at }), code: 'mended' }, cut('pos', 'quiet'), { ...cut('pos', 'quiet', { to: at }), code: 'new-word' }]
    expect(connectionHistory(list).map(t => [t.what, t.why])).toEqual([
      ['Name of crm-page-1000003', 'Meta had stopped handing its messages over. The portal switched that on again by itself.'],
      ['Name of lead-page-1000001', MEANS['no-access'].why],
    ])
  })
})
