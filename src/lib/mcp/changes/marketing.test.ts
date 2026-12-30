import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { wordsOf } from '../card'
import { asPerson } from '../named'
import { readInput } from '../tool'
import { MARKETING_CHANGES } from './marketing'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: vi.fn() }))

/** Marketing's changes over one task, on Saturday 26 December 2026: the pages' own actions, down to what the database is asked. */
const [TASK, CAR, MEI, ALI, SITI] = [1, 2, 3, 4, 5].map(n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`)
const TRACK = 'TSK-CAR-2612-009'
const team = [
  { id: MEI, user: 'u1', full: 'TAN MEI LING', first: 'Mei', title: 'MARKETING MANAGER', capacity: 5 },
  { id: ALI, user: 'u2', full: 'ALI BIN ABU', first: 'Ali', title: 'GRAPHIC DESIGNER', capacity: 1 },
  { id: SITI, user: 'u3', full: 'SITI', first: 'Siti', title: 'VIDEOGRAPHER', capacity: 1 },
]
const sub = { id: CAR, code: 'CAR', name: 'Carres', client: false, pic: 'Jason' }
const project = { id: TASK, trackId: TRACK, kind: 'quick', sub: CAR, title: 'Raya visual', status: 'active', owner: MEI, cur: 0, qType: 'ads', startsOn: '2026-12-24', dueOn: '2027-01-05', createdAt: '2026-12-24T01:00:00Z', updatedAt: '2026-12-24T01:00:00Z' }
const art = (over: object = {}) => ({ project: TASK, idx: 0, name: 'Final art', dept: 'GRAPHIC DESIGNER', owner: ALI, appr: [{ ids: [MEI], rule: 'any' }], sla: 5, status: 'accepted', startedAt: '2026-12-24T02:00:00Z', startsOn: '2026-12-24', dueOn: '2027-01-05', ver: 0, ...over })

let asked: Array<[string, Record<string, unknown>]> = [], me = ALI, stage = art(), before: object[] = [], cos: object[] = [sub]
const db = {
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    asked.push([fn, args])
    const given: Record<string, unknown> = {
      mkt_board: { today: '2026-12-26', me, team, subs: cos, projects: [project], stages: [stage], subtasks: [], holidays: [], dates: [], ads: [] },
      mkt_project: { today: '2026-12-26', me, viewer: { staff: me, manages: me === MEI }, team, sub, project: { ...project, cur: before.length }, stages: [...before, stage], subtasks: [], events: [], series: null, holidays: [] },
      mkt_search: { projects: [{ trackId: TRACK, title: 'Raya visual' }] }, mkt_task_make: { id: 'new', track: 'TSK-CAR-2612-010', open: 'new' }, mkt_nudge: { who: 'ALI BIN ABU', already: false }, mkt_key_date_save: [],
    }
    return { data: given[fn] ?? {}, error: null }
  },
  from: () => { const q: Record<string, unknown> = {}; for (const f of ['select', 'eq', 'in', 'order', 'limit', 'is', 'not']) q[f] = () => q; q.then = (r: (x: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r); return q },
} as unknown as SupabaseClient
const USER = { id: 'u', name: 'ALI', role: 'staff', is_active: true, permissions: ['marketing'], actions: Object.fromEntries(['view', 'create', 'edit', 'approve', 'manage'].map(a => [`marketing.${a}`, 'all'])) } as unknown as User

const of = (name: string) => MARKETING_CHANGES.find(c => c.name === name)!
const as = <T>(work: (ctx: never) => Promise<T>) => asPerson({ user: USER, origin: 'https://portal.test' }, db, work as never) as Promise<T>
const settle = (name: string, given: object) => as(ctx => of(name).settle(readInput(of(name), given as never) as never, ctx))
const card = async (name: string, given: object) => { const s = await settle(name, given); return { s, words: wordsOf(await as(ctx => of(name).card(s as never, ctx))) } }
const run = (name: string, s: unknown) => { asked = []; return as(ctx => of(name).run(s as never, ctx)) }
const sentTo = (fn: string) => asked.filter(([f]) => f === fn).map(([, args]) => args)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T02:00:00Z'), toFake: ['Date'] })
  asked = []; me = ALI; stage = art(); before = []; cos = [sub]
})
afterEach(() => vi.useRealTimers())

describe('a quick task', () => {
  it('starts with who does each step, as New Task sends it', async () => {
    const { s, words } = await card('create_marketing_task', { title: 'CNY poster', subsidiary: 'carres', kind: 'ads', brief: 'Two sizes', steps: 'Design | Ali | 3 | Mei\nPost it | siti | 1' })
    expect(words).toBe('Start “CNY poster”\nFor: Carres\nKind: Ads\nTo do: Two sizes\n1. Design: Ali Bin Abu · 3 working days · Tan Mei Ling approves\n2. Post it: Siti · 1 working day\nWhoever has a step is told.')
    expect(await run('create_marketing_task', s)).toEqual({ said: 'Started: TSK-CAR-2612-010.', path: '/marketing/projects/TSK-CAR-2612-010' })
    expect(sentTo('mkt_task_make')[0]).toMatchObject({
      p_subsidiary: CAR, p_kind: 'quick', p_title: 'CNY poster', p_q_type: 'ads', p_brief: 'Two sizes',
      p_stages: [{ name: 'Design', who: ALI, sla: 3, appr: [MEI], form: [] }, { name: 'Post it', who: SITI, sla: 1, appr: [], form: [] }],
    })
  })

  // 2026-12-31 — who is in charge of all of it, with a step of it or without.
  it('says who is in charge, more than one; nobody, and nothing of it is sent', async () => {
    const start = (over: object) => card('create_marketing_task', { title: 'CNY poster', subsidiary: 'carres', kind: 'ads', steps: 'Design | Ali | 3', ...over })
    const { s, words } = await start({ in_charge: 'Siti, ali, siti' })
    expect(words).toBe('Start “CNY poster”\nFor: Carres\nKind: Ads\nIn charge: Siti, Ali Bin Abu\n1. Design: Ali Bin Abu · 3 working days\nWhoever has a step, or is in charge, is told.')
    await run('create_marketing_task', s)
    expect(sentTo('mkt_task_make')[0]).toMatchObject({ p_more: { inCharge: [SITI, ALI] } })
    await run('create_marketing_task', (await start({})).s)
    expect(sentTo('mkt_task_make')[0]).not.toHaveProperty('p_more')
    await expect(start({ in_charge: 'Zed' })).rejects.toThrow('There is no person on Marketing\'s team Zed.')
  })

  it('is asked back when a step, a person or the subsidiary is not clear', async () => {
    const start = (over: object) => settle('create_marketing_task', { title: 'X', subsidiary: 'CAR', kind: 'ads', steps: 'Design | Ali | 3', ...over })
    await expect(start({ steps: 'Design by Ali' })).rejects.toThrow('Step 1 is written: what | who | working days, 1 to 30 | who approves it.')
    await expect(start({ steps: 'Design | Ali | 40' })).rejects.toThrow('Step 1 is written')
    await expect(start({ steps: 'Design | Zed | 2' })).rejects.toThrow('There is no person on Marketing\'s team Zed.')
    await expect(start({ subsidiary: 'Nobody' })).rejects.toThrow('There is no subsidiary or client Nobody.')
  })

  // The user's own test, 27 Dec 2026 (9): as New Task, which does not offer one that has stopped.
  it('is for no company that is closed', async () => {
    cos = [sub, { ...sub, id: 'cmi', code: 'CMI', name: 'CMI', closed: true }]
    await expect(settle('create_marketing_task', { title: 'X', subsidiary: 'cmi', kind: 'ads', steps: 'Design | Ali | 3' })).rejects.toThrow('Marketing starts nothing new for CMI.')
  })
})

describe('a task under way', () => {
  it('has a piece split off by whoever holds the stage, due by the stage’s own day', async () => {
    const { s, words } = await card('add_marketing_subtask', { task: TRACK, what: 'Cut-out of the sofa', who: 'Siti', due: '2026-12-30' })
    expect(words).toBe(`Subtask of ${TRACK} · Raya visual\nStage: Final art\nWhat: Cut-out of the sofa\nWho: Siti\nDue: Wed 30 Dec 2026\nSiti is told.`)
    await run('add_marketing_subtask', s)
    expect(sentTo('mkt_subtask_add')).toEqual([{ p_project: TASK, p_title: 'Cut-out of the sofa', p_assignee: SITI, p_due: '2026-12-30', p_field: null }])
    await expect(settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'Siti', due: '2027-01-06' })).rejects.toThrow('from today to 2027-01-05, the stage’s own.')
    await expect(settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'me', due: '2026-12-30' })).rejects.toThrow('A subtask goes to somebody else on the team.')
    // The stage's own day passed: today, as the page and the database take it.
    stage = art({ dueOn: '2026-12-23' })
    expect(await settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'Siti', due: '2026-12-26' })).toMatchObject({ due: '2026-12-26' })
    await expect(settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'Siti', due: '2026-12-27' })).rejects.toThrow('due is today')
    for (const at of [{ status: 'review', ver: 1 }, { status: 'todo', startedAt: null }]) {
      stage = art(at)
      await expect(settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'Siti', due: '2026-12-30' })).rejects.toThrow('Final art takes a subtask once it is started, and until it is submitted.')
    }
    me = MEI
    await expect(settle('add_marketing_subtask', { task: TRACK, what: 'X', who: 'Siti', due: '2026-12-30' })).rejects.toThrow('Final art is Ali Bin Abu’s stage, not this person’s.')
  })

  it('has whoever it waits on nudged: the one doing it, or its approver — by whoever waits, or a manager', async () => {
    me = MEI
    const { s, words } = await card('nudge_marketing_task', { task: 'raya visual' })
    expect(words).toBe(`Nudge Ali Bin Abu\nTask: ${TRACK} · Raya visual\nWaiting for: Final art`)
    expect(await run('nudge_marketing_task', s)).toMatchObject({ said: 'Ali Bin Abu is nudged.' })
    expect(sentTo('mkt_nudge')).toEqual([{ p_project: TASK }])
    stage = art({ status: 'review', ver: 1 })
    me = ALI
    expect((await card('nudge_marketing_task', { task: TRACK })).words).toBe(`Nudge Tan Mei Ling\nTask: ${TRACK} · Raya visual\nWaiting for: Approval of Final art`)
    stage = art()
    await expect(card('nudge_marketing_task', { task: TRACK })).rejects.toThrow('It waits for this person.')
    // Marketing · Edit alone: what they wait for, nothing else.
    const { 'marketing.manage': _, ...staff } = USER.actions as Record<string, string>
    const nudge = of('nudge_marketing_task')
    const by = { ...USER, actions: staff } as unknown as User
    expect([nudge.may(by), nudge.may({ ...USER, actions: { 'marketing.view': 'all' } } as unknown as User)]).toEqual([true, false])
    const asks = async () => asPerson({ user: by, origin: 'https://portal.test' }, db, (async (ctx: never) => nudge.card(await nudge.settle(readInput(nudge, { task: TRACK } as never) as never, ctx) as never, ctx)) as never)
    me = SITI
    await expect(asks()).rejects.toThrow('Only whoever waits for it, or Marketing’s managers, may nudge.')
    me = MEI
    expect(wordsOf(await asks() as never)).toContain('Nudge Ali Bin Abu')
  })

  it('is approved by whom it waits for, that version alone — on the portal', async () => {
    expect(of('decide_marketing_stage').risk).toBe('high')
    await expect(card('decide_marketing_stage', { task: TRACK, decision: 'approve' })).rejects.toThrow(`Final art of ${TRACK} is not waiting for this person’s approval.`)
    me = MEI
    stage = art({ status: 'review', ver: 2, work: { notes: 'Blue one', links: [{ url: 'https://canva.com/x', label: 'Canva' }], files: [{ path: 'a/b.png', name: 'raya.png' }], vals: {} } })
    const { s, words } = await card('decide_marketing_stage', { task: TRACK, decision: 'ask_for_changes', reason: 'Bigger logo' })
    expect(words).toBe(`Ask for changes to Final art\nTask: ${TRACK} · Raya visual\nDone by: Ali Bin Abu\nVersion: v2\nFiles: raya.png\nLinks: Canva (canva.com)\nNotes: Blue one\nChanges: Bigger logo\nAli Bin Abu is told.`)
    await run('decide_marketing_stage', s)
    // For the version that was shown: a newer one by then is refused.
    expect(sentTo('mkt_stage_step')).toEqual([{ p_project: TASK, p_step: 'changes', p_stage: 0, p_ver: 2, p_level: null, p_reason: 'Bigger logo' }])
    await expect(settle('decide_marketing_stage', { task: TRACK, decision: 'ask_for_changes' })).rejects.toThrow('Give reason: what to change.')
    // Its changes go back to the stage before: whoever did that one is told.
    before = [art({ name: 'Copy', owner: SITI, status: 'done' })]
    stage = { ...stage, idx: 1, spec: { back: 0 } } as typeof stage
    expect((await card('decide_marketing_stage', { task: TRACK, decision: 'ask_for_changes', reason: 'Bigger logo' })).words).toMatch(/\nIt goes back to Copy: Siti is told\.$/)
    expect((await card('decide_marketing_stage', { task: TRACK, decision: 'approve' })).words).toMatch(/\nThe work goes on to whoever is next\.$/)
    before = []; stage = art({ status: 'review', ver: 2 })
    // A newer version came in while it waited.
    stage = { ...stage, ver: 3 }
    await expect(as(ctx => of('decide_marketing_stage').card(s as never, ctx))).rejects.toThrow('is not waiting for this person’s approval.')
  })
})

describe('a key date', () => {
  it('goes on the subsidiary’s calendar', async () => {
    const { s, words } = await card('add_marketing_key_date', { subsidiary: 'CAR', day: '2027-02-06', name: 'CNY', every_year: true })
    expect(words).toBe('Key date for Carres\nWhat: CNY\nWhen: Sat 6 Feb 2027, every year')
    expect(await run('add_marketing_key_date', s)).toEqual({ said: 'It is on the calendar.', path: '/marketing/subsidiaries/CAR' })
    expect(sentTo('mkt_key_date_save')).toEqual([{ p_sub: CAR, p_id: null, p_patch: { day: '2027-02-06', name: 'CNY', yearly: true } }])
    await expect(settle('add_marketing_key_date', { subsidiary: 'CAR', day: '6 Feb', name: 'CNY' })).rejects.toThrow('day is a day, YYYY-MM-DD.')
  })
})
