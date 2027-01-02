import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readSaid, type Problem, type Reading, type Said } from './reading'
import { toFix } from './to-fix'
import { affects, evidence, knownTo, names, span, stamp } from './words'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
/** What is down alone: of the rest each has a test of its own (job-words, connection-words, page-words, load-words, fault-words). */
const said: Said = { ...(readSaid(SAMPLE, at) as Said), jobs: [], troubles: [], load: null, faults: [] }
const MIN = 60_000
const PAGE = 'https://watch.example/status'
const reading = (over: Partial<Said> = {}): Reading => ({ at, state: 'said', said: { ...said, ...over } })
const fixes = (r: Reading, answered: number | null = null) => toFix(r, answered, PAGE)
/** A problem of this one place, still going on, `ago` minutes old. */
const going = (id: number, place: 'web' | 'auth' | 'db', ago: number): Problem => ({
  ...said.problems[0], id, from: at - ago * MIN, beside: [], release: null,
  parts: [{ place, from: at - ago * MIN, to: null, saw: [{ at: at - ago * MIN, why: 'timeout' }], lastUp: null, ms: null }],
})

describe('the office’s words for a time', () => {
  it('leave out what goes without saying', () => {
    // 1 Jan 2027, 11:18 in the office.
    expect(stamp(at, at)).toBe('11:18')
    expect(stamp(at - 24 * 60 * MIN, at)).toBe('31 Dec 2026, 11:18')
    expect(stamp(at, at + 24 * 60 * MIN)).toBe('1 Jan, 11:18')
    // Midnight is the office's, whatever clock the server keeps.
    expect(stamp(Date.UTC(2026, 11, 31, 16, 5), at)).toBe('00:05')
  })
  it('count in minutes, hours and days', () => {
    expect([10_000, MIN, 26 * MIN, 60 * MIN, 69 * MIN, 1440 * MIN, 51 * 60 * MIN].map(span)).toEqual(['Under a minute', '1 minute', '26 minutes', '1 hour', '1 hour 9 minutes', '1 day', '2 days 3 hours'])
  })
  it('name the places in one order', () => {
    expect([names(['db']), names(['db', 'auth']), names(['db', 'web', 'auth'])]).toEqual(['Database', 'Sign-in and Database', 'Portal, Sign-in and Database'])
  })
})

describe('a problem', () => {
  it('that goes on: what is down of it now, since when, why, whom it touches, what it rests on, where to press, its prompt', () => {
    expect(fixes(reading())).toEqual([{
      key: 'problem-29979552',
      // The sign-in is back already.
      title: 'Database is down',
      chip: 'Down 7 minutes',
      tone: 'danger',
      since: at - 7 * MIN,
      why: ['Every connection to the database is taken (PGRST003)'],
      affects: 'Everybody. No page works, and orders and customers’ messages do not come in.',
      press: [{ words: expect.stringContaining('Restart project'), href: expect.stringContaining('https://supabase.com/') }],
      evidence: [
        { what: 'Sign-in', words: '11:11 no answer in 5 seconds · last well 11:10 (132 ms) · back 11:14' },
        { what: 'Database', words: '11:11 HTTP 504 PGRST003, 11:17 no answer in 5 seconds · last well 11:10 (132 ms)' },
        { what: 'Portal', words: 'did not stop' },
        { what: 'New version', words: 'went live 20 minutes before' },
      ],
      prompt: expect.stringContaining('请做：'),
    }])
  })

  it('that is over, as History tells it', () => {
    expect(evidence(said.problems[1], at)).toEqual([
      { what: 'Portal', words: '10:47 HTTP 500 FUNCTION_INVOCATION_FAILED · last well 10:46 (132 ms) · back 10:51' },
      { what: 'Sign-in and Database', words: 'did not stop' },
      { what: 'New version', words: 'went live 1 minute before' },
    ])
    expect(affects(said.problems[1], ['web'], true)).toBe('Everybody. No page worked, and orders and customers’ messages did not come in.')
    expect(affects(said.problems[1], ['auth'], true)).toMatch(/^Whoever signed in then/)
  })

  it('with another beside it, and with each kind of wrong answer', () => {
    const p: Problem = {
      ...going(1, 'auth', 30), beside: [{ place: 'db', from: at - 20 * MIN, to: null }, { place: 'web', from: at - 29 * MIN, to: at - 25 * MIN }],
      parts: [{ place: 'auth', from: at - 30 * MIN, to: null, lastUp: null, ms: null, saw: (['timeout', 'unreachable', 'body', 'key'] as const).map(why => ({ at: at - 30 * MIN, why })) }],
    }
    expect(evidence(p, at)).toEqual([
      { what: 'Sign-in', words: '10:48 no answer in 5 seconds, 10:48 could not be reached, 10:48 answered, but not as it should, 10:48 not asked: the watch’s key cannot be used · never well before' },
      { what: 'Portal', words: 'down as well, 10:49 to 10:53' },
      { what: 'Database', words: 'down as well since 10:58' },
    ])
  })
})

