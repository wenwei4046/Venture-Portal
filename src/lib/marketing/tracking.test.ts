import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, sampleStaff } from '@/test/mkt-sample'
import { sampleTrack, sampleTracking, sampleTrackRow, type TrackRow } from '@/test/mkt-sample-tracking'
import { standOf } from './stand'
import {
  agoWords, answerTime, answerTimes, askedWords, cellsOf, chartOf, daysByCo, doneIn, dueOf, dueWords, figOf, fourWeeks, heroOf, hoursWords, isFree, isOut, jobsIn, jobsOf, jobWords, kindsOf, many,
  nextFree, nudgedNow, nudgeTo, peopleRows, runsAsked, TEAM, tilesOf, trackingFromRow, trackOf, trackRuns, waitsFor, weekHeads, workingDays, type Track,
} from './tracking'

// 2026-12-27 — the Tracking Dashboard of Marketing View v2 (note 16), reckoned over the handoff's sample as the database
// answers it: the figures of its pictures; how a job stands, in the words of every other page; who is free and when. How the
// figures themselves are counted is the database's: tests/member-sql/validate-marketing-tracking.mjs.

const t = sampleTrack()
const id = (name: string) => sampleStaff(name) as string
const row = (track: Track, name: string) => peopleRows(track, 'p', 'mark', true).find(r => r.person.name === name)
/** The sample with one job more, of somebody. */
const withJob = (job: object, now?: Date) => sampleTrack(null, r => ({ ...r, jobs: [{ project: 'x', part: null, code: 'X', name: 'X', sub: 'co-CAR', stage: 'Design', who: id('Siti'), plan: 2, due: '2027-01-29', lane: 'way', came: '2026-12-24T09:00:00+08:00', waits: [], pic: null, since: null, left: 20, nudged: null, ...job }] }), now)
const one = (job: object, now?: Date) => withJob(job, now).open[0]

describe('the figures of the pictures', () => {
  it('everybody, the most productive first; the team; the weeks', () => {
    expect(peopleRows(t, 'p', 'mark', true).map(r => `${r.person.name} ${r.hero.v}`)).toEqual(['Siti 111%', 'Jason 94%', 'Mei 88%', 'Aina 83%', 'Wei Lun 81%', 'Rachel 72%', 'Ali 71%', 'Hafiz 59%'])
    expect(heroOf(t, 'p', TEAM)).toEqual({
      name: 'Productivity', v: '83%', was: { n: '3', up: true, tone: 'up' }, line: '115 of 139 days',
      tip: '115 days of work finished in 139 working days (5 days of leave taken off)\n100% = as fast as the workflow plans it\n5 more days handed in, waiting for a yes\n1 – 24 Nov: 80%',
    })
    expect([heroOf(t, 't', TEAM), heroOf(t, 'f', TEAM)].map(h => [h.name, h.v, h.line])).toEqual([['On time', '83%', '54 of 65 jobs'], ['First-time OK', '78%', '21 of 27 jobs']])
    expect(chartOf(t, 'p', TEAM).says).toBe('Work finished by week: 2 – 8 Nov 85%, 9 – 15 Nov 81%, 16 – 22 Nov 82%, 23 – 29 Nov 79%, 30 Nov – 6 Dec 66%, 7 – 13 Dec 92%, 14 – 20 Dec 90%, 21 – 24 Dec 81%')
    expect(tilesOf(t).map(x => `${x.name} ${x.n}`)).toEqual(['Overdue 3', 'At risk 7', 'On track 9'])
  })

  it('a person’s row: what they are on, until when, how the rest stands', () => {
    expect(row(t, 'Rachel')).toMatchObject({ job: 'Outlet year-end clearance banner', sub: '2990 · Final check', due: '1 day late', dueTone: 'late', moods: ['late', 'ok', 'ok', 'ok', 'ok'], says: '1 overdue, 4 on track' })
    expect(row(t, 'Jason')).toMatchObject({ job: 'Image post 2/4', sub: 'Carres · With Kelvin 2d', due: 'Free', dueTone: 'free', moods: ['risk'], moodTip: '1 at risk\nImage post 2/4: waiting since 22 Dec' })
    expect(row(t, 'Ali')).toMatchObject({ sub: 'Dreamcrafter · Edit · Changes', due: '2 days late' })
    expect(row(t, 'Siti')?.ring).toBeCloseTo(20 / 18)
    expect(row(t, 'Mei')?.tip).toContain('Mei, Assistant manager\n15 days of work finished in 17 working days (1 day of leave taken off)')
  })

  it('sorted by what is due first, whoever has nothing due last — and the other way round', () => {
    const names = (down: boolean) => peopleRows(t, 'p', 'due', down).map(r => r.person.name)
    expect(names(false)).toEqual(['Ali', 'Rachel', 'Hafiz', 'Mei', 'Siti', 'Aina', 'Jason', 'Wei Lun'])
    expect(names(true).slice(0, 2)).toEqual(['Jason', 'Wei Lun'])
  })

  it('a chart’s bar stands back outside the days chosen, is cut over the top, and holds its days of them', () => {
    const { cols, line, room } = chartOf(t, 'p', id('Siti'))
    expect([line, room, cols.map(c => c.word)]).toEqual([{ at: 0.8, word: '100%' }, true, ['2 Nov', '9', '16', '23', '30', '7 Dec', '14', '21']])
    expect(cols.map(c => c.days)).toEqual([null, null, null, null, { from: '2026-12-01', to: '2026-12-06' }, { from: '2026-12-07', to: '2026-12-13' }, { from: '2026-12-14', to: '2026-12-20' }, { from: '2026-12-21', to: '2026-12-24' }])
    expect(cols.filter(c => c.cut).every(c => c.at === 1 && parseInt(c.v) > 125)).toBe(true)
    // What was finished behind the lit ones is all there is of the month.
    expect(cols.flatMap(c => (c.days ? doneIn(t, id('Siti'), c.days) : [])).length).toBe(figOf(t, id('Siti'), t.days).n)
  })
})

