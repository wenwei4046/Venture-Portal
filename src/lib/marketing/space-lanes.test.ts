import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, SAMPLE_TODAY, sampleStaff } from '@/test/mkt-sample'
import { sampleSpaceBoard, sampleSpaceWork } from '@/test/mkt-sample-space'
import { boardFromRow, indexBoard, type MktBoard } from './board'
import {
  actOf, agoWords, aheadOf, badOf, cardOf, dayOf, facesOf, inMonth, laneOf, lanesOf, lineOf, mayNudge, monthAt, monthOfTask, monthsTo, movesOf, nextOf, passOn, rungLately, spanWords, stepOn,
  turnsOf, waitsFor, weekBoard, whyOf, type Lanes, type SpaceLane, type SpaceTask, type SpaceViewer,
} from './space-lanes'
import { NO_WORK, pressedMost, spaceTasks, spaceWorkFromRow, type SpaceWork } from './space-tasks'
import { waitsOn } from './task-doc'
import { goneMates, mktMates } from './work-list'

// My Space on the handoff's own tasks, Thursday 24 December 2026, 5:05 pm: the same lanes, weeks and words as its pictures
// (02a, 02b). The database's side — whose space, who may nudge, the menu's count — is tests/member-sql/validate-marketing-my-space.mjs.

const R = sampleStaff('Rachel') as string
const id = (name: string) => sampleStaff(name) as string
const board = boardFromRow(sampleSpaceBoard())
const mates = mktMates(board)
const faces = facesOf(mates)
const workOf = (who: string, more: Record<string, unknown>[] = []) => spaceWorkFromRow(sampleSpaceWork(who, more)) as SpaceWork
const tasksOf = (who: string, b: MktBoard = board, w: SpaceWork = workOf(who)) => spaceTasks(b, w, { me: id(who), manage: who === 'Rachel', own: true }, SAMPLE_NOW)
const all = tasksOf('Rachel')
const named = (name: string, list: readonly SpaceTask[] = all) => list.find(t => t.row.name === name) as SpaceTask
const names = (of: Lanes) => Object.fromEntries(Object.entries(of).map(([k, l]) => [k, l.map(t => t.row.name)]))
const whole = lanesOf(all, R, SAMPLE_NOW)
const december = monthAt(SAMPLE_TODAY, 0)

