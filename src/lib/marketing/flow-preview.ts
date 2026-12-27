// What each person of a workflow will see (Marketing View v2, 2026-12-27 — note 08): the task page of a task started from it, at
// one of its stages, through the eyes of whoever does it or of whoever says yes to it. The page is the task page's own
// (task-doc.ts); what is typed, sent, approved or sent back here lives only while it is looked at. Pure.

import { shortDay } from './board'
import { flowDates } from './flow'
import { asksOf, formOf, tableAnswer, titled, whoOf, yesText, type FlowDoc } from './flow-doc'
import { standOf } from './stand'
import { NOBODY, toApprove, type DocLine, type DocStage, type TaskDoc } from './task-doc'
import { EMPTY_WORK, tableRows, type StageWork } from './tasks'

export interface Look {
  /** The stage looked at; one past the last: the task is done. */
  at: number
  /** Whose eyes: -1 for whoever does it, else the approval by its place. */
  eye: number
  /** What was filled in, by stage key; a table's cells without its rows' names. */
  said: Readonly<Record<string, StageWork>>
  /** Sent back to the stage looked at, by whom and why. */
  back: { sid: string; who: string; why: string } | null
}
export const LOOK: Look = { at: 0, eye: -1, said: {}, back: null }

/** What was filled in on a stage, as its task would keep it. */
function workOf(d: FlowDoc, i: number, said: StageWork | undefined): StageWork {
  if (!said) return EMPTY_WORK
  const tables = asksOf(d, i).filter(a => a.field.type === 'Table' && said.vals[a.field.label] !== undefined)
  return { ...said, vals: { ...said.vals, ...Object.fromEntries(tables.map(({ field }) => [field.label, JSON.stringify(tableAnswer(field, tableRows(said.vals[field.label])))])) } }
}

/** The task it is made for. */
export interface LookFor {
  name: string
  brief?: string
  /** Its stages' days, by their keys; without them they run from today. */
  days?: ReadonlyMap<string, string>
  due?: string
}

export function previewDoc(d: FlowDoc, look: Look, nameOf: (id: string) => string, today: string, task: LookFor | null): TaskDoc {
  const at = Math.min(look.at, d.stages.length)
  const cur = d.stages[at]
  const eye = cur && look.eye < cur.appr.length ? look.eye : -1
  const sent = eye >= 0
  const back = cur && look.back?.sid === cur.sid ? look.back : null
  const on = flowDates(today, d.stages.map(s => s.sla)).map(x => x.dueOn)
  const days = d.stages.map((s, i) => task?.days?.get(s.sid) ?? task?.due ?? on[i])
  const doer = (i: number) => { const w = whoOf(d.stages[i]); return w ? nameOf(w) || '–' : d.stages[i].who.cands.map(nameOf).filter(Boolean).join(' / ') || NOBODY }

  const stages = d.stages.map((s, i): DocStage => {
    const is = i < at ? 'done' : i === at ? 'now' : 'next'
    const when = shortDay(days[i])
    const yes = s.appr.map((l, k): DocLine => {
      const who = yesText(l, nameOf)
      const given = is === 'done' || (is === 'now' && k < eye)
      return { key: `yes${k}`, icon: 'stamp', says: given ? `${who} approved` : toApprove(who), when: given ? when : '', ...(given ? { look: 'yes' as const } : is === 'now' && k === eye ? { look: 'now' as const } : {}) }
    })
    const log: DocLine[] = is !== 'now' ? yes : [
      ...(back ? [{ key: 'back', icon: 'back' as const, says: `${back.who} asked for changes`, when, why: back.why, look: 'back' as const }] : []),
      ...(sent ? [{ key: 'sent', icon: 'mup' as const, says: `${doer(i) === NOBODY ? 'Whoever does it' : doer(i)} sent ${back ? 'v2' : 'v1'}`, when }] : []),
      ...yes,
    ]
    return {
      idx: i, name: titled(s, i), at: is, sid: s.sid, who: doer(i), staff: whoOf(s), when, late: false, day: days[i], plan: null, may: { pass: false, move: false },
      shows: is === 'done' || (is === 'now' && sent) ? 'gave' : is === 'now' ? 'fill' : 'asks', form: formOf(d, i), work: workOf(d, i, look.said[s.sid]), log, subs: [],
    }
  })

  const next = d.stages[at + 1]
  const first = cur?.appr[0]
  const asked = first ? yesText(first, nameOf) : ''
  const to = next ? whoOf(next) : null
  const says = sent ? 'Approve' : first ? (asked === NOBODY ? 'Send for approval' : `Send to ${asked}`) : !next ? 'Finish' : to && to !== whoOf(cur) ? `Pass to ${nameOf(to)}` : 'Next'
  const lane = !cur ? 'done' : sent ? 'ok' : back ? 'back' : 'way'
  return {
    key: `${cur?.sid ?? 'done'}:${eye}`, project: '', part: null, code: '', name: task?.name ?? '', brief: task?.brief ?? '', due: days.at(-1) ?? '', opens: '',
    stand: standOf({ lane, part: at / Math.max(1, d.stages.length) }, new Date(0)), over: null, at, act: !cur ? '' : sent ? 'ok' : 'do', sent, asked: null, stages,
    go: { says, stamp: sent || !!first, pick: null }, back: null, splits: false, rings: false, has: [],
  }
}

/** Sent, or approved: the next pair of eyes — the next approval, else the next stage; done after the last. */
export function lookOn(d: FlowDoc, look: Look): Look {
  const s = d.stages[look.at]
  return s && look.eye + 1 < s.appr.length ? { ...look, eye: look.eye + 1 } : { ...look, at: Math.min(look.at + 1, d.stages.length), eye: -1, back: null }
}
