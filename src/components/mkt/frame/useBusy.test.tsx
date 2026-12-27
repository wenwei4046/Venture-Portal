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

/** Where a transition is right: what it waits for is a page. Any other place is asked about here first — an answer awaited in one, in
 * whatever form (`start(async …)`, `start(run)`, `start(() => save(id))`), holds every navigation back. */
const FOR_A_PAGE: Record<string, string> = {
  'mkt/calendar/Calendar.tsx': 'the calendar at another address',
  'mkt/content/ContentTracker.tsx': 'the page read again after a save',
  'mkt/ideas/IdeationBank.tsx': 'the page read again after a save',
  'mkt/perf/useDays.ts': 'the figures at another address',
  'mkt/shell/MktViewName.tsx': 'another view: its action answers with that page (a redirect), and until it is there this one stays as it is',
  'mkt/space/Space.tsx': 'the next page',
  'mkt/tracking/TrackingPage.tsx': 'Tracking at another address',
}
describe('no answer is awaited inside a transition', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(e => {
      const at = path.join(dir, e.name)
      return e.isDirectory() ? files(at) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [at] : []
    })

  it('in none of Marketing’s: a transition is for a page, useBusy for an answer', () => {
    const all = ['src/components/mkt', 'src/components/mkt-app'].flatMap(files)
    expect(all.length).toBeGreaterThan(200)
    const uses = all.filter(f => /\b(useTransition|startTransition|useActionState|useFormStatus)\b/.test(readFileSync(f, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')))
    expect(uses.map(f => f.replace(/\\/g, '/').replace('src/components/', '')).sort()).toEqual(Object.keys(FOR_A_PAGE))
  })
})
