// The tasks one person has a part in, as My Space reckons them (space-lanes.ts): made on the server from Marketing's board,
// the Work List's own rows (so the same word and colour for a state as everywhere) and what the board does not say —
// `mkt_space_work()`, mig 20261227020000: what they had a hand in, what is still to be filled in on what they have, who passed
// it to them, the last nudges. A sub-task is a small task of its own: Delivery, then Review by whoever gave it. Pure.

import { everybody, indexBoard, isSeries, runsStages, waitsNow, type MktBoard, type MktProject, type MktStage, type MktSubtask } from './board'
import { ASSIGN_ID, levelIds } from './flow'
import { calledName } from './shell'
import { isIn, laneOf, standNow, type SpaceStage, type SpaceTask, type SpaceWho } from './space-lanes'
import { heldTo, stageLane, subtaskLane } from './stand'
import { handOn } from './task-doc'
import { calledBy, heldBy, goesWith, mktMates, workRows, type WorkRow, type WorkViewer } from './work-list'

export interface SpaceHand {
  missing: string[]
  open: number
  from: SpaceWho | null
}
export interface SpaceWork {
  /** Whose it is; null: a login that is nobody's on People. */
  staff: string | null
  /** The tasks and sub-tasks they had a hand in. */
  parts: ReadonlySet<string>
  hands: ReadonlyMap<string, SpaceHand>
  nudges: ReadonlyMap<string, { at: string; by: string; to: string }>
  /** A manager may say yes for whoever's yes a task waits for (mkt_approve_for). */
  approveFor: boolean
}

/** Of a login that is on nobody's record. */
export const NO_WORK: SpaceWork = { staff: null, parts: new Set(), hands: new Map(), nudges: new Map(), approveFor: false }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])
const rows = (v: unknown) => (Array.isArray(v) ? v.filter(isObj).filter(r => str(r.key)) : [])

/** mkt_space_work(); null: nobody on the team by that id. */
export function spaceWorkFromRow(v: unknown): SpaceWork | null {
  if (!isObj(v)) return null
  return {
    staff: str(v.staff) || null,
    parts: new Set(strings(v.parts)),
    hands: new Map(rows(v.hands).map(h => [str(h.key), {
      missing: strings(h.missing), open: Math.max(0, Number(h.open) || 0), from: isObj(h.from) ? { id: str(h.from.staff) || null, name: calledName(str(h.from.name)) } : null,
    }])),
    nudges: new Map(rows(v.nudges).filter(n => str(n.at)).map(n => [str(n.key), { at: str(n.at), by: calledName(str(n.by)) || 'Somebody', to: str(n.to) }])),
    approveFor: v.approveFor === true,
  }
}

/** Everything one person has a part in — their part over, it is in no lane, and by week it is what they did —, or is in charge of, each as it stands. `viewer`: who looks — their own space, or a manager's look at it.
 * `every`: whoever has a part in it. */
