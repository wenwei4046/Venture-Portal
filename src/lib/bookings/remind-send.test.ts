import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
import { sendMessengerText } from '@/lib/messenger/send'
import { UNSURE, sendReminders } from './remind-send'

// The database, as the clock meets it: what is due, and who is second.
function db(rows: { booking_id: string; kind: string; why: string }[], taken: string[] = []) {
  const calls: [string, Record<string, unknown> | undefined][] = [], started = new Set(taken)
  const rpc = vi.fn(async (fn: string, args?: Record<string, unknown>) => {
    calls.push([fn, args])
    if (fn === 'lead_reminder_calls') return { data: rows, error: null }
    if (fn !== 'lead_reminder_start') return { data: null, error: null }
    const key = `${args!.p_booking}${args!.p_kind}`
    if (started.has(key)) return { data: null, error: null }
    started.add(key)
    return { data: { pageId: 'p', psid: 'u' + args!.p_booking, body: 'Hi', buttons: ['Yes, coming', 'Change time'], lastInAt: null, startsAt: '2027-01-09T06:00:00+00:00' }, error: null }
  })
  return { client: { rpc } as unknown as SupabaseClient, calls }
}
const row = (id: string, why = '') => ({ booking_id: id, kind: 'before', why })

describe('the reminders it is time for', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends each as a follow-up goes, and keeps Meta’s answer', async () => {
    const { client, calls } = db([row('1'), row('2', 'No chat with them.')]), send = vi.fn(async () => ({ mid: 'm.1' }))
    expect(await sendReminders(client, 'token', Infinity, send)).toEqual({ due: 1, sent: 1, failed: 0 })
    expect(send.mock.calls[0]).toEqual([expect.objectContaining({ psid: 'u1', buttons: ['Yes, coming', 'Change time'], automatic: true, followUp: true }), 'token'])
    expect(calls.at(-1)).toEqual(['lead_reminder_done', { p_booking: '1', p_kind: 'before', p_starts: '2027-01-09T06:00:00+00:00', p_mid: 'm.1', p_error: null }])
  })
  it('sends nothing for one another clock has', async () => {
    const { client } = db([row('1')], ['1before']), send = vi.fn(async () => ({ mid: 'm' }))
    expect([await sendReminders(client, 'token', Infinity, send), send.mock.calls.length]).toEqual([{ due: 1, sent: 0, failed: 0 }, 0])
  })
  it('keeps why one was refused, and stops after five where nothing goes', async () => {
    const { client, calls } = db(Array.from({ length: 9 }, (_, i) => row(String(i)))), send = vi.fn(async () => ({ error: 'No token.' }))
    expect([await sendReminders(client, 'token', Infinity, send), calls.filter(c => c[0] === 'lead_reminder_done').every(c => c[1]!.p_error === 'No token.' && c[1]!.p_mid === null)]).toEqual([{ due: 9, sent: 0, failed: 5 }, true])
  })
  it('stops in time, and leaves the rest to the next', async () => {
    const { client } = db([row('1'), row('2')]), send = vi.fn(async () => ({ mid: 'm' }))
    expect([await sendReminders(client, 'token', Date.now() - 1, send), send.mock.calls.length]).toEqual([{ due: 2, sent: 0, failed: 0 }, 0])
  })
  it('keeps Meta’s answer the second time where the first did not go through', async () => {
    const { client, calls } = db([row('1')]), send = vi.fn(async () => ({ mid: 'm.1' }))
    let down = true
    const once = { rpc: async (fn: string, args?: Record<string, unknown>) => { if (fn !== 'lead_reminder_done' || !down) return client.rpc(fn, args); down = false; return { data: null, error: { message: 'down' } } } } as unknown as SupabaseClient
    expect([await sendReminders(once, 'token', Infinity, send), send.mock.calls.length, calls.at(-1)![0]]).toEqual([{ due: 1, sent: 1, failed: 0 }, 1, 'lead_reminder_done'])
  })
  it('leaves one on its way where nobody knows whether Meta has it, by the words the sender has for that', async () => {
    const say = async (f: typeof fetch) => { const r = await sendMessengerText({ pageId: '1', psid: '2', body: 'Hi', token: 't', window: 'open' }, f); return r.ok ? '' : r.error }
    const answers = [await say(async () => { throw new Error('reset') }), await say(async () => new Response('{}')), await say(async () => new Response('{"error":{"code":190}}', { status: 400 }))]
    expect(answers.map(a => UNSURE.test(a))).toEqual([true, true, false])
    const { client, calls } = db([row('1'), row('2')]), send = vi.fn(async () => ({ error: answers[0] }))
    expect([await sendReminders(client, 'token', Infinity, send), calls.some(c => c[0] === 'lead_reminder_done')]).toEqual([{ due: 2, sent: 0, failed: 2 }, false])
  })
  it('throws where what is due cannot be read', async () => {
    const client = { rpc: async () => ({ data: null, error: { message: 'down' } }) } as unknown as SupabaseClient
    await expect(sendReminders(client, 'token')).rejects.toThrow('lead_reminder_calls: down')
  })
})
