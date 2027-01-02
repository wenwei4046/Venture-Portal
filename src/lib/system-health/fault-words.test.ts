import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { faultFixes, faultHistory } from './fault-words'
import { readSaid, type Fault, type Said } from './reading'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, at) as Said
const MIN = 60_000
const fault = (over: Partial<Fault> = {}): Fault => ({ ...said.faults[0], ...over })
const fixes = (...faults: Fault[]) => faultFixes({ ...said, faults }, at, at)

describe('what the server could not finish', () => {
  it('is said with its name, since when, how often and the last time, and what the error was called; the prompt by commit and number', () => {
    const [fix] = faultFixes(said, at, at)
    expect(fix).toMatchObject({
      title: 'Payments · /payments/[id]: does not open', chip: 'Last at 10:15', tone: 'danger', since: said.faults[0].from, why: ['At least 3 times: its own code broke.'],
      affects: 'Whoever opens it. They see that the page did not load.', evidence: [{ what: 'Error', words: 'TypeError · reference 2718281828 · first in version d6799699c' }],
    })
    for (const words of [
      'Venture 有一页打不开\n\n哪里：Payments · /payments/[id]\n第一次：1 Jan 2027 10:03（马来西亚时间）；最后一次：1 Jan 2027 10:15；至少 3 次\n现在是 1 Jan 2027 11:18。可能已经有人修了',
      '- 错误：TypeError\n- Reference（Vercel log 里的 digest）：2718281828\n- 第一次发生时的版本：commit d6799699c', '先重现（打开这一页），再改', '先停下来问我',
    ]) expect(fix.prompt).toContain(words)
  })

  it('a route and a button fail; what is not known is left out', () => {
    const [route, action] = fixes(fault({ kind: 'route', digest: null, build: null }), fault({ id: 9, kind: 'action', from: at - MIN }))
    expect([route.title, route.tone, route.evidence[0].words]).toEqual(['Payments · /payments/[id]: fails', 'alert', 'TypeError'])
    expect(route.prompt).toMatch(/^Venture 有一个地址出错/)
    expect(route.prompt).not.toMatch(/Reference|commit|digest|null/)
    expect([action.title, action.affects]).toEqual(['Payments · /payments/[id]: a button on it fails', 'Whoever presses it. What they did may not be saved.'])
  })

  // What the two webhooks turn away is a customer's message.
  it('where customers’ messages come in, it is theirs, and red', () => {
    for (const name of ['/api/messenger/v1/webhook', '/api/whatsapp/v1/webhook']) {
      expect(fixes(fault({ kind: 'route', name, code: 'answered-500' }))[0]).toMatchObject({
        title: `${name}: fails`, tone: 'danger', affects: 'Customers. What they write does not come in. Meta sends it again, for a while only.', why: ['At least 3 times: it answered with an error.'],
      })
    }
  })

  it.each([
    ['timeout', 'did not answer in time'], ['57014', 'did not answer in time'], ['ECONNRESET', 'could not be reached'], ['PGRST003', 'could not be reached'], ['database', 'the database did not take'],
    ['PGRST202', 'the database did not take'], ['42703', 'the database did not take'], ['ReferenceError', 'its own code broke'], ['Error', 'no reason was given'], ['EvalError', 'no reason was given'],
  ])('%s in words: %s', (code, words) => expect(fixes(fault({ code }))[0].why[0]).toContain(words))

  it('the longest first, and what is over is History’s', () => {
    const all = [fault({ id: 1, from: at - 2 * MIN }), fault({ id: 2, from: at - 9 * MIN }), fault({ id: 3, to: at - MIN })]
    expect(fixes(...all).map(f => f.key)).toEqual(['fault-2', 'fault-1'])
    expect(faultHistory(all).map(f => [f.id, f.to])).toEqual([[3, at - MIN]])
    expect(faultHistory(said.faults)).toEqual([{ id: 1, from: said.faults[1].from, to: said.faults[1].to, what: '/t/[code]/f/[key]', why: 'It failed: At least 3 times: what it asked did not answer in time', long: 'exact' }])
  })
})
