import { describe, expect, it } from 'vitest'
import { addressOf, homeAt, seenAs, startOf, whoIsIn } from './plan'
import { givenRoom, homesOf, ME, PARK, type HomeOf } from './room'

const who = (id: string, kinds: HomeOf['who'], out = true): HomeOf => ({ id, first: id.toUpperCase(), who: kinds, names: {}, out, room: givenRoom(id), models: [], cups: homesOf(null).me.cups, likes: 0, liked: false })
const people = [who('aina', ['pig']), who('ali', ['dog', 'rat']), who('mei', ['snake'], false), who('siti', ['goat']), who('zul', [])]
const set = { on: true, who: ['rabbit' as const, 'tiger' as const] }
const q = (s: string) => new URLSearchParams(s)

describe('whose home the address asks for', () => {
  it('is one’s own, the park, or a colleague’s — somebody unknown is one’s own', () => {
    expect([homeAt(q('home=1'), people), homeAt(q('home=park'), people), homeAt(q('visit=MEI'), people), homeAt(q('visit=nobody'), people), homeAt(null, people), homeAt(q('chat=siti'), people)])
      .toEqual([ME, PARK, 'mei', ME, ME, ME])
    for (const at of [ME, PARK, 'mei']) expect(homeAt(q(addressOf(at).split('?')[1]), people)).toBe(at)
  })
  it('off Marketing’s roster it opens on the park; theirs has an address of its own', () => {
    expect([startOf({ staff: 'mei' }), startOf({ staff: null })]).toEqual([ME, PARK])
    expect([homeAt(q('home=1'), people, PARK), homeAt(null, people, PARK), homeAt(q('home=mine'), people, PARK), homeAt(q('home=mine'), people), homeAt(q('visit=mei'), people, PARK)]).toEqual([PARK, PARK, ME, ME, 'mei'])
    for (const at of [ME, PARK, 'mei']) expect(homeAt(q(addressOf(at, PARK).split('?')[1]), people, PARK)).toBe(at)
  })
})

describe('who is in', () => {
  it('has my own at home, and somebody who drops by — nobody whose buddies stay in', () => {
    const p = whoIsIn(ME, set, people, false, () => 0.99)
    expect(p.live.map(g => g.id)).toEqual(['me/rabbit', 'me/tiger', 'siti'])
    expect(p.callers.map(g => g.id)).toEqual(['aina', 'ali', 'siti'])
    expect(p).toMatchObject({ host: 'me/rabbit', most: 2, come: [] })
    expect(whoIsIn(ME, set, people, true).most).toBe(1)
  })
  it('keeps mine at home when they are switched off, and takes them nowhere', () => {
    const off = { ...set, on: false }
    expect(whoIsIn(ME, off, people, false).live.slice(0, 2).map(g => g.id)).toEqual(['me/rabbit', 'me/tiger'])
    expect(whoIsIn(PARK, off, people, false).come).toEqual([])
    expect(whoIsIn('aina', off, people, false).come).toEqual([])
  })
  it('has everybody in the park, the first of each, fewer on a phone, and two of mine', () => {
    const many = Array.from({ length: 14 }, (_, i) => who(`p${i}`, ['dog']))
    expect(whoIsIn(PARK, set, many, false).live).toHaveLength(7)
    expect(whoIsIn(PARK, set, many, true)).toMatchObject({ live: { length: 2 }, come: { length: 2 } })
    expect(whoIsIn(PARK, set, people, false).live.map(g => g.id)).toEqual(['aina', 'ali', 'siti'])
  })
  it('has all of a colleague’s at theirs, a friend, and mine coming along', () => {
    const p = whoIsIn('ali', set, people, false)
    expect(p.live.map(g => g.id).slice(0, 2)).toEqual(['ali', 'ali/rat'])
    expect(p.live).toHaveLength(3)
    expect(p.live[2].id).not.toBe('ali')
    expect(p.come.map(g => g.id)).toEqual(['me/rabbit', 'me/tiger'])
    // They stay in, but at their own home they are.
    expect(whoIsIn('mei', set, people, false).live[0]).toMatchObject({ id: 'mei', kind: 'snake' })
    expect(whoIsIn('zul', set, people, false).host).toBe('me/rabbit')
  })
  it('is nobody where nobody has a buddy', () => {
    expect(whoIsIn(ME, { on: true, who: [] }, [], false)).toEqual({ live: [], come: [], host: '', callers: [], most: 2 })
  })
})

describe('seen as somebody', () => {
  it('has their home as one’s own, and them among nobody’s colleagues', () => {
    const h = { ...homesOf(null), people }
    const s = seenAs(h, 'ali')
    expect(s?.homes.me).toMatchObject({ staff: 'ali', first: 'ALI', room: people[1].room })
    expect(s?.homes.people.map(p => p.id)).toEqual(['aina', 'mei', 'siti', 'zul'])
    expect(s?.who).toEqual(['dog', 'rat'])
    expect(seenAs(h, 'x')).toBeNull()
  })
})
