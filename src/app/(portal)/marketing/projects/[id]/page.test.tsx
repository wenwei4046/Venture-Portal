import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { taskFromRow } from '@/lib/marketing/task'
import { sampleBoard, sampleTask } from '@/test/mkt-sample'

// 2026-12-27 — what an address of a sub-task leads to (Marketing View v2, notes 06 and 07): its own page; taken back since, its
// task's — with the comment the address was about, which only the browser knows.

const m = vi.hoisted(() => ({ task: vi.fn(), board: vi.fn(), product: vi.fn(), replace: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requireAuth: async () => ({ id: 'u', role: 'staff', actions: {} }), mayActOn: async () => false }))
vi.mock('@/lib/marketing/server', () => ({
  readTask: m.task, readBoard: m.board, readProductProject: m.product, readAdsPage: async () => null, readCampaigns: async () => null, readOptionLists: async () => ({}),
  readTaskContents: async () => [], readTaskFiles: async () => [], readMinutesList: async () => ({ rows: [], subs: [] }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace }), usePathname: () => '/marketing/projects/x', notFound: () => { throw new Error('not found') } }))
vi.mock('@/components/mkt/task/TaskPage', () => ({ default: ({ initial, part }: { initial: { project: { trackId: string } }; part: string | null }) => <p>{`${initial.project.trackId} ${part ?? 'whole'}`}</p> }))
vi.mock('@/components/mkt/plan/AssignmentPlan', () => ({ default: () => null }))
vi.mock('@/components/mkt/project/ProductProject', () => ({ default: () => null }))
vi.mock('@/components/mkt/talk/Talk', () => ({ default: () => null }))

import MarketingProjectPage from './page'

const TASK = 'TSK-CAR-2612-014'
const T = '0b5f1c3e-0000-4000-8000-000000000001'
const open = async (id: string) => render(await MarketingProjectPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }))
const sub = { id: 'u1', code: `${TASK}-S1`, project: 'p1', stage: 1, title: 'Subtitles', assignee: null, by: 'x', createdAt: '2026-12-23T01:00:00Z', dueOn: null, status: 'working', returns: 0, acceptedAt: null, startedAt: null, work: {}, v: 0 }

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.board.mockResolvedValue(boardFromRow(sampleBoard()))
  m.task.mockResolvedValue(taskFromRow({ ...sampleTask(TASK), subtasks: [sub] }))
})
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('a task’s address', () => {
  it('opens it, or the sub-task of it that it names, in whatever letters', async () => {
    await open(TASK)
    expect(screen.getByText(`${TASK} whole`)).toBeInTheDocument()
    cleanup()
    await open(`${TASK.toLowerCase()}-s1`)
    expect(screen.getByText(`${TASK} ${TASK}-S1`)).toBeInTheDocument()
    expect(m.replace).not.toHaveBeenCalled()
  })

  it('minutes by their ID have a page of their own: it leads there, what the address was about with it, and reads nothing first', async () => {
    window.history.replaceState(null, '', `/marketing/projects/MIN-2612-005#talk-${T}`)
    await open('min-2612-005')
    expect(m.replace).toHaveBeenCalledExactlyOnceWith(`/marketing/meeting-minutes/min-2612-005#talk-${T}`)
    expect(m.task).not.toHaveBeenCalled()
  })

  // The review: a notice about it opened the task without the conversation.
  it('of a sub-task that was taken back since: its task, with the comment it was about', async () => {
    window.history.replaceState(null, '', `/marketing/projects/${TASK}-S2#talk-${T}`)
    await open(`${TASK}-S2`)
    expect(m.replace).toHaveBeenCalledExactlyOnceWith(`/marketing/projects/${TASK}#talk-${T}`)
    expect(screen.queryByText(new RegExp(`${TASK} `))).toBeNull()
  })
})
