import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-03 — The webhook, as Meta calls it: what the CRM's own function is handed, and what is done once Meta has its answer.

const h = vi.hoisted(() => ({ rpc: vi.fn(), later: [] as Array<() => unknown>, auto: vi.fn(async () => 0), keep: vi.fn(async () => 0) }))
vi.mock('server-only', () => ({}))
vi.mock('next/server', async load => ({ ...(await load<typeof import('next/server')>()), after: (job: () => unknown) => { h.later.push(job) } }))
vi.mock('@/lib/supabase/admin', () => ({ createClient: () => ({ rpc: h.rpc }), adminClient: () => ({ rpc: h.rpc }), createAdminClient: () => ({ rpc: h.rpc }) }))
vi.mock('@/lib/member/crm-auto-reply', () => ({ sendAutoReplies: h.auto }))
vi.mock('@/lib/member/crm-media-keep', () => ({ keepCustomerMedia: h.keep }))

const photo = (n: number) => ({ type: 'image', payload: { url: `https://scontent.xx.fbcdn.net/v/${n}.jpg` } })
const call = async (body: object) => {
  const raw = JSON.stringify(body), { POST } = await import('./route')
  return POST(new Request('https://x.example/api/messenger/v1/webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', 'secret').update(raw).digest('hex')}` } }))
}
beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ data: { messages: 3 }, error: null }); h.auto.mockClear(); h.keep.mockClear(); h.later.length = 0
  vi.stubEnv('META_APP_SECRET', 'secret'); vi.stubEnv('META_PAGE_IDS', '100'); vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
})

describe('a customer of the CRM’s sends three photos in one message', () => {
  const body = { object: 'page', entry: [{ id: '100', messaging: [{ sender: { id: '77' }, timestamp: 1767312000000, message: { mid: 'm_1', attachments: [photo(1), photo(2), photo(3)] } }] }] }
  it('all three are kept, and every file is copied; the automatic reply answers the first alone', async () => {
    expect((await call(body)).status).toBe(200)
    const crm = h.rpc.mock.calls.find(c => c[0] === 'crm_ingest_messenger')!
    expect((crm[1] as { p_messages: Array<{ externalId: string }> }).p_messages.map(m => m.externalId)).toEqual(['m_1', 'm_1#2', 'm_1#3'])
    for (const job of h.later) await job()
    expect((h.auto.mock.calls[0] as unknown as unknown[])[2]).toEqual(['m_1'])
    expect((h.keep.mock.calls[0] as unknown as Array<{ externalIds: string[] }>)[1].externalIds).toEqual(['m_1', 'm_1#2', 'm_1#3'])
  })
  it('a delivery that is not Meta’s is not taken', async () => {
    const { POST } = await import('./route')
    h.rpc.mockClear()
    vi.stubEnv('META_APP_SECRET', '')
    expect((await POST(new Request('https://x.example', { method: 'POST', body: '{}' }))).status).toBe(503)
    expect(h.rpc).not.toHaveBeenCalled()
  })
})
