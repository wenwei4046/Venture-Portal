import { describe, expect, it } from 'vitest'
import { boardFromRow, daysBetween } from './board'
import { calendarFromRow, calendarWork, type CalCamp, type CalJob, type CalStep, type CalWork } from './cal-days'
import {
  agenda, campsOf, coRows, dayGroups, daysIn, daySpan, homePlace, landsOn, lateWords, linesThatFit, namedOn, offToday, onDay, seen, showing, spanWords, turned, wallOf, type CalRow,
} from './cal-views'
import { campaignsFromRow } from './campaigns'
import { minutesListFromRow } from './minutes-list'
import { sampleMinutes, sampleStaff, SAMPLE_NOW } from '@/test/mkt-sample'
import { sampleCalBoard, sampleCalendar } from '@/test/mkt-sample-calendar'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'

// The Calendar's three views (Marketing View v2, note 11): the same day holds the same work in each of them; late work stands on
// today; ‹ › goes by the view.

const TODAY = '2026-12-24'
const board = boardFromRow(sampleCalBoard())
const { rows, work } = calendarWork({
  board, read: calendarFromRow(sampleCalendar()), minutes: minutesListFromRow(sampleMinutes()).rows, camps: campaignsFromRow(sampleCampaigns()).rows, viewer: { me: board.me, manage: true, own: true }, may: { manage: true, edit: true }, now: SAMPLE_NOW, from: '2026-08-01', to: '2027-08-31',
})
const at = new Map(rows.map(r => [r.key, r]))
const order = board.subs.map(s => s.code)
const RACHEL = sampleStaff('Rachel')
const planOf = (who: string | null, co = '') => agenda(work, at, { who, co }, TODAY, order)
const name = (key: string) => at.get(key)?.name
const first = (id: string | null) => board.team.find(p => p.id === id)?.first

