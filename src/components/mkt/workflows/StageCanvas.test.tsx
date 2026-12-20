import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { canvasFromRow, type WfCanvas } from '@/lib/marketing/canvas'
import type { WfStage } from '@/lib/marketing/workflows'

vi.mock('@/lib/marketing/actions', () => ({ addMktOption: vi.fn(), removeMktOption: vi.fn() }))
import StageCanvas from './StageCanvas'

// 2026-12-20 — the stage's canvas written like a document (the user: "像 Notion 那样比较 flexi 一点 … 以 Word 为 default").

const S = (sid: string, name: string): WfStage => ({ sid, name, dept: '', who: { mode: 'assign', cands: [] }, sla: 1, appr: [], split: false, back: null, picText: '' })
const STAGES = [S('sa', 'Script'), S('sb', 'Edit')]
const START = canvasFromRow({ sections: [
  { id: 'xa', title: 'Script', stage: 'sa', fields: [{ id: 'fbody', label: 'Body', type: 'Text', stage: 'sa' }] },
  { id: 'xb', title: 'Edit', stage: 'sb', fields: [{ id: 'tshots', label: 'Shots', type: 'Table', stage: 'sb', cols: [{ id: 'k', name: 'Shot', type: 'Text', stage: 'sb' }] }] },
] })
let now: WfCanvas
function Page({ canvas = START, sid = 'sa' }: { canvas?: WfCanvas; sid?: string }) {
  const [c, setC] = useState(canvas)
  now = c
  return <StageCanvas sid={sid} stages={STAGES} canvas={c} onCanvas={setC} />
}
const lines = () => now.sections[0].fields.map(f => [f.block ?? f.type, f.label])
const type = (v: string) => fireEvent.change(document.activeElement as HTMLElement, { target: { value: v } })

describe('the stage’s canvas', () => {
  it('a click and typing is text; Enter starts the next line; Backspace on an empty one takes it away', () => {
    render(<Page />)
    expect(screen.queryByRole('region', { name: 'Edit' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Type, or / to add' }))
    type('Hello')
    ;(document.activeElement as HTMLTextAreaElement).setSelectionRange(5, 5)
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    type('Again')
    expect(lines()).toEqual([['Text', 'Body'], ['text', 'Hello'], ['text', 'Again']])
    type('')
    fireEvent.keyDown(document.activeElement!, { key: 'Backspace' })
    expect(lines()).toEqual([['Text', 'Body'], ['text', 'Hello']])
  })
  it('“/” offers everything; what is picked takes the line’s place — a field, a block, another stage’s table', () => {
    render(<Page />)
    const add = () => fireEvent.click(screen.getByRole('button', { name: 'Type, or / to add' }))
    add()
    type('/call')
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Callout/ }))
    add()
    type('/')
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /File upload/ }))
    add()
    type('/')
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Shots · Edit/ }))
    expect(lines()).toEqual([['Text', 'Body'], ['callout', ''], ['File', 'File upload'], ['sync', 'Shots']])
    expect(now.sections[0].fields[3].body).toBe('tshots')
  })
  it('a line is moved, duplicated, turned into another kind and deleted from ⋮⋮', () => {
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Type, or / to add' }))
    type('# ')
    type('Plan')
    expect(lines()).toEqual([['Text', 'Body'], ['h1', 'Plan']])
    const menu = (name: RegExp) => {
      const all = screen.getAllByRole('button', { name: 'Move or change' })
      fireEvent.click(all[now.sections[0].fields.findIndex(f => f.label === 'Plan')])
      fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name }))
    }
    menu(/Move up/)
    expect(lines()[0]).toEqual(['h1', 'Plan'])
    fireEvent.click(document.body)
    if (!screen.queryByRole('menu')) menu(/Bulleted list/)
    else fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Bulleted list/ }))
    expect(lines()[0]).toEqual(['bullet', 'Plan'])
    menu(/Delete/)
    expect(lines()).toEqual([['Text', 'Body']])
  })
  it('pasted words keep their lines', () => {
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Type, or / to add' }))
    fireEvent.paste(document.activeElement!, { clipboardData: { getData: () => '## Shots\n- Opening\n- Closing' } })
    expect(lines().slice(1)).toEqual([['h2', 'Shots'], ['bullet', 'Opening'], ['bullet', 'Closing']])
  })
  it('a section left to no stage stays in reach, so publishing can be put right', () => {
    const orphan = canvasFromRow({ sections: [{ id: 'xo', title: 'Old', stage: 'sgone', fields: [{ id: 'fo', label: 'Cut', type: 'Text', stage: 'sgone' }] }] })
    render(<Page canvas={orphan} />)
    expect(screen.getByRole('region', { name: 'Old' })).toBeTruthy()
    expect(screen.getByText('🎯 Removed stage')).toBeTruthy()
  })
})
