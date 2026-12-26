import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { wordsOf } from '../card'
import { asPerson } from '../named'
import { readInput } from '../tool'
import { ATTENDANCE_CHANGES } from './attendance'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: vi.fn() }))
vi.mock('@/lib/view-as-person', () => ({ viewingAsSomebody: async () => false }))
const lanes = vi.hoisted(() => ({ notIn: [] as Array<{ id: string; name: string }> }))
vi.mock('@/lib/attendance/today', () => ({ todayLanes: () => ({ total: 3, status: '', lanes: [{ key: 'in', rows: [] }, { key: 'not_in', rows: lanes.notIn.map(p => ({ p })) }] }) }))

/** Attendance's changes over two requests, on Saturday 26 December 2026: the pages' own actions, down to what the database is asked. */
const step = (seq: number, role: string, state: string, approver: string) => ({ id: `s${seq}`, seq, role, approverId: null, approver, state, decidedBy: null, onBehalf: false, note: '', arrivedAt: '2026-12-24T02:00:00Z', decidedAt: null })
const request = (over: object) => ({
  id: 'r1', ref: 'LV-2612-003', staffId: 'p1', who: 'NUR AINA', kind: 'leave', leaveCode: 'AL', from: '2026-12-29', to: '2026-12-30', days: 2, hours: null, detail: {}, reason: 'Family', attachment: null, hasAttachment: false,
  route: 'upline_then_hr', status: 'pending', onBehalf: false, by: 'NUR AINA', sentAt: '2026-12-24T02:00:00Z', decidedAt: null, steps: [step(1, 'upline', 'waiting', 'PETER'), step(2, 'hr', 'queued', 'HR')], events: [], ...over,
})
let requests: object[] = [], asked: Array<[string, Record<string, unknown>]> = [], reminded: object = {}, me = 'HR'
const db = {
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    asked.push([fn, args])
    const given: Record<string, unknown> = {
      att_config: { today: '2026-12-26', now: '10:00', me, people: [{ id: 'p9', name: 'PETER', hasLogin: true }], leaveTypes: [{ code: 'AL', name: 'Annual leave' }], otRates: [], policies: [], assignments: [], schedules: [], departments: [], holidays: [], fences: [] },
      att_requests_list: requests, att_month: {}, att_login_email_change: null, att_decide: { id: 'r1', ref: 'LV-2612-003', status: 'pending' }, att_remind: reminded,
    }
    return { data: given[fn] ?? null, error: null }
  },
} as unknown as SupabaseClient
const HR = { id: 'u', name: 'HR', role: 'hr', is_active: true, permissions: ['attendance'], actions: { 'attendance.view': 'all', 'attendance.edit': 'all', 'attendance.approve': 'all' } } as unknown as User

const of = (name: string) => ATTENDANCE_CHANGES.find(c => c.name === name)!
const as = <T>(work: (ctx: never) => Promise<T>) => asPerson({ user: HR, origin: 'https://portal.test' }, db, work as never) as Promise<T>
const settle = (name: string, given: object) => as(ctx => of(name).settle(readInput(of(name), given as never) as never, ctx))
const card = async (name: string, given: object) => { const s = await settle(name, given); return { s, words: wordsOf(await as(ctx => of(name).card(s as never, ctx))) } }
const run = (name: string, s: unknown) => { asked = []; return as(ctx => of(name).run(s as never, ctx)) }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T02:00:00Z'), toFake: ['Date'] })
  asked = []; me = 'HR'
  reminded = { sent: 1, noLogin: 1, noPhone: 0, recent: 0, asked: 2 }
  requests = [request({}), request({ id: 'r2', ref: 'PR-2612-001', who: 'SITI', kind: 'profile', leaveCode: null, from: null, to: null, days: null, steps: [step(1, 'hr', 'waiting', 'HR')] }), request({ id: 'r3', ref: 'LV-2612-001', who: 'OLD', status: 'approved' })]
  lanes.notIn = [{ id: 'p1', name: 'NUR AINA' }, { id: 'p2', name: 'PETER' }]
})
afterEach(() => vi.useRealTimers())

