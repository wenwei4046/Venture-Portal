import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: async () => ({ data: [], error: null }) }) }))
const { sendLeadFollowUps } = await import('./follow-up-send')
const { deliver } = await import('./messenger')
const { followUpProblem, nextDay, sameFollowUp } = await import('./follow-up')
const { GET } = await import('@/app/api/lead-follow-up/route')

describe('Lead View › Follow-up (mig 20261223040000)', () => {
  const dbOf = (due: number, taken: (id: string) => boolean) => {
    const calls: string[] = []
    const rpc = async (fn: string, a?: { p_contact: string }) => {
      calls.push(`${fn} ${a?.p_contact ?? ''}`.trim())
      if (fn === 'lead_follow_up_due') return { data: Array.from({ length: due }, (_, i) => ({ contact_id: `c${i}`, day: 3 })), error: null }
      if (fn === 'lead_follow_up_start') return { data: a!.p_contact !== 'c1', error: null }
      return { data: taken(a!.p_contact), error: null }
    }
    return { db: { rpc } as unknown as SupabaseClient, calls }
  }
  it('starts, sends and closes each; one no longer due is left', async () => {
    const send = vi.fn(async () => 1)
    const { db, calls } = dbOf(3, () => true)
    expect(await sendLeadFollowUps(db, 'T', Infinity, send)).toEqual({ due: 3, sent: 2, failed: 0 })
    expect(send.mock.calls).toEqual([[db, ['c0'], 'T', { followUp: true }], [db, ['c2'], 'T', { followUp: true }]])
    expect([...calls].sort()).toEqual(['lead_follow_up_done c0', 'lead_follow_up_done c2', 'lead_follow_up_due', 'lead_follow_up_start c0', 'lead_follow_up_start c1', 'lead_follow_up_start c2'])
  })
  it('stops after five refusals with nothing sent (the four under way finish), and in time', async () => {
    expect(await sendLeadFollowUps(dbOf(40, () => false).db, 'T', Infinity, async () => 0)).toMatchObject({ due: 40, sent: 0, failed: 9 })
    expect((await sendLeadFollowUps(dbOf(4, () => true).db, 'T', 0, async () => 1)).sent).toBe(0)
  })
  // 2 January 2027: a database that would start or close none of them was in the log alone.
  it('tells whoever asks what the database refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const no = { code: '42883', message: 'no' }
    for (const broken of ['lead_follow_up_start', 'lead_follow_up_done']) {
      const { db } = dbOf(1, () => true), wrong: unknown[] = []
      const rpc = async (fn: string, a: { p_contact: string }) => (fn === broken ? { data: null, error: no } : (db as unknown as { rpc: (f: string, a: unknown) => Promise<unknown> }).rpc(fn, a))
      await sendLeadFollowUps({ rpc } as unknown as SupabaseClient, 'T', Infinity, async () => 1, e => wrong.push(e))
      expect(wrong, broken).toEqual([no])
    }
    await expect(sendLeadFollowUps({ rpc: async () => ({ data: null, error: no }) } as unknown as SupabaseClient, 'T')).rejects.toMatchObject({ cause: no })
    vi.restoreAllMocks()
  })
  it('goes past 24 hours as a plain message, never with the Human Agent tag', async () => {
    const bodies: string[] = []
    const f = (async (u: string, init?: RequestInit) => { if (init?.body) bodies.push(String(init.body)); return new Response(JSON.stringify(String(u).includes('access_token') ? { access_token: 'P' } : { message_id: 'm1' })) }) as unknown as typeof fetch
    const o = { pageId: '946946021838962', psid: '7700001', body: 'Hi', lastInAt: '2026-12-20T03:00:00Z', automatic: true }
    const now = new Date('2026-12-23T03:00:00Z')
    expect(await deliver({ ...o, followUp: true }, 'SYS', now, f)).toEqual({ mid: 'm1' })
    expect(bodies[0]).toContain('RESPONSE')
    expect(bodies[0]).not.toContain('HUMAN_AGENT')
    expect(await deliver(o, 'SYS', now, f)).toHaveProperty('error')
  })
  it('days and checks', () => {
    const a = { day: 3, time: '12:00', flowId: 't' }
    expect([nextDay([]), nextDay([a]), nextDay([a, { ...a, day: 7 }])]).toEqual([3, 5, 6])
    expect(followUpProblem(true, [], [])).toMatch(/Add a step/)
    expect(followUpProblem(false, [a], [])).toMatch(/Pick a reply template/)
    expect(followUpProblem(true, [a], [{ id: 't' }])).toBeNull()
    expect(sameFollowUp({ on: true, steps: [a, { ...a, day: 5 }] }, { on: true, steps: [{ ...a, day: 5 }, a] })).toBe(true)
  })
})

describe('/api/lead-follow-up', () => {
  const was = { ...process.env }
  afterEach(() => { process.env = { ...was } })
  it('answers Vercel Cron only', async () => {
    process.env.CRON_SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
    process.env.META_SYSTEM_USER_TOKEN = 'T'
    const ask = (h = {}) => GET(new Request('https://erp.example/api/lead-follow-up', { headers: h }))
    expect((await ask()).status).toBe(401)
    expect((await ask({ authorization: `Bearer ${process.env.CRON_SECRET}` })).status).toBe(200)
  })
})
