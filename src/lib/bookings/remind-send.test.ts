import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
import { sendMessengerText } from '@/lib/messenger/send'
import type { Reminded, ToRemind, Written } from './nino'
import { TOOLS, UNSURE, sendReminders } from './remind-send'

const START = '2027-01-10T06:00:00+00:00'
// The database, as the clock meets it: what is due, who is second, and whether what was written may go.
function db(rows: { booking_id: string; kind: string; state: string }[], { taken = [] as string[], goes = true } = {}) {
  const calls: [string, Record<string, unknown> | undefined][] = [], started = new Set(taken)
  const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
    calls.push([fn, args])
    if (fn === 'lead_reminder_calls') return { data: rows, error: null }
    if (fn === 'lead_reminder_start') {
      const key = `${args!.p_booking}${args!.p_kind}`
      if (started.has(key)) return { data: null, error: null }
      started.add(key)
      return { data: { id: args!.p_booking, kind: args!.p_kind, brandId: 'b', start: START, seen: 7 } as ToRemind, error: null }
    }
    if (fn === 'lead_reminder_wrote') { const p = args!.p as { said?: string; buttons?: string[] }; return { data: goes && p.said ? { pageId: 'p', psid: 'u' + args!.p_booking, body: p.said, buttons: p.buttons, lastInAt: null } : null, error: null } }
    return { data: null, error: null }
  })
  return { client: { rpc } as unknown as SupabaseClient, calls, of: (fn: string) => calls.filter(c => c[0] === fn).map(c => c[1]!) }
}
const row = (id: string, state = '') => ({ booking_id: id, kind: 'before', state })
const spent = { cost: 0.02, asked: 1, model: 'c', ms: 5, tokens: { fresh: 0, kept5: 0, kept60: 0, read: 0, out: 0 }, stopped: [] }
const yes: Reminded = { ...spent, ok: true, written: { send: 'yes' } as Written, said: 'See you tomorrow!', buttons: ['Yes, coming', 'Change time'] }
const tools = (o: Record<string, unknown> = {}) => ({ send: vi.fn(async () => ({ mid: 'm.1' })), write: vi.fn(async () => yes), ask: vi.fn(() => vi.fn()), agent: vi.fn(async () => ({ rules: ['a', 'b'], spent: false })), keep: vi.fn(async () => undefined), ...o }) as unknown as { [K in keyof typeof TOOLS]: (typeof TOOLS)[K] & ReturnType<typeof vi.fn> }

