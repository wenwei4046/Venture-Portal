import { act as settle, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReplyTemplate } from '@/lib/leads/template'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }))
const act = vi.hoisted(() => ({
  renameTemplate: vi.fn(async (): Promise<{ ok: true; data: string } | { ok: false; reason: string }> => ({ ok: true, data: 't1' })),
  saveTemplate: vi.fn(async () => ({ ok: true, data: 't1' })),
}))
vi.mock('@/lib/leads/actions', () => ({ ...act, leadMediaLinks: vi.fn(async () => ({ ok: true, data: {} })), removeTemplate: vi.fn(), saveLibraryItem: vi.fn() }))

import TemplatesView from './TemplatesView'

const tpl = (id: string, name: string): ReplyTemplate => ({
  id, name, description: '', endMsg: 'Bye', endMsgZh: '再见', brandId: null, triggerKind: 'first', triggerValue: '', active: false, updatedAt: '',
  steps: [{ id: 's1', kind: 'message', name: 'Welcome', text: 'Hi', next: '' }],
})
const show = (canEdit = true) => render(
  <TemplatesView templates={[tpl('t1', 'CARRES'), tpl('t2', 'CARRES copy')]} rules={{ ads: [], pages: [] }} ads={[]} brands={[]} library={[]} info={null}
    today="2026-12-22" ready initialId="t1" canEdit={canEdit} />)
const box = () => screen.getByLabelText('Rename template')

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Reply templates › a step’s buttons in the order wanted', () => {
  const three = () => {
    const t = tpl('t1', 'CARRES')
    t.steps = [{ id: 's1', kind: 'question', name: 'Welcome', text: 'Hi', buttons: [
      { label: 'A', labelZh: '甲', next: 's2' }, { label: 'B', next: '' }, { label: 'C', next: '' }] }, { id: 's2', kind: 'message', name: 'Deals', text: 'x', next: '' }]
    render(<TemplatesView templates={[t]} rules={{ ads: [], pages: [] }} ads={[]} brands={[]} library={[]} info={null} today="2026-12-23" ready initialId="t1" canEdit />)
    fireEvent.click(screen.getByText('Welcome'))
  }
  const order = () => [1, 2, 3].map(i => (screen.getByLabelText(`Button ${i}`) as HTMLInputElement).value).join('')

  it('dragged by its grip, a button takes its words and where it goes along', () => {
    three()
    const grip = screen.getByRole('button', { name: 'Move button 1' })
    grip.setPointerCapture = vi.fn()
    ;[1, 2, 3].forEach(i => {
      const row = screen.getByRole('button', { name: `Move button ${i}` }).parentElement as HTMLElement
      row.getBoundingClientRect = () => ({ top: i * 40, height: 30 }) as DOMRect
    })
    fireEvent.pointerDown(grip, { button: 0, clientY: 55 })
    fireEvent.pointerMove(grip, { clientY: 140 })
    expect(order()).toBe('ABC')
    fireEvent.pointerUp(grip, { clientY: 140 })
    expect(order()).toBe('BCA')
    expect((screen.getByLabelText('Button 3 in Chinese') as HTMLInputElement).value).toBe('甲')
    expect((screen.getByLabelText('A goes to') as HTMLSelectElement).value).toBe('s2')
  })

  it('↑ and ↓ move it too, and stop at the ends', () => {
    three()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move button 3' }), { key: 'ArrowUp' })
    expect(order()).toBe('ACB')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move button 2')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move button 1' }), { key: 'ArrowUp' })
    expect(order()).toBe('ACB')
  })
})

describe('Reply templates › bold and italic over the message', () => {
  it('marks the words picked in the box last written in', () => {
    show()
    fireEvent.click(screen.getByText('Welcome'))
    const en = screen.getByLabelText('Message') as HTMLTextAreaElement
    en.focus(); en.setSelectionRange(0, 2)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(en.value).toBe('*Hi*')
    const zh = screen.getByLabelText('Message in Chinese') as HTMLTextAreaElement
    fireEvent.change(zh, { target: { value: '你好 朋友' } })
    zh.focus(); zh.setSelectionRange(3, 5)
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))
    expect(zh.value).toBe('你好 _朋友_')
    expect(en.value).toBe('*Hi*')
  })
})

describe('Reply templates › rename in the list', () => {
  it('right-click › Rename saves the name alone, once', async () => {
    show()
    fireEvent.contextMenu(screen.getByText('CARRES copy'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))
    fireEvent.change(box(), { target: { value: ' Carres Xmas ' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    await waitFor(() => expect(screen.getByText('Carres Xmas')).toBeTruthy())
    expect(act.renameTemplate.mock.calls).toEqual([['t2', 'Carres Xmas']])
    expect(act.saveTemplate).not.toHaveBeenCalled()
  })

  it('double-click on the open one renames its title too, with nothing left to save', async () => {
    show()
    fireEvent.doubleClick(screen.getByText('CARRES'))
    fireEvent.change(box(), { target: { value: 'Carres main' } })
    fireEvent.blur(box())
    await waitFor(() => expect((screen.getByLabelText('Template name') as HTMLInputElement).value).toBe('Carres main'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Saved' })).toBeTruthy())
  })

  it('Escape, an empty name and the same name change nothing', async () => {
    show()
    for (const [value, key] of [['Other', 'Escape'], ['  ', 'Enter'], ['CARRES copy', 'Enter']]) {
      fireEvent.doubleClick(screen.getByText('CARRES copy'))
      fireEvent.change(box(), { target: { value } })
      await settle(async () => { fireEvent.keyDown(box(), { key }) })
      expect(screen.getByText('CARRES copy')).toBeTruthy()
    }
    expect(act.renameTemplate).not.toHaveBeenCalled()
  })

  it('a refusal says why and keeps the old name', async () => {
    act.renameTemplate.mockResolvedValueOnce({ ok: false, reason: 'That template is gone.' })
    show()
    fireEvent.doubleClick(screen.getByText('CARRES copy'))
    fireEvent.change(box(), { target: { value: 'X' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect((await screen.findByRole('alert')).textContent).toBe('That template is gone.')
    expect(screen.getByText('CARRES copy')).toBeTruthy()
  })

  it('a reader cannot rename', () => {
    show(false)
    fireEvent.doubleClick(screen.getByText('CARRES copy'))
    expect(screen.queryByLabelText('Rename template')).toBeNull()
  })
})
