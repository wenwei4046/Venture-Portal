import { beforeEach, describe, expect, it, vi } from 'vitest'
import { boardFromRow } from '@/lib/marketing/board'
import { minutesListFromRow } from '@/lib/marketing/minutes-list'
import { pressedMost, spaceWorkFromRow } from '@/lib/marketing/space-tasks'
import { sampleMinutes, sampleStaff } from '@/test/mkt-sample'
import { sampleSpaceBoard, sampleSpaceWork } from '@/test/mkt-sample-space'

// 2026-12-27 — My Space (Marketing View v2, note 02): whose space the page reads and for whom. Managers anybody's, staff their
// own whatever the address says; seen as somebody, theirs and nothing to press. What it draws is Space.test.tsx's.

const m = vi.hoisted(() => ({ user: vi.fn(), board: vi.fn(), work: vi.fn(), lobby: vi.fn(), camps: vi.fn(), minutes: vi.fn(), home: vi.fn(), cookie: vi.fn(), own: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requirePermission: m.user }))
vi.mock('@/lib/marketing/server', () => ({ readBoard: m.board, readSpaceWork: m.work, readLobby: m.lobby, readCampaigns: m.camps, readMinutesList: m.minutes }))
vi.mock('./_home', () => ({ homePage: m.home }))
vi.mock('@/lib/marketing/own-name', () => ({ readOwnName: m.own }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: m.cookie }) }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) } }))
vi.mock('@/components/mkt/space/Space', () => ({ default: () => null }))
vi.mock('@/lib/office-time', async orig => ({ ...(await orig<object>()), officeToday: () => '2026-12-24' }))

import type { SpaceProps } from '@/components/mkt/space/Space'
import MarketingMySpacePage from './page'

/** The sample's people by ids as the database gives them. */
const PEOPLE = { Ali: '00000000-0000-4000-8000-0000000000a1', Aina: '00000000-0000-4000-8000-0000000000a2', Rachel: '00000000-0000-4000-8000-0000000000a3' }
const id = (name: keyof typeof PEOPLE) => PEOPLE[name]
const by = <T,>(v: T): T => JSON.parse(Object.entries(PEOPLE).reduce((s, [name, uuid]) => s.replaceAll(sampleStaff(name) as string, uuid), JSON.stringify(v))) as T
const boardOf = (who: string, more = {}) => boardFromRow(by({ ...sampleSpaceBoard(who), ...more }))
const workOf = (who: string) => spaceWorkFromRow(by(sampleSpaceWork(who)))
const open = async (query: Record<string, string> = {}) => ((await MarketingMySpacePage({ searchParams: Promise.resolve(query) })) as { props: SpaceProps }).props
const user = (name: keyof typeof PEOPLE, manage: boolean, more = {}) => ({
  id: `login-${id(name)}`, name, role: 'staff', permissions: ['marketing'], actions: { 'marketing.view': 'all', 'marketing.edit': 'all', ...(manage ? { 'marketing.manage': 'all' } : {}) }, ...more,
})

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.board.mockResolvedValue(boardOf('Ali'))
  m.work.mockImplementation(async (staff: string | null) => workOf(Object.entries(PEOPLE).find(([, uuid]) => uuid === staff)?.[0] ?? 'Ali'))
  m.lobby.mockResolvedValue([{ staff: id('Ali'), first: 'Ali', title: null, buddies: { who: ['rat', 'pig'], names: { rat: 'Kopi' } } }])
  m.camps.mockResolvedValue({ today: '2026-12-24', rows: [] })
  m.minutes.mockResolvedValue(minutesListFromRow(sampleMinutes()))
  m.user.mockResolvedValue(user('Ali', false))
  m.own.mockResolvedValue({ called: 'WEN WEI', preferred: null })
})