describe('one company, and only some days', () => {
  it('a company’s is a share of the time — neither better nor worse — and only whoever has anything of it is there', () => {
    const car = sampleTrack('CAR')
    expect(heroOf(car, 'p', TEAM)).toMatchObject({ name: 'Share of time', was: { tone: 'same' } })
    expect(heroOf(car, 'p', id('Jason')).tip).toMatch(/of work for Carres in 18 working days/)
    expect(car.open.every(j => j.co?.code === 'CAR') && car.open.length < car.all.length).toBe(true)
    const nothing = sampleTrack('CAR', r => ({ ...r, jobs: r.jobs.filter(j => j.who !== id('Hafiz')), spans: r.spans.map(x => ({ ...x, [id('Hafiz')]: [0, 17, 1, 0, 0, 0, 0] })) }))
    expect([car, nothing].map(x => peopleRows(x, 'p', 'mark', true).some(r => r.person.name === 'Hafiz'))).toEqual([true, false])
    const { line, cols } = chartOf(car, 'p', TEAM)
    expect(Math.max(...cols.map(c => c.at))).toBe(1)
    expect(line && line.at <= 1).toBe(true)
    // Free is free of everybody's work: Ali has Carres's reel with Rachel, and two jobs of others.
    expect(isFree(car, id('Ali'))).toBe(false)
  })

  it('under ten working days there is no percentage: the days finished are shown', () => {
    const runs = trackRuns('2026-12-18~2026-12-24', '2026-12-24', '2026-10-01')
    const data = trackingFromRow({ ...sampleTrackRow(), spans: runsAsked(runs).map((_, i) => ({ [id('Siti')]: [i ? 3 : 4, 5, 0, 2, 2, 2, 2] })) }, runsAsked(runs))
    const week = trackOf(data, runs, null, SAMPLE_NOW)
    expect(week.few).toBe(true)
    expect(heroOf(week, 'p', id('Siti'))).toEqual({ name: 'Days finished', v: '4 d', was: { n: '1', up: true, tone: 'same' }, line: 'in 5 days', tip: '4 days of work finished in 5 working days\nA percentage needs two weeks or more\n11 – 17 Dec: 3 days' })
    // Answered by the function as it was before stages passed on: all that was finished is held against its day.
    expect(heroOf(week, 't', id('Siti'))).toMatchObject({ v: '100%', line: '2 of 2 jobs' })
    // The ring still fills by the days there were.
    expect(peopleRows(week, 'p', 'mark', true)[0].ring).toBeCloseTo(0.8)
  })

  it('First-time OK is said from three on, and nothing that cannot be known is a nought', () => {
    const few = sampleTrack(null, r => ({ ...r, spans: r.spans.map(() => ({ [id('Siti')]: [0, 0, 18, 2, 2, 2, 1] })) }))
    expect([heroOf(few, 'f', id('Siti')).v, heroOf(few, 'f', id('Siti')).tip]).toEqual(['–', '1 of 2 approved without changes, too few to say'])
    expect([heroOf(few, 'p', id('Siti')).v, heroOf(few, 't', id('Mei')).v, heroOf(few, 't', id('Mei')).tip]).toEqual(['–', '–', 'Nothing was handed in'])
    // Whoever has no figure comes last, whichever way it is sorted.
    expect(peopleRows(few, 'f', 'mark', false).at(-1)?.hero.v).toBe('–')
  })

  it('On time is of what is held against their day: what was handed in before it was theirs is not', () => {
    // [planned, days, away, finished, in time, needed a yes, at once, held against their day]
    const few = sampleTrack('CAR', r => ({ ...r, jobs: [], spans: r.spans.map(() => ({ [id('Siti')]: [6, 18, 0, 3, 1, 0, 0, 2], [id('Ali')]: [2, 18, 0, 1, 0, 0, 0, 0], [id('Mei')]: [0, 18, 0, 0, 0, 0, 0, 1] })) }))
    const said = (who: string) => { const { v, line, tip } = heroOf(few, 't', who); return [v, line, tip.split('\n')[0]] }
    expect(said(id('Siti'))).toEqual(['50%', '1 of 2 jobs', '1 of 2 handed in by their due date'])
    expect([figOf(few, id('Ali'), few.days).t, heroOf(few, 't', id('Ali')).tip]).toEqual([null, 'Nothing was handed in'])
    expect(said(TEAM)).toEqual(['33%', '1 of 3 jobs', '1 of 3 handed in by their due date'])
    // Mei has finished nothing: one taken from her once its day was over is all there is, and it is hers — nought, not nothing.
    expect(peopleRows(few, 't', 'mark', true).map(r => `${r.person.name} ${r.hero.v}`)).toEqual(['Siti 50%', 'Mei 0%', 'Ali –'])
  })

  it('opens on the last thirty days, always enough of them for a percentage; a month just begun is asked for by hand', () => {
    const open = trackRuns(null, '2027-01-02', '2026-10-01')
    expect([open.days, open.was, open.bars.unit, open.bars.list.length]).toEqual([{ from: '2026-12-04', to: '2027-01-02' }, { from: '2026-11-04', to: '2026-12-03' }, 'week', 8])
    const few = (word: string | null) => { const runs = trackRuns(word, '2027-01-02', '2026-10-01'); return trackOf(trackingFromRow({ ...sampleTrackRow(), today: '2027-01-02' }, runsAsked(runs)), runs, null, SAMPLE_NOW).few }
    expect([few(null), few('2027-01-01~2027-01-02')]).toEqual([false, true])
  })

  it('asks for the days before and every bar; what lies before the first day there is anything of is not asked', () => {
    const runs = trackRuns(null, '2026-12-27', '2026-12-13')
    expect(runs.days).toEqual({ from: '2026-12-13', to: '2026-12-27' })
    expect(runs.was).toBeNull()
    expect(runsAsked(runs)).toEqual([runs.days, ...runs.bars.list.map(({ from, to }) => ({ from, to }))])
    expect(runs.bars.list.every(b => b.end >= '2026-12-13')).toBe(true)
    expect(trackRuns('2026-10-01~2026-12-24', '2026-12-24', '2026-10-01').bars.unit).toBe('month')
    // Ten years asked of an address: the last five.
    expect(trackRuns('2026-10-01~2036-10-01', '2036-10-01', '2026-10-01').days).toEqual({ from: '2031-10-29', to: '2036-10-01' })
  })
})