export function spaceTasks(board: MktBoard, work: SpaceWork, viewer: WorkViewer, now: Date, every = false): SpaceTask[] {
  const me = work.staff ?? ''
  const ix = indexBoard(board)
  const all = workRows(board, [], viewer, now)
  const row = new Map(all.map(r => [r.key, { ...r, find: '' }]))
  const goes = (r: WorkRow) => (r.may.remove && !r.part ? all.filter(x => x.key !== r.key && goesWith(x, r)).length : 0)
  const name = (id: string | null | undefined) => calledBy(ix.person(id)) || '–'
  const has = (id: string | null | undefined) => heldBy(ix.person(id)) || '–'
  const login = ix.person(me)?.user ?? null
  const byLogin = new Map(everybody(board).flatMap(p => (p.user ? [[p.user, calledBy(p)]] : [])))
  const split = new Map<string, MktSubtask[]>()
  for (const t of board.subtasks) split.set(t.project, [...(split.get(t.project) ?? []), t])
  // Read a moment before the board: what it does not know of yet is opened on its page.
  const inHand = (key: string): SpaceHand => work.hands.get(key) ?? { missing: ['…'], open: 0, from: null }

  const task = (p: MktProject, r: WorkRow, stages: MktStage[]): SpaceTask | null => {
    const done = p.status === 'done'
    const at = done ? stages.length - 1 : stages.findIndex(s => s.idx === p.cur)
    const s = stages[at]
    if (!s) return null
    const pic = p.pic || ix.sub(p.sub)?.pic || null
    const hand = inHand(p.id)
    const { says, pick } = handOn(s, stages[at + 1], has, pic, board.team)
    return {
      row: r, over: null, at, lane: done ? 'done' : stageLane(s), done: done ? p.doneAt || p.updatedAt || null : null,
      stages: stages.map((x): SpaceStage => ({ name: x.name, who: x.owner, due: heldTo(x), plan: x.dueOn, starts: x.startsOn, days: x.sla, doneAt: x.doneAt, yes: x.levels.map(l => levelIds(l).filter(id => id !== ASSIGN_ID)) })),
      waits: done ? [] : waitsNow(s), ...(s.levels[s.apprIdx]?.rule === 'all' ? { every: true as const } : {}), level: s.apprIdx, ver: s.ver, came: s.enteredAt, sent: s.submittedAt, from: hand.from, pic, missing: hand.missing, open: hand.open,
      charge: p.inCharge ?? [], ...(p.everyDay ? { everyDay: true as const } : {}),
      opener: { id: p.owner, name: p.owner ? name(p.owner) : calledName(p.by ?? '') || '–' }, go: { says, pick }, nudge: work.nudges.get(p.id) ?? null, more: goes(r),
      had: (!!me && (p.owner === me || stages.some(x => x.owner === me && (done || x.status === 'done')))) || work.parts.has(p.id),
    }
  }
  const part = (p: MktProject, r: WorkRow, t: MktSubtask, s: MktStage | undefined, open: boolean): SpaceTask | null => {
    const done = t.status === 'approved'
    // Not sent and its stage no longer in hand: nobody can work on it.
    if (!done && !(open && s && p.cur === t.stage && (s.status === 'todo' || s.status === 'accepted' || s.status === 'changes'))) return null
    const giver = s?.owner ?? null
    const sent = done || t.status === 'ready'
    const hand = inHand(t.id)
    // It has no days of its own: passed on or sent back too late, one.
    const plan = { plan: t.dueOn, starts: null, days: 1 }
    return {
      row: r, over: p.title, at: sent ? 1 : 0, lane: subtaskLane(t), done: done ? t.okAt ?? t.sentAt ?? t.createdAt : null,
      stages: [
        { name: 'Delivery', who: t.assignee, due: sent ? t.dueOn : heldTo(t), ...plan, doneAt: sent ? t.sentAt : null, yes: [] },
        { name: 'Review', who: giver, due: t.status === 'ready' ? heldTo(t) : t.dueOn, ...plan, doneAt: done ? t.okAt ?? t.sentAt : null, yes: [], review: true },
      ],
      waits: t.status === 'ready' && giver ? [giver] : [], level: 0, ver: t.v, came: t.givenAt ?? t.createdAt, sent: t.sentAt, from: hand.from, pic: null, missing: hand.missing, open: 0,
      charge: p.inCharge ?? [], ...(p.everyDay ? { everyDay: true as const } : {}),
      opener: { id: giver, name: giver ? name(giver) : byLogin.get(t.by ?? '') ?? '–' }, go: { says: `Pass to ${has(giver)}`, pick: null }, nudge: work.nudges.get(t.id) ?? null, more: 0,
      had: (!!me && ((t.assignee === me && sent) || (giver === me && done) || (!!login && t.by === login))) || work.parts.has(t.id),
    }
  }

  return board.projects.flatMap(p => {
    const r = row.get(p.id)
    if (!r || isSeries(p)) return []
    const stages = ix.stagesOf(p.id)
    // A task before its day is nobody's yet.
    const open = runsStages(p) && !(p.startsOn && board.today && p.startsOn > board.today)
    const own = open || p.status === 'done' ? task(p, r, stages) : null
    const parts = (split.get(p.id) ?? []).map(t => {
      const its = row.get(t.id)
      return its ? part(p, its, t, stages.find(x => x.idx === t.stage), open) : null
    })
    return [own, ...parts].filter((t): t is SpaceTask => !!t && (every || t.had || isIn(t, me)))
  })
}

/** Whoever on the team has the most pressing work in hand, their own to do or to say yes to: late first, the longest; then what
 * nobody accepted within four working hours; then the soonest day — as a lane is ordered. None has any: null. Two alike: the
 * first by name. */
export function pressedMost(board: MktBoard, now: Date): string | null {
  const all = spaceTasks(board, NO_WORK, { me: null, manage: false, own: false }, now, true).map(t => ({ t, stand: standNow(t, now), day: t.stages[t.at]?.due || '9999' }))
  const slow = (s: { late: number; sign: string }) => Number(s.sign === 'late' && !s.late)
  return mktMates(board)
    .flatMap(m => all.filter(({ t }) => ['new', 'todo', 'way', 'ok'].includes(laneOf(t, m.id) ?? '')).map(x => ({ ...x, who: m.id })))
    .sort((a, b) => b.stand.late - a.stand.late || slow(b.stand) - slow(a.stand) || a.day.localeCompare(b.day))[0]?.who ?? null
}
