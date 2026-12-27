import { beforeEach, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { boardFromRow } from '@/lib/marketing/board'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { chatListFromRow, chatThreadFromRow } from '@/lib/marketing/chat'
import { homesOf } from '@/lib/marketing/home/room'
import { sampleBoard, sampleStaff } from '@/test/mkt-sample'
import { sampleBuddy, sampleChats, sampleHomes, sampleTalk } from '@/test/mkt-sample-home'

// 2026-12-27 — the buddies' Home (Marketing View v2, note 03): whose homes the page reads and for whom. What it draws is
// components/mkt/home/Home.test.tsx's.

const m = vi.hoisted(() => ({ homes: vi.fn(), talk: vi.fn(), list: vi.fn(), buddy: vi.fn(), board: vi.fn() }))
vi.mock('@/lib/marketing/server', () => ({ readHomes: m.homes, readLobbyTalk: m.talk, readChatList: m.list, readBuddy: m.buddy, readBoard: m.board }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) }, notFound: () => { throw new Error('not found') } }))
vi.mock('@/components/mkt/home/Home', () => ({ default: () => null }))

import type { HomeProps } from '@/components/mkt/home/Home'
import { homePage } from './_home'

const id = (name: string) => sampleStaff(name) as string
const board = boardFromRow(sampleBoard())
/** Who signs in as somebody on the team. */
const loginOf = (name: string) => board.team.find(p => p.id === id(name))?.user ?? `login-${name}`
const user = (more: Partial<User> = {}) => ({ id: 'login', name: 'RACHEL LIM', role: 'staff', permissions: ['marketing'], actions: { 'marketing.view': 'all', 'marketing.edit': 'all' }, ...more }) as unknown as User
const open = async (u: User, visit: string | null = null, chat: string | null = null) => ((await homePage(u, visit, chat)) as unknown as { props: HomeProps }).props

beforeEach(() => {
  m.homes.mockResolvedValue(homesOf(sampleHomes()))
  m.talk.mockResolvedValue(chatThreadFromRow(sampleTalk()))
  m.list.mockResolvedValue(chatListFromRow({ ...sampleChats(), reviewer: true }))
  m.buddy.mockResolvedValue(buddyFromRow(sampleBuddy()))
  m.board.mockReset().mockResolvedValue({ ...board, team: board.team.map(p => ({ ...p, user: loginOf(p.first) })) })
})

it('one’s own, a colleague’s, a chat with somebody: everybody’s homes in one read, no board', async () => {
  expect(await open(user())).toMatchObject({ homes: { me: { staff: id('Rachel') } }, chatWith: null, edit: true, seen: false, buddy: { set: { who: ['rabbit', 'tiger'] } }, chat: { reviewer: true } })
  expect((await open(user(), id('Mei'))).homes.people.some(p => p.id === id('Mei'))).toBe(true)
  expect((await open(user(), null, id('Mei'))).chatWith).toBe(id('Mei'))
  expect(m.board).not.toHaveBeenCalled()
})

it('a visit to oneself is home; to nobody of Marketing’s, not to be found', async () => {
  await expect(open(user(), id('Rachel'))).rejects.toThrow('to /marketing?home=1')
  await expect(open(user(), '00000000-0000-4000-8000-0000000000ff')).rejects.toThrow('not found')
})

it('without Marketing · Edit it is there to look at', async () => {
  expect((await open(user({ actions: { 'marketing.view': 'all' } as never }))).edit).toBe(false)
})

it('seen as somebody: their home and buddies, to look at — never the messages of the login that looks', async () => {
  const p = await open(user({ id: loginOf('Mei'), name: 'MEI TAN', viewingAs: { id: loginOf('Mei'), name: 'MEI TAN' } as never }))
  expect(p).toMatchObject({ edit: false, seen: true, homes: { me: { staff: id('Mei'), first: 'Mei' } }, buddy: { set: { who: ['snake'] }, tasks: [], first: 'Mei' }, chat: { me: null, reviewer: false, dms: [] } })
  expect(p.homes.people.some(x => x.id === id('Mei'))).toBe(false)
  expect(p.homes.models).toEqual([])
})

it('seen as somebody who is nobody of Marketing’s: a home of nobody, no trophies, no buddies of whoever looks', async () => {
  const p = await open(user({ id: 'else', name: 'LEE KOK WAI', viewingAs: { id: 'else', name: 'LEE KOK WAI' } as never }))
  expect(p).toMatchObject({ edit: false, homes: { me: { staff: null, first: 'Lee', room: null } }, buddy: { set: { who: [], on: false }, first: 'Lee' }, chat: { me: null } })
})