describe('how a job stands', () => {
  it('late and not accepted are the Work List’s own, for every job of the sample', () => {
    for (const j of t.all) {
      const stand = standOf({ lane: j.lane, due: j.due, came: j.came }, SAMPLE_NOW)
      expect([j.code, j.mood === 'late', j.days]).toEqual([j.code, stand.late > 0, stand.late])
      if (!stand.late && j.lane === 'new') expect([j.code, j.slow]).toEqual([j.code, stand.says === 'Not accepted'])
      if (j.lane === 'new') expect(jobWords(j, t)).toMatch(j.slow ? / · Not accepted$/ : / · Assigned$/)
    }
    expect(jobsIn(t, 'late').map(j => [j.doer?.name, j.why, dueWords(j, t)])).toEqual([['Ali', 'Was due 22 Dec', '2 days late'], ['Hafiz', 'Was due 23 Dec', '1 day late'], ['Rachel', 'Was due 23 Dec', '1 day late']])
    expect(jobsIn(t, 'risk').map(j => j.why)).toEqual(['Due today', 'Due today', 'Due today', 'Due today', 'Waiting since 22 Dec', 'Not accepted since 23 Dec', '1 day left for 2 days of work'])
  })

  it('at risk, each reason by itself', () => {
    const why = (job: object, now?: Date) => { const j = one(job, now); return [j.mood, j.why] }
    expect(why({})).toEqual(['ok', ''])
    expect(why({ due: '2026-12-23' })).toEqual(['late', 'Was due 23 Dec'])
    expect(why({ due: '2026-12-24' })).toEqual(['risk', 'Due today'])
    // Past six on its day it is late, as on every page.
    expect(why({ due: '2026-12-24' }, new Date('2026-12-24T18:30:00+08:00'))).toEqual(['late', 'Was due 24 Dec'])
    expect(why({ lane: 'new', came: '2026-12-24T14:00:00+08:00' })).toEqual(['ok', ''])
    expect(why({ lane: 'new', came: '2026-12-24T11:00:00+08:00' })).toEqual(['risk', 'Not accepted since 24 Dec'])
    expect(why({ lane: 'ok', waits: [id('Rachel')], since: '2026-12-23T17:30:00+08:00' })).toEqual(['ok', ''])
    expect(why({ lane: 'ok', waits: [id('Rachel')], since: '2026-12-23T15:30:00+08:00' })).toEqual(['risk', 'Waiting since 23 Dec'])
    // Nobody left to say it: it waits all the same.
    expect(why({ lane: 'ok', waits: [], since: '2026-12-23T15:30:00+08:00' })).toEqual(['risk', 'Waiting since 23 Dec'])
    expect(why({ lane: 'todo', plan: 3, left: 2.5 })).toEqual(['risk', '2.5 days left for 3 days of work'])
    expect(why({ lane: 'todo', plan: 3, left: 3 })).toEqual(['ok', ''])
    // Begun already, its days are behind it too.
    expect(why({ lane: 'way', plan: 3, left: 1 })).toEqual(['ok', ''])
    expect([why({ lane: 'back', left: 1 }), why({ lane: 'back', left: 2 })]).toEqual([['risk', 'Changes to make, 1 day left'], ['ok', '']])
  })

  // Loo, 27 Dec: whoever has it is late by their own day; that the plan is behind makes it at risk.
  const says = (at: Track) => { const [j, r] = [at.open[0], row(at, 'Siti')]; return [j.mood, j.why, dueWords(j, at), r?.due, r?.dueTone, r?.moodTip] }
  it('late is one’s own: behind the plan, and in time by their own day, it is at risk and nobody is late', () => {
    expect(says(withJob({ planned: '2026-12-22', due: '2026-12-29' }))).toEqual(['risk', '2 days behind the plan', '29 Dec', '29 Dec', null, '1 at risk\nX: 2 days behind the plan'])
    expect(says(withJob({ planned: '2026-12-22', due: '2026-12-23' }))).toEqual(['late', 'Was due 23 Dec, plan 22 Dec', '1 day late', '1 day late', 'late', '1 overdue\nX: was due 23 Dec, plan 22 Dec'])
    // The plan's day can still be made: nothing to say.
    expect(one({ planned: '2026-12-28', due: '2026-12-29' })).toMatchObject({ mood: 'ok', why: '', behind: 0 })
    // What presses them more comes first.
    expect(one({ planned: '2026-12-22', due: '2026-12-24' })).toMatchObject({ mood: 'risk', why: 'Due today', behind: 2 })
    // As the function answered before: its day is the plan's.
    expect(one({ due: '2026-12-22' })).toMatchObject({ mood: 'late', why: 'Was due 22 Dec', behind: 0 })
  })

  it('a yes past its day is late by whoever has to say it, not by whoever sent it', () => {
    const track = withJob({ planned: '2026-12-22', due: '2026-12-23', lane: 'ok', waits: [id('Mei')], since: '2026-12-22T10:00:00+08:00' })
    // It is out of her hands: she is free, and it is at risk beside her.
    expect(says(track)).toEqual(['late', 'Waiting for Mei’s yes, due 23 Dec', '1 day late', 'Free', 'free', '1 at risk\nX: waiting for Mei’s yes, due 23 Dec'])
    expect(dueOf(track.open[0], track)).toBe('23 Dec')
    const mei = row(track, 'Mei')
    expect([mei?.job, mei?.due, mei?.dueTone, mei?.says]).toEqual(['X', '1 day late', 'late', '1 overdue'])
    expect([track.open[0].theirs, waitsFor(track, id('Mei'))[0].theirs, waitsFor(track, TEAM)[0].theirs, askedWords(track.open[0])]).toEqual([false, true, true, 'Carres · Design by Siti'])
    // In time still: whoever has to say it sees by when.
    expect(row(withJob({ due: '2026-12-28', lane: 'ok', waits: [id('Mei')], since: '2026-12-24T10:00:00+08:00' }), 'Mei')).toMatchObject({ due: '28 Dec', dueTone: null, moods: [] })
  })

  it('a public holiday is no time anybody waited', () => {
    const boxing = new Date('2026-12-28T10:00:00+08:00')
    expect(one({ lane: 'ok', waits: [id('Rachel')], since: '2026-12-24T17:00:00+08:00' }, boxing).mood).toBe('ok')
  })

  it('two may say yes: it waits for the first of them on the team, and stands on each one’s list', () => {
    const two = withJob({ lane: 'ok', waits: ['pic', id('Mei'), id('Rachel')], pic: 'KELVIN TAN', since: '2026-12-24T12:00:00+08:00' })
    expect([two.open[0].yes?.name, jobWords(two.open[0], two)]).toEqual(['Mei', 'Carres · With Mei 5h'])
    expect([waitsFor(two, id('Mei')).length, waitsFor(two, id('Rachel')).length, waitsFor(two, id('Ali')).length, waitsFor(two, TEAM).length]).toEqual([1, 1, 0, 1])
    expect([isFree(two, id('Siti')), isFree(two, id('Mei')), isFree(two, id('Ali'))]).toEqual([true, false, true])
    expect(one({ lane: 'ok', waits: ['pic'], pic: 'KELVIN TAN', since: '2026-12-24T12:00:00+08:00' }).yes).toEqual({ id: null, name: 'Kelvin Tan', hue: null, login: false })
  })

  it('one of two took it over an hour ago: each has their own wait, and the task as long as the longest (2026-12-27)', () => {
    const since = '2026-12-21T10:00:00+08:00', took = { [id('Mei')]: '2026-12-24T16:00:00+08:00' }
    const two = withJob({ lane: 'ok', waits: [id('Mei'), id('Rachel')], since, took })
    expect([jobWords(two.open[0], two), two.open[0].mood, two.open[0].why]).toEqual(['Carres · With Mei 1h', 'risk', 'Waiting since 21 Dec'])
    const list = (who: string) => waitsFor(two, who).map(j => `${j.yes?.name} ${agoWords(j.yesSince, two.now)}`)
    expect([list(id('Mei')), list(id('Rachel')), list(TEAM)]).toEqual([['Mei 1h'], ['Rachel 3d'], ['Mei 1h']])
    // Alone with it, she has not waited: nor has the task, for her.
    expect(one({ lane: 'ok', waits: [id('Mei')], since, took })).toMatchObject({ mood: 'ok', why: '' })
    // The longest first, by how long each has had it herself.
    const more = sampleTrack(null, r => ({ ...r, jobs: ['A', 'B'].map((code, i) => ({ ...r.jobs[0], part: null, code, lane: 'ok', waits: [id('Mei'), id('Rachel')], since: `2026-12-2${1 + i}T10:00:00+08:00`, took: i ? {} : took })) }))
    expect([waitsFor(more, id('Mei')), waitsFor(more, id('Rachel'))].map(l => l.map(j => j.code).join(''))).toEqual(['BA', 'AB'])
  })

  it('what somebody has to do first: the late, then what they are on, then what is new, then what waits for a yes', () => {
    expect(jobsOf(t, id('Rachel')).map(j => j.code)).toEqual(['TSK-2990-2612-009', 'TSK-HC-2612-021', 'TSK-CAR-2612-013', 'TSK-2990-2612-008', 'TSK-HC-2612-020'])
    expect(jobsOf(t, id('Ali')).at(-1)?.yes?.name).toBe('Rachel')
  })
})