describe('whose', () => {
  it('staff have their own, whatever the address asks', async () => {
    const p = await open({ who: id('Aina') })
    expect(m.work).toHaveBeenCalledExactlyOnceWith(null, '2026-08-01')
    expect(p).toMatchObject({ who: id('Ali'), viewer: { id: id('Ali'), edit: true, manage: false }, picks: false, can: { create: false, link: true }, self: null, month: null, by: 'lane', buddy: { kind: 'rat', name: 'Kopi' } })
    expect(p.tasks.map(t => t.row.name)).toContain('Bed frame product photos')
    // Every minutes, for a card to be linked to.
    expect(p.minutes?.map(x => x.code)).toContain('MIN-2612-005')
  })

  it('a manager anybody’s on the team; nobody by that id leads back to their own', async () => {
    m.user.mockResolvedValue(user('Rachel', true))
    m.board.mockResolvedValue(boardOf('Rachel'))
    const p = await open({ who: id('Aina').toUpperCase() })
    expect(m.work).toHaveBeenCalledExactlyOnceWith(id('Aina'), '2026-08-01')
    expect(p).toMatchObject({ who: id('Aina'), viewer: { id: id('Rachel'), manage: true }, picks: true })
    m.work.mockResolvedValue(null)
    await expect(open({ who: id('Aina') })).rejects.toThrow('to /marketing')
    // What is no staff id is not asked for.
    m.work.mockClear().mockResolvedValue(workOf('Rachel'))
    await open({ who: 'x' })
    expect(m.work).toHaveBeenCalledExactlyOnceWith(null, '2026-08-01')
  })

  it('a manager on nobody’s team opens on whoever has the most pressing work, and may go back to what is theirs', async () => {
    m.user.mockResolvedValue(user('Rachel', true, { name: 'LOO WEN WEI' }))
    const board = boardOf('Rachel', { me: 'boss' })
    m.board.mockResolvedValue(board)
    // The database answers with the first name of the team.
    m.work.mockImplementation(async (staff: string | null) => workOf(Object.entries(PEOPLE).find(([, uuid]) => uuid === staff)?.[0] ?? 'Aina'))
    const most = pressedMost(board, new Date()) as string
    expect(Object.values(PEOPLE)).toContain(most)
    expect(await open()).toMatchObject({ who: most, viewer: { id: 'boss' }, self: { id: 'boss', name: 'Wen Wei' } })
    expect(m.work.mock.calls).toEqual(most === id('Aina') ? [[null, '2026-08-01']] : [[null, '2026-08-01'], [most, '2026-08-01']])
    // Called as on everything they do (Loo, 28 Dec 2026), not by the first word of the login's name; that name when it could not be asked.
    m.own.mockResolvedValue({ called: 'Loo', preferred: 'Loo' })
    expect((await open()).self).toMatchObject({ id: 'boss', name: 'Loo' })
    m.own.mockResolvedValue({ called: null, preferred: null })
    expect((await open()).self).toMatchObject({ name: 'Loo Wen Wei' })
    // Somebody asked for by name is whose it is.
    expect(await open({ who: id('Ali') })).toMatchObject({ who: id('Ali') })
  })

  it('nobody has any work: the first name', async () => {
    m.user.mockResolvedValue(user('Rachel', true))
    m.board.mockResolvedValue(boardOf('Rachel', { me: null, projects: [], stages: [], subtasks: [] }))
    m.work.mockImplementation(async () => workOf('Aina'))
    expect(await open()).toMatchObject({ who: id('Aina'), tasks: [] })
    expect(m.work).toHaveBeenCalledExactlyOnceWith(null, '2026-08-01')
  })
})

describe('seen as somebody', () => {
  it('theirs, asked by the login that looks; nothing to press', async () => {
    // The board is read as the Principal: `me` is nobody on the team.
    m.board.mockResolvedValue(boardOf('Ali', { me: null }))
    m.user.mockResolvedValue(user('Ali', false, { viewingAs: { id: `login-${id('Ali')}`, name: 'Ali' } }))
    const p = await open({ who: id('Aina') })
    expect(m.work).toHaveBeenCalledExactlyOnceWith(id('Ali'), '2026-08-01')
    expect(p).toMatchObject({ who: id('Ali'), viewer: { id: id('Ali'), edit: false, manage: false }, picks: false, can: { create: false, link: false } })
    expect(p.tasks.some(t => t.row.may.pass || t.row.may.remove)).toBe(false)
  })

  it('a manager looks at anybody’s, as they may; somebody on nobody’s team has none — never the space of the login that looks', async () => {
    m.board.mockResolvedValue(boardOf('Rachel', { me: null }))
    m.user.mockResolvedValue(user('Rachel', true, { viewingAs: { id: `login-${id('Rachel')}`, name: 'Rachel' } }))
    expect(await open({ who: id('Aina') })).toMatchObject({ who: id('Aina'), viewer: { id: id('Rachel'), edit: false, manage: false }, picks: true })
    m.work.mockClear()
    m.user.mockResolvedValue(user('Ali', false, { id: 'login-else', viewingAs: { id: 'login-else', name: 'Else' } }))
    expect(await open()).toMatchObject({ who: '', tasks: [], viewer: { id: '' }, buddy: null })
    expect(m.work).not.toHaveBeenCalled()
  })
})

it('a month further than the eight ahead is read around itself; anything else in its place is this month', async () => {
  expect(await open({ month: '2027-11' })).toMatchObject({ month: '2027-11', read: { from: '2027-07-01', to: '2028-07-31' } })
  expect(m.board).toHaveBeenLastCalledWith({ from: '2027-07-01', to: '2028-07-31' })
  expect(m.work).toHaveBeenLastCalledWith(null, '2027-07-01')
  expect((await open({ month: '2027-13' })).month).toBeNull()
  m.cookie.mockReturnValue({ value: 'week' })
  expect((await open()).by).toBe('week')
})

it('its Home, the park, a colleague’s home and a chat stay at their addresses', async () => {
  for (const home of ['1', 'park', 'mine']) {
    await open({ home }).catch(() => undefined)
    expect(m.home).toHaveBeenLastCalledWith(expect.anything(), null, null)
  }
  await open({ chat: id('Aina') }).catch(() => undefined)
  expect(m.home).toHaveBeenLastCalledWith(expect.anything(), null, id('Aina'))
  await open({ visit: id('Aina').toUpperCase() }).catch(() => undefined)
  expect(m.home).toHaveBeenLastCalledWith(expect.anything(), id('Aina'), null)
  expect(m.home).toHaveBeenCalledTimes(5)
  // Where the bell's line of one's name in the team's chat leads (V3 — TAGS).
  await open({ chat: 'team' }).catch(() => undefined)
  expect(m.home).toHaveBeenLastCalledWith(expect.anything(), null, 'lobby')
  expect(m.board).not.toHaveBeenCalled()
  // Anything else in its place is the lanes.
  await open({ home: '2', visit: 'x', chat: 'all' })
  expect(m.home).toHaveBeenCalledTimes(6)
})
