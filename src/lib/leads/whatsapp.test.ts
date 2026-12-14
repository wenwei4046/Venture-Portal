import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leadWhatsAppRows, sendableTemplates, splitDelivery, waMediaKind } from './whatsapp'
import { deliverWhatsApp, deliverWhatsAppFile, deliverWhatsAppTemplate, takeLeadWhatsApp, whatsAppLines, WA_SHUT } from './whatsapp-server'
import { keepMedia } from './media-keep'
import { pageName, pageState, routeRows, type LeadPage } from './pages'
import { replyWindowOf } from './inbox'

vi.mock('server-only', () => ({}))

const LEAD = '7001', CRM = '1438056256053876', LEAD_WABA = '8001', CRM_WABA = '1593040875095936'
const lines = { numbers: [LEAD], accounts: [LEAD_WABA] }
const change = (number: string, value: object) => ({ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: number }, ...value } })
const text = (id: string, more: object = {}) => ({ id, from: '60123384721', timestamp: '1765700000', type: 'text', text: { body: 'Hi' }, ...more })
const now = new Date('2026-12-15T04:00:00Z')

describe('splitDelivery', () => {
  const mixed = { object: 'whatsapp_business_account', entry: [
    { id: CRM_WABA, changes: [change(CRM, { messages: [text('c1')] })] },
    { id: LEAD_WABA, changes: [change(LEAD, { messages: [text('l1')] }), { field: 'message_template_status_update', value: { event: 'APPROVED' } }] },
  ] }
  it('gives each side its own numbers, and nothing of the other’s', () => {
    const { crm, lead } = splitDelivery(mixed, lines)
    expect(JSON.stringify(crm)).toContain('c1')
    expect(JSON.stringify(crm)).not.toContain('l1')
    expect(JSON.stringify(crm)).not.toContain('APPROVED')
    expect(JSON.stringify(lead)).toContain('l1')
    expect(JSON.stringify(lead)).not.toContain('c1')
  })
  it('hands the CRM its delivery untouched when none of it is Lead View’s', () => {
    const only = { object: 'x', entry: [mixed.entry[0]] }
    expect(splitDelivery(only, lines)).toEqual({ crm: only, lead: null })
    expect(splitDelivery(mixed, { numbers: [], accounts: [] }).crm).toBe(mixed)
    expect(splitDelivery(only, lines).crm).toBe(only)
  })
  it('leaves the CRM nothing when all of it is Lead View’s', () => {
    expect(splitDelivery({ object: 'x', entry: [mixed.entry[1]] }, lines).crm).toBeNull()
  })
})

it('reads what a reply quotes and a file’s own name', () => {
  const { messages } = leadWhatsAppRows({ object: 'whatsapp_business_account', entry: [{ id: LEAD_WABA, changes: [change(LEAD, { messages: [
    text('a', { context: { id: 'wamid.before' } }),
    { id: 'b', from: '60123384721', timestamp: '1765700001', type: 'document', document: { id: '123456', mime_type: 'application/pdf', filename: 'Plan.pdf' } },
  ] })] }] })
  expect(messages[0]).toMatchObject({ externalId: 'a', phoneNumberId: LEAD, waId: '60123384721', replyToMid: 'wamid.before' })
  expect(messages[1]).toMatchObject({ body: '[File] Plan.pdf', mediaId: '123456', replyToMid: null })
})

describe('what a file goes as', () => {
  it('shows only what WhatsApp shows, else a document', () => {
    expect(waMediaKind('image/jpeg', 1000)).toBe('image')
    expect(waMediaKind('image/jpeg', 6 * 1024 * 1024)).toBe('document')
    expect(waMediaKind('image/webp', 1000)).toBe('document')
    expect(waMediaKind('video/mp4', 1000)).toBe('video')
    expect(waMediaKind('audio/mp4;codecs=mp4a.40.2', 1000)).toBe('audio')
    expect(waMediaKind('audio/webm', 1000)).toBe('document')
    expect(waMediaKind('video/quicktime', 1000)).toBe('video')
  })
})

