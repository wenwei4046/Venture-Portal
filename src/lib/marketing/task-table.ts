// Marketing's tasks as rows — Project, Status, Task, Due date and Assignee — as the AI connector's `marketing_tasks` reads
// them (they were My Space's task table from 2026-12-20 until its lanes, 2026-12-27): what is on somebody now, what they gave to
// others (a project they own whose stage now is somebody else's, or a subtask out with somebody) and what they are on that waits
// for somebody else. Who is on what is my-space.ts's reckoning (plateColumns); this adds the owner's side. Pure.

import { indexBoard, runsStages, waitsNow, type MktBoard, type MktProject, type MktStage, type MktSubtask } from './board'
import { calledName } from './called'
import { PIC_ID } from './flow'
import { groupTone, toneBg } from './groups'
import { plateColumns, type PlateColumn } from './my-space'
import { heldTo, stageLane, standOf, subtaskStand, type Stand } from './stand'

export type TaskView = 'mine' | 'assigned' | 'pending'
export type TaskSort = 'project' | 'status' | 'title' | 'due' | 'assignee'

export interface TaskRow {
  key: string
  trackId: string
  /** The subsidiary it is for. */
  project: string
  emoji: string
  title: string
  /** Under the title: its stage, or the task a subtask belongs to. */
  detail: string
  status: string
  tone: 'progress' | 'draft' | 'waiting' | 'red' | 'done'
  due: string | null
  /** Whole days late by whoever has it, 0 when on time. */
  late: number
  /** The plan's day, where whoever has it is held to a later one of their own; how many days it is over. */
  plan: string | null
  behind: number
  /** Whoever does it — never its approver (the status names who it waits for); null: nobody yet. */
  assignee: { name: string; bg: string } | null
  /** Who is in charge of its task (2026-12-31). */
  charge: string[]
}

export type TaskTableData = Record<TaskView, TaskRow[]>

/** Accept, then Start (2026-12-26): with somebody who has not accepted it — in red after four working hours — then accepted
 * and not begun; undefined once it is. */
const notYet = (s: Stand): [string, TaskRow['tone']] | undefined => (s.lane === 'new' ? (s.sign === 'late' && !s.late ? [s.says, 'red'] : ['Assigned', 'draft'])
  : s.lane === 'todo' ? ['Pending', 'draft'] : undefined)

/** A stage and a subtask said as rows, as the viewer reads them. */
function rowMaker(board: MktBoard, now: Date) {
  const me = board.me ?? ''
  const ix = indexBoard(board)
  const who = (id: string | null): TaskRow['assignee'] => {
    if (!id) return null
    const p = ix.person(id)
    return { name: p?.full || p?.first || 'Someone', bg: toneBg(groupTone(p?.title ?? null)) }
  }
  const first = (id: string | null) => ix.person(id)?.first || ix.person(id)?.full || 'someone'
  const stageNow = (p: MktProject) => ix.stagesOf(p.id).find(x => x.idx === p.cur)

  const base = (p: MktProject) => {
    const sub = ix.sub(p.sub)
    return { trackId: p.trackId, project: sub?.name ?? '—', emoji: sub?.emoji ?? '🏢', charge: (p.inCharge ?? []).map(id => ix.person(id)?.full || first(id)) }
  }
  const stageRow = (p: MktProject, s: MktStage): TaskRow => {
    const waits = s.status === 'review' ? waitsNow(s) : []
    const stand = standOf({ lane: stageLane(s), due: heldTo(s), plan: s.dueOn, came: s.enteredAt }, now)
    const names = waits.map(id => (id === PIC_ID ? (p.pic ? `${p.pic} (PIC)` : 'PIC') : first(id))).join(', ')
    const [status, tone]: [string, TaskRow['tone']] =
      s.status === 'changes' ? ['Changes requested', 'red']
        : waits.includes(me) ? ['Needs your approval', 'waiting']
          : s.status === 'review' ? [`Waiting for ${names || 'approval'}`, 'waiting']
            : !s.owner ? ['Not started', 'draft'] : notYet(stand) ?? ['In progress', 'progress']
    return {
      ...base(p), key: `${p.id}:${s.idx}`, title: p.title, detail: `Stage ${s.idx + 1}/${ix.stagesOf(p.id).length} · ${s.name}`,
      status, tone, due: heldTo(s), late: stand.late, plan: stand.plan, behind: stand.behind, assignee: who(s.owner),
    }
  }
  const subRow = (p: MktProject, t: MktSubtask): TaskRow => {
    const owner = ix.stagesOf(p.id).find(x => x.idx === t.stage)?.owner ?? null
    const stand = subtaskStand(t, now)
    const [status, tone]: [string, TaskRow['tone']] =
      t.status === 'ready' ? [owner === me ? 'Needs your review' : `Waiting for ${first(owner)}`, 'waiting']
        : t.status === 'revising' ? ['Revising', 'red'] : notYet(stand) ?? ['In progress', 'progress']
    return {
      ...base(p), trackId: t.code || p.trackId, key: `sub:${t.id}`, title: t.title, detail: p.title, status, tone, due: heldTo(t), late: stand.late, plan: stand.plan, behind: stand.behind, assignee: who(t.assignee),
    }
  }
  return { stageNow, stageRow, subRow }
}