describe('what falls on a day', () => {
  it('reads as picture 11a: Rachel’s today, the late one first', () => {
    expect(planOf(RACHEL).get(TODAY)?.map(e => [name(e.key), e.sign, e.says, first(e.who), e.at])).toEqual([
      ['Outlet year-end clearance banner', 'ring', 'Final check', 'Rachel', 'late'],
      ['CNY sofa subscription reels', 'stamp', 'Edit', 'Ali', 'turn'],
      ['Before / after reno video', 'glass', 'Edit', 'Ali', 'soon'],
      ['Mattress fair lead ads', 'stamp', 'Ads setup', 'Wei Lun', 'turn'],
      ['Measure the 6 m booth wall', 'stamp', 'Review', 'Rachel', 'turn'],
      ['Weekly occupancy post', 'glass', 'Design', 'Hafiz', 'soon'],
    ])
    expect(lateWords(planOf(RACHEL).get(TODAY)?.[0].late ?? 0)).toBe('1 day late')
    expect(lateWords(2)).toBe('2 days late')
  })
  it('everybody’s: each late one red, what was finished today last, what is to come an empty ring', () => {
    const today = planOf(null).get(TODAY) ?? []
    expect(today.filter(e => e.at === 'late').map(e => [name(e.key), e.late])).toEqual([['Outlet year-end clearance banner', 1], ['Before / after reno video', 2], ['Weekly occupancy post', 1]])
    expect(today.slice(-2).map(e => [e.sign, e.at])).toEqual([['tick', 'was'], ['tick', 'was']])
    expect(planOf(null).get('2026-12-31')?.filter(e => e.at === 'soon').every(e => e.sign === 'empty')).toBe(true)
  })
  it('one company’s: only its own — the minutes are no company’s', () => {
    const all = [...planOf(null, 'CAR').values()].flat()
    expect(all.length).toBeGreaterThan(5)
    expect(all.every(e => at.get(e.key)?.co?.code === 'CAR')).toBe(true)
    expect([...planOf(null).values()].flat().some(e => e.sign === 'note')).toBe(true)
  })

  const step = (more: Partial<CalStep>): CalStep => ({ idx: 0, name: 'Design', who: 'ann', due: '2026-12-28', done: null, at: 'now', yes: [], asks: [], sign: 'ring', move: null, pass: false, ...more })
  const job = (key: string, steps: CalStep[], more: Partial<CalJob> = {}): CalJob => ({ key, runs: true, late: 0, hands: ['ann'], steps, ...more })
  const only = (jobs: CalJob[], marks: CalWork['marks'] = []): CalWork => ({ jobs, marks, camps: [], named: [] })
  const names: ReadonlyMap<string, CalRow> = new Map(['a', 'b'].map(k => [k, { name: k, co: { code: 'CAR', name: 'Carres' } }]))
  const plan = (w: CalWork, who: string | null = 'ann') => agenda(w, names, { who, co: '' }, TODAY, ['CAR'])
  it('a task stands on a day once, by what presses; a date beside its stage is named with it', () => {
    const move = { from: TODAY, before: null }
    const w = only([job('a', [step({ move }), step({ idx: 1, name: 'Print', at: 'next', sign: 'empty' })])], [{ key: 'a', day: '2026-12-28', name: 'Shoot day', sign: 'date', at: 'turn', who: 'ann', people: ['ann'] }])
    expect(plan(w).get('2026-12-28')).toEqual([{ key: 'a', step: 0, says: 'Design, Shoot day', sign: 'ring', at: 'turn', late: 0, who: 'ann', card: { id: 'a:0', job: 'a', idx: 0, due: '2026-12-28', on: '2026-12-28', move } }])
  })
  it('what has passed stands on today: red for whose turn it is, pale for whoever waits for it; a paused task stays on its day', () => {
    const w = only([
      job('a', [step({ due: '2026-12-21', move: { from: TODAY, before: null } }), step({ idx: 1, name: 'Check', who: 'ben', due: '2026-12-22', at: 'next', sign: 'empty' })], { late: 3 }),
      job('b', [step({ due: '2026-12-21', at: 'next', sign: 'empty' })], { runs: false }),
    ])
    expect(plan(w).get(TODAY)?.map(e => [e.key, e.at, e.late, e.card?.due, e.card?.on])).toEqual([['a', 'late', 3, '2026-12-21', TODAY]])
    expect(plan(w, 'ben').get(TODAY)?.map(e => [e.says, e.sign, e.at, e.late])).toEqual([['Check', 'glass', 'soon', 0]])
    expect([...plan(w).keys()]).toEqual([TODAY, '2026-12-21'])
  })
  it('a yes that is waited for is whoever may say it: the doer waits, a later one too', () => {
    const w = only([job('a', [step({ who: 'ben', yes: ['ann'], asks: ['cai'], sign: 'stamp' })])])
    const sign = (who: string | null) => plan(w, who).get('2026-12-28')?.map(e => [e.sign, e.at])
    expect([sign('ann'), sign('ben'), sign('cai'), sign('dan'), sign(null)]).toEqual([[['stamp', 'turn']], [['glass', 'soon']], [['glass', 'soon']], undefined, [['stamp', 'turn']]])
  })
  it('a late post says by how much, on today', () => {
    const w = only([], [{ key: 'a', day: '2026-12-22', name: 'Post day', sign: 'date', at: 'late', who: 'ann', people: ['ann'] }])
    expect(plan(w).get(TODAY)).toEqual([{ key: 'a', step: null, says: 'Post day', sign: 'date', at: 'late', late: 2, who: 'ann', card: null }])
    expect(plan(w, 'ben').size).toBe(0)
  })
})