describe('a nudge', () => {
  it('goes to whoever has it, or whose yes it waits for — never oneself, the PIC, or somebody without a login', () => {
    const to = (job: object, track = withJob(job)) => nudgeTo(track.open[0], track)?.name ?? null
    expect(to({})).toBe('Siti')
    expect(to({ lane: 'ok', waits: [id('Mei')] })).toBe('Mei')
    expect(to({ who: id('Rachel') })).toBeNull()
    expect(to({ lane: 'ok', waits: [id('Rachel')] })).toBeNull()
    expect(to({ lane: 'ok', waits: ['pic'] })).toBeNull()
    expect(to({ lane: 'ok', waits: ['pic', id('Mei')] })).toBe('Mei')
    // The database's rule (mkt_nudge): the first of those who may, though he left the team — the row says who is waited for.
    const left = sampleTrack(null, r => ({ ...r, others: { zul: 'ZUL' }, jobs: [{ ...r.jobs[0], part: null, lane: 'ok', waits: ['zul', id('Mei')], since: '2026-12-24T12:00:00+08:00' }] }))
    expect([left.open[0].yes?.name, nudgeTo(left.open[0], left)?.name]).toEqual(['Mei', 'Zul'])
    // A sub-task by itself: its person, and once it is sent whoever gave it (2026-12-27, My Space).
    expect([to({ part: 'X-S1' }), to({ part: 'X-S1', lane: 'ok', waits: [id('Mei')] }), to({ part: 'X-S1', lane: 'ok', waits: [id('Rachel')] })]).toEqual(['Siti', 'Mei', null])
    const kai = sampleTrack(null, r => ({ ...r, people: r.people.map(p => ({ ...p, login: false })) }))
    expect(kai.open.every(j => !nudgeTo(j, kai))).toBe(true)
  })

  it('once an hour', () => {
    const at = (nudged: string) => { const track = withJob({ nudged }); return nudgedNow(track.open[0], track) }
    expect([at('2026-12-24T16:30:00+08:00'), at('2026-12-24T16:00:00+08:00')]).toEqual([true, false])
  })
})