describe('its lanes, a task in one of them by whose turn it is', () => {
  it('holds what the picture holds, in its order', () => {
    expect(names(inMonth(whole, december))).toEqual({
      new: ['New year price tags', 'Penang fair booth'],
      todo: ['Sofa care card'],
      way: ['Outlet year-end clearance banner', 'Mid Valley fair booth backdrop'],
      ok: ['CNY sofa subscription reels', 'Mattress fair lead ads', 'Measure the 6 m booth wall'],
      // Hers as soon as whoever has it hands it on; the bed frame is two hands away.
      soon: ['Before / after reno video', 'Weekly occupancy post', 'Image post 3/4', 'CNY window display', 'Pick 5 photos from the last fair', 'Reels 1/2', 'Menu board redesign', 'Host sign-up landing visuals'],
      wait: ['Bed frame product photos'],
      charge: [],
      done: ['Sofa swatch book', 'Subscription price card refresh', 'Image post 1/4', 'Google review QR standee', 'Christmas window sticker', '12.12 sale banner'],
    })
  })

  it('counts each once, and they add up to what the person has a part in still', () => {
    const keys = Object.values(whole).flat().map(t => t.row.key)
    const in_ = (list: readonly SpaceTask[], who: string) => list.filter(t => laneOf(t, who) !== null).length
    expect([new Set(keys).size, keys.length]).toEqual([keys.length, in_(all, R)])
    for (const who of ['Aina', 'Ali', 'Hafiz', 'Jason', 'Mei', 'Siti', 'Wei Lun']) {
      const list = tasksOf(who)
      const of = lanesOf(list, id(who), SAMPLE_NOW)
      expect(Object.values(of).flat().length, who).toBe(in_(list, id(who)))
      // Assigned as the menu counts it (mkt_shell): a stage or a sub-task given and not accepted.
      const given = board.stages.filter(s => s.owner === id(who) && s.status === 'todo').length + board.subtasks.filter(t => t.assignee === id(who) && t.status === 'todo').length
      expect(of.new.length, who).toBe(given)
    }
  })

  it('a sub-task is done on the day it was approved, not the day it was sent — here and in the Work List', () => {
    const said = boardFromRow({ ...sampleSpaceBoard(), subtasks: [{ id: 's', project: 'p', title: 'A', assignee: R, status: 'approved', sentAt: '2026-12-22T02:00:00Z', updatedAt: '2026-12-23T02:00:00Z' }, { id: 't', project: 'p', title: 'B', assignee: R, status: 'ready', updatedAt: '2026-12-23T02:00:00Z' }] })
    expect(said.subtasks.map(t => t.okAt ?? null)).toEqual(['2026-12-23T02:00:00Z', null])
    const over: MktBoard = { ...board, subtasks: board.subtasks.map(t => (t.code === 'TSK-HC-2612-021-S1' ? { ...t, status: 'approved' as const, sentAt: '2026-12-22T02:00:00Z', okAt: '2026-12-23T02:00:00Z' } : t)) }
    const wall = named('Measure the 6 m booth wall', tasksOf('Rachel', over))
    expect([laneOf(wall, R), dayOf(wall, 'done'), wall.row.day, wall.row.steps.at(-1)?.when]).toEqual(['done', '2026-12-23', '23 Dec', '23 Dec, 10:00 am'])
  })

  it('knows where it is somebody’s turn again', () => {
    const window = named('CNY window display')
    expect([laneOf(window, R), nextOf(window, R)]).toEqual(['soon', { i: 2, yes: false, soon: true }])
    const reels = named('Reels 1/2')
    expect([laneOf(reels, R), nextOf(reels, R)]).toEqual(['soon', { i: 0, yes: true, soon: true }])
    const frame = named('Bed frame product photos')
    expect([laneOf(frame, R), nextOf(frame, R)]).toEqual(['wait', { i: 1, yes: true, soon: false }])
    // Two have to say yes before it goes on: the second is not next yet, once the first has said it they are.
    const two = { ...reels, stages: reels.stages.map((s, i) => (i ? s : { ...s, yes: [[id('Mei')], [R]] })) }
    expect([nextOf(two, R)?.soon, nextOf({ ...two, lane: 'ok', waits: [id('Mei')], level: 0 }, R)?.soon, laneOf({ ...two, lane: 'ok', waits: [R], level: 1 }, R)]).toEqual([false, true, 'ok'])
    // Her yes to its first stage was all of hers (Loo, 31 Dec 2026: "如果后面没有 involve 到他的 stage，就不会在 My Space 这边看到了").
    for (const n of ['Image post 2/4', 'January price book']) expect([laneOf(named(n), R), nextOf(named(n), R), Object.values(whole).flat().includes(named(n))], n).toEqual([null, null, false])
    // By week it stays what she did.
    expect(turnsOf(all, R).filter(v => v.t.row.name === 'January price book').map(v => v.kind)).toEqual(['done', 'done'])
    // What Jason handed in waits for the PIC: his to wait for.
    const jason = tasksOf('Jason')
    expect([laneOf(named('Image post 2/4', jason), id('Jason')), waitsFor(named('Image post 2/4', jason), id('Jason'))]).toEqual(['wait', true])
    expect(laneOf(named('Image post 2/4', jason), R)).toBeNull()
  })

  it('puts what was just handed on first, then what is late, then what was not accepted', () => {
    expect(lanesOf(all, R, SAMPLE_NOW, named('CNY window display').row.key).soon[0].row.name).toBe('CNY window display')
    const soon = whole.soon
    expect(badOf(soon, SAMPLE_NOW)).toBe(3)
    expect(soon.slice(0, 3).map(t => cardOf(t, 'soon', R, faces, SAMPLE_NOW).day)).toEqual(['2 days late', '1 day late', '28 Dec'])
  })

  it('leaves out a series, a task before its day and one nobody works on', () => {
    const b: MktBoard = { ...board, projects: board.projects.map(p => (p.title === 'Sofa care card' ? { ...p, startsOn: '2026-12-28' } : p.title === 'New year price tags' ? { ...p, status: 'paused' } : p.title === 'Penang fair booth' ? { ...p, status: 'cancelled' } : p)) }
    const left = tasksOf('Rachel', b).map(t => t.row.name)
    for (const n of ['Sofa care card', 'New year price tags', 'Penang fair booth']) expect(left).not.toContain(n)
    // A sub-task whose stage is no longer in hand is nobody's to work on.
    const over: MktBoard = { ...board, stages: board.stages.map(s => (s.project === 'TSK-HC-2612-021' && s.idx === 0 ? { ...s, status: 'review' as const } : s)) }
    expect(tasksOf('Rachel', over).map(t => t.row.name)).not.toContain('Pick 5 photos from the last fair')
  })

  it('is empty for a login that is nobody’s, but for what it opened and is finished', () => {
    const nobody = { ...workOf('Rachel'), staff: null, parts: new Set(['TSK-HC-2612-019', 'TSK-HK-2612-002']) }
    const list = spaceTasks({ ...board, stages: board.stages.map(s => (s.project === 'TSK-HC-2612-020' ? { ...s, owner: null } : s)) }, nobody, { me: null, manage: true, own: true }, SAMPLE_NOW)
    expect(names(lanesOf(list, '', SAMPLE_NOW))).toMatchObject({ new: [], soon: [], wait: [], done: ['Sofa swatch book'] })
  })
})

