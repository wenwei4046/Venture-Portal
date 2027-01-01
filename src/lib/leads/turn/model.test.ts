import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const sdk = vi.hoisted(() => {
  class APIError extends Error { constructor(public status: number | undefined, m: string) { super(m) } }
  class APIUserAbortError extends APIError {}
  class APIConnectionTimeoutError extends APIError {}
  return { create: vi.fn(), made: vi.fn(), APIError, APIUserAbortError, APIConnectionTimeoutError }
})
vi.mock('@anthropic-ai/sdk', () => ({ default: Object.assign(class { beta = { messages: { create: sdk.create } }; constructor(o: unknown) { sdk.made(o) } }, { APIError: sdk.APIError, APIUserAbortError: sdk.APIUserAbortError, APIConnectionTimeoutError: sdk.APIConnectionTimeoutError }) }))
import { askClaude, costOf, lookAt } from './model'

const answer = { content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 1000, cache_creation_input_tokens: 5000, cache_creation: { ephemeral_1h_input_tokens: 5000, ephemeral_5m_input_tokens: 0 }, cache_read_input_tokens: 20000, output_tokens: 400 } }
beforeEach(() => { sdk.create.mockReset().mockResolvedValue(answer); vi.stubEnv('ANTHROPIC_API_KEY', 'not-a-key'); vi.spyOn(console, 'error').mockImplementation(() => {}) })
const go = (off: string[] = []) => askClaude(['house', 'brand'], off)([{ role: 'user', content: 'hi' }], 30_000)

/** Every object in a schema names all its parts and lets in none beside them, and nothing in it is a keyword the API refuses. */
function fits(s: unknown): string[] {
  if (Array.isArray(s)) return s.flatMap(fits)
  if (!s || typeof s !== 'object') return []
  const o = s as Record<string, unknown>, bad = Object.keys(o).filter(k => /^(min|max)|multipleOf|pattern|format|nullable|oneOf/.test(k) && typeof o.type === 'string')
  if (o.type === 'object') { if (o.additionalProperties !== false) bad.push('open'); if (JSON.stringify(Object.keys(o.properties as object)) !== JSON.stringify(o.required)) bad.push('required') }
  return [...bad, ...Object.values(o).flatMap(fits)]
}

describe('one call to Claude', () => {
  it('is as Anthropic’s pages have it: strict look-ups, one fixed answer, its own choice, low effort, the rules kept an hour', async () => {
    await go(['get_campaigns'])
    const [body, how] = sdk.create.mock.calls[0]
    expect([body.model, body.thinking, body.output_config.effort, body.fallbacks, body.betas, body.tool_choice, body.temperature]).toEqual(['claude-opus-5-5', { type: 'adaptive' }, 'low', 'default', ['server-side-fallback-2026-07-01'], undefined, undefined])
    expect(body.tools.map((t: { name: string; strict: boolean }) => [t.name, t.strict])).toEqual(['search_products', 'get_product', 'get_product_media', 'get_promotions', 'get_store_info'].map(n => [n, true]))
    expect([...body.tools.flatMap((t: { input_schema: unknown }) => fits(t.input_schema)), ...fits(body.output_config.format.schema)]).toEqual([])
    expect([body.output_config.format.type, body.system]).toEqual(['json_schema', [{ type: 'text', text: 'house' }, { type: 'text', text: 'brand', cache_control: { type: 'ephemeral', ttl: '1h' } }]])
    expect([how.signal instanceof AbortSignal, sdk.made.mock.calls.at(-1)]).toEqual([true, [{ maxRetries: 1 }]])
  })
  it('counts what it used, and what that cost', async () => {
    expect(await go()).toEqual({ ok: true, content: answer.content, stop: 'end_turn', model: 'claude-opus-5-5', tokens: { fresh: 1000, kept5: 0, kept60: 5000, read: 20000, out: 400 }, cost: 0.004 + 0.04 + 0.004 + 0.008 })
    expect(costOf('somebody-else', { fresh: 1_000_000, kept5: 0, kept60: 0, read: 0, out: 0 })).toBeGreaterThan(costOf('claude-opus-5-5', { fresh: 1_000_000, kept5: 0, kept60: 0, read: 0, out: 0 }))
  })
  it('with every look-up off sends none at all', async () => { await go(['search_products', 'get_product', 'get_product_media', 'get_promotions', 'get_campaigns', 'get_store_info']); expect('tools' in sdk.create.mock.calls[0][0]).toBe(false) })
  it('that fails says how: out of time, or what the API said', async () => {
    sdk.create.mockRejectedValueOnce(new sdk.APIUserAbortError(undefined, 'aborted')); expect(await go()).toEqual({ ok: false, why: 'slow', words: '' })
    sdk.create.mockRejectedValueOnce(new sdk.APIError(529, 'overloaded')); expect(await go()).toEqual({ ok: false, why: 'down', words: '529 overloaded' })
    sdk.create.mockRejectedValueOnce(new Error('socket')); expect(await go()).toEqual({ ok: false, why: 'down', words: 'Error' })
  })
  it('without a key asks nobody', async () => { vi.stubEnv('ANTHROPIC_API_KEY', ''); expect(await go()).toMatchObject({ ok: false, why: 'down', words: expect.stringContaining('not connected') }); expect(sdk.create).not.toHaveBeenCalled() })
})

describe('a look at a customer’s photos', () => {
  it('is one call with no look-up in it: each photo after its number, the brand named, one fixed answer', async () => {
    await lookAt('2990s', [{ mime: 'image/jpeg', data: 'AAAA' }, { mime: 'image/png', data: 'BBBB' }])(20_000)
    const [body] = sdk.create.mock.calls[0]
    expect([body.model, body.output_config.effort, 'tools' in body, body.system[0].text.includes('sent to 2990s, a furniture showroom'), fits(body.output_config.format.schema)]).toEqual(['claude-opus-5-5', 'low', false, true, []])
    expect(body.messages).toEqual([{ role: 'user', content: [
      { type: 'text', text: 'Photo 1:' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
      { type: 'text', text: 'Photo 2:' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'BBBB' } }, { type: 'text', text: 'Note what each of them shows.' },
    ] }])
  })
})