describe('the next four weeks', () => {
  it('twenty weekdays, a head a week, its month said once', () => {
    expect([fourWeeks(t).length, fourWeeks(t)[0], fourWeeks(t).at(-1)]).toEqual([20, '2026-12-24', '2027-01-20'])
    expect(weekHeads(t)).toEqual([{ word: '24 Dec', n: 2 }, { word: '28', n: 5 }, { word: '4 Jan', n: 5 }, { word: '11', n: 5 }, { word: '18', n: 3 }])
    // Opened on a Sunday, they begin with the Monday.
    const sunday = sampleTrack(null, r => ({ ...r, today: '2026-12-27' }))
    expect([fourWeeks(sunday).length, fourWeeks(sunday)[0]]).toEqual([20, '2026-12-28'])
  })

  it('free, some of a day, too much; a holiday and leave are away, and work on a day of leave has nobody', () => {
    const jason = cellsOf(t, id('Jason'))
    const on = (day: string) => jason.find(c => c.day === day)
    expect(on('2026-12-24')).toMatchObject({ much: 0, away: false, tip: 'Thu 24 Dec, free', jobs: [] })
    expect(on('2026-12-25')).toMatchObject({ much: 0, away: true, tip: 'Fri 25 Dec, Christmas' })
    expect(on('2026-12-28')).toMatchObject({ monday: true, away: false, much: 1 })
    expect(on('2026-12-29')?.much).toBeGreaterThan(1)
    expect(on('2026-12-30')).toMatchObject({ away: true })
    expect(on('2026-12-30')?.much).toBeGreaterThan(1)
    expect(on('2026-12-30')?.tip).toMatch(/^Wed 30 Dec, on leave: .* of work\n/)
    expect([nextFree(t, id('Jason')), nextFree(t, id('Rachel')), nextFree(t, id('Siti'))]).toEqual(['5 Jan', '31 Dec', '4 Jan'])
  })

  it('half a day away: half a day’s work fills it', () => {
    const half = sampleTrack(null, r => ({ ...r, away: [[id('Siti'), '2026-12-29', 0.5]], load: [{ who: id('Siti'), code: 'X', name: 'X', sub: 'co-CAR', stage: 'Design', days: [['2026-12-28', 0.5], ['2026-12-29', 0.5]] }] }))
    const [mon, tue] = ['2026-12-28', '2026-12-29'].map(d => cellsOf(half, id('Siti')).find(c => c.day === d))
    expect([mon?.much, tue?.much, tue?.away, tue?.tip]).toEqual([0.5, 1, false, 'Tue 29 Dec, half a day off: 0.5 days of work\nX · Design'])
  })

  it('booked to the end: after the last of them; a company chosen, its jobs are named first', () => {
    const full = sampleTrack(null, r => ({ ...r, load: [{ who: id('Siti'), code: 'X', name: 'X', sub: 'co-HC', stage: 'Design', days: fourWeeks(t).map(d => [d, 1]) }] }))
    expect(nextFree(full, id('Siti'))).toBe('After 20 Jan')
    const car = cellsOf(sampleTrack('CAR'), id('Aina')).find(c => c.jobs.length > 1 && c.jobs.some(j => j.co?.code === 'CAR'))
    expect(car?.jobs[0].co?.code).toBe('CAR')
  })

  it('on leave today, or — on a weekend — on the day after it', () => {
    const away = (today: string, day: string) => { const track = sampleTrack(null, r => ({ ...r, today, away: [[id('Jason'), day, 1]] })); return [isOut(track, id('Jason')), row(track, 'Jason')?.due] }
    expect(away('2026-12-24', '2026-12-24')).toEqual([true, 'On leave'])
    expect(away('2026-12-24', '2026-12-28')).toEqual([false, 'Free'])
    expect(away('2026-12-27', '2026-12-28')).toEqual([true, 'On leave'])
    // The 25th is a holiday, then a weekend.
    expect(away('2026-12-25', '2026-12-28')).toEqual([true, 'On leave'])
  })
})

