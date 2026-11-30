import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { formLanguage, formTemplateSend, sendFormTemplates } from './crm-form-template'

// Form leads get their template at once (2026-11-30, mig 20261130041254): the answer to "Preferred language" picks the
// slot; the database says who is due, each claimed once, sent, then given Meta's id or why it failed.
const ask = (a: string) => [{ q: 'Full name', a: 'Tan Ah Kow' }, { q: 'Preferred language', a }]

describe('formLanguage — the twin of crm_form_language', () => {
  it('reads the answers the forms give', () => {
    expect(formLanguage(ask('chinese'))).toBe('zh')
    expect(formLanguage(ask('中文'))).toBe('zh')
    expect(formLanguage(ask('Mandarin'))).toBe('zh')
    expect(formLanguage(ask('华语'))).toBe('zh')
    expect(formLanguage(ask('english'))).toBe('en')
    expect(formLanguage(ask('英文'))).toBe('en')
    expect(formLanguage(ask('malay'))).toBe('other')
    expect(formLanguage(ask(''))).toBe('other')
  })
  it('no language question, or nothing: other', () => {
    expect(formLanguage([{ q: 'Full name', a: 'chinese' }])).toBe('other')
    expect(formLanguage(null)).toBe('other')
    expect(formLanguage([])).toBe('other')
  })
})

describe('formTemplateSend — what goes and what the chat keeps', () => {
  it('fills the first name, keeps the footer and buttons under the words', () => {
    expect(formTemplateSend({ first_name: 'Tan', meta_name: 'crm_hi', body: 'Hi {name}!', parts: { footer: 'The Conts', buttons: [{ type: 'QUICK_REPLY', text: 'Yes' }] } }))
      .toEqual({ ok: true, params: ['Tan'], recorded: 'Hi Tan!\n\nThe Conts\n↩ Yes' })
  })
  it('a template with no variable needs no name; an imported one sends its named variable', () => {
    expect(formTemplateSend({ first_name: null, meta_name: 'crm_hi', body: 'Hello there', parts: {} })).toEqual({ ok: true, params: [], recorded: 'Hello there' })
    expect(formTemplateSend({ first_name: 'Tan', meta_name: 'followup', body: 'Hi {name}', parts: { param: 'customer_name' } }))
      .toEqual({ ok: true, params: ['Tan'], named: 'customer_name', recorded: 'Hi Tan' })
  })
  it('a file header, a missing name for {name}: not sent by itself', () => {
    expect(formTemplateSend({ first_name: 'Tan', meta_name: 'grr', body: 'Hi', parts: { header: { format: 'IMAGE' } } }).ok).toBe(false)
    expect(formTemplateSend({ first_name: '', meta_name: 'crm_hi', body: 'Hi {name}', parts: {} }).ok).toBe(false)
  })
})