describe('by month', () => {
  it('is its weeks, each the month’s its Monday is in', () => {
    expect([december.name, december.from, december.to, december.weeks.length]).toEqual(['December', '2026-12-07', '2027-01-03', 4])
    expect([monthAt(SAMPLE_TODAY, 1).name, monthAt(SAMPLE_TODAY, 1).from, monthAt(SAMPLE_TODAY, -1).name, monthAt(SAMPLE_TODAY, -1).to]).toEqual(['January 2027', '2027-01-04', 'November', '2026-12-06'])
    // On the 1st, a Tuesday, the week is still November's.
    expect(monthAt('2026-12-01', 0).name).toBe('November')
    expect([spanWords('2026-12-07', '2026-12-13'), spanWords('2026-12-28', '2027-01-03')]).toEqual(['7–13 Dec', '28 Dec – 3 Jan'])
  })

  it('keeps what is accepted and not begun in its own month, and says how many are ahead', () => {
    expect(aheadOf(whole, december)).toBe(3)
    const january = monthAt(SAMPLE_TODAY, 1)
    expect(names(inMonth(whole, january)).todo).toEqual(['February fair booth', 'Raya campaign visuals', 'Outlet signboard refresh'])
    expect([names(inMonth(whole, january)).new, aheadOf(whole, january)]).toEqual([[], 0])
    expect(names(inMonth(whole, monthAt(SAMPLE_TODAY, -1))).done).toEqual(['Kitchen reno photo set', 'Host welcome kit', 'Subscription FAQ card', 'November fair booth', '11.11 sale banner'])
  })

  it('knows the month a task went to, when that is not the one shown', () => {
    const sign = named('Outlet signboard refresh')
    expect([monthOfTask(sign, 'todo', SAMPLE_TODAY, 0)?.name, monthOfTask(sign, 'todo', SAMPLE_TODAY, 1)]).toEqual(['January 2027', null])
  })
})

describe('by week', () => {
  const { weeks, ahead } = weekBoard(all, R, december, SAMPLE_TODAY, SAMPLE_NOW, faces)

  it('is what was finished each week and what is still to do', () => {
    expect(weeks.map(w => [w.name, w.range, w.here, w.todo.length, w.done.length, w.late])).toEqual([
      ['Week 1', '7–13 Dec', false, 0, 3, 0], ['Week 2', '14–20 Dec', false, 0, 2, 0], ['Week 3', '21–27 Dec', true, 4, 2, 1], ['Week 4', '28 Dec – 3 Jan', false, 3, 0, 0],
    ])
    expect(weeks[2].todo.map(r => [r.turn.t.row.name, r.stage, r.day, r.sign])).toEqual([
      ['Outlet year-end clearance banner', 'Final check', '1 day late', 'Ongoing'], ['CNY sofa subscription reels', 'Edit', 'Today', 'Needs your approval'],
      ['Mattress fair lead ads', 'Ads setup', 'Today', 'Needs your approval'], ['Measure the 6 m booth wall', 'Review', 'Today', 'Needs your approval'],
    ])
    expect(weeks[3].todo.map(r => [r.turn.t.row.name, r.day, r.sign])).toEqual([
      ['CNY window display', 'Mon, 28 Dec', 'Comes back after Design'], ['Mid Valley fair booth backdrop', 'Mon, 28 Dec', 'Ongoing'], ['Sofa care card', 'Wed, 30 Dec', 'Pending'],
    ])
    expect(ahead).toBe(3)
  })

  it('has one line a stage they took, a task twice when they took two', () => {
    const turns = turnsOf(all, R).filter(v => v.t.row.name === 'Raya campaign visuals')
    expect(turns.map(v => [v.i, v.kind])).toEqual([[0, 'todo'], [2, 'later']])
    expect(turnsOf([named('New year price tags')], R)).toEqual([])
  })
})