describe('something just made', () => {
  const step = (idx: number, who: string | null, due: string, more: Partial<CalStep> = {}): CalStep => ({ idx, name: `Stage ${idx + 1}`, who, due, done: null, at: idx ? 'next' : 'now', yes: [], asks: [], sign: 'empty', move: null, pass: false, ...more })
  const task = (steps: CalStep[], hands = ['ann', 'ben']): CalWork => ({ jobs: [{ key: 'a', runs: true, late: 0, hands, steps }], marks: [], camps: [], named: [] })
  const names: ReadonlyMap<string, CalRow> = new Map([['a', { name: 'a', co: { code: 'CAR', name: 'Carres' } }]])
  const lands = (w: CalWork, who: string | null, view: 'days' | 'full' | 'co' = 'days', key = 'a') => landsOn(w, names, key, view, who, TODAY)
  const w = task([step(0, 'ann', '2026-12-28'), step(1, 'ben', '2026-12-30', { asks: ['cai'] })])
  it('stands on the first of its days that is whoever’s in view: theirs to do, or to say yes to', () => {
    expect([lands(w, null), lands(w, 'ann'), lands(w, 'ben'), lands(w, 'cai')].map(l => [l?.day, l?.who])).toEqual([['2026-12-28', null], ['2026-12-28', 'ann'], ['2026-12-30', 'ben'], ['2026-12-30', 'cai']])
  })
  it('they have no part in it: whoever has it first', () => {
    expect(lands(w, 'dan', 'full')).toEqual({ day: '2026-12-28', who: 'ann' })
  })
  it('due before today, it is today’s; on no day, it is nowhere', () => {
    expect(lands(task([step(0, 'ann', '2026-12-21')]), 'ann')).toEqual({ day: TODAY, who: 'ann' })
    expect(lands(task([step(0, 'ann', '', { due: null })]), 'ann')).toBeNull()
    expect(lands(w, 'ann', 'days', 'b')).toBeNull()
  })
  it('by company, in the week it has to be finished — whoever made it has a part in it there', () => {
    expect(lands(task(w.jobs[0].steps, ['ann', 'ben', 'dan']), 'dan', 'co')).toEqual({ day: '2026-12-30', who: 'dan' })
    expect(lands(w, 'dan', 'co')).toEqual({ day: '2026-12-30', who: 'ann' })
    expect(lands(task([step(0, 'ann', '2026-12-21')]), null, 'co')).toEqual({ day: TODAY, who: null })
  })
  it('a recurring one by its next run, a campaign by its first day', () => {
    const run = (day: string): CalWork['marks'][number] => ({ key: 'a', day, name: 'Run', sign: 'repeat', at: 'soon', who: 'ben', people: ['ben'] })
    const s: CalWork = { jobs: [], marks: [run('2027-01-08'), run('2027-01-01')], camps: [{ key: 'c', co: { code: 'CAR', name: 'Carres' }, name: 'Raya', from: '2027-03-01', until: '2027-03-07' }], named: [] }
    expect([lands(s, 'ben'), lands(s, 'ann'), lands(s, 'ann', 'co'), lands(s, 'ann', 'full', 'c')]).toEqual([{ day: '2027-01-01', who: 'ben' }, { day: '2027-01-01', who: 'ben' }, { day: '2027-01-01', who: 'ben' }, { day: '2027-03-01', who: 'ann' }])
  })
})

