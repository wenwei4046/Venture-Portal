import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Figure, TALL, answers, at, faceAt, reelOf, sheetOf, type ActName } from './figure'
import { LINES } from './lines'
import { LINES_EN } from './lines-en'
import { CARES, EVENTS, KINDS, type BuddyKind } from './rules'
import { linesOf, ownName, tellOf } from './words'

// 2026-12-27 — Marketing View v2, notes 03 and 04: a buddy as a picture of its sheet, and what they say in two languages.

const size = (f: string) => {
  // A WebP says how large it is in its first bytes (VP8X: 24 bits each, less one).
  const b = fs.readFileSync(`public${f}`)
  expect(b.toString('ascii', 8, 16)).toBe('WEBPVP8X')
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
}

describe('the pictures', () => {
  it('each has a sheet twelve wide that holds every movement, and weighs no more than the design’s', () => {
    for (const k of KINDS) {
      const [w, h] = size(sheetOf(k))
      const [from, n] = reelOf(k, 'own')
      expect([w, h % 264, (h / 264) * 12 >= from + n], k).toEqual([12 * 224, 0, true])
      expect(fs.statSync(`public${sheetOf(k)}`).size, k).toBeLessThan(800_000)
    }
    expect(fs.statSync('public/buddies/home-pieces.webp').size).toBeLessThan(500_000)
  })
  it('a picture of a sheet, and a face of the twelve, as CSS', () => {
    expect([at(13, 69), at(95, 34.5)]).toEqual(['-224.00px -264.00px', '-1232.00px -924.00px'])
    expect([faceAt('rat'), faceAt('rabbit'), faceAt('pig')]).toEqual(['0% 0%', '100% 0%', '100% 100%'])
  })
  it('every answer is a movement of the sheet', () => {
    const known = new Set(['hop', 'own', 'look', 'wave', 'cheer', 'giggle', 'nod', 'stretch', 'sip', 'eat', 'face'])
    for (const k of KINDS) for (const e of ['hi', 'poke', 'land', 'wake', 'love', 'eat', 'envy', 'chat', 'nod', 'glad', 'done', 'noted', ...CARES.map(c => `care-${c}`)]) {
      const l = answers(k, e)
      expect(l.length, `${k} ${e}`).toBeGreaterThan(0)
      for (const what of l) expect(known.has(what.split(':')[0]), `${k} ${e} ${what}`).toBe(true)
    }
  })
})

describe('one figure', () => {
  const alive = (k: BuddyKind = KINDS[0]) => new Figure(k, 0, () => 0.5)
  it('stands, blinks and breathes; walked, its feet move by the way it went, turned to where it goes', () => {
    const f = alive()
    expect(f.look(1).i).toBe(0)
    expect([f.look(f.blink + 0.02).i, f.look(f.blink + 0.1).i, f.look(f.blink + 0.18).i]).toEqual([1, 2, 1])
    f.act.a = 'walk'
    const seen = new Set<number>()
    for (let i = 0; i < 40; i++) { f.step += 4; seen.add(f.look(2).i) }
    expect([Math.min(...seen), Math.max(...seen), seen.size]).toEqual([56, 65, 10])
    f.face = -1
    expect(f.look(2).sx).toBeLessThan(0)
  })
  it('a movement plays in its order and ends; a face lasts as long as it says', () => {
    const f = alive('tiger')
    f.begin('own')
    expect(f.long()).toBeCloseTo(16 / 10.2)
    f.act.t = 8.5 / 10.2
    expect(f.look(9).i).toBe(95)
    f.begin('face:3:1.4')
    expect([f.look(9).i, f.long(), f.busy()]).toEqual([90, 1.4, true])
  })
  it('hops up and comes down on the floor, and springs back from it', () => {
    const f = alive()
    f.begin('hop:1')
    let high = 0
    let t = 0
    while (f.fall(1 / 60) && t < 200) { high = Math.max(high, f.j); t++ }
    expect([high > 0.5, high < 0.9, f.j, f.vj]).toEqual([true, true, 0, 0])
    expect(f.vsq).toBeLessThan(2.4)
    for (let i = 0; i < 400; i++) f.spring(1 / 60)
    expect(Math.abs(f.sq)).toBeLessThan(0.001)
    f.stand()
    expect(f.calm()).toBe(true)
  })
  it('let go of from a height, it bounces once', () => {
    const f = alive()
    f.j = 5
    f.vj = -0.1
    let landed = 0
    for (let i = 0; i < 600; i++) if (!f.fall(1 / 60, true) && f.j === 0) { landed = i; break }
    expect(landed).toBeGreaterThan(45)
    expect(f.vj).toBe(0)
  })
  it('all twelve are about as tall as one another', () => {
    for (const k of KINDS) expect(TALL[k], k).toBeGreaterThanOrEqual(2.4)
    expect((['idle', 'nap', 'own'] as ActName[]).map(a => reelOf('pig', a)[0])).toEqual([0, 94, 95])
  })
})

describe('what they say', () => {
  it('in both languages for everything that happens and everything they remind of', () => {
    for (const k of KINDS) {
      for (const e of EVENTS) for (const l of [LINES[k][e], LINES_EN[k][e]]) expect(l?.length, `${k} ${e}`).toBeGreaterThan(0)
      for (const c of CARES) for (const l of [LINES[k].care[c], LINES_EN[k].care[c]]) expect(l.length, `${k} ${c}`).toBeGreaterThan(0)
    }
  })
  it('the English in English — a breath long, the same places to fill in, no picture signs', () => {
    for (const k of KINDS) for (const [e, l] of Object.entries(LINES_EN[k])) for (const line of Object.values(l).flat() as string[]) {
      expect(line, `${k} ${e}`).toMatch(/^[\x20-\x7E]{2,42}$/)
      for (const hole of line.match(/\{[^}]*\}/g) ?? []) expect({ '{me}': /hi|all|bday/, '{n}': /add|done/, '{d}': /heavy/ }[hole], `${k} ${e} ${line}`).toBeTruthy()
    }
  })
  it('each by its own name, and what it is like, in the language chosen', () => {
    expect([ownName('rabbit', 'zh'), ownName('rabbit', 'en')]).toEqual(['麻糬', 'Mochi'])
    expect([tellOf('rabbit', 'zh'), tellOf('rabbit', 'en')]).toEqual(['♂ Mochi. Slow, sweet, a bit lost', '♂ Slow, sweet, a bit lost'])
    expect([linesOf('ox', 'en').wake, linesOf('ox', 'zh').wake]).toEqual([['Hm? Is it lunch?'], ['嗯？吃饭了吗？']])
  })
})