describe('what lies behind a figure', () => {
  it('where the days were lost and what came back, the most first; a person’s with their jobs', () => {
    const lost = kindsOf(t, 't', TEAM)
    expect(lost.length).toBeLessThanOrEqual(6)
    expect(lost.map(k => k.n)).toEqual([...lost.map(k => k.n)].sort((a, b) => b - a))
    const ali = kindsOf(t, 'f', id('Ali'))
    expect(ali.map(k => [k.stage, k.n, k.jobs.length, k.tip])).toEqual([['Edit', 3, 2, '2 of 3 jobs needed changes']])
    expect(kindsOf(t, 'f', id('Siti'))).toEqual([])
  })

  const on = (who: string, more: object) => ({ who: id(who), code: 'X', name: 'X', sub: 'co-CAR', stage: 'Poster', plan: 3, over: 0, ver: 1, day: '2026-12-15', timed: true, ...more })
  it('sent back and then given to somebody else: what was asked stays with whoever was asked, and nothing else of it', () => {
    const track = sampleTrack(null, r => ({ ...r, done: [on('Siti', { ver: 2, passed: true, timed: false }), on('Mei', {})] }))
    expect(kindsOf(track, 'f', TEAM).map(k => [k.who, k.n, k.tip])).toEqual([[id('Siti'), 1, '1 of 1 job needed changes']])
    expect([doneIn(track, id('Siti')), doneIn(track, id('Siti'), track.days, 't'), kindsOf(track, 't', TEAM)]).toEqual([[], [], []])
    expect([doneIn(track, TEAM, track.days, 'f').length, doneIn(track, TEAM).map(d => d.who), daysByCo(track, TEAM).map(c => c.plan)]).toEqual([2, [id('Mei')], [3]])
  })

  // 2026-12-27 — the user's: late belongs to whoever had it when its day passed; whoever got it after has days of their own.
  it('passed on after its day: the days over are whose it was, the work is whose it is', () => {
    const track = sampleTrack(null, r => ({ ...r, done: [on('Siti', { over: 2, ver: 0, passed: true }), on('Mei', {}), on('Mei', { code: 'Y', over: 1 }), on('Mei', { code: 'Z', timed: false, idle: true, plan: 0 })] }))
    expect(kindsOf(track, 't', TEAM).map(k => [k.who, k.n, k.tip])).toEqual([[id('Siti'), 2, '1 of 1 job ran over\n5 days each, planned 3'], [id('Mei'), 1, '1 of 2 jobs ran over\n3.5 days each, planned 3']])
    // One handed in before it was hers is listed with the rest, and held against no day; Siti finished nothing.
    expect([doneIn(track, id('Mei'), track.days, 't').map(d => d.timed), doneIn(track, id('Siti'), track.days, 't').length, doneIn(track, id('Siti')).length]).toEqual([[true, true, false], 1, 0])
    expect([kindsOf(track, 'f', id('Siti')), daysByCo(track, TEAM).map(c => c.plan)]).toEqual([[], [6]])
  })

  it('the days by company, whichever is chosen; how long an answer takes, in the office’s hours', () => {
    const cos = daysByCo(t, TEAM)
    expect([cos.reduce((a, c) => a + c.plan, 0), cos[0].co.name]).toEqual([115, 'Carres'])
    expect(daysByCo(sampleTrack('CAR'), TEAM)).toEqual(cos)
    expect(answerTimes(t).map(a => `${a.name} ${hoursWords(a.hours / a.n)}`)).toEqual(['Kelvin (PIC) 1 d', 'Rachel 3.2 h', 'Mei 1 h'])
    expect([hoursWords(answerTime(t, TEAM) ?? 0), answerTime(t, id('Ali'))]).toEqual(['3.4 h', null])
  })

  it('somebody who left the team: no row, their name still on their job', () => {
    const left = sampleTrack(null, r => ({ ...r, people: r.people.filter(p => p.id !== id('Ali')), others: { [id('Ali')]: 'ALI' } }))
    expect(peopleRows(left, 'p', 'mark', true).map(r => r.person.name)).not.toContain('Ali')
    expect(jobsIn(left, 'late')[0]).toMatchObject({ doer: { name: 'Ali', hue: null } })
  })
})