describe('where in time', () => {
  const home = homePlace('days', TODAY)
  it('opens on this week, this month', () => {
    expect(home).toEqual({ view: 'days', from: '2026-12-21', month: '2026-12-01', day: '' })
    expect([daysIn(home), daysIn({ ...home, view: 'full' }), daysIn({ ...home, view: 'co' }), daysIn({ ...home, view: 'co' }, 3)]).toEqual([
      { from: '2026-12-21', to: '2027-01-31' }, { from: '2026-11-30', to: '2027-01-03' }, { from: '2026-12-21', to: '2027-01-17' }, { from: '2026-12-21', to: '2027-01-10' },
    ])
    expect([spanWords(home), spanWords({ ...home, view: 'full' })]).toEqual(['21 Dec – 31 Jan', 'December 2026'])
    expect([daySpan('2026-12-21', '2026-12-27'), daySpan('2026-12-28', '2027-01-03'), daySpan('2026-12-24', '2026-12-24')]).toEqual(['21–27 Dec', '28 Dec – 3 Jan', '24 Dec'])
  })
  it('‹ › goes by a month, or four weeks — by as many as are shown, so no week is passed over', () => {
    expect(turned({ ...home, view: 'full' }, 1).month).toBe('2027-01-01')
    expect(turned({ ...home, day: TODAY }, -1)).toMatchObject({ from: '2026-11-23', day: '' })
    const three = turned({ ...home, view: 'co' }, 1, 3)
    expect(daysBetween(daysIn({ ...home, view: 'co' }, 3).to, three.from)).toBe(1)
  })
  it('says Today only when today is out of sight', () => {
    expect(offToday(home, TODAY)).toBe(false)
    expect(offToday(turned(home, 1), TODAY)).toBe(true)
    expect(offToday(turned({ ...home, view: 'full' }, -1), TODAY)).toBe(true)
  })
  it('another view is the same time: the month of the weeks, the weeks of the month', () => {
    expect(seen(home, 'full', TODAY).month).toBe('2026-12-01')
    expect(seen(turned(home, 1), 'full', TODAY).month).toBe('2027-01-01')
    expect(seen({ ...home, day: '2027-01-14' }, 'full', TODAY)).toMatchObject({ month: '2027-01-01', day: '' })
    expect(seen({ ...home, view: 'full', month: '2027-03-01' }, 'days', TODAY).from).toBe('2027-03-01')
    expect(seen({ ...home, view: 'full', from: '2030-01-07' }, 'co', TODAY).from).toBe('2026-12-21')
    expect(seen({ ...home, day: '2027-01-14' }, 'co', TODAY)).toMatchObject({ view: 'co', from: '2026-12-21', day: '2027-01-14' })
    expect(seen(home, 'days', TODAY)).toBe(home)
  })
  it('brings a day into view only where it is not, and opens one in Day by day', () => {
    expect(showing(home, '2027-01-30')).toBe(home)
    expect(showing(home, '2027-02-10').from).toBe('2027-02-08')
    expect(showing({ ...home, view: 'full' }, '2027-02-10').month).toBe('2027-02-01')
    expect(onDay({ ...home, view: 'full' }, '2026-12-31', TODAY)).toMatchObject({ view: 'days', from: '2026-12-21', day: '2026-12-31' })
    expect(onDay({ ...home, view: 'full' }, '2026-12-02', TODAY)).toMatchObject({ from: '2026-11-30', day: '2026-12-02' })
  })
})

describe('Day by day', () => {
  const groups = (day = '', who: string | null = RACHEL, place = homePlace('days', TODAY)) =>
    dayGroups({ place: { ...place, day }, today: TODAY, plan: planOf(who), camps: campsOf(work, ''), named: namedOn(work, '') })
  it('from today on: each day with something on it, a campaign’s first and last day, the holidays, another month by its name', () => {
    const all = groups()
    expect(all.slice(0, 4).map(g => [g.day, g.named.map(n => n.name)])).toEqual([[TODAY, []], ['2026-12-25', ['Christmas']], ['2026-12-28', []], ['2026-12-29', []]])
    expect(all[3].lines[0]).toMatchObject({ camp: { name: 'CNY sofa subscription' }, says: 'Starts' })
    expect(all.filter(g => g.month).map(g => [g.day, g.month])).toEqual([['2027-01-01', 'January 2027']])
    expect(all.at(-1)?.lines.every(l => 'camp' in l && l.says === 'Ends')).toBe(true)
  })
  it('an earlier day chosen begins the list; one with nothing on it is there to be filled', () => {
    expect(groups('2026-12-22')[0]).toMatchObject({ day: '2026-12-22', lines: [], named: [] })
    expect(groups('2026-12-26').map(g => g.day).slice(0, 3)).toEqual([TODAY, '2026-12-25', '2026-12-26'])
  })
  it('weeks without today begin with their first', () => {
    const later = groups('', null, { ...homePlace('days', TODAY), from: '2027-02-15' })
    expect(later[0]).toMatchObject({ day: '2027-02-15', lines: [] })
  })
  it('a campaign of one day says so', () => {
    const camp: CalCamp = { key: 'c', co: { code: 'CAR', name: 'Carres' }, name: 'Open day', from: '2026-12-30', until: '2026-12-30' }
    const [, g] = dayGroups({ place: homePlace('days', TODAY), today: TODAY, plan: new Map(), camps: [camp], named: new Map() })
    expect(g.lines).toEqual([{ camp, says: 'One day' }])
  })
})

