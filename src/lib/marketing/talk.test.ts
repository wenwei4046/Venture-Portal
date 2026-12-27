import { describe, expect, it } from 'vitest'
import {
  asSaid, byPart, fieldPart, filePart, laidIn, linePart, minPart, namedIn, namesAt, partsAbove, pinAt, putAt, sayBits, sayLength, spotAt, stagePart, standsOn, talkAsked, talkCountsFromRow, talkFromRow, talkHref, talkName, talkPage,
  TEAM_CHAT,
  type Size, type TalkPerson, type TalkThread,
} from './talk'

const FOLDER = '3f0e6a54-1111-4222-8333-000000000001'
const person = (id: string, name: string, full = name, login = true): TalkPerson => ({ id, name, full, hue: 0, login })
const TEAM = [person('a', 'Ali', 'Ali Hassan'), person('s', 'Siti', 'Siti Aminah'), person('w', 'Wei Lun', 'Lim Wei Lun'), person('x', 'Wei', 'Wei Chen', false)]
const thread = (id: string, part: string, more: Partial<TalkThread> = {}): TalkThread =>
  ({ id, part, name: '', x: null, y: null, quote: null, gone: null, doneAt: null, doneBy: null, fresh: false, says: [{ id: `${id}1`, by: 's', who: 'Siti', mine: false, body: 'x', names: [], at: `2026-12-24T0${id.length}:00:00Z` }], ...more })

describe('a spot on a photo stands on the same spot of it wherever it is shown', () => {
  // The photo as it was shot: a poster, a banner, a square.
  const SHOTS = [{ name: 'a poster', w: 1080, h: 1350 }, { name: 'a banner', w: 3000, h: 1000 }, { name: 'a square', w: 2000, h: 2000 }]
  // Every place it is drawn at 1440 and at 390: the task's tile, the one that waits for a yes, a campaign's, the window beside the mark and its sheet (whole), large.
  const PLACES: { name: string; box: Size; fit: 'cover' | 'contain' }[] = [
    { name: 'the small tile', box: { w: 72, h: 48 }, fit: 'cover' }, { name: 'the tile it is judged at, 1440', box: { w: 150, h: 100 }, fit: 'cover' },
    { name: 'the same at 390', box: { w: 128, h: 100 }, fit: 'cover' }, { name: 'a campaign’s tile, 1440', box: { w: 104, h: 104 }, fit: 'cover' },
    { name: 'a campaign’s tile, 390', box: { w: 92, h: 92 }, fit: 'cover' }, { name: 'large, 1440', box: { w: 1296, h: 784 }, fit: 'contain' }, { name: 'large, 390', box: { w: 366, h: 708 }, fit: 'contain' },
  ]

  it('clicked in one place, it stands on that spot in every other', () => {
    for (const shot of SHOTS) {
      const ratio = shot.w / shot.h
      for (const from of PLACES) {
        const p = laidIn(from.box, ratio, from.fit)
        // Three points one can see there: the middle, and towards two corners.
        for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.3], [0.85, 0.7]]) {
          const click = { x: fx * from.box.w, y: fy * from.box.h }
          const inside = click.x >= p.x && click.x <= p.x + p.w && click.y >= p.y && click.y <= p.y + p.h
          if (!inside) continue
          const spot = spotAt(click, from.box, ratio, from.fit)
          // The very pixel of the photo that was under the pointer.
          expect(spot.x * shot.w).toBeCloseTo((click.x - p.x) / p.w * shot.w, -0.5)
          for (const to of PLACES) {
            const q = laidIn(to.box, ratio, to.fit)
            const pin = pinAt(spot, to.box, ratio, to.fit)
            const at = { x: pin.left / 100 * to.box.w, y: pin.top / 100 * to.box.h }
            const want = { x: Math.min(to.box.w, Math.max(0, q.x + spot.x * q.w)), y: Math.min(to.box.h, Math.max(0, q.y + spot.y * q.h)) }
            expect(Math.abs(at.x - want.x), `${shot.name}: ${from.name} → ${to.name}`).toBeLessThan(0.2)
            expect(Math.abs(at.y - want.y), `${shot.name}: ${from.name} → ${to.name}`).toBeLessThan(0.2)
          }
          // Back where it was clicked.
          const back = pinAt(spot, from.box, ratio, from.fit)
          expect(back.left).toBeCloseTo(fx * 100, 0)
          expect(back.top).toBeCloseTo(fy * 100, 0)
        }
      }
    }
  })

  it('is of the photo, not of the tile: what the tile cuts off counts', () => {
    // A poster 1080 × 1350 in a tile 72 × 48: 90 px high there, 21 cut off above and below.
    expect(laidIn({ w: 72, h: 48 }, 0.8, 'cover')).toEqual({ x: 0, y: -21, w: 72, h: 90 })
    expect(spotAt({ x: 36, y: 0 }, { w: 72, h: 48 }, 0.8, 'cover')).toEqual({ x: 0.5, y: 0.2333 })
    expect(spotAt({ x: 72, y: 48 }, { w: 72, h: 48 }, 0.8, 'cover')).toEqual({ x: 1, y: 0.7667 })
  })

  it('one on a part the tile cuts off waits at the edge it is behind, and stands right where the whole photo is seen', () => {
    expect(pinAt({ x: 0.5, y: 0.05 }, { w: 72, h: 48 }, 0.8, 'cover')).toEqual({ left: 50, top: 0 })
    expect(pinAt({ x: 0.5, y: 0.98 }, { w: 72, h: 48 }, 0.8, 'cover')).toEqual({ left: 50, top: 100 })
    expect(pinAt({ x: 0.5, y: 0.05 }, { w: 400, h: 500 }, 0.8, 'contain')).toEqual({ left: 50, top: 5 })
  })

  it('clicked beside a photo that does not fill its box, it is at its nearest edge', () => {
    expect(spotAt({ x: 0, y: 250 }, { w: 1000, h: 500 }, 1, 'contain')).toEqual({ x: 0, y: 0.5 })
    expect(spotAt({ x: 999, y: 600 }, { w: 1000, h: 500 }, 1, 'contain')).toEqual({ x: 1, y: 1 })
  })

  it('a photo that says no size is taken as its tile', () => {
    expect(pinAt({ x: 0.25, y: 0.75 }, { w: 72, h: 48 }, NaN, 'cover')).toEqual({ left: 25, top: 75 })
    expect(pinAt({ x: 0.25, y: 0.75 }, { w: 0, h: 0 }, 0, 'cover')).toEqual({ left: 0, top: 0 })
    // On its way in: as wide as its place, and no height yet.
    expect([pinAt({ x: 0.25, y: 0.75 }, { w: 300, h: 0 }, NaN, 'contain'), pinAt({ x: 0.25, y: 0.75 }, { w: 300, h: 0 }, NaN, 'cover')]).toEqual([{ left: 50, top: 0 }, { left: 25, top: 0 }])
  })
})

