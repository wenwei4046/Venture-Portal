import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentMore } from '@/lib/leads/agent'
import type { Persona } from '@/lib/leads/ai'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
const act = vi.hoisted(() => ({ saveAgent: vi.fn(async (): Promise<{ ok: true; data: null } | { ok: false; reason: string }> => ({ ok: true, data: null })) }))
vi.mock('@/lib/leads/actions', () => ({ ...act, addAgentLink: vi.fn(), openDataFile: vi.fn(), saveAgentPersona: vi.fn(async () => ({ ok: true, data: null })), setDataFileUntil: vi.fn(), tryAgent: vi.fn() }))

const tool = vi.hoisted(() => ({ tryTool: vi.fn() }))
vi.mock('@/lib/leads/tool-actions', () => tool)

import { LIST_2990 } from '@/test/lead-catalogue'
import { catalogueOf } from '@/lib/leads/lookups/catalogue'
import { TOOLS, type Source, type ToolId } from '@/lib/leads/lookups/list'
import { look, readsOf } from '@/lib/leads/lookups/tools'
import AgentView from './AgentView'

const persona = (brandId: string, brandName: string) => ({ brandId, brandName, agentName: '', personality: '', tone: 'warm', goal: 'Get the number', dos: '', donts: '', examples: '', mode: 'copilot' }) as unknown as Persona
const more = (settings: unknown, over = {}) => ({ settings, answers: [], playbook: [], knowledge: [], memory: [], fileQs: [], suggestions: [], ...over }) as unknown as AgentMore
const show = (settings: unknown = {}, over = {}) => render(
  <AgentView personas={[persona('b1', '2990s'), persona('b2', 'Carres')]} more={{ b1: more(settings, over), b2: more({}) }} files={[]} folders={[]} foldersReady info={null} history={[]}
    today="2027-01-01" connected ready canManage />)
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const TONE = 'Describe the tone in your own words'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('AI Agent › a box says how much it holds, and nothing is cut', () => {
  it('counts the letters, saves a tone of 961 whole', async () => {
    show({ toneNote: 'x'.repeat(600) })
    expect(screen.getByText('600 / 2,000')).toBeTruthy()
    type(TONE, 'y'.repeat(961))
    expect(screen.getByText('961 / 2,000')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const [brand, sent] = act.saveAgent.mock.calls[0] as unknown as [string, { settings: { toneNote: string } }]
    expect([brand, sent.settings.toneNote]).toEqual(['b1', 'y'.repeat(961)])
  })
  it('keeps a paste that is too long whole, in red; Save names the box and sends nothing until it is shorter', async () => {
    show({ toneNote: 'Warm' })
    type(TONE, 'x'.repeat(2_140))
    expect((screen.getByLabelText(TONE) as HTMLTextAreaElement).value).toHaveLength(2_140)
    expect(screen.getByText('2,140 / 2,000 · 140 too many')).toBeTruthy()
    expect(screen.getByLabelText(TONE).getAttribute('aria-invalid')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Tone is 140 letters too long (2,140 of 2,000). Shorten it, then save.')
    expect(act.saveAgent).not.toHaveBeenCalled()
    type(TONE, 'x'.repeat(2_000))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
  })
  it('a memory line says it only once it is too long; a fixed answer always', () => {
    show({}, { memory: [{ id: 'm1', kind: 'fixed', outletId: null, body: 'Never discount', status: 'on', dir: null, source: '', cases: 0, addedByName: 'Mei Ling', createdAt: '2026-10-02T03:00:00Z', chats: 0, reached: 0 }], answers: [{ id: 'a1', question: 'Can I pay by card?', answer: 'Yes' }] })
    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }))
    expect(screen.queryByText('14 / 1,000')).toBeNull()
    type('Fixed memory', 'x'.repeat(1_001))
    expect(screen.getByText('1,001 / 1,000 · 1 too many')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Fixed answers/ }))
    expect(screen.getByText('3 / 2,000')).toBeTruthy()
  })
})