it('offers only approved templates that words alone can fill', () => {
  const t = (name: string, components: object[], status = 'APPROVED') => ({ name, language: 'en', status, category: 'MARKETING', components }) as never
  const body = (words: string) => ({ type: 'BODY', text: words })
  expect(sendableTemplates([
    t('ok', [body('Hi {{1}}, {{2}} is on.'), { type: 'FOOTER', text: '2990s' }]),
    t('waiting', [body('Hi')], 'PENDING'),
    t('picture', [{ type: 'HEADER', format: 'IMAGE' }, body('Hi')]),
    t('named', [body('Hi {{name}}')]),
    t('link', [body('Hi'), { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Open', url: 'https://x.my/{{1}}' }] }]),
  ])).toEqual([{ name: 'ok', language: 'en', text: 'Hi {{1}}, {{2}} is on.', params: 2, header: '', footer: '2990s', buttons: [] }])
})

describe('sending', () => {
  const yes = () => vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify({ id: '555555', messages: [{ id: 'wamid.x' }] }), { status: 200 }))
  const sent = (f: ReturnType<typeof yes>, i = 0) => JSON.parse(String((f.mock.calls[i][1] as RequestInit).body))
  const to = { number: LEAD, waId: '60123384721', lastInAt: '2026-12-15T03:00:00Z' }
  it('goes from the brand’s own number, quoting', async () => {
    const f = yes()
    expect(await deliverWhatsApp({ ...to, body: 'Yes', replyToMid: 'wamid.q' }, 'tok', now, f as never)).toEqual({ mid: 'wamid.x' })
    expect(String(f.mock.calls[0][0])).toContain(`/${LEAD}/messages`)
    expect(sent(f)).toMatchObject({ to: '60123384721', context: { message_id: 'wamid.q' } })
  })
  it('asks Meta nothing after 24 hours; a template still goes', async () => {
    const f = yes()
    expect(await deliverWhatsApp({ ...to, lastInAt: '2026-12-14T03:00:00Z', body: 'Yes' }, 'tok', now, f as never)).toEqual({ error: WA_SHUT })
    expect(f).not.toHaveBeenCalled()
    expect(await deliverWhatsAppTemplate(to, { name: 'ok', language: 'en', params: ['Wei'] }, 'tok', f as never)).toEqual({ mid: 'wamid.x' })
    expect(sent(f)).toMatchObject({ type: 'template', template: { name: 'ok' } })
  })
  it('uploads a file, then sends it', async () => {
    const f = yes()
    expect(await deliverWhatsAppFile({ ...to, caption: 'Look' }, new Blob(['x']), 'a.jpg', 'image/jpeg', 'tok', now, f as never)).toEqual({ mid: 'wamid.x' })
    expect(String(f.mock.calls[0][0])).toContain(`/${LEAD}/media`)
    expect(sent(f, 1)).toMatchObject({ type: 'image', image: { id: '555555', caption: 'Look' } })
  })
})

describe('files as the CRM sends them', () => {
  const to = { number: LEAD, waId: '60123384721', lastInAt: '2026-12-15T03:00:00Z', caption: '' }
  const meta = (refuse: (type: string) => boolean) => {
    const sent: Array<{ type: string; voice?: boolean }> = [], uploads: Array<{ type: string }> = []
    const f = async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith('/media')) {
        const file = (init!.body as FormData).get('file') as File
        uploads.push({ type: file.type })
        return new Response(JSON.stringify({ id: '555555' }), { status: 200 })
      }
      const m = JSON.parse(String(init!.body))
      sent.push({ type: m.type, ...(m.audio?.voice ? { voice: true } : {}) })
      return refuse(m.type) ? new Response(JSON.stringify({ error: { message: 'no' } }), { status: 400 }) : new Response(JSON.stringify({ messages: [{ id: 'wamid.x' }] }), { status: 200 })
    }
    return { sent, uploads, f: f as never }
  }
  it('a recording is a voice message', async () => {
    const m = meta(() => false)
    expect(await deliverWhatsAppFile(to, new Blob(['x']), 'v.ogg', 'audio/ogg', 'tok', now, m.f)).toEqual({ mid: 'wamid.x' })
    expect(m.sent).toEqual([{ type: 'audio', voice: true }])
    expect(m.uploads[0].type).toBe('audio/ogg; codecs=opus')
  })
  it('an iPhone video goes as MP4; refused, as a document', async () => {
    const m = meta(t => t === 'video')
    expect(await deliverWhatsAppFile(to, new Blob(['x']), 'a.mov', 'video/quicktime', 'tok', now, m.f)).toEqual({ mid: 'wamid.x' })
    expect(m.sent.map(x => x.type)).toEqual(['video', 'document'])
    expect(m.uploads.map(u => u.type)).toEqual(['video/mp4', 'video/quicktime'])
  })
})