describe('a card', () => {
  const card = (name: string, lane?: SpaceLane) => cardOf(named(name), lane ?? (laneOf(named(name), R) as SpaceLane), R, faces, SAMPLE_NOW)
  const drawn = (c: ReturnType<typeof card>) => c.way.map(p => ('bar' in p ? p.bar : p.face.name)).join(' ')

  it('says how long ago it came and from whom, the stage, the day, the way, the next step', () => {
    expect(card('New year price tags')).toMatchObject({ stage: 'Final check', day: '28 Dec', since: { text: '45m', tone: null, icon: null, says: 'Came 24 Dec, 4:20 pm' }, from: { name: 'Siti' }, act: { kind: 'accept', says: 'Accept' }, waySays: 'Stage 3 of 4' })
    expect([card('Penang fair booth').since?.text, card('Penang fair booth').from?.name]).toEqual(['2h', 'Aina'])
    expect([card('Sofa care card').since, card('Sofa care card').from?.name, card('Sofa care card').act]).toEqual([null, 'Siti', { kind: 'start', says: 'Start' }])
    expect(drawn(card('Sofa care card'))).toBe('yes yes now next')
    expect(card('CNY sofa subscription reels')).toMatchObject({ since: { text: '2h', says: 'Sent to Rachel, 24 Dec, 3:05 pm' }, from: { name: 'Ali' }, act: { kind: 'review', says: 'Review' } })
  })

  it('is handed on from the card only once its page asks for nothing more', () => {
    expect(card('Outlet year-end clearance banner')).toMatchObject({ day: '1 day late', late: true, act: { kind: 'send', says: 'Pass to Aina' } })
    expect(card('Mid Valley fair booth backdrop').act).toEqual({ kind: 'open', says: 'Continue', more: 'Fill in Booth size, Floor plan · 2 sub-tasks not approved yet' })
    // Sent back: looked at first, whatever stands in it.
    expect(actOf({ ...named('Outlet year-end clearance banner'), lane: 'back' }, 'way')).toEqual({ kind: 'open', says: 'Continue', more: undefined })
    // Read a moment before the board: nobody says yet what it asks for.
    const early = tasksOf('Rachel', board, { ...workOf('Rachel'), hands: new Map() })
    expect(actOf(named('Outlet year-end clearance banner', early), 'way')?.kind).toBe('open')
  })

  it('shows, on what somebody else has, who that is and where it is theirs again', () => {
    expect([drawn(card('CNY window display')), card('CNY window display').waySays]).toEqual(['yes Hafiz now Rachel next next next', 'Stage 2 of 5, Hafiz has it, then Rachel'])
    expect(card('CNY window display').from).toBeNull()
    expect(card('Before / after reno video')).toMatchObject({ day: '2 days late', since: { text: 'Changes', tone: 'back', icon: 'back' } })
    expect(card('Image post 3/4').since).toMatchObject({ text: '1d', tone: 'late', icon: 'late', says: 'Not accepted since 23 Dec, 9:00 am' })
    const jason = tasksOf('Jason')
    const post = cardOf(named('Image post 2/4', jason), 'wait', id('Jason'), faces, SAMPLE_NOW)
    expect([drawn(post), post.since?.says]).toEqual(['yes ask Kelvin', 'Sent to Kelvin, 22 Dec, 6:00 pm'])
  })

  it('says of whoever has it that they have left, and nobody nudges them (2026-12-27)', () => {
    const b: MktBoard = { ...board, team: board.team.filter(p => p.id !== id('Hafiz')), gone: board.team.filter(p => p.id === id('Hafiz')).map(p => ({ ...p, left: '2026-12-18' })) }
    const seen = facesOf([...goneMates(b), ...mktMates(b)])
    const window = named('CNY window display', tasksOf('Rachel', b))
    expect([window.row.who, cardOf(window, 'wait', R, seen, SAMPLE_NOW).waySays]).toEqual(['Hafiz (left)', 'Stage 2 of 5, Hafiz (left) has it, then Rachel'])
    const login = (who: string) => [...goneMates(b), ...mktMates(b)].find(m => m.id === who)?.login !== false
    expect(mayNudge(window, { id: R, own: true, edit: true, manage: true }, login)).toBe(false)
    // What came from them has their name alone.
    expect(seen(id('Hafiz')).name).toBe('Hafiz')
  })

  it('draws a sub-task as its task’s, given by whoever has the stage: accepted, delivered, looked at', () => {
    const c = card('Measure the 6 m booth wall')
    expect([c.stage, drawn(c), c.from?.name]).toEqual(['Mid Valley fair booth backdrop', 'yes yes ask', 'Aina'])
    expect(drawn(card('Pick 5 photos from the last fair'))).toBe('yes Ali now Rachel next')
    const unsaid = { ...named('Pick 5 photos from the last fair'), lane: 'new' as const }
    expect(drawn(cardOf(unsaid, 'wait', R, faces, SAMPLE_NOW))).toBe('Ali now next Rachel next')
    expect(drawn(cardOf(unsaid, 'new', id('Ali'), faces, SAMPLE_NOW))).toBe('now next next')
    const ali = tasksOf('Ali')
    const photos = named('Pick 5 photos from the last fair', ali)
    expect(cardOf(photos, 'way', id('Ali'), faces, SAMPLE_NOW)).toMatchObject({ stage: 'Mid Valley fair booth backdrop', from: { name: 'Rachel' }, act: { kind: 'send', says: 'Pass to Rachel' } })
    expect(lanesOf(ali, id('Ali'), SAMPLE_NOW).way.map(t => t.row.name)).toContain('Pick 5 photos from the last fair')
  })

  it('names who passed it on, when it did not come from the stage before', () => {
    const hafiz = tasksOf('Hafiz')
    const host = cardOf(named('Host sign-up landing visuals', hafiz), 'way', id('Hafiz'), faces, SAMPLE_NOW)
    expect([host.from?.name, host.act?.says]).toEqual(['Rachel', 'Continue'])
  })

  it('says whose what is done was, and when', () => {
    expect(lineOf(named('Google review QR standee'))).toEqual({ sub: '2990 Home', when: '15 Dec' })
  })

  it('says how long ago in one word', () => {
    const ago = (m: number) => agoWords(new Date(SAMPLE_NOW.getTime() - m * 6e4).toISOString(), SAMPLE_NOW)
    expect([ago(0), ago(5), ago(6), ago(59), ago(61), ago(23 * 60), ago(26 * 60)]).toEqual(['Now', 'Now', '6m', '59m', '1h', '23h', '1d'])
  })
})

