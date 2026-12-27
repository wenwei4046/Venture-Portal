import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { readWindow } from '@/lib/marketing/calendar'
import { spaceTasks, spaceWorkFromRow, type SpaceWork } from '@/lib/marketing/space-tasks'
import { mktMates } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, SAMPLE_TODAY, sampleStaff } from '@/test/mkt-sample'
import { sampleSpaceBoard, sampleSpaceWork } from '@/test/mkt-sample-space'

// The user's own test, 27 Dec 2026 (1): "选人名单：没有 login 的人写 No login，现在只写 Free". The rest of My Space: Space.test.tsx.

vi.mock('@/lib/marketing/actions', () => ({}))
vi.mock('@/lib/marketing/task-actions', () => ({}))
vi.mock('@/lib/marketing/campaign-actions', () => ({}))
vi.mock('@/lib/marketing/minutes-actions', () => ({}))
vi.mock('@/lib/marketing/talk-actions', () => ({}))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: vi.fn().mockResolvedValue({ data: null, error: null }) }) }))

import { DropHost } from '../frame/Drop'
import Space from './Space'

afterEach(cleanup)

it('somebody without a login is said to have none: where a task is passed on, and in the list of whose space it is', async () => {
  const R = sampleStaff('Rachel') as string
  const board = boardFromRow(sampleSpaceBoard())
  const tasks = spaceTasks(board, spaceWorkFromRow(sampleSpaceWork('Rachel')) as SpaceWork, { me: R, manage: true, own: true }, SAMPLE_NOW)
  const mates = mktMates(board).map(m => (m.name === 'Jason' ? { ...m, login: false } : m))
  const press = (el: HTMLElement) => act(async () => { fireEvent.click(el, { detail: 1 }) })
  const jason = () => screen.getByRole('option', { name: /Jason/ }).textContent
  render(
    <DropHost>
      <Space
        at={SAMPLE_NOW.toISOString()} who={R} tasks={tasks} mates={mates} viewer={{ id: R, edit: true, manage: true }} picks camps={[]} minutes={[]} can={{ create: true, link: true }}
        self={null} month={null} read={readWindow(SAMPLE_TODAY)} by="lane" buddy={null}
      />
    </DropHost>,
  )
  const card = [...document.querySelectorAll<HTMLElement>('[data-row]')].find(r => within(r).queryByText('New year price tags')) as HTMLElement
  fireEvent.contextMenu(card)
  await press(screen.getByRole('menuitem', { name: 'Pass to' }))
  expect(jason()).toBe('JJasonNo login')
  fireEvent.keyDown(window, { key: 'Escape' })
  await press(screen.getAllByRole('button', { name: 'Whose space: Rachel' })[0])
  expect(jason()).toBe('JJasonNo login')
})
