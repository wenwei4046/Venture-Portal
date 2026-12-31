import { describe, expect, it } from 'vitest'
import cases from '../../../tests/member-sql/own-days.json'
import { stageFromRow, subtaskFromRow } from './board'
import { lateDays } from './flow'
import { behindWords, heldNext, heldTo, planWords, standOf, subtaskStand, type Hands, type Held, type HeldStep } from './stand'

// 2026-12-27 — late is one's own (Loo): whoever has a stage is held to a day of their own. The same table of cases is asked of
// the database (tests/member-sql/validate-marketing-late.mjs), step by step.

type Step = [when: string, what: string, to: string, day: string | null]
interface Case { name: string; first?: boolean; every?: boolean; plan?: Plan; steps: Step[]; late?: [when: string, days: number][] }
interface Plan { starts: string | null; due: string; days: number }
const at = (when: string) => new Date(`${when.replace(' ', 'T')}:00+08:00`)

/** A case lived through: the day after every step. */
function live(c: Case, plan: Plan, part: boolean): (string | null)[] {
  let held: Held = {}
  let [is, who, due]: [Hands, string, string] = ['plan', '', plan.due]
  return c.steps.map(([when, what, to]) => {
    const step = (s: Partial<HeldStep> & Pick<HeldStep, 'is'>) => { held = heldNext(held, { was: is, from: who, to: who, due, starts: plan.starts, days: plan.days, every: c.every, ...s }, at(when)) }
    if (what === 'comes') step({ is: 'do', to, ...(part || c.first ? { was: 'new' as const } : {}) })
    else if (what === 'to' || what === 'back') step({ is: what === 'back' ? 'do' : is, to })
    else if (what === 'sent' || what === 'asked') step({ is: 'yes', asked: true })
    else if (what === 'done') step({ is: 'done' })
    else if (what === 'set') {
      const near = !!held.day && held.day > due && to < held.day
      step({ is, hand: true, due: to })
      if (!near) due = to
    }
    if (what !== 'to' || is === 'do') is = what === 'sent' || what === 'asked' ? 'yes' : what === 'done' ? 'done' : what === 'set' ? is : 'do'
    if (what === 'comes' || what === 'to' || what === 'back') who = to
    return held.day ?? null
  })
}

describe('whose day it is', () => {
  const all = [
    ...(cases.stages as Case[]).map(c => ({ c, plan: c.plan ?? (cases.stage as Plan), part: false })),
    ...(cases.parts as Case[]).map(c => ({ c, plan: cases.part as Plan, part: true })),
  ]
  it.each(all.map(x => [`${x.part ? 'a sub-task ' : ''}${x.c.name}`, x] as const))('%s', (_, { c, plan, part }) => {
    expect(live(c, plan, part)).toEqual(c.steps.map(s => s[3]))
    for (const [when, days] of c.late ?? []) expect([when, lateDays(c.steps.at(-1)?.[3] ?? null, at(when))]).toEqual([when, days])
  })
  it('is asked of every kind of step', () => {
    expect([...new Set(all.flatMap(x => x.c.steps.map(s => s[1])))].sort()).toEqual(['asked', 'back', 'comes', 'done', 'sent', 'set', 'to'])
  })
})

describe('the plan beside one’s own day', () => {
  const now = at('2026-12-27 10:00')
  it('stands there only where it came to them late, and says how far behind it is', () => {
    const own = standOf({ lane: 'way', due: '2026-12-29', plan: '2026-12-24' }, now)
    expect(own).toMatchObject({ late: 0, says: 'Ongoing', plan: '2026-12-24', behind: 3 })
    expect([planWords(own), behindWords(own.behind)]).toEqual(['Plan 24 Dec', '3 days behind the plan'])
    // The plan can still be made; or it is their own day.
    expect(standOf({ lane: 'way', due: '2026-12-30', plan: '2026-12-28' }, now)).toMatchObject({ plan: '2026-12-28', behind: 0 })
    expect(behindWords(0)).toBe('Still in time for the plan')
    expect(standOf({ lane: 'way', due: '2026-12-24', plan: '2026-12-24' }, now)).toMatchObject({ says: '3 days late', plan: null, behind: 0 })
  })
  it('is no lateness of theirs, and late by their own day says so all the same', () => {
    expect(standOf({ lane: 'ok', due: '2026-12-25', plan: '2026-12-18' }, now)).toMatchObject({ says: '2 days late', late: 2, plan: '2026-12-18', behind: 9 })
    expect(standOf({ lane: 'done', due: '2026-12-29', plan: '2026-12-24' }, now)).toMatchObject({ plan: null, behind: 0 })
  })
  it('is read from a stage and from a sub-task as the database hands them', () => {
    const s = stageFromRow({ project: 'p', idx: 1, name: 'Edit', dueOn: '2026-12-24', dayOn: '2026-12-29', status: 'accepted' })
    expect([heldTo(s), s.dueOn]).toEqual(['2026-12-29', '2026-12-24'])
    // Before anybody has it, and as the database answered before 27 December: the plan's.
    expect(heldTo(stageFromRow({ project: 'p', idx: 2, name: 'Post', dueOn: '2026-12-30', dayOn: null }))).toBe('2026-12-30')
    const t = subtaskFromRow({ id: 't', project: 'p', stage: 1, title: 'Cover', assignee: 'a', dueOn: '2026-12-22', dayOn: '2026-12-28', status: 'working', startedAt: '2026-12-25T02:00:00Z' })
    expect(subtaskStand(t, now)).toMatchObject({ late: 0, plan: '2026-12-22', behind: 5 })
  })
})