export function taskTable(board: MktBoard, now: Date = new Date(), columns: PlateColumn[] = plateColumns(board, board.me, now)): TaskTableData {
  const me = board.me
  const out: TaskTableData = { mine: [], assigned: [], pending: [] }
  if (!me) return out
  const { stageNow, stageRow, subRow } = rowMaker(board, now)
  const projects = new Map(board.projects.map(p => [p.id, p]))
  const subtasks = new Map(board.subtasks.map(t => [t.id, t]))
  const rowsOf = (key: PlateColumn['key']): TaskRow[] =>
    (columns.find(c => c.key === key)?.cards ?? []).flatMap(c => {
      const p = projects.get(c.projectId)
      if (!p) return []
      const t = c.key.startsWith('sub:') ? subtasks.get(c.key.slice(4)) : undefined
      if (t) return [subRow(p, t)]
      const s = stageNow(p)
      return s ? [stageRow(p, s)] : []
    })

  out.mine = rowsOf('turn')
  out.assigned = [
    ...board.projects.flatMap(p => {
      const s = p.owner === me && runsStages(p) ? stageNow(p) : undefined
      return s && s.owner !== me ? [stageRow(p, s)] : []
    }),
    ...rowsOf('delegated'),
  ]
  // One or the other, never both: what the viewer gave out is Task Assigned's, whoever it waits for.
  const given = new Set(out.assigned.map(r => r.key))
  out.pending = rowsOf('waiting').filter(r => !given.has(r.key))
  return out
}

/** Every task running in Marketing: each at the stage it is on, and its subtasks not approved. */
export function runningTasks(board: MktBoard, now: Date = new Date()): TaskRow[] {
  const { stageNow, stageRow, subRow } = rowMaker(board, now)
  return board.projects.filter(runsStages).flatMap(p => {
    const s = stageNow(p)
    return [...(s ? [stageRow(p, s)] : []), ...board.subtasks.filter(t => t.project === p.id && t.status !== 'approved').map(t => subRow(p, t))]
  })
}

/** A finished task: `due` is the day it was finished. */
export interface DoneRow extends TaskRow {
  /** The viewer opened it or worked on it. */
  mine: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** mkt_done_tasks(), as rows — the newest first, as it answers. */
export function doneFromRow(v: unknown): DoneRow[] {
  return (Array.isArray(v) ? v : []).filter(isObj).filter(r => str(r.id) && str(r.trackId)).map(r => {
    const parts = (Array.isArray(r.parts) ? r.parts : []).filter((x): x is string => typeof x === 'string')
    const who = calledName(str(r.who))
    return {
      key: str(r.id), trackId: str(r.trackId), project: str(r.sub) || '—', emoji: str(r.emoji) || '🏢', title: str(r.title),
      detail: parts.join(', ') || str(r.trackId), status: r.closed === true ? 'Done' : 'My part done', tone: r.closed === true ? 'done' : 'progress',
      due: str(r.day).slice(0, 10) || null, late: 0, plan: null, behind: 0, mine: r.mine === true,
      assignee: who ? { name: who, bg: toneBg(groupTone(str(r.whoTitle) || null)) } : null, charge: [],
    }
  })
}

/** The rows the search and the project picked leave. */
export function findTasks<T extends TaskRow>(rows: readonly T[], q: string, project: string): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter(r => {
    if (project && r.project !== project) return false
    const text = [r.title, r.detail, r.trackId, r.project, r.assignee?.name ?? '', ...r.charge].join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
}

/** Status: what needs somebody first — sent back, waiting, in hand, not started. */
const TONE_ORDER: Record<TaskRow['tone'], number> = { red: 0, waiting: 1, progress: 2, draft: 3, done: 4 }
const ORDER: Record<TaskSort, (a: TaskRow, b: TaskRow) => number> = {
  project: (a, b) => a.project.localeCompare(b.project),
  status: (a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || a.status.localeCompare(b.status),
  title: (a, b) => a.title.localeCompare(b.title),
  due: (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'),
  assignee: (a, b) => Number(!a.assignee) - Number(!b.assignee) || (a.assignee?.name ?? '').localeCompare(b.assignee?.name ?? ''),
}

/** By the column picked; within one of it, the soonest date first (none last), then by name. */
export function sortTasks(rows: readonly TaskRow[], by: TaskSort, done = false): TaskRow[] {
  // Finished tasks: the last one finished first.
  const due = (a: TaskRow, b: TaskRow) => (done ? (b.due ?? '').localeCompare(a.due ?? '') : ORDER.due(a, b))
  return [...rows].sort((a, b) => (by === 'due' ? due(a, b) : ORDER[by](a, b)) || due(a, b) || ORDER.title(a, b))
}