describe('Full month', () => {
  const camp = (key: string, from: string, until: string): CalCamp => ({ key, co: { code: 'CAR', name: 'Carres' }, name: key, from, until })
  it('whole weeks of the month, every campaign on its days, the work right under it', () => {
    const wall = wallOf('2026-12-01', campsOf(work, ''), planOf(RACHEL), 5)
    expect(wall.map(w => w.days[0])).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
    const last = wall[4]
    expect(last.bars.map(b => [b.camp.name, b.x, b.y, b.row, b.starts, b.ends])).toEqual([
      ['Year-end clearance', 0, 6, 0, false, false], ['CNY sofa subscription', 1, 6, 1, true, false], ['New year, new home', 4, 6, 2, true, false],
    ])
    expect(last.cells.map(c => [c.i, c.row])).toEqual([[0, 1], [1, 2], [2, 2], [3, 2]])
  })
  it('holds on each day the work Day by day holds', () => {
    const plan = planOf(null)
    const wall = wallOf('2027-01-01', campsOf(work, ''), plan, 5)
    for (const w of wall) w.days.forEach((d, i) => expect(w.cells.find(c => c.i === i)?.all ?? []).toEqual(plan.get(d) ?? []))
    // More than there is room for: the first of them, never fewer than one.
    for (const c of wall.flatMap(w => w.cells)) expect([c.show.length > 0, c.all.slice(0, c.show.length)]).toEqual([true, c.show])
  })
  it('the busiest day still says two things under its campaigns, however little room there is', () => {
    const camps = Array.from({ length: 5 }, (_, i) => camp(`c${i}`, '2026-12-21', '2026-12-27'))
    const cell = wallOf('2026-12-01', camps, planOf(null), 5)[3].cells.find(c => c.i === 3)
    expect([cell?.row, cell?.show.length, cell?.all.length]).toEqual([5, 1, 9])
    expect(linesThatFit(774, 5)).toBe(5)
    expect(linesThatFit(774, 6)).toBe(5)
    expect(linesThatFit(1200, 5)).toBe(8)
    expect(linesThatFit(4000, 5)).toBe(12)
  })
  it('a sixth campaign of a week has no bar: it is counted', () => {
    const [w] = wallOf('2026-12-01', Array.from({ length: 7 }, (_, i) => camp(`c${i}`, '2026-12-01', '2026-12-03')), new Map(), 5)
    expect([w.lines, w.bars.length, w.rest.map(c => c.key)]).toEqual([5, 5, ['c5', 'c6']])
  })
  it('two that do not meet share a line', () => {
    const [w] = wallOf('2026-12-01', [camp('a', '2026-11-30', '2026-12-01'), camp('b', '2026-12-02', '2026-12-05')], new Map(), 5)
    expect(w.bars.map(b => b.row)).toEqual([0, 0])
  })
})

