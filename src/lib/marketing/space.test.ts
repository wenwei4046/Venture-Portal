import { describe, expect, it } from 'vitest'
import { buddiesFromRow, lobbyFromRow, trophiesFromRow } from './space'

// What a person is read by besides their home (⑦-4, ⑦-5). The board of tiles went on 27 Dec 2026 (V2 — HOME), the phone's Space
// tab, its visit and its trophy shelf with it (V2 — THE PHONE), then their rows' columns (V3 — TAGS); the room is
// lib/marketing/home's.

// 2026-12-23 — InHub's Working Buddies took the pet's place (user); what a teammate sees of them.
describe('the buddies in a space', () => {
  it('those chosen, under their names; none when they are not shown; the tiger before anybody chose', () => {
    expect(buddiesFromRow({ on: true, who: ['pig', 'rat', 'shrek'], names: { pig: 'Bao' } })).toEqual({ who: ['pig', 'rat'], names: { pig: 'Bao' } })
    expect(buddiesFromRow({ on: false, who: ['pig'] }).who).toEqual([])
    expect(buddiesFromRow({}).who).toEqual(['tiger'])
  })
})

describe('the trophies', () => {
  it('this quarter’s finished projects: six listed at most, all counted; none off the roster', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ track: `TSK-CAR-2610-00${i + 1}`, title: `Story ${i + 1}`, at: '' }))
    expect(trophiesFromRow({ trophyCount: 9, trophies: nine })).toEqual({ trophyCount: 9, trophies: nine.slice(0, 6) })
    expect(trophiesFromRow({ trophies: [{ title: 'No track' }, nine[0]] })).toEqual({ trophyCount: 1, trophies: [nine[0]] })
    expect(trophiesFromRow(null)).toBeNull()
  })
})

// 2026-10-24 — ⑦-4: the lobby (the user's answers 37 and 40; the database's side:
// tests/member-sql/validate-marketing-buddies.mjs).
describe('the lobby', () => {
  it('its people, read by their keys', () => {
    expect(lobbyFromRow([
      { staff: 's1', first: 'Ali', title: 'GRAPHIC DESIGNER', buddy: { on: true, who: ['dog'], names: { dog: 'Bao' } } },
      { staff: 's2', first: '', buddy: { on: true, who: ['ox', 'ox', 'cow'] } }, { first: 'Nobody' }, 'x',
    ])).toEqual([
      { staff: 's1', first: 'Ali', title: 'GRAPHIC DESIGNER', buddies: { who: ['dog'], names: { dog: 'Bao' } } },
      { staff: 's2', first: 'Someone', title: null, buddies: { who: ['ox'], names: {} } },
    ])
    expect(lobbyFromRow(null)).toEqual([])
  })
})