describe('a part goes by a key that outlives an edit', () => {
  const art = fieldPart(0, 0, 'Artwork')
  const shot = filePart(art, `stage/${FOLDER}/poster final.jpg`)

  it('a photo by the folder it was sent under, which is its own', () => {
    expect(shot).toBe(`f:0:0:Artwork|${FOLDER}`)
    expect(filePart(art, `stage/${FOLDER}/renamed.jpg`)).toBe(shot)
    expect(filePart('photo', 'x/plain.jpg')).toBe('photo|plain.jpg')
    expect(fieldPart(1, 2, 'Size | colour')).toBe('f:1:2:Size / colour')
  })

  it('falls back on what it was in: the photo’s field, the field’s stage, the row, the page', () => {
    expect(partsAbove(shot)).toEqual([art, 's:0', 'top'])
    expect(partsAbove('offer:o7')).toEqual(['offer', 'top'])
    expect(partsAbove('product:model:12')).toEqual(['product', 'top'])
    expect(partsAbove('p:people')).toEqual(['top'])
    expect(partsAbove(linePart(minPart('a1'), 'l7'))).toEqual(['p:a1', 'top'])
    expect(partsAbove('s:2')).toEqual(['top'])
    expect(partsAbove('top')).toEqual(['top'])
  })

  it('stands on its own part; on the field of that name when its place changed, in that place when its name did', () => {
    const there = new Set(['top', stagePart(0), art, fieldPart(0, 1, 'Copy'), shot, stagePart(1), fieldPart(1, 0, 'Artwork')])
    expect(standsOn(shot, there)).toBe(shot)
    expect(standsOn('f:0:4:Artwork', there)).toBe(art)
    expect(standsOn('f:0:1:Caption', there)).toBe('f:0:1:Copy')
    // Another photo of it, taken off since: the field.
    expect(standsOn(`${art}|${FOLDER.replace(/1$/, '9')}`, there)).toBe(art)
    // Neither name nor place: the stage; no stage: the page.
    expect(standsOn('f:0:7:Gone', there)).toBe('s:0')
    expect(standsOn('f:5:0:Gone', there)).toBe('top')
    expect(standsOn('offer:o9', new Set(['top', 'offer']))).toBe('offer')
    expect(standsOn('whatever', new Set())).toBe('top')
  })

  it('the open ones of each part, the oldest first; none is lost', () => {
    const there = new Set(['top', art])
    const at = byPart([thread('bb', art), thread('a', art), thread('ccc', 'offer:o1'), thread('dddd', art, { doneAt: '2026-12-24T10:00:00Z' })], there)
    expect([...at].map(([k, l]) => [k, l.map(t => t.id)])).toEqual([[art, ['a', 'bb']], ['top', ['ccc']]])
  })
})

