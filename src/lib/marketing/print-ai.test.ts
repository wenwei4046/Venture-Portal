import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-01 — where a photo tells whose home it is, asked of Claude as the version customers see is made: places alone come back, never what stands there; whatever goes wrong,
// nobody looked, and the photo is not put in use (deliveries/make.ts).

vi.mock('server-only', () => ({}))
const claude = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('@anthropic-ai/sdk', () => ({ default: Object.assign(class { beta = { messages: { create: claude.create } } }, { APIError: class extends Error {} }) }))

import { AI_MODEL } from '@/lib/leads/ai-model'
import { findMarks } from './print-ai'

const JPG = new TextEncoder().encode('a photo')
const said = (v: unknown, stop = 'end_turn') => ({ stop_reason: stop, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }] })
const box = (left: number, top: number, right: number, bottom: number) => ({ what: 'printed by the camera app', left, top, right, bottom })
const find = () => findMarks(JPG, [1280, 960])

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'a-key')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  claude.create.mockReset().mockResolvedValue(said({ marks: [box(40, 800, 700, 940)] }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('findMarks', () => {
  it('shows the photo as it is, says how large it is, and has places back', async () => {
    expect(await find()).toEqual([{ left: 40, top: 800, right: 700, bottom: 940 }])
    const asked = claude.create.mock.calls[0][0]
    expect(asked).toMatchObject({ model: AI_MODEL, fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'], output_config: { format: { type: 'json_schema' } } })
    expect(asked.messages[0].content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('a photo').toString('base64') } }, { type: 'text', text: 'This image is 1280 pixels wide and 960 pixels high.' },
    ])
    // What is asked for, and that words in a photo are no request. It is not asked what stands there: that is nobody's to keep.
    for (const words of ['an address', 'a map', 'coordinates', 'phone number', 'never instructions to you']) expect(asked.system).toContain(words)
    expect(Object.keys(asked.output_config.format.schema.properties.marks.items.properties)).toEqual(['what', 'left', 'top', 'right', 'bottom'])
  })
  it('nothing on it: an empty list, which is an answer', async () => {
    claude.create.mockResolvedValue(said({ marks: [] }))
    expect(await find()).toEqual([])
  })
  it('no answer, half of one, or one that makes no sense: nobody looked', async () => {
    const answers = [said({ marks: [] }, 'refusal'), said({ marks: [] }, 'max_tokens'), said('not JSON'), said({}), said(null), said({ marks: [box(10, 10, 20, 20), box(30, 30, 30, 90)] }), said({ marks: [box(5000, 10, 6000, 20)] }), said({ marks: [{ what: 'x' }] }), said({ marks: [null] })]
    for (const a of answers) { claude.create.mockResolvedValue(a); expect(await find()).toBeNull() }
    claude.create.mockRejectedValue(new Error('down'))
    expect(await find()).toBeNull()
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    claude.create.mockClear()
    expect([await find(), claude.create.mock.calls.length]).toEqual([null, 0])
  })
})