describe('a step', () => {
  const step = (name: string, what: 'accept' | 'start' | 'send', list = all, who = 'Rachel') => {
    const t = stepOn(named(name, list), what, id(who), SAMPLE_NOW.toISOString())
    return [t, laneOf(t, id(who))] as const
  }

  it('goes where the card may be dragged', () => {
    expect(movesOf(named('New year price tags'), 'new', R)).toEqual({ todo: 'accept', way: 'start' })
    expect(movesOf(named('Sofa care card'), 'todo', R)).toEqual({ way: 'start' })
    // Aina prints it next, and nothing of Rachel's is left: it goes with its button, no lane here takes it.
    expect(movesOf(named('Outlet year-end clearance banner'), 'way', R)).toBeUndefined()
    // Its page first: something to fill in, a yes to give, the next person to pick. Somebody else's is nobody's to move.
    expect(movesOf(named('Mid Valley fair booth backdrop'), 'way', R)).toBeNull()
    expect(movesOf(named('CNY sofa subscription reels'), 'ok', R)).toBeNull()
    expect(movesOf({ ...named('Outlet year-end clearance banner'), go: { says: 'Pass to…', pick: [id('Aina')] } }, 'way', R)).toBeNull()
    expect([movesOf(named('CNY window display'), 'soon', R), movesOf(named('Bed frame product photos'), 'wait', R)]).toEqual([undefined, undefined])
  })

  it('stands in its next lane at once', () => {
    expect([step('New year price tags', 'accept')[1], step('New year price tags', 'start')[1]]).toEqual(['todo', 'way'])
    const [sent, lane] = step('Outlet year-end clearance banner', 'send')
    expect([lane, sent.at, sent.lane, sent.stages[3].who]).toEqual([null, 3, 'new', id('Aina')])
    // With a yes to come it waits for it; a sub-task for whoever gave it; the last stage finishes it.
    const t = { ...named('Outlet year-end clearance banner'), stages: named('Outlet year-end clearance banner').stages.map((s, i) => (i === 2 ? { ...s, yes: [[id('Mei')]] } : s)) }
    expect([movesOf(t, 'way', R), stepOn(t, 'send', R, SAMPLE_NOW.toISOString()).waits]).toEqual([{ wait: 'send' }, [id('Mei')]])
    const ali = tasksOf('Ali')
    expect(step('Pick 5 photos from the last fair', 'send', ali, 'Ali')[1]).toBe('wait')
    const last = { ...t, at: 3, stages: t.stages.map((s, i) => (i === 3 ? { ...s, who: R, yes: [] } : s)) }
    expect([movesOf(last, 'way', R), laneOf(stepOn(last, 'send', R, SAMPLE_NOW.toISOString()), R)]).toEqual([{ done: 'send' }, 'done'])
    // The same person's next stage begins at once: it stays where it is.
    const own = { ...t, stages: t.stages.map((s, i) => ({ ...s, yes: [], who: i > 1 ? R : s.who })) }
    expect([movesOf(own, 'way', R), actOf(stepOn(own, 'send', R, SAMPLE_NOW.toISOString()), 'way')?.kind]).toEqual([undefined, 'open'])
  })
})