describe('@ and a name', () => {
  it('offers people by the first letters of a name, never oneself', () => {
    expect(namesAt('ask @', 5, TEAM, 's')).toEqual({ from: 4, people: [TEAM[0], TEAM[2], TEAM[3]] })
    expect(namesAt('ask @wei', 8, TEAM, null)?.people.map(p => p.name)).toEqual(['Wei Lun', 'Wei'])
    expect(namesAt('ask @wei l', 10, TEAM, null)?.people.map(p => p.name)).toEqual(['Wei Lun'])
    expect(namesAt('ask @lim', 8, TEAM, null)?.people.map(p => p.name)).toEqual(['Wei Lun'])
    expect(namesAt('请＠s', 3, TEAM, null)).toEqual({ from: 1, people: [TEAM[1]] })
  })
  it('not in an address, not behind the caret, not once the name is written', () => {
    expect(namesAt('mail to a@s', 11, TEAM, null)).toBeNull()
    expect(namesAt('@s and more', 11, TEAM, null)).toBeNull()
    expect(namesAt('@Siti ', 6, TEAM, null)).toBeNull()
    expect(namesAt('@zz', 3, TEAM, null)).toBeNull()
  })
  // 2026-12-27 — one part for every box of words (frame/useTyping): what is taken comes in the place of what was typed.
  it('a name taken comes where it was typed, a space behind it — also in the middle of a line, right after Chinese', () => {
    expect(putAt('ask @m', 4, 6, '@Mei')).toEqual({ words: 'ask @Mei ', caret: 9 })
    expect(putAt('ask @m about it', 4, 6, '@Mei')).toEqual({ words: 'ask @Mei about it', caret: 9 })
    expect(putAt('请@m看', 1, 3, '@Mei')).toEqual({ words: '请@Mei 看', caret: 6 })
  })
  it('says whom a comment names, picked or typed by hand', () => {
    expect(namedIn('@Siti yes, @wei lun too.', TEAM)).toEqual(['s', 'w'])
    expect(namedIn('请@Siti看，@Alice no', TEAM)).toEqual(['s'])
    expect(namedIn('Siti yes', TEAM)).toEqual([])
    expect(namedIn('@Siti', [])).toEqual([])
  })
  it('tells their names apart in what was said — only those it named', () => {
    expect(sayBits('@Siti yes, @Ali?', ['s'], TEAM)).toEqual([{ v: '@Siti', at: true }, { v: ' yes, @Ali?', at: false }])
    expect(sayBits('Hi @Wei Lun', ['w', 'x'], TEAM)).toEqual([{ v: 'Hi ', at: false }, { v: '@Wei Lun', at: true }])
    expect(sayBits('Plain', [], TEAM)).toEqual([{ v: 'Plain', at: false }])
  })
})