describe('AI Agent › what the team calls it', () => {
  it('is saved with its brand, shown on the Test chat, and left empty for the other brand', async () => {
    show()
    type('What your team calls it', 'Nino')
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(within(screen.getByRole('region', { name: 'Test' })).getByText('Test · Nino')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    expect((act.saveAgent.mock.calls[0] as unknown as [string, { settings: { internalName: string } }])[1].settings.internalName).toBe('Nino')
    fireEvent.click(screen.getByRole('button', { name: '2990s' }))
    fireEvent.click(screen.getByRole('option', { name: 'Carres' }))
    expect((screen.getByLabelText('What your team calls it') as HTMLInputElement).value).toBe('')
  })
})

describe('AI Agent › a new lesson', () => {
  it('waits for a person: “Use right away” is not offered, and one kept from before reads Ask me first', () => {
    show({ learn: { newL: 'auto' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Memory' }))
    fireEvent.click(screen.getByRole('button', { name: 'How it learns' }))
    const box = screen.getByLabelText('New lessons') as HTMLSelectElement
    expect([...box.options].map(o => o.text)).toEqual(['Ask me first', 'Don’t collect'])
    expect(box.value).toBe('ask')
  })
})

describe('AI Agent › Tools', () => {
  const cat = catalogueOf(LIST_2990)!
  const reads = Object.fromEntries(TOOLS.map(t => [t.id, readsOf(cat, t.id)])) as Record<ToolId, Source[]>
  const open = (settings: unknown = {}, over: { canManage?: boolean; reads?: typeof reads | null } = {}) => {
    render(<AgentView personas={[persona('b1', '2990s'), persona('b2', 'Carres')]} more={{ b1: more(settings), b2: more({}) }} files={[]} folders={[]} foldersReady info={null} history={[]}
      today="2027-01-02" connected ready canManage={over.canManage ?? true} toolReads={{ b1: over.reads === undefined ? reads : over.reads }} initialTab="tools" />)
  }
  it('says where a tool reads and when that changed, on the office’s clock', () => {
    open()
    expect(screen.getByText('9 products sold, 1 no longer').parentElement?.textContent).toBe('2990 POS, Modular9 products sold, 1 no longerChanged 1 Jan, 04:26')
    fireEvent.click(screen.getByRole('button', { name: 'Campaigns' }))
    expect(screen.getByText('None open to customers')).toBeTruthy()
  })
  it('one is switched off for this brand alone, and saved with the rest of the page', async () => {
    open()
    expect(screen.getByRole('tab', { name: /Tools/ }).textContent).toBe('Tools6')
    fireEvent.click(screen.getByRole('button', { name: 'Promotions' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Promotions for 2990s' }))
    expect([screen.getByRole('tab', { name: /Tools/ }).textContent, screen.getByRole('button', { name: /^Promotions/ }).textContent]).toEqual(['Tools5', 'PromotionsOff'])
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(act.saveAgent).toHaveBeenCalledTimes(1))
    const [brand, sent] = act.saveAgent.mock.calls[0] as unknown as [string, { settings: { toolsOff: string[] } }]
    expect([brand, sent.settings.toolsOff]).toEqual(['b1', ['get_promotions']])
    fireEvent.click(screen.getByRole('button', { name: '2990s' }))
    fireEvent.click(screen.getByRole('option', { name: 'Carres' }))
    expect(screen.getByRole('tab', { name: /Tools/ }).textContent).toBe('Tools6')
  })
  it('looks it up by hand: what was asked goes whole, and what comes back is shown as the AI reads it', async () => {
    tool.tryTool.mockResolvedValueOnce({ ok: true, data: { answer: look(cat, 'search_products', { kind: 'sofa', seats: 3, shape: 'L-shape' }), ms: 12 } })
    open({ infoOff: ['k2'] })
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'sofa' } })
    fireEvent.change(screen.getByLabelText('Seats'), { target: { value: '3 pax' } })
    fireEvent.click(screen.getByRole('button', { name: 'Look it up' }))
    const sheet = await screen.findByRole('region', { name: 'What it answers' })
    expect(tool.tryTool.mock.calls[0]).toEqual(['b1', 'search_products', { words: '', kind: 'sofa', seats: 3, shape: 'any', size: 'any', material: 'any', budget: 0 }, ['k2']])
    expect(within(sheet).getByText('Found')).toBeTruthy()
    expect(within(sheet).getAllByRole('row')[1].textContent).toBe('MERANTI (7101)sofaRM2,900L-shape for 3 (2-seater and a chaise), seat 24″, ordinary fabricseat 24″, seat 30″')
    expect(within(sheet).getByText('12 ms')).toBeTruthy()
  })
  it('what is missing is said; a refusal is said in its own words', async () => {
    tool.tryTool.mockResolvedValueOnce({ ok: true, data: { answer: look(cat, 'get_product', { product: 'JATI' }), ms: 0 } }).mockResolvedValueOnce({ ok: false, reason: 'The products could not be read. Please try again.' })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'One product' }))
    fireEvent.change(screen.getByLabelText('Product'), { target: { value: 'JATI' } })
    fireEvent.click(screen.getByRole('button', { name: 'Look it up' }))
    expect(await screen.findByText('Price of JATI (7200)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Look it up' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The products could not be read. Please try again.')
    expect(screen.queryByRole('region', { name: 'What it answers' })).toBeNull()
  })
  it('without Manage, or where it could not be read, nothing is switched and nothing is asked', () => {
    open({}, { canManage: false })
    expect([(screen.getByRole('switch', { name: 'Find a product for 2990s' }) as HTMLButtonElement).disabled, (screen.getByRole('button', { name: 'Look it up' }) as HTMLButtonElement).disabled]).toEqual([true, true])
    cleanup()
    open({}, { reads: null })
    expect([screen.getByText(/could not be opened/).textContent, (screen.getByRole('button', { name: 'Look it up' }) as HTMLButtonElement).disabled]).toEqual(['What it reads could not be opened. It needs Lead View · Create or Manage.', true])
  })
})