// 2026-12-27 — Loo, of his live test: "Jonas 的 left_on 是 30 Nov，还可以分 task，Tracking 也算他 … 旧 task 的名字保留" and "没人完成过 stage 时，
// Tracking 写 "–"，不要 0%". Who has left and who has finished something is the database's: tests/member-sql/validate-marketing-left.mjs.
describe('who has left', () => {
  const ALI = id('Ali')
  const gone = (more: (r: TrackRow) => Partial<TrackRow> = () => ({}), co: 'CAR' | null = null) => sampleTrack(co, r => ({
    ...r, others: {}, left: { [ALI]: '2026-12-18' }, people: r.people.map(p => (p.id === ALI ? { ...p, login: false, left: '2026-12-18' } : p)), ...more(r),
  }))

  it('what they still have says so, before anything else, and nobody nudges them', () => {
    const t = gone()
    expect(jobsOf(t, ALI).map(j => [j.name, j.doer?.name, j.mood, j.why, nudgeTo(j, t)])).toEqual([
      ['Before / after reno video', 'Ali (left)', 'late', 'Was due 22 Dec, Ali left 18 Dec', null],
      ['Pick 5 photos from the last fair', 'Ali (left)', 'risk', 'Ali left 18 Dec', null],
      ['Bed frame product photos', 'Ali (left)', 'risk', 'Ali left 18 Dec', null],
      // Handed in: it waits for somebody who is here.
      ['CNY sofa subscription reels', 'Ali (left)', 'risk', 'Due today', null],
    ])
    const calm = (more: object = {}) => sampleTrack(null, r => ({ ...r, left: { [ALI]: '2026-12-18' }, people: r.people.map(p => (p.id === ALI ? { ...p, login: false, left: '2026-12-18' } : p)), jobs: [{ ...r.jobs[0], part: null, who: ALI, plan: 2, due: '2027-01-29', planned: null, lane: 'way', left: 9, waits: [], ...more }] })).open[0]
    expect([calm().mood, calm().why]).toEqual(['risk', 'Ali left 18 Dec'])
    // A yes: only where nobody who is here could say it.
    const asks = (waits: string[]) => { const j = calm({ who: id('Mei'), lane: 'ok', waits, since: '2026-12-24T12:00:00+08:00' }); return [j.yes?.name, j.why] }
    expect([asks([ALI]), asks([ALI, id('Rachel')]), asks(['pic', ALI])]).toEqual([['Ali (left)', 'Ali left 18 Dec'], ['Rachel', ''], ['Kelvin', '']])
    // …and of several, whoever is here is nudged.
    const two = sampleTrack(null, r => ({ ...r, left: { [ALI]: '' }, people: r.people.map(p => (p.id === ALI ? { ...p, login: false, left: '' } : p)), jobs: [{ ...r.jobs[0], part: null, who: id('Siti'), lane: 'ok', waits: [ALI, id('Mei')] }] }))
    expect(nudgeTo(two.open[0], two)?.name).toBe('Mei')
  })

  it('their row stands while they have figures or something still to do; no day to come, and never free', () => {
    const t = gone()
    const r = peopleRows(t, 'p', 'mark', true).find(x => x.person.id === ALI)
    expect([r?.name, r?.hero.v, r?.tip.split('\n')[0]]).toEqual(['Ali (left)', '71%', `Ali, ${t.data.people.find(p => p.id === ALI)?.role}`])
    const idle = gone(r => ({ jobs: r.jobs.filter(j => j.who !== ALI) }))
    const row = peopleRows(idle, 'p', 'mark', true).find(x => x.person.id === ALI)
    expect([row?.job, row?.due, isFree(idle, ALI)]).toEqual(['Left 18 Dec', '', false])
    // Long gone: no figures any more, but something is still with them.
    const long = sampleTrack(null, r => ({ ...r, people: r.people.filter(p => p.id !== ALI), spans: r.spans.map(({ [ALI]: _, ...rest }) => rest), others: { [ALI]: 'ALI' }, left: { [ALI]: '' }, began: Object.fromEntries(r.people.map(p => [p.id, '2026-10-01'])) }))
    const last = peopleRows(long, 'p', 'mark', true).at(-1)
    expect([last?.name, last?.hero.v, last?.hero.line, last?.job]).toEqual(['Ali (left)', '–', 'Has left', 'Before / after reno video'])
  })
})

