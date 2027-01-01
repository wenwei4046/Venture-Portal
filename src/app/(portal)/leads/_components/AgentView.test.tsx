import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentMore } from '@/lib/leads/agent'
import type { Persona } from '@/lib/leads/ai'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
const act = vi.hoisted(() => ({ saveAgent: vi.fn(async (): Promise<{ ok: true; data: null } | { ok: false; reason: string }> => ({ ok: true, data: null })) }))
vi.mock('@/lib/leads/actions', () => ({ ...act, addAgentLink: vi.fn(), openDataFile: vi.fn(), saveAgentPersona: vi.fn(async () => ({ ok: true, data: null })), setDataFileUntil: vi.fn(), tryAgent: vi.fn() }))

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