describe('a request', () => {
  it('is answered by its number or its person, on the portal: who, what, when, and whose step it is', async () => {
    expect(of('decide_attendance_request').risk).toBe('high')
    const { s, words } = await card('decide_attendance_request', { request: 'lv-2612-003', decision: 'approve' })
    expect(words).toMatch(/^Approve LV-2612-003\nWho: NUR AINA\nWhat: Annual leave\nWhen: .*29.*30 Dec.*\nHow much: 2.*\nReason: Family\nOn behalf of: PETER\nThen it waits for HR\.$/)
    expect(await run('decide_attendance_request', s)).toEqual({ said: 'LV-2612-003: approved, and waiting for the next step.', path: '/attendance/requests' })
    expect(asked.filter(([fn]) => fn === 'att_decide')).toEqual([['att_decide', { p_request: 'r1', p_approve: true, p_note: '' }]])
    // The upline themself answers in their own name.
    me = 'PETER'
    requests = [request({ steps: [{ ...step(1, 'upline', 'waiting', 'PETER'), approverId: 'p9' }, step(2, 'hr', 'queued', 'HR')] })]
    expect((await card('decide_attendance_request', { request: 'LV-2612-003', decision: 'approve' })).words).not.toContain('On behalf of')
    expect(await settle('decide_attendance_request', { request: 'nur aina', decision: 'reject', note: 'Short of people' })).toEqual({ id: 'r1', ref: 'LV-2612-003', approve: false, note: 'Short of people' })
  })

  it('needs why to be rejected, waits still, and never changes a person’s record', async () => {
    await expect(settle('decide_attendance_request', { request: 'LV-2612-003', decision: 'reject' })).rejects.toThrow('Give note: why it is rejected.')
    await expect(settle('decide_attendance_request', { request: 'LV-2612-001', decision: 'approve' })).rejects.toThrow('There is no waiting request “LV-2612-001”.')
    await expect(settle('decide_attendance_request', { request: 'PR-2612-001', decision: 'approve' })).rejects.toThrow('PR-2612-001 changes SITI’s own record: it is decided on Attendance › Requests.')
    const { s } = await card('decide_attendance_request', { request: 'LV-2612-003', decision: 'approve' })
    requests = []
    await expect(as(ctx => of('decide_attendance_request').card(s as never, ctx))).rejects.toThrow('LV-2612-003 is not waiting any more.')
  })
})

describe('who is not in yet', () => {
  it('is reminded: everybody, or the ones named', async () => {
    const { s, words } = await card('remind_not_in', {})
    expect(words).toBe('Remind 2 people\nNot in yet: NUR AINA, PETER')
    // As Remind all says it.
    expect(await run('remind_not_in', s)).toEqual({ said: 'Reminder sent to 1 · 1 can’t get one yet — no app notifications.', path: '/attendance/today' })
    expect(asked.filter(([fn]) => fn === 'att_remind')).toEqual([['att_remind', { p_staff: ['p1', 'p2'] }]])
    reminded = { sent: 1, noLogin: 0, noPhone: 0, recent: 0, asked: 1 }
    expect(await run('remind_not_in', s)).toMatchObject({ said: 'Reminder sent to everyone not in.' })
    const one = await settle('remind_not_in', { people: 'peter' })
    expect(one).toEqual({ ids: ['p2'], named: true })
    expect(await run('remind_not_in', one)).toMatchObject({ said: 'Reminder sent.' })
    lanes.notIn = []
    await expect(settle('remind_not_in', {})).rejects.toThrow('Everybody who clocks in today is in.')
    await expect(as(ctx => of('remind_not_in').card(s as never, ctx))).rejects.toThrow('They are all in now.')
  })
})