describe('where it leads', () => {
  const T = '0b5f1c3e-0000-4000-8000-00000000000a'
  it('each to its own page, the conversation open on it', () => {
    expect(talkHref('TSK-CAR-2612-014', T)).toBe(`/marketing/projects/TSK-CAR-2612-014#talk-${T}`)
    expect(talkHref('TSK-CAR-2612-014-S1')).toBe('/marketing/projects/TSK-CAR-2612-014-S1#talk')
    expect(talkPage('CMP-CAR-2612-001')).toBe('/marketing/campaigns/CMP-CAR-2612-001')
    expect(talkPage('MIN-2612-005')).toBe('/marketing/meeting-minutes/MIN-2612-005')
    // A name in the team's chat (mig 20261227210500): My Space, the chat open.
    expect(talkPage(TEAM_CHAT)).toBe('/marketing?chat=team')
  })
  it('and reads it back from the address', () => {
    expect(talkAsked(`#talk-${T.toUpperCase()}`)).toEqual({ id: T })
    expect(talkAsked('#talk')).toEqual({ list: true })
    expect([talkAsked(''), talkAsked('#talk-'), talkAsked('#talk-x'), talkAsked('#now')]).toEqual([null, null, null, null])
  })
})

describe('as the database answers', () => {
  it('a page’s conversations; what is missing draws as nothing', () => {
    const d = talkFromRow({
      doc: { kind: 'campaign', id: 'c1', code: 'CMP-CAR-2612-001', name: 'CNY' }, user: 'u1', me: null,
      people: [{ id: 'p1', first: 'KHO', full: 'KHO WEI JIE', login: true }, { id: '' }],
      threads: [
        { id: 't1', part: 'offer:o1', name: 'Offer', x: 0.62, y: 0.5, quote: 'RM 500', gone: null, doneAt: null, fresh: true, says: [{ id: 'm1', by: 'p1', who: 'SITI', mine: true, body: 'Hi', names: ['p1', 3], at: '2026-12-24T08:42:00Z' }] },
        { id: 't2', part: '', x: 2, y: 0.5, says: [{ id: 'm2', who: '', body: 'x', at: '' }] },
        { id: 't3', says: [] },
      ],
    })
    expect(d?.people).toEqual([{ id: 'p1', name: 'Kho', full: 'Kho Wei Jie', hue: expect.any(Number), login: true }])
    expect(d?.threads.map(t => [t.id, t.part, t.x, t.y, t.quote, t.fresh, t.says[0].who, t.says[0].names])).toEqual([['t1', 'offer:o1', 0.62, 0.5, 'RM 500', true, 'Siti', ['p1']], ['t2', 'top', null, null, null, false, 'Somebody', []]])
    expect([talkFromRow(null), talkFromRow({}), talkFromRow({ doc: {} })]).toEqual([null, null, null])
  })
  // 2026-12-27 — a manager deletes any comment (the user's 4, mig 20261227210500).
  it('who may delete all of them, and who deleted a whole conversation — only when it says so', () => {
    const doc = { id: 'd', code: 'TSK-1' }
    const d = talkFromRow({ doc, manage: true, cut: { t1: 'JOSIAH', t2: null, t3: '' } })
    expect([d?.manage, d?.cut]).toEqual([true, { t1: 'Josiah' }])
    expect([{ doc }, { doc, manage: 'yes', cut: 'x' }].map(r => talkFromRow(r)).map(x => [x?.manage, x?.cut])).toEqual([[false, {}], [false, {}]])
  })
  it('how many are open on each page', () => {
    const c = talkCountsFromRow({ rows: [{ doc: 'a', n: 2, fresh: true, one: null }, { doc: 'b', n: 1, fresh: false, one: 't' }, { doc: 'c', n: 0 }] })
    expect([...c]).toEqual([['a', { n: 2, fresh: true, one: null }], ['b', { n: 1, fresh: false, one: 't' }]])
    expect(talkCountsFromRow(null).size).toBe(0)
  })
  // As mkt_talk_say writes it: a page read again knows the words it sent.
  it('what was typed is kept without what no line needs, and counted by its letters', () => {
    expect(asSaid('  Yes\r\n\r\n\r\n\r\nand no \n')).toBe('Yes\n\nand no')
    expect([sayLength(' ab '), sayLength('👍'.repeat(600)), sayLength('')]).toEqual([2, 600, 0])
  })
  it('one of a sub-task that was taken back says so', () => {
    expect(talkName({ name: 'Brief', gone: 'Cut-outs' })).toBe('Cut-outs, Brief')
    expect(talkName({ name: '', gone: null })).toBe('')
  })
})
