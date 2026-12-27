import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Component, startTransition, useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useBusy } from './useBusy'

// 27 Dec 2026, the user's live test: the page stood still. Social Media's Read again held for six seconds, then a press on Calendar: its
// address, its first sign and the page all came after 5,955–6,020 ms.

/** An answer that comes when it is told to. */
function later() {
  let come!: () => void, fail!: (e: Error) => void
  const answer = new Promise<void>((ok, no) => { come = ok; fail = no })
  return { answer, come, fail }
}
function Page({ runs }: { runs: (() => Promise<unknown>)[] }) {
  const [pending, start] = useBusy()
  const [at, setAt] = useState('here')
  return (
    <>
      {runs.map((run, i) => <button key={i} onClick={() => start(run)}>{`Save ${i}`}</button>)}
      <button onClick={() => startTransition(() => setAt('there'))}>Go</button>
      <p>{at} · {pending ? 'under way' : 'still'}</p>
    </>
  )
}
class Caught extends Component<{ children: ReactNode }, { says: string }> {
  state = { says: '' }
  static getDerivedStateFromError = (e: Error) => ({ says: e.message })
  render() { return this.state.says ? <p>caught {this.state.says}</p> : this.props.children }
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getByText(name)) })

describe('useBusy', () => {
  it('a navigation does not wait for what is under way', async () => {
    const a = later()
    render(<Page runs={[() => a.answer]} />)
    await press('Save 0')
    expect(screen.getByText('here · under way')).toBeTruthy()
    await press('Go')
    expect(screen.getByText('there · under way')).toBeTruthy()
    await act(async () => a.come())
    expect(screen.getByText('there · still')).toBeTruthy()
  })

  it('is under way until the last of them has its answer', async () => {
    const [a, b] = [later(), later()]
    render(<Page runs={[() => a.answer, () => b.answer]} />)
    await press('Save 0')
    await press('Save 1')
    await act(async () => a.come())
    expect(screen.getByText('here · under way')).toBeTruthy()
    await act(async () => b.come())
    expect(screen.getByText('here · still')).toBeTruthy()
  })

  it('what is thrown reaches the page’s error boundary, a redirect the router’s', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const a = later()
    render(<Caught><Page runs={[() => a.answer]} /></Caught>)
    await press('Save 0')
    await act(async () => a.fail(new Error('lost')))
    expect(screen.getByText('caught lost')).toBeTruthy()
    quiet.mockRestore()
  })
})

/** An async function handed to a transition: to `startTransition`, or to what `useTransition` gave, whatever it is called there. */
function heldBack(text: string): string[] {
  const code = text.replace(/\/\/.*$/gm, '')
  const starts = [...code.matchAll(/\[[^\]]*?,\s*(\w+)\s*\]\s*=\s*(?:React\.)?useTransition\(/g)].map(m => m[1])
  return ['startTransition', ...starts].filter(n => new RegExp(`\\b${n}\\(\\s*async\\b`).test(code))
}
describe('no answer is awaited inside a transition', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(e => {
      const at = path.join(dir, e.name)
      return e.isDirectory() ? files(at) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [at] : []
    })

  it('in none of Marketing’s — useBusy instead', () => {
    const all = ['src/components/mkt', 'src/components/mkt-app'].flatMap(files)
    expect(all.length).toBeGreaterThan(200)
    expect(all.filter(f => heldBack(readFileSync(f, 'utf8')).length).map(f => f.replace(/\\/g, '/'))).toEqual([])
  })

  it('it finds one, by any name', () => {
    expect(heldBack('const [busy, go] = useTransition()\ngo(async () => {})')).toEqual(['go'])
    expect(heldBack('startTransition(async () => {})')).toEqual(['startTransition'])
    expect(heldBack('const [p, start] = useTransition()\nstart(() => router.push(to))')).toEqual([])
    expect(heldBack('const [p, start] = useBusy()\nstart(async () => {})')).toEqual([])
  })
})