describe('the reminders it is time for', () => {
  afterEach(() => vi.restoreAllMocks())

  it('are claimed, written, asked about again, sent as a follow-up goes, and kept with Meta’s answer', async () => {
    const d = db([row('1')]), t = tools()
    expect(await sendReminders(d.client, 'token', Infinity, t)).toEqual({ due: 1, sent: 1, failed: 0 })
    expect(d.calls.map(c => c[0])).toEqual(['lead_reminder_calls', 'lead_reminder_start', 'lead_reminder_wrote', 'lead_reminder_done'])
    expect(d.of('lead_reminder_wrote')[0]).toEqual({ p_booking: '1', p_kind: 'before', p_starts: START, p_seen: 7, p: { said: yes.ok && yes.said, buttons: ['Yes, coming', 'Change time'] } })
    expect(t.send.mock.calls[0]).toEqual([expect.objectContaining({ psid: 'u1', body: 'See you tomorrow!', automatic: true, followUp: true }), 'token'])
    expect(d.of('lead_reminder_done')[0]).toEqual({ p_booking: '1', p_kind: 'before', p_starts: START, p_mid: 'm.1', p_error: null })
    expect(t.keep.mock.calls[0].slice(2)).toEqual([yes, 'reply'])
  })
  it('send nothing for one another clock has, one that waits for a person, or one that is on its way', async () => {
    const d = db([row('1'), row('2', 'open'), row('3', 'sending')], { taken: ['1before'] }), t = tools()
    expect([await sendReminders(d.client, 'token', Infinity, t), t.write.mock.calls.length, t.send.mock.calls.length]).toEqual([{ due: 0, sent: 0, failed: 0 }, 0, 0])
  })
  it('send nothing the database will not let go any more', async () => {
    const d = db([row('1')], { goes: false }), t = tools()
    expect([await sendReminders(d.client, 'token', Infinity, t), t.send.mock.calls.length, d.of('lead_reminder_done').length]).toEqual([{ due: 1, sent: 0, failed: 0 }, 0, 0])
  })
  it('hand a person what the agent would not send, could not write, or has no money for', async () => {
    const run = async (o: Record<string, unknown>) => { const d = db([row('1')]), t = tools(o); await sendReminders(d.client, 'token', Infinity, t); return [d.of('lead_reminder_wrote')[0]?.p, t.send.mock.calls.length, t.keep.mock.calls.length] }
    expect(await run({ write: async () => ({ ...yes, said: '', buttons: [], written: { send: 'another_time', why: 'They agreed on Tuesday.' } }) })).toEqual([{ hold: 'another_time', why: 'They agreed on Tuesday.' }, 0, 1])
    expect(await run({ write: async () => ({ ...spent, ok: false, again: false, words: 'stopped twice' }) })).toEqual([{ cannot: true }, 0, 1])
    expect(await run({ agent: async () => ({ rules: ['a', 'b'], spent: true }) })).toEqual([{ why: 'The AI’s money for today is used up.' }, 0, 0])
  })
  it('leave one for the next run where Claude or the brand’s rules could not be reached', async () => {
    for (const o of [{ write: async () => ({ ...spent, ok: false, again: true, words: 'slow' }) }, { agent: async () => null }]) {
      const d = db([row('1')]), t = tools(o)
      expect([await sendReminders(d.client, 'token', Infinity, t), d.of('lead_reminder_wrote').length]).toEqual([{ due: 1, sent: 0, failed: 0 }, 0])
    }
  })
  it('tell the watch that Claude answered for nobody, and what the database refused; of one among others, nothing', async () => {
    const heard = async (o: Record<string, unknown>, rows = [row('1'), row('2')]) => { const d = db(rows), codes: unknown[] = []; await sendReminders(d.client, 'token', Infinity, tools(o), e => codes.push(e)); return codes }
    const slow: Reminded = { ...spent, ok: false, again: true, words: 'slow' }
    let n = 0
    expect([await heard({ write: async () => slow }), await heard({ agent: async () => null }), await heard({ write: async () => (n++ ? yes : slow) }), await heard({})]).toEqual([['down'], ['down'], [], []])
    const refused = { rpc: async (fn: string) => (fn === 'lead_reminder_calls' ? { data: [row('1')], error: null } : { data: null, error: { code: '42883', message: 'no' } }) } as unknown as SupabaseClient, codes: unknown[] = []
    await sendReminders(refused, 'token', Infinity, tools(), e => codes.push(e))
    expect(codes).toEqual([{ code: '42883', message: 'no' }])
  })
  it('read a brand’s rules once a run', async () => {
    const d = db(['1', '2', '3'].map(i => row(i))), t = tools()
    await sendReminders(d.client, 'token', Infinity, t)
    expect([t.agent.mock.calls.length, t.send.mock.calls.length]).toEqual([1, 3])
  })
  it('keep why one was refused, and stop after five where nothing goes', async () => {
    const d = db(Array.from({ length: 14 }, (_, i) => row(String(i)))), t = tools({ send: vi.fn(async () => ({ error: 'No token.' })) }), out = await sendReminders(d.client, 'token', Infinity, t)
    expect([out.sent, out.failed >= 5 && out.failed < 10, d.of('lead_reminder_done').every(c => c.p_error === 'No token.' && c.p_mid === null)]).toEqual([0, true, true])
  })
  it('stop in time, and leave the rest to the next', async () => {
    const d = db([row('1'), row('2')]), t = tools()
    expect([await sendReminders(d.client, 'token', Date.now() - 1, t), t.write.mock.calls.length]).toEqual([{ due: 0, sent: 0, failed: 0 }, 0])
  })
  it('keep Meta’s answer the second time where the first did not go through', async () => {
    const d = db([row('1')]), t = tools()
    let down = true
    const once = { rpc: async (fn: string, args?: Record<string, unknown>) => { if (fn !== 'lead_reminder_done' || !down) return d.client.rpc(fn, args); down = false; return { data: null, error: { message: 'down' } } } } as unknown as SupabaseClient
    expect([await sendReminders(once, 'token', Infinity, t), t.send.mock.calls.length, d.of('lead_reminder_done').length]).toEqual([{ due: 1, sent: 1, failed: 0 }, 1, 1])
  })
  it('leave one on its way where nobody knows whether Meta has it, by the words the sender has for that', async () => {
    const say = async (f: typeof fetch) => { const r = await sendMessengerText({ pageId: '1', psid: '2', body: 'Hi', token: 't', window: 'open' }, f); return r.ok ? '' : r.error }
    const answers = [await say(async () => { throw new Error('reset') }), await say(async () => new Response('{}')), await say(async () => new Response('{"error":{"code":190}}', { status: 400 }))]
    expect(answers.map(a => UNSURE.test(a))).toEqual([true, true, false])
    const d = db([row('1'), row('2')]), t = tools({ send: vi.fn(async () => ({ error: answers[0] })) })
    expect([await sendReminders(d.client, 'token', Infinity, t), d.of('lead_reminder_done').length]).toEqual([{ due: 2, sent: 0, failed: 2 }, 0])
  })
  it('throw where what is due cannot be read', async () => {
    const client = { rpc: async () => ({ data: null, error: { message: 'down' } }) } as unknown as SupabaseClient
    await expect(sendReminders(client, 'token', Infinity, tools())).rejects.toThrow('lead_reminder_calls: down')
  })
})