describe('By company', () => {
  const board4 = (who: string | null, co = '', place = homePlace('co', TODAY), weeks = 4) =>
    coRows({ place, weeks, work, rows: at, camps: campsOf(work, co), who, co, companies: board.subs, today: TODAY })
  it('a campaign takes the weeks it runs in, a task stands in the week it has to be finished; late in this one', () => {
    const [home2990, carres, , , century] = board4(null)
    expect(home2990.bars.map(b => [b.camp.name, b.a, b.z, b.row, b.before, b.after])).toEqual([['Year-end clearance', 0, 2, 0, true, false], ['New year, new home', 1, 3, 1, false, true]])
    expect(home2990.cells).toEqual([expect.objectContaining({ week: 1, row: 2 })])
    expect(carres.cells.map(c => [c.week, c.row, c.items.map(i => name(i.key))])).toEqual([
      [1, 1, ['Image post 2/4', 'CNY sofa subscription reels', 'Image post 3/4', 'January price book']], [2, 1, ['Sofa care card', 'Reels 1/2']],
    ])
    expect(century.cells[0].items.map(i => [name(i.key), i.day])).toEqual([['Measure the 6 m booth wall', TODAY]])
    const late = board4(null).flatMap(r => r.cells).flatMap(c => c.items).filter(i => i.late)
    expect(late.map(i => name(i.key))).toEqual(['Outlet year-end clearance banner', 'Before / after reno video', 'Weekly occupancy post'])
  })
  it('everybody’s shows every company; one person’s those they have something for — all of them when they have none', () => {
    expect(board4(null)).toHaveLength(board.subs.length)
    const mine = board4(sampleStaff('Hafiz'))
    expect(mine.length).toBeLessThan(board.subs.length)
    expect(mine.flatMap(r => r.cells).flatMap(c => c.items).every(i => work.jobs.find(j => j.key === i.key)?.hands.includes(sampleStaff('Hafiz') ?? ''))).toBe(true)
    expect(board4('nobody', '', { ...homePlace('co', TODAY), from: '2027-06-07' })).toHaveLength(board.subs.length)
    expect(board4(null, 'CAR').map(r => r.co.code)).toEqual(['CAR'])
  })
  // The user's own test, 27 Dec 2026 (9): CMI has stopped, and still stood there.
  it('one nothing new is for has a row while something of it is there, or it is the one looked for', () => {
    const every = board.subs.map(s => s.code)
    const codes = (from: string, co = '') => coRows({
      place: { ...homePlace('co', TODAY), from }, weeks: 4, work, rows: at, camps: campsOf(work, co), who: null, co, companies: board.subs.map(s => (s.code === 'CAR' ? { ...s, closed: true as const } : s)), today: TODAY,
    }).map(r => r.co.code)
    // In June nothing is there yet.
    expect([codes(homePlace('co', TODAY).from), codes('2027-06-07'), codes('2027-06-07', 'CAR')]).toEqual([every, every.filter(c => c !== 'CAR'), ['CAR']])
  })
  // The review, 2026-12-27: it stood on today in the other two views, and nowhere here.
  it('a late report of a finished task stands in this week, once, by its own name', () => {
    const done = work.jobs.find(j => j.steps.every(s => s.at === 'done') && at.get(j.key)?.co?.code === 'CAR')!
    const late = (key: string, day: string): CalWork['marks'][number] => ({ key, day, name: `Report ${day.slice(8)}`, sign: 'date', at: 'late', who: RACHEL, people: [RACHEL ?? ''] })
    const open = work.jobs.find(j => j.steps.some(s => s.at === 'now'))!
    const w = { ...work, marks: [...work.marks, late(done.key, '2026-12-14'), late(done.key, '2026-12-21'), late(open.key, '2026-12-21')] }
    const items = (who: string | null) => coRows({ place: homePlace('co', TODAY), weeks: 4, work: w, rows: at, camps: [], who, co: '', companies: board.subs, today: TODAY }).flatMap(r => r.cells).flatMap(c => c.items)
    expect(items(null).filter(i => i.key === done.key)).toEqual([{ key: done.key, day: TODAY, late: true, sign: 'late', says: 'Report 14', card: null }])
    expect(items(null).filter(i => i.key === open.key)).toHaveLength(1)
    expect([items(RACHEL), items(sampleStaff('Hafiz'))].map(l => l.some(i => i.key === done.key))).toEqual([true, false])
  })
  it('the last of its card is what one may take to another week', () => {
    const reels = board4(null)[1].cells[0].items.find(i => name(i.key) === 'CNY sofa subscription reels')
    expect(reels?.card).toMatchObject({ idx: 4, due: '2026-12-29' })
  })
})
