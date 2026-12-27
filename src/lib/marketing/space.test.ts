import { describe, expect, it } from 'vitest'
import { buddiesFromRow, lobbyFromRow, lobbySpots, spaceFromRow, spacePatchOf, trophyShelf, visitFromRow } from './space'

// What the phone app's Space tab shows of a person besides their home (⑦-1 to ⑦-5). The board of tiles went on 27 Dec 2026
// (V2 — HOME); the room is lib/marketing/home's.

describe('a space', () => {
  it('reads what it has; a cover outside the four is the first; only the status is sent', () => {
    expect(spaceFromRow({ cover: 9, avatarPath: ' ', status: 'Out', layout: [], room: {} })).toEqual({ cover: 0, coverPath: null, avatarPath: null, status: 'Out' })
    expect(spaceFromRow(null)).toEqual({ cover: 0, coverPath: null, avatarPath: null, status: '' })
    expect(spacePatchOf({ status: 'x'.repeat(100) })).toEqual({ status: 'x'.repeat(80) })
    expect(spacePatchOf({ room: {} } as never)).toEqual({})
  })
})

// 2026-12-23 — InHub's Working Buddies took the pet's place (user); what a teammate sees of them.
describe('the buddies in a space', () => {
  it('those chosen, under their names; none when they are not shown; the tiger before anybody chose', () => {
    expect(buddiesFromRow({ on: true, who: ['pig', 'rat', 'shrek'], names: { pig: 'Bao' } })).toEqual({ who: ['pig', 'rat'], names: { pig: 'Bao' } })
    expect(buddiesFromRow({ on: false, who: ['pig'] }).who).toEqual([])
    expect(buddiesFromRow({}).who).toEqual(['tiger'])
  })
})

describe('the trophies', () => {
  const stats = (n: number) => ({ trophyCount: n,
    trophies: Array.from({ length: Math.min(6, n) }, (_, i) => ({ track: `TSK-CAR-2610-00${i + 1}`, title: `Story ${i + 1}`, at: '' })) })
  it('one a project finished this quarter, each named by its project; two still to win greyed', () => {
    expect(trophyShelf(null)).toEqual({ got: [], locked: ['🏆', '🥇'], line: '0 projects finished this quarter' })
    expect(trophyShelf(stats(1))).toEqual({ got: [{ emoji: '🏆', name: 'TSK-CAR-2610-001 · Story 1' }], locked: ['🥇', '🎖️'], line: '1 project finished this quarter' })
    const nine = trophyShelf(stats(9))
    expect([nine.got.map(g => g.emoji).join(''), nine.locked, nine.line]).toEqual(['🏆🥇🎖️🏅🥈🎗️', [], '9 projects finished this quarter'])
  })
})

// 2026-10-24 — ⑦-4: the lobby and a visit (the user's answers 37, 38 and 40; the database's side:
// tests/member-sql/validate-marketing-lobby.mjs).
describe('the lobby and a visit', () => {
  it('the lobby’s people, read by their keys; spread over the floor, every other one a step back', () => {
    expect(lobbyFromRow([
      { staff: 's1', first: 'Ali', title: 'GRAPHIC DESIGNER', buddy: { on: true, who: ['dog'], names: { dog: 'Bao' } } },
      { staff: 's2', first: '', buddy: { on: true, who: ['ox', 'ox', 'cow'] } }, { first: 'Nobody' }, 'x',
    ])).toEqual([
      { staff: 's1', first: 'Ali', title: 'GRAPHIC DESIGNER', buddies: { who: ['dog'], names: { dog: 'Bao' } } },
      { staff: 's2', first: 'Someone', title: null, buddies: { who: ['ox'], names: {} } },
    ])
    expect(lobbyFromRow(null)).toEqual([])
    expect(lobbySpots(1)).toEqual([{ x: 50, y: 8 }])
    expect(lobbySpots(3)).toEqual([{ x: 8, y: 8 }, { x: 50, y: 18 }, { x: 92, y: 8 }])
    expect(lobbySpots(12).map(s => s.x).every(x => x >= 8 && x <= 92)).toBe(true)
  })

  it('a visit, read: whose, their space, their buddies', () => {
    const v = visitFromRow({ staff: 's1', first: 'Mei', full: 'MEI LING TAN', title: 'VIDEOGRAPHER', role: null,
      space: { theme: { bg: 'mint' }, cover: 2, coverPath: null, avatarPath: 'space/a/me.png', status: 'Shooting', notes: 'Call PIC', room: { wall: 'sage', floor: 'tile', items: [] } },
      buddy: { on: true, who: ['tiger'], names: { tiger: 'Kopi' } }, stats: { trophies: [], trophyCount: 2 } })
    expect(v).toEqual({
      staff: 's1', first: 'Mei', full: 'MEI LING TAN', title: 'VIDEOGRAPHER', role: null, space: { cover: 2, coverPath: null, avatarPath: 'space/a/me.png', status: 'Shooting' },
      buddies: { who: ['tiger'], names: { tiger: 'Kopi' } }, stats: { trophies: [], trophyCount: 2 },
    })
    const never = visitFromRow({ staff: 's2', first: 'SIA', full: 'SIA JOSIAH', space: null, stats: null })
    expect([never?.space, never?.stats]).toEqual([{ cover: 0, coverPath: null, avatarPath: null, status: '' }, null])
    expect([visitFromRow(null), visitFromRow({ first: 'x' })]).toEqual([null, null])
  })
})