describe('taking a delivery', () => {
  it('hands on the customer’s reactions, never as a message', async () => {
    const ok = client(() => ({ data: { messages: 0 }, error: null }))
    const body = { entry: [{ id: LEAD_WABA, changes: [change(LEAD, { messages: [{ id: 'r', from: '60123384721', type: 'reaction', reaction: { message_id: 'wamid.ours', emoji: '❤️' } }] })] }] }
    expect(await takeLeadWhatsApp(ok.db, body, 'tok', () => undefined)).toEqual({ ok: true, messages: 0 })
    expect(ok.rpc.mock.calls[0][1]).toMatchObject({ p_messages: [] })
    expect(ok.rpc.mock.calls[1]).toEqual(['lead_ingest_whatsapp_reactions', { p_reactions: [{ target: 'wamid.ours', emoji: '❤️' }] }])
  })
  const client = (answer: (fn: string) => { data: unknown; error: { message: string; code?: string } | null }) => {
    const rpc = vi.fn(async (fn: string, _args?: unknown) => answer(fn))
    return { rpc, db: { rpc } as unknown as SupabaseClient }
  }
  it('never guesses whose a number is', async () => {
    expect(await whatsAppLines(client(() => ({ data: null, error: { message: 'down' } })).db)).toBeNull()
    expect(await whatsAppLines(client(() => ({ data: null, error: { message: 'no function', code: 'PGRST202' } })).db)).toEqual({ numbers: [], accounts: [] })
    expect(await whatsAppLines(client(() => ({ data: lines, error: null })).db)).toEqual(lines)
  })
  it('a failure is said, so Meta sends it again', async () => {
    const body = { entry: [{ id: LEAD_WABA, changes: [change(LEAD, { messages: [text('a')] })] }] }
    expect(await takeLeadWhatsApp(client(() => ({ data: null, error: { message: 'down' } })).db, body, 'tok', () => undefined)).toEqual({ ok: false, error: 'down' })
    const ok = client(fn => ({ data: fn === 'lead_ingest_whatsapp' ? { messages: 1 } : null, error: null }))
    expect(await takeLeadWhatsApp(ok.db, body, 'tok', () => undefined)).toEqual({ ok: true, messages: 1 })
    expect(ok.rpc.mock.calls[0][1]).toMatchObject({ p_payload: body, p_messages: [{ externalId: 'a' }] })
  })
})

describe('a WhatsApp photo kept', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('asks for the address with the token, and fetches with it', async () => {
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'tok')
    const rpc = vi.fn(async (fn: string, _args?: unknown) => ({ data: fn === 'lead_media_to_keep' ? [{ id: 9, contactId: 'c1', url: null, mediaId: '123456789', body: '[Photo]' }] : 1, error: null }))
    const upload = vi.fn(async () => ({ error: null }))
    const f = vi.fn(async (url: unknown, _init?: unknown) => String(url).includes('graph.facebook.com')
      ? new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/x', mime_type: 'image/jpeg' }), { status: 200 })
      : new Response('abc', { status: 200 }))
    expect(await keepMedia({ rpc, storage: { from: () => ({ upload }) } } as unknown as SupabaseClient, f as never)).toBe(1)
    expect((f.mock.calls[1][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(rpc.mock.calls[1]).toEqual(['lead_media_kept', { p_rows: [{ id: 9, path: 'chat/c1/meta-9-file.jpg', mime: 'image/jpeg' }] }])
  })
})

describe('a number in Settings', () => {
  const p: LeadPage = { id: '1', brandId: 'b', channel: 'whatsapp', externalId: LEAD, pageId: LEAD_WABA, name: '+60 11-1234 5678', paused: false, connectedByName: '', connectedAt: '' }
  it('is never "Reconnect" for not being a Page, and has no reply rule', () => {
    expect(pageState(p, [])).toBe('receiving')
    expect(pageName(p, [])).toBe('+60 11-1234 5678')
    expect(routeRows([{ id: 'b', name: '2990s' }], [p], null)).toEqual([])
  })
})

it('the reply window is one day', () => {
  const at = Date.parse('2026-12-15T00:00:00Z')
  expect(replyWindowOf('2026-12-15T00:00:00Z', at + 12 * 36e5, 1)).toMatchObject({ pct: 50, tone: 'ok', left: '12h 0m left' })
  expect(replyWindowOf('2026-12-15T00:00:00Z', at + 23 * 36e5, 1)).toMatchObject({ tone: 'last' })
  expect(replyWindowOf('2026-12-15T00:00:00Z', at + 25 * 36e5, 1)).toMatchObject({ tone: 'shut' })
})