describe('whose opens for a manager who is not on the team', () => {
  it('whoever has the most pressing work: the longest late, then what nobody accepted, then the soonest day; nobody has any: null', () => {
    const every = spaceTasks(board, NO_WORK, { me: null, manage: false, own: false }, SAMPLE_NOW, true)
    const without = (gone: readonly string[]): MktBoard => {
      const ids = new Set(gone.map(n => named(n, every).row.task))
      return { ...board, projects: board.projects.filter(p => !ids.has(p.id)) }
    }
    const opens = (b: MktBoard) => mates.find(m => m.id === pressedMost(b, SAMPLE_NOW))?.name ?? null
    // Ali's is two days late; Hafiz's and Rachel's one; Siti has not accepted hers; then Hafiz's and Rachel's are for today.
    const late = ['Before / after reno video', 'Weekly occupancy post', 'Outlet year-end clearance banner']
    expect(opens(board)).toBe('Ali')
    expect(opens(without(late.slice(0, 1)))).toBe('Hafiz')
    expect(opens(without(late))).toBe('Siti')
    expect(opens(without([...late, 'Image post 3/4']))).toBe('Hafiz')
    expect(opens(without([...late, 'Image post 3/4', 'CNY window display']))).toBe('Rachel')
    expect(opens({ ...board, projects: [] })).toBeNull()
    // Somebody off the team is nobody to open on.
    expect(opens({ ...board, team: board.team.filter(p => p.id !== id('Ali')) })).toBe('Hafiz')
  })
})

describe('passed on', () => {
  it('is new to whoever has it now, and no more in the space of whoever passed it on', () => {
    const at = SAMPLE_NOW.toISOString()
    const banner = named('Outlet year-end clearance banner')
    const on = passOn(banner, id('Mei'), { id: R, name: 'Rachel' }, at, R)
    expect([laneOf(on, id('Mei')), laneOf(on, R), cardOf(on, 'new', id('Mei'), faces, SAMPLE_NOW).from?.name]).toEqual(['new', null, 'Rachel'])
    // Taken for oneself it is accepted already.
    expect(passOn(banner, R, { id: R, name: 'Rachel' }, at, R).lane).toBe('todo')
    const post = named('Image post 3/4', tasksOf('Siti'))
    expect([laneOf(post, id('Siti')), laneOf(passOn(post, id('Hafiz'), { id: R, name: 'Rachel' }, at, id('Siti')), id('Siti'))]).toEqual(['new', null])
  })

  it('counts what goes with it when it is deleted, whoever has that', () => {
    expect([named('Mid Valley fair booth backdrop').more, named('CNY window display').more, named('Pick 5 photos from the last fair').more]).toEqual([2, 0, 0])
  })
})

it('counts the months to one by its name', () => {
  expect(['2026-12', '2027-01', '2027-12', '2025-12', '2026-11'].map(m => monthsTo(m, SAMPLE_TODAY))).toEqual([0, 1, 12, -12, -1])
  // The first days of a month that begins inside a week are still the month before's.
  expect([monthsTo('2027-01', '2027-01-02'), monthAt('2027-01-02', monthsTo('2027-01', '2027-01-02')).name]).toEqual([1, 'January'])
})

// The task's page asks it of the task's own rows (task-doc.ts), the database of its tables (mkt_waits_on).
it('says who waits for a task as its page does', () => {
  // …and what Wei Lun is in charge of.
  const charged: MktBoard = { ...board, projects: board.projects.map(p => (p.trackId === 'TSK-HC-2612-019' ? { ...p, inCharge: [id('Wei Lun')] } : p)) }
  const ix = indexBoard(charged)
  for (const who of ['Rachel', 'Ali', 'Mei', 'Siti', 'Hafiz', 'Aina', 'Jason', 'Wei Lun']) {
    // Also what stands in none of their lanes: opened for others.
    const their = spaceTasks(charged, workOf(who), { me: id(who), manage: false, own: true }, SAMPLE_NOW, true)
    const by = (waits: (p: MktBoard['projects'][number]) => boolean) => charged.projects.filter(p => p.status === 'active' && waits(p)).map(p => p.trackId)
    expect(by(p => their.some(t => t.row.key === p.id && waitsFor(t, id(who)))), who).toEqual(by(p => waitsOn(p, ix.stagesOf(p.id), id(who))))
  }
})