describe('sendFormTemplates', () => {
  const row = (lang: 'zh' | 'en' | 'other', id: string) => ({ contact_id: `c-${lang}`, account_id: '1438056256053876', customer: `60${{ zh: 111, en: 222, other: 333 }[lang]}`, first_name: 'Tan', lang,
    template_id: id, meta_name: `crm_${lang}`, language: lang === 'zh' ? 'zh_CN' : 'en', body: 'Hi {name}', parts: {} })
  const db = (due: unknown[], claim: (contact: string) => string | null) => {
    const calls: Array<[string, Record<string, unknown>]> = []
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push([fn, args])
      if (fn === 'crm_form_template_due') return { data: due, error: null }
      if (fn === 'crm_form_template_claim') return { data: claim(args.p_contact as string), error: null }
      return { data: null, error: null }
    })
    return { client: { rpc } as unknown as SupabaseClient, calls }
  }
  const wa = (ok: boolean) => vi.fn(async () => ok
    ? new Response(JSON.stringify({ messages: [{ id: 'wamid.T' }] }), { status: 200 })
    : new Response(JSON.stringify({ error: { code: 131026 } }), { status: 400 })) as unknown as typeof fetch
  const bodies = (f: typeof fetch) => (f as unknown as ReturnType<typeof vi.fn>).mock.calls.map(c => JSON.parse(String((c[1] as RequestInit).body)))

  it('sends the zh, en and other templates, each from the number the customer is kept on, and keeps Meta’s id', async () => {
    const d = db([row('zh', 't-zh'), row('en', 't-en'), row('other', 't-ms')], c => `out-${c}`), f = wa(true)
    expect(await sendFormTemplates(d.client, ['L1', 'L2', 'L3', 'L1'], 'T', f)).toBe(3)
    expect(d.calls[0]).toEqual(['crm_form_template_due', { p_lead_ids: ['L1', 'L2', 'L3'] }])
    const sent = bodies(f)
    expect(sent.map(b => [b.to, b.template.name, b.template.language.code])).toEqual([['60111', 'crm_zh', 'zh_CN'], ['60222', 'crm_en', 'en'], ['60333', 'crm_other', 'en']])
    expect(sent[0].template.components[0].parameters[0].text).toBe('Tan')
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls.every(c => String(c[0]).includes('/1438056256053876/messages'))).toBe(true)
    expect(d.calls.filter(c => c[0] === 'crm_form_template_claim').map(c => c[1])).toEqual([
      { p_contact: 'c-zh', p_template: 't-zh', p_body: 'Hi Tan' }, { p_contact: 'c-en', p_template: 't-en', p_body: 'Hi Tan' }, { p_contact: 'c-other', p_template: 't-ms', p_body: 'Hi Tan' }])
    expect(d.calls.filter(c => c[0] === 'crm_auto_reply_done').map(c => c[1])).toEqual(['c-zh', 'c-en', 'c-other'].map(c => ({ p_id: `out-${c}`, p_external_id: 'wamid.T', p_error: null })))
  })

  it('off, or no template for the language: the database lists nobody, nothing is sent', async () => {
    const d = db([], () => 'x'), f = wa(true)
    expect(await sendFormTemplates(d.client, ['L1'], 'T', f)).toBe(0)
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
    expect(d.calls.map(c => c[0])).toEqual(['crm_form_template_due'])
  })

  it('a claim refused (already sent — a retried delivery): not sent', async () => {
    const d = db([row('zh', 't-zh')], () => null), f = wa(true)
    expect(await sendFormTemplates(d.client, ['L1'], 'T', f)).toBe(0)
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
  })

  it('a template whose header is a file is skipped and said in the log, never claimed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = db([{ ...row('zh', 't-zh'), parts: { header: { format: 'VIDEO' } } }], () => 'x'), f = wa(true)
    expect(await sendFormTemplates(d.client, ['L1'], 'T', f)).toBe(0)
    expect(d.calls.some(c => c[0] === 'crm_form_template_claim')).toBe(false)
    expect(String(warn.mock.calls[0][0])).toMatch(/picture, video or PDF/)
    warn.mockRestore()
  })

  it('a refused send is recorded as failed, with why', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = db([row('en', 't-en')], () => 'out-1'), f = wa(false)
    expect(await sendFormTemplates(d.client, ['L1'], 'T', f)).toBe(0)
    const done = d.calls.find(c => c[0] === 'crm_auto_reply_done')!
    expect(done[1]).toMatchObject({ p_id: 'out-1', p_external_id: null })
    expect(String(done[1].p_error)).toMatch(/could not deliver/)
    warn.mockRestore()
  })

  it('no token or no leads: nothing asked; a database that throws never throws here', async () => {
    const d = db([row('zh', 't-zh')], () => 'x')
    expect(await sendFormTemplates(d.client, ['L1'], undefined)).toBe(0)
    expect(await sendFormTemplates(d.client, [], 'T')).toBe(0)
    expect(d.calls).toHaveLength(0)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = { rpc: vi.fn(async () => { throw new Error('down') }) } as unknown as SupabaseClient
    expect(await sendFormTemplates(boom, ['L1'], 'T')).toBe(0)
    err.mockRestore()
  })
})
