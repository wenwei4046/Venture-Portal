import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const actions = vi.hoisted(() => ({ readVoices: vi.fn(), saveVoices: vi.fn(), leadMediaLinks: vi.fn(async (paths: string[]) => ({ ok: true, data: Object.fromEntries(paths.map(p => [p, `https://files/${p}`])) })) }))
vi.mock('@/lib/leads/actions', () => actions)
import VoicePanel from './VoicePanel'

// Names and words made up.
const voice = (id: number, out: boolean, words: string, label = 'ok') => ({ id, contactId: `c${id}`, name: `Chat ${id}`, brand: '2990s', out, at: '2027-01-02T04:00:00Z', path: `p${id}.mp4`, label, words, seconds: 4 })
const state = (over = {}) => ({ on: true, dayRm: 10, monthRm: 50, rmPerUsd: 4.5, ownWords: 'PJ', olderOn: false, trouble: '', spentDay: 0.12, spentMonth: 1.5, waiting: 0, undeleted: 0, older: 475, latest: [voice(1, false, '要⟦两个⟧人坐的'), voice(2, true, 'Come on Saturday')], ...over })
const draw = async () => { const r = render(<VoicePanel />); await act(async () => undefined); await act(async () => undefined); return r }
beforeEach(() => { vi.clearAllMocks(); actions.readVoices.mockImplementation(async () => ({ ok: true, data: state() })); actions.saveVoices.mockImplementation(async change => ({ ok: true, data: state(change) })) })

it('the latest to listen to beside their words, the customers’ first, then ours', async () => {
  const { container } = await draw()
  expect(screen.getByRole('link', { name: 'Chat 1' }).getAttribute('href')).toBe('/leads?c=c1')
  expect(container.textContent).toContain('要两个?人坐的')
  expect([...container.querySelectorAll('audio')].map(a => a.getAttribute('src'))).toEqual(['https://files/p1.mp4'])
  fireEvent.click(screen.getByRole('button', { name: 'Ours 1' }))
  expect(container.textContent).toContain('Come on Saturday')
  expect(container.textContent).not.toContain('要两个')
})
it('says what was spent, and saves only what was changed', async () => {
  const { container } = await draw()
  expect(container.textContent).toContain('RM 0.12 spent')
  expect(container.textContent).toContain('RM 1.50 spent')
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  fireEvent.change(screen.getByRole('textbox', { name: 'Limit a day' }), { target: { value: '7.5' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Our words, one a line' }), { target: { value: 'PJ\nMeranti' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save changes' })) })
  expect(actions.saveVoices).toHaveBeenCalledWith({ dayRm: 7.5, ownWords: 'PJ\nMeranti' })
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
})
it('a limit that is no number is not saved, and a word ElevenLabs refuses is named', async () => {
  await draw()
  fireEvent.change(screen.getByRole('textbox', { name: 'Limit a month' }), { target: { value: 'lots' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Our words, one a line' }), { target: { value: 'one two three four five six' } })
  expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('Too long: one two three four five six')).toBeTruthy()
})
it('the older ones are asked for by a button of their own, which then goes', async () => {
  actions.saveVoices.mockResolvedValue({ ok: true, data: state({ older: 0, olderOn: true, waiting: 475 }) })
  await draw()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Write down the older 475' })) })
  expect(actions.saveVoices).toHaveBeenCalledWith({ older: true })
  expect(screen.queryByRole('button', { name: /older/ })).toBeNull()
  expect(screen.getByText('475 waiting')).toBeTruthy()
})
it('switched off at once; why it stands still is said; a refresh leaves what was typed', async () => {
  actions.readVoices.mockResolvedValue({ ok: true, data: state({ trouble: 'credits', waiting: 3 }) })
  await draw()
  expect(screen.getByRole('status').textContent).toBe('ElevenLabs’ credits are used up')
  fireEvent.change(screen.getByRole('textbox', { name: 'Limit a day' }), { target: { value: '3' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh' })) })
  expect((screen.getByRole('textbox', { name: 'Limit a day' }) as HTMLInputElement).value).toBe('3')
  await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Voice notes in words' })) })
  expect(actions.saveVoices).toHaveBeenCalledWith({ on: false })
})
it('their links, which last an hour, are asked for again with the list', async () => {
  await draw()
  expect(actions.leadMediaLinks).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh' })) })
  expect(actions.leadMediaLinks).toHaveBeenCalledTimes(2)
  expect(actions.leadMediaLinks).toHaveBeenLastCalledWith(['p1.mp4', 'p2.mp4'])
})
it('a refusal is said in words', async () => {
  actions.readVoices.mockResolvedValue({ ok: false, reason: 'Voice notes need Lead View · Manage.' })
  await draw()
  expect(screen.getByText('Voice notes need Lead View · Manage.')).toBeTruthy()
})