// 2026-12-27 — "Task 没有按钮时写原因": what stands in a button's place on a card.
describe('no button on a card', () => {
  const has = (id: string) => mates.find(m => m.id === id)?.login ?? false
  const why = (t: SpaceTask, login = has, as: string | null = null) => whyOf(t, faces, login, as)
  it('says who has it and what they do next, or whose yes it waits for', () => {
    expect(['CNY window display', 'New year price tags', 'Sofa care card', 'CNY sofa subscription reels', 'Mid Valley fair booth backdrop'].map(n => why(named(n))))
      .toEqual(['With Hafiz', 'Waiting for Rachel to accept', 'Waiting for Rachel to start', 'With Rachel to approve', 'With Rachel'])
    expect(why(named('Image post 2/4', tasksOf('Jason')))).toMatch(/^With \S+( \(PIC\))? to approve$/)
    expect([why(named('New year price tags'), () => false), why(named('New year price tags'), has, 'Rachel'), why(named('Sofa swatch book'))]).toEqual(['Rachel has no login', 'Viewing as Rachel', ''])
  })
  it('all of them have to say yes, or one of them; handed on, the next stage’s own word is not known yet', () => {
    const two = (every?: true) => ({ ...named('CNY sofa subscription reels'), waits: [R, id('Mei')], every })
    expect([why(two()), why(two(true))]).toEqual(['With Rachel or Mei to approve', 'With Rachel and Mei to approve'])
    expect(stepOn({ ...named('Outlet year-end clearance banner'), every: true }, 'send', R, '2026-12-24T02:00:00Z').every).toBeUndefined()
  })
  it('a manager may say yes for them where the database says so', () => {
    const row = sampleSpaceWork('Rachel')
    expect([spaceWorkFromRow(row)?.approveFor, spaceWorkFromRow({ ...row, approveFor: true })?.approveFor, NO_WORK.approveFor]).toEqual([false, true, false])
  })
})

// Loo, 31 Dec 2026: "PIC 不需要负责其中一个 subtask … 它更多的形式是 like person in charge"; "在 My Space 这一边，应该多一个 column 叫 In Charge".
describe('in charge', () => {
  const lead = (name: string, who: string[], over: Partial<MktBoard['projects'][number]> = {}): MktBoard => ({ ...board, projects: board.projects.map(p => (p.title === name ? { ...p, ...over, inCharge: who } : p)) })
  const names_ = (l: readonly SpaceTask[]) => l.map(t => t.row.name)

  it('stands under In charge, whoever has it, with no stage of it theirs', () => {
    const b = lead('CNY window display', [id('Wei Lun'), id('Aina')])
    const wei = tasksOf('Wei Lun', b)
    const lanes = lanesOf(wei, id('Wei Lun'), SAMPLE_NOW)
    expect([names_(lanes.charge), names_(lanes.soon), laneOf(named('CNY window display', wei), id('Wei Lun'))]).toEqual([['CNY window display'], names_(lanesOf(tasksOf('Wei Lun'), id('Wei Lun'), SAMPLE_NOW).soon), null])
    // More than one: each of them has it there — Aina, whose stage comes later, in Waiting as well.
    const aina = lanesOf(tasksOf('Aina', b), id('Aina'), SAMPLE_NOW)
    expect([names_(aina.charge), names_(aina.wait).includes('CNY window display')]).toEqual([['CNY window display'], true])
    // Who it is with, not one's own turn: that is the other card's.
    const card = cardOf(named('CNY window display', wei), 'charge', id('Wei Lun'), faces, SAMPLE_NOW)
    expect([card.waySays, card.act, whyOf(named('CNY window display', wei), faces, () => true)]).toEqual(['Stage 2 of 5, Hafiz has it', null, 'With Hafiz'])
  })

  it('what is theirs to do as well stands in both: its button in its own lane', () => {
    const own = tasksOf('Rachel', lead('Outlet year-end clearance banner', [R]))
    const lanes = lanesOf(own, R, SAMPLE_NOW)
    expect([names_(lanes.way).includes('Outlet year-end clearance banner'), names_(lanes.charge)]).toEqual([true, ['Outlet year-end clearance banner']])
    // Handed on it is out of Ongoing, and still theirs to watch.
    const on = stepOn(named('Outlet year-end clearance banner', own), 'send', R, SAMPLE_NOW.toISOString())
    const after = lanesOf(own.map(t => (t.row.key === on.row.key ? on : t)), R, SAMPLE_NOW)
    expect([names_(after.way).includes(on.row.name), names_(after.charge)]).toEqual([false, [on.row.name]])
  })

  it('by the day all of it is due; finished, under Done; a sub-task is never there by itself', () => {
    const wei = tasksOf('Wei Lun', lead('CNY window display', [id('Wei Lun')]))
    const t = named('CNY window display', wei)
    expect(dayOf(t, 'charge')).toBe(t.stages.at(-1)?.plan)
    expect([names_(inMonth(lanesOf(wei, id('Wei Lun'), SAMPLE_NOW), december).charge), dayOf(t, 'charge') > december.to]).toEqual([['CNY window display'], names_(inMonth(lanesOf(wei, id('Wei Lun'), SAMPLE_NOW), monthAt(SAMPLE_TODAY, 1)).charge).length > 0])
    const done = tasksOf('Wei Lun', lead('Sofa swatch book', [id('Wei Lun')]))
    expect([names_(lanesOf(done, id('Wei Lun'), SAMPLE_NOW).charge), names_(lanesOf(done, id('Wei Lun'), SAMPLE_NOW).done).includes('Sofa swatch book')]).toEqual([[], true])
    const booth = tasksOf('Wei Lun', lead('Mid Valley fair booth backdrop', [id('Wei Lun')]))
    expect(booth.filter(x => x.row.part).map(x => x.row.name)).toEqual(tasksOf('Wei Lun').filter(x => x.row.part).map(x => x.row.name))
  })

  it('they may nudge whoever has it, and whoever has a sub-task of it', () => {
    const login = () => true
    const wei: SpaceViewer = { id: id('Wei Lun'), own: true, edit: true, manage: false }
    const every = (b: MktBoard) => spaceTasks(b, workOf('Rachel'), { me: R, manage: true, own: true }, SAMPLE_NOW, true)
    const [before, after] = [every(board), every(lead('Mid Valley fair booth backdrop', [id('Wei Lun')]))]
    for (const n of ['Mid Valley fair booth backdrop', 'Pick 5 photos from the last fair']) expect([mayNudge(named(n, before), wei, login), mayNudge(named(n, after), wei, login)], n).toEqual([false, true])
  })
})

