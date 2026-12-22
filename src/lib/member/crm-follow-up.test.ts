import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: async () => ({ data: [], error: null }) }) }))
const { sendFollowUps } = await import('./crm-follow-up')
const { GET } = await import('@/app/api/crm-follow-up/route')

const row = (id: string, extra = {}) => ({ contact_id: id, account_id: 'N1', customer: '6012' + id, first_name: 'Tan', day: 3, template_id: 'T', meta_name: 'followup', language: 'zh_CN', body: 'Hi {name}', parts: {}, ...extra })

describe('day 3 and day 5 templates', () => {
  it('claims, sends and records each; one already claimed, one Meta refuses, one with a video header', async () => {
    const calls: [string, Record<string, unknown> | undefined][] = []
    const db = { rpc: async (fn: string, args?: Record<string, unknown>) => {
      calls.push([fn, args])
      if (fn === 'crm_follow_up_due') return { data: [row('1'), row('2'), row('3', { day: 5 }), row('4', { parts: { header: { format: 'VIDEO' } } })], error: null }
      if (fn === 'crm_follow_up_claim') return { data: args?.p_contact === '2' ? null : 'm' + args?.p_contact, error: null }
      return { data: null, error: null }
    } } as unknown as SupabaseClient
    const f = vi.fn(async (_u: string, init: RequestInit) => String(init.body).includes('60123')
      ? new Response(JSON.stringify({ error: { code: 131049, message: 'no' } }), { status: 400 })
      : new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }))) as unknown as typeof fetch
    expect(await sendFollowUps(db, 'T', Infinity, f)).toEqual({ due: 4, sent: 1, failed: 1 })
    expect(calls.find(c => c[0] === 'crm_follow_up_claim')?.[1]).toEqual({ p_contact: '1', p_day: 3, p_template: 'T', p_body: 'Hi Tan' })
    expect(calls.filter(c => c[0] === 'crm_auto_reply_done').map(c => [c[1]?.p_id, c[1]?.p_external_id])).toEqual([['m1', 'wamid.1'], ['m3', null]])
    expect(await sendFollowUps(db, 'T', 0, f)).toEqual({ due: 4, sent: 0, failed: 0 })
  })
})

describe('/api/crm-follow-up', () => {
  const was = { ...process.env }
  afterEach(() => { process.env = { ...was } })
  it('answers Vercel Cron only', async () => {
    process.env.CRON_SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
    process.env.META_SYSTEM_USER_TOKEN = 'T'
    const ask = (h = {}) => GET(new Request('https://erp.example/api/crm-follow-up', { headers: h }))
    expect((await ask()).status).toBe(401)
    expect((await ask({ authorization: `Bearer ${process.env.CRON_SECRET}` })).status).toBe(200)
    delete process.env.META_SYSTEM_USER_TOKEN
    expect((await ask()).status).toBe(503)
  })
})