// "Everybody. No page works" stood beside "People may still get in".
describe('whom it touches', () => {
  const because = (...maybeWell: boolean[]): Problem => ({ ...going(1, 'web', 9), causes: maybeWell.map(m => ({ words: 'Why', maybeWell: m, press: [] })) })

  it('is not known where the watch’s own check may be all that fails', () => {
    expect(fixes(reading({ problems: [because(true)] }))[0].affects).toBe('Not known. Venture itself may be well.')
    expect(affects(because(true), ['web'], true)).toBe('Not known. Venture itself may have been well.')
  })
  it('is everybody once one of its reasons is Venture’s own', () => {
    for (const p of [because(false), because(true, false), because()]) expect(affects(p, ['web'])).toMatch(/^Everybody/)
  })
})

describe('what is to be fixed', () => {
  const titles = (r: Reading) => fixes(r).map(f => f.title)

  it('is nothing when all is well', () => {
    expect(fixes(reading({ problems: said.problems.slice(1) }))).toEqual([])
  })

  it('has the most urgent first: what stops everybody, the longest before the latest, then the sign-in, then the watch itself', () => {
    const r = reading({ problems: [going(4, 'auth', 50), going(3, 'web', 5), going(2, 'db', 20), said.problems[1]], watch: { quiet: true, looked: at - 9 * MIN, phones: 0 } })
    expect(titles(r)).toEqual(['Database was down at the last check', 'Portal was down at the last check', 'Sign-in was down at the last check', 'The watch has stopped checking', 'No phone would ring'])
    expect(fixes(r).map(f => f.tone)).toEqual(['danger', 'danger', 'danger', 'alert', 'alert'])
  })

  // "Database is down", "Down 5 hours 5 minutes": of those five hours the watch had seen none.
  it('once the watch has stopped looking, tells an outage as of its last look, and no further', () => {
    const r = reading({ problems: [going(1, 'db', 305)], watch: { quiet: true, looked: at - 300 * MIN, phones: 1 } })
    expect(fixes(r)[0]).toMatchObject({
      title: 'Database was down at the last check', chip: 'Last check 06:18', tone: 'danger', since: at - 305 * MIN,
      affects: 'Everybody. No page worked, and orders and customers’ messages did not come in.',
    })
    expect(knownTo((r as { said: Said }).said, at)).toBe(at - 300 * MIN)
    expect(knownTo(said, at)).toBe(at)
  })

  it('leaves out a problem all of which is back, being made sure of', () => {
    const back = going(1, 'db', 9)
    back.parts[0].to = at - MIN
    expect(fixes(reading({ problems: [back] }))).toEqual([])
  })

  it('without an answer says which it is, since when, and where to press — and never that all is well', () => {
    for (const state of ['unset', 'refused', 'silent'] as const) {
      const [fix, ...rest] = fixes({ at, state })
      expect(rest, state).toEqual([])
      expect(fix, state).toMatchObject({ tone: 'alert', prompt: null, evidence: [] })
      expect(fix.press.length, state).toBeGreaterThan(0)
    }
    expect(titles({ at, state: 'unset' })).toEqual(['Not connected to the watch yet'])
    expect(titles({ at, state: 'refused' })).toEqual(['The watch refused this page’s key'])
    expect(fixes({ at, state: 'silent' })[0]).toMatchObject({ title: 'No answer from the watch', chip: 'No answer yet', press: [{ href: PAGE }, {}] })
    expect(fixes({ at, state: 'silent' }, at - 75 * MIN)[0].chip).toBe('Last answer 10:03')
  })

  it('a watch that stopped says since when; one that never began says that', () => {
    const quiet = (looked: number | null) => fixes(reading({ problems: [], watch: { quiet: true, looked, phones: 1 } }))[0]
    expect(quiet(at - 9 * MIN)).toMatchObject({ title: 'The watch has stopped checking', chip: 'Stopped 9 minutes', since: at - 9 * MIN })
    expect(quiet(null)).toMatchObject({ title: 'The watch has not begun checking', chip: 'Not begun', since: null })
  })
})