it('a stage handed on is its next one’s by as many days as its task counts', () => {
  const t = named('Outlet year-end clearance banner')
  // On Thursday 24 December, two days late: Aina's one day is the Friday, whichever way; three of them end on the Tuesday, or on the Sunday.
  const three = (everyDay?: true) => stepOn({ ...t, ...(everyDay ? { everyDay } : {}), stages: t.stages.map((s, i) => (i === 3 ? { ...s, starts: '2026-12-22', plan: '2026-12-23', days: 3 } : s)) }, 'send', R, SAMPLE_NOW.toISOString()).stages[3].due
  expect([three(), three(true)]).toEqual(['2026-12-29', '2026-12-27'])
})

describe('nudge', () => {
  const login = (who: string) => mates.find(m => m.id === who)?.login ?? false
  const viewer = (who: string, over: Partial<SpaceViewer> = {}): SpaceViewer => ({ id: id(who), own: true, edit: true, manage: false, ...over })

  it('is for whoever waits, never for whoever it waits on', () => {
    const window = named('CNY window display') // Hafiz designs it; Rachel checks it, Aina prints it
    expect(['Rachel', 'Aina', 'Hafiz', 'Siti'].map(w => mayNudge(window, viewer(w), login))).toEqual([true, true, false, false])
    expect([mayNudge(window, viewer('Siti', { manage: true }), login), mayNudge(window, viewer('Aina', { edit: false }), login)]).toEqual([true, false])
    // Sent for a yes: whoever did it waits. The PIC, and somebody without a login, cannot be rung.
    const reels = named('CNY sofa subscription reels')
    expect([mayNudge(reels, viewer('Ali'), login), mayNudge(reels, viewer('Rachel', { manage: true }), login)]).toEqual([true, false])
    expect([mayNudge(named('Image post 2/4', tasksOf('Jason')), viewer('Rachel', { manage: true }), login), mayNudge(window, viewer('Rachel'), () => false)]).toEqual([false, false])
    const photos = named('Pick 5 photos from the last fair')
    expect(['Rachel', 'Ali', 'Aina'].map(w => mayNudge(photos, viewer(w), login))).toEqual([true, false, false])
    expect(mayNudge(named('Google review QR standee'), viewer('Rachel', { manage: true }), login)).toBe(false)
  })

  it('rings once an hour; whoever was nudged sees by whom', () => {
    const at = (m: number) => new Date(SAMPLE_NOW.getTime() - m * 6e4).toISOString()
    const with_ = (m: number, key = 'TSK-HC-2612-019') => tasksOf('Rachel', board, workOf('Rachel', [{ key, at: at(m), by: 'MEI', to: 'Hafiz' }]))
    expect([rungLately(named('CNY window display', with_(20)), SAMPLE_NOW), rungLately(named('CNY window display', with_(61)), SAMPLE_NOW), rungLately(named('CNY window display'), SAMPLE_NOW)]).toEqual([true, false, false])
    const own = named('Outlet year-end clearance banner', with_(20, 'TSK-2990-2612-009'))
    expect(cardOf(own, 'way', R, faces, SAMPLE_NOW).since).toMatchObject({ text: '20m', icon: 'bell', says: expect.stringMatching(/^Mei nudged Rachel, 24 Dec, 4:45 pm$/) })
    // One from before it came to whoever has it now is not about them.
    expect(cardOf(named('Outlet year-end clearance banner', with_(5000, 'TSK-2990-2612-009')), 'way', R, faces, SAMPLE_NOW).since).toBeNull()
  })
})