describe('nothing finished yet', () => {
  const SITI = id('Siti')
  const all = Object.fromEntries(sampleTrack().data.people.map(p => [p.id, '2026-10-01']))
  // Who has finished nothing has nothing held against their day either, unless it was taken from them after it.
  const idle = (r: TrackRow) => r.spans.map(s => ({ ...s, [SITI]: s[SITI] && [s[SITI][0], s[SITI][1], s[SITI][2], 0, 0, 0, 0, 0] }))
  const began = (day: string | null) => sampleTrack(null, r => ({ ...r, ...(day ? {} : { spans: idle(r) }), began: { ...Object.fromEntries(Object.entries(all).filter(([k]) => k !== SITI)), ...(day ? { [SITI]: day } : {}) } }))

  it('"–", not a nought, and it counts in nobody’s average', () => {
    const none = began(null)
    expect([heroOf(none, 'p', SITI), heroOf(none, 't', SITI).v, heroOf(none, 'f', SITI).v]).toEqual([{ name: 'Productivity', v: '–', was: null, line: 'Nothing finished yet', tip: 'Nothing finished yet' }, '–', '–'])
    const row = peopleRows(none, 'p', 'mark', true).at(-1)
    expect([row?.person.name, row?.ring]).toEqual(['Siti', null])
    // The team without her: her days are not in it.
    const [with_, without] = [figOf(t, TEAM, t.days), figOf(none, TEAM, none.days)]
    const hers = figOf(t, SITI, t.days)
    expect([without.days, without.plan]).toEqual([with_.days - hers.days, with_.plan - hers.plan])
    expect(chartOf(none, 'p', SITI).cols.map(c => [c.v, c.at])).toEqual(Array(8).fill(['–', 0]))
  })

  // The review of #1384: Ali's first stage passes its day, a manager passes it to Mei, who is in time — the team's was 100%.
  it('what they let their day pass with, before it was taken from them, is held against them and the team', () => {
    const [ALI, MEI] = [id('Ali'), id('Mei')]
    const two = sampleTrack(null, r => ({ ...r, jobs: [], spans: r.spans.map(() => ({ [ALI]: [0, 18, 0, 0, 0, 0, 0, 1], [MEI]: [3, 18, 0, 1, 1, 0, 0, 1] })), began: { [MEI]: '2026-12-01' } }))
    expect([heroOf(two, 't', TEAM), heroOf(two, 't', ALI)].map(h => [h.v, h.line])).toEqual([['50%', '1 of 2 jobs'], ['0%', '0 of 1 job']])
    expect([heroOf(two, 'p', ALI).v, heroOf(two, 'f', ALI).v, heroOf(two, 'p', TEAM).line]).toEqual(['–', '–', '3 of 18 days'])
    expect(peopleRows(two, 't', 'mark', true).filter(x => [ALI, MEI].includes(x.person.id)).map(x => x.hero.v)).toEqual(['100%', '0%'])
  })

  it('from the first stage somebody finishes, all their days count; of days before it, still nothing', () => {
    const late = began('2026-12-10')
    expect(figOf(late, SITI, late.days)).toEqual(figOf(t, SITI, t.days))
    expect(heroOf(late, 'p', SITI).was).toBeNull()
    expect(chartOf(late, 'p', SITI).cols.map(c => c.v).slice(0, 5)).toEqual(Array(5).fill('–'))
  })

  it('nobody at all: a page of "–"; a database that does not say yet draws as it did', () => {
    const none = sampleTrack(null, r => ({ ...r, spans: r.spans.map(s => Object.fromEntries(Object.entries(s).map(([k, x]) => [k, [x[0], x[1], x[2], 0, 0, 0, 0, 0]]))), began: {} }))
    expect([heroOf(none, 'p', TEAM), heroOf(none, 't', TEAM).v, peopleRows(none, 'p', 'mark', true).every(r => r.hero.v === '–')]).toEqual([expect.objectContaining({ v: '–', line: 'Nothing finished yet', was: null }), '–', true])
    expect([t.data.began, heroOf(t, 'p', TEAM).v]).toEqual([null, '83%'])
  })
})

describe('words and days', () => {
  it('says a number, some hours and how long ago the short way', () => {
    expect([many(1, 'day'), many(1.5, 'day'), many(0, 'job')]).toEqual(['1 day', '1.5 days', '0 jobs'])
    expect([hoursWords(0.05), hoursWords(0.4), hoursWords(3.24), hoursWords(12)]).toEqual(['5 min', '25 min', '3.2 h', '1.5 d'])
    expect(['2026-12-24T17:05:00+08:00', '2026-12-24T12:00:00+08:00', '2026-12-22T18:00:00+08:00'].map(at => agoWords(at, SAMPLE_NOW))).toEqual(['1m', '5h', '2d'])
  })

  it('an answer that is not one draws an empty page, never a broken one', () => {
    for (const bad of [null, 'no', [], { people: 'x', spans: {}, jobs: [{}], load: [null], away: [1] }]) {
      const data = trackingFromRow(bad, runsAsked(sampleTracking().runs))
      const none = trackOf({ ...data, today: '2026-12-24' }, sampleTracking().runs, 'CAR', SAMPLE_NOW)
      expect([none.co, none.open, peopleRows(none, 'p', 'mark', true), heroOf(none, 'p', TEAM).v, chartOf(none, 'p', TEAM).cols.length]).toEqual([null, [], [], '–', 8])
    }
  })

  // New Project counts the days to a deadline with it (Monday to Friday, no holidays — the user, 2026-11-13).
  it('the working days after a day, up to another', () => {
    expect([workingDays('2026-10-22', '2026-10-27'), workingDays('2026-10-22', '2026-10-22')]).toEqual([3, 0])
  })
})

/** The rows' own type, for whoever changes the sample. */
export type { TrackRow }
