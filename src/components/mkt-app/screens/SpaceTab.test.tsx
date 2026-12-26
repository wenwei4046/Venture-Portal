import fs from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { chatListFromRow } from '@/lib/marketing/chat'
import { WALLS } from '@/lib/marketing/home/catalogue'
import { givenRoom, homesOf, patched, type Homes, type Room, type RoomPatch } from '@/lib/marketing/home/room'
import { spaceFromRow } from '@/lib/marketing/space'
import { sampleStaff } from '@/test/mkt-sample'
import { sampleBuddy, sampleChats, sampleHomes } from '@/test/mkt-sample-home'

// 2026-12-27 — the phone app's Space tab since the desktop's room became the buddies' Home (Marketing View v2, PR 14): it
// draws a still of the same home, and its wall button keeps only the wall, the way the desktop does.

const reads = vi.hoisted(() => ({ visit: vi.fn() }))
vi.mock('@/lib/mkt-app/read', () => ({ readVisitNow: reads.visit }))
vi.mock('@/lib/marketing/actions', () => ({ saveMktBuddy: vi.fn() }))
vi.mock('../kit', () => ({ BackStep: () => null }))

import SpaceTab from './SpaceTab'

const id = (name: string) => sampleStaff(name) as string
const actions = { saveSpace: vi.fn(), saveHome: vi.fn(), wave: vi.fn() }
const say = vi.fn()
const sample = homesOf(sampleHomes())
const draw = (homes: Homes = sample, more: { canEdit?: boolean; visit?: string | null } = {}) => render(
  <SpaceTab
    me={{ staff: id('Rachel'), first: 'Rachel', full: 'Rachel Lim', role: 'Manager', letter: 'R', avatarBg: 'black' }} space={spaceFromRow({ status: 'Shooting' })} homes={homes} trophies={null}
    buddy={buddyFromRow(sampleBuddy())} lobby={[]} chat={chatListFromRow(sampleChats())} canEdit={more.canEdit ?? true} canChat visit={more.visit ?? null} onVisit={vi.fn()} onChat={vi.fn()} say={say} actions={actions}
  />,
)
const wall = () => (screen.getByRole('img', { name: 'My room' }) as HTMLElement).style.getPropertyValue('--wall')
const press = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /Change the wall/ })) })
let kept: Room

beforeEach(() => {
  for (const f of [...Object.values(actions), say, reads.visit]) f.mockReset()
  kept = sample.me.room as Room
  actions.saveHome.mockImplementation(async (p: RoomPatch) => { kept = patched(p.base ?? kept, p); return { ok: true, room: kept } })
})
afterEach(cleanup)

it('one’s room as it is on the desktop; the wall button keeps the wall and nothing else', async () => {
  draw()
  expect(wall()).toBe('var(--mv-hm-cream)')
  await press()
  expect(actions.saveHome).toHaveBeenCalledExactlyOnceWith({ wall: Object.keys(WALLS)[1] })
  expect(wall()).toBe(`var(--mv-hm-${Object.keys(WALLS)[1]})`)
  expect(kept.has).toEqual(sample.me.room?.has)
})

it('a home nobody kept yet is the one one was given, said along with the first change; refused, it is put back', async () => {
  const mine = givenRoom(id('Rachel'))
  draw({ ...sample, me: { ...sample.me, room: null } })
  expect(wall()).toBe(`var(--mv-hm-${mine.wall})`)
  actions.saveHome.mockResolvedValueOnce({ ok: false, reason: 'Decorating is not open to you.' })
  await press()
  expect(actions.saveHome.mock.calls[0][0]).toMatchObject({ base: { wall: mine.wall, has: mine.has } })
  expect([say.mock.calls, wall()]).toEqual([[['Decorating is not open to you.']], `var(--mv-hm-${mine.wall})`])
})

it('the buddies in it are their small pictures: a phone never fetches a whole sheet for one still', () => {
  draw()
  const pics = [...screen.getByRole('img', { name: 'My room' }).querySelectorAll<HTMLElement>('i')].map(i => i.style.backgroundImage).filter(Boolean)
  expect(pics).toEqual(sampleBuddy().set.who.map(k => expect.stringContaining(`/buddies/${k}.webp`)))
  for (const k of sampleBuddy().set.who) expect(fs.statSync(`public/buddies/${k}.webp`).size).toBeLessThan(20_000)
})

it('without Marketing · Edit there is no wall button', () => {
  draw(sample, { canEdit: false })
  expect(screen.queryByRole('button', { name: /Change the wall/ })).toBeNull()
})

it('a visit shows their room', async () => {
  reads.visit.mockResolvedValue({ staff: id('Mei'), first: 'Mei', full: 'MEI', title: null, role: null, space: spaceFromRow({}), buddies: { who: ['snake'], names: {} }, stats: null })
  draw(sample, { visit: id('Mei') })
  const room = await screen.findByRole('img', { name: 'Mei\'s room' })
  expect(room.style.getPropertyValue('--wall')).toBe(`var(--mv-hm-${sample.people.find(p => p.id === id('Mei'))?.room.wall})`)
})
