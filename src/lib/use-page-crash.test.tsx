import { readdirSync, readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const logPageCrash = vi.hoisted(() => vi.fn())
vi.mock('@/lib/page-view', () => ({ logPageCrash }))
vi.mock('./page-view', () => ({ logPageCrash }))
vi.mock('@/components/mkt/frame/Loading', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/components/member/app/shell/AppError', () => ({ default: () => <div>App error</div> }))

import PortalError from '@/app/(portal)/error'
import CalendarError from '@/app/(portal)/marketing/calendar/error'
import CampaignsError from '@/app/(portal)/marketing/campaigns/error'
import MinutesError from '@/app/(portal)/marketing/meeting-minutes/error'
import ProjectsError from '@/app/(portal)/marketing/projects/error'
import MemberError from '@/app/(member)/member/error'

describe('a page that did not open', () => {
  beforeEach(() => {
    logPageCrash.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    window.history.replaceState(null, '', '/marketing/calendar?week=2')
  })

  const Boundaries: [string, React.ComponentType<{ error: Error & { digest?: string }; reset: () => void }>][] = [
    ['the portal’s', PortalError], ['the calendar’s', CalendarError], ['the campaigns’', CampaignsError], ['the minutes’', MinutesError], ['the projects’', ProjectsError], ['the Revenue app’s', MemberError],
  ]
  // Every other boundary is one of these, handed on.
  it.each(Boundaries)('is written down by %s boundary, once for each time it broke: its address without what is asked of it, and what the error is called', (_, Boundary) => {
    const error = new TypeError('of a customer')
    const { rerender } = render(<Boundary error={error} reset={() => undefined} />)
    rerender(<Boundary error={error} reset={() => undefined} />)
    expect(logPageCrash.mock.calls).toEqual([['/marketing/calendar', 'TypeError']])
    rerender(<Boundary error={new RangeError('again')} reset={() => undefined} />)
    expect(logPageCrash.mock.calls[1]).toEqual(['/marketing/calendar', 'RangeError'])
  })

  const crash = (error: Error) => { render(<PortalError error={error} reset={() => undefined} />); return logPageCrash.mock.calls }
  it('what broke on the server comes with its number, and has been told there (src/instrumentation.ts)', () => {
    expect(crash(Object.assign(new Error('x'), { digest: '2718281828' }))).toEqual([])
  })
  it('a piece an old window cannot fetch any more is no fault of the page', () => {
    expect(crash(Object.assign(new Error('Failed to load chunk'), { name: 'ChunkLoadError' }))).toEqual([])
  })
  it('a name that is none of an error’s is not written', () => {
    expect(crash(Object.assign(new Error('x'), { name: 'Mr Tan: no' }))).toEqual([['/marketing/calendar', 'Error']])
  })
  it('every other boundary of the portal is one of them', () => {
    const files = readdirSync('src/app', { recursive: true, encoding: 'utf8' }).filter(f => /[\\/]error\.tsx$/.test(f)).map(f => `src/app/${f.replaceAll('\\', '/')}`)
    expect(files.length).toBeGreaterThanOrEqual(14)
    const own = files.filter(f => readFileSync(f, 'utf8').includes('usePageCrash(error)'))
    expect(own).toHaveLength(Boundaries.length)
    for (const f of files.filter(f => !own.includes(f))) expect(readFileSync(f, 'utf8'), f).toMatch(/from '(\.\.?\/(marketing\/)?projects\/error|\.\.\/error)'/)
  })
})
