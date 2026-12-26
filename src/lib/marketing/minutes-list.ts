// Every meeting minutes written (`mkt_minutes_list()`, mig 20261220120000) — its ID, its day, its project, who wrote it, who
// attended, where it stands: the Work List's minutes (work-list.ts) and the AI connector's, which searches and sorts them
// here. Read only. Pure.

export type MinutesSort = 'day' | 'title' | 'project' | 'task' | 'attendees' | 'status'
/** The list's columns, in their order — and what it is sorted by. */
export const MINUTES_SORTS: { key: MinutesSort; label: string }[] = [
  { key: 'day', label: 'Meeting Date' }, { key: 'title', label: 'Minutes' }, { key: 'project', label: 'Project' },
  { key: 'task', label: 'Task Name' }, { key: 'attendees', label: 'Attendees' }, { key: 'status', label: 'Status' },
]

export interface MinutesRow {
  id: string
  /** MIN-2612-005 (mig 20261226230000). */
  code: string
  /** Who wrote it, by the name they are called. */
  by: string
  /** The meeting's day — the day the minutes were made when none is written. */
  day: string
  title: string
  sub: string
  project: string
  emoji: string
  task: string
  /** Its project's id. */
  of: string
  trackId: string
  href: string
  attendees: string[]
  status: string
  tone: 'draft' | 'waiting' | 'red' | 'done'
  /** What the search looks through, in lower case. */
  find: string
}
export interface MinutesList { rows: MinutesRow[]; subs: { id: string; name: string; emoji: string }[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function standing(status: string, project: string): Pick<MinutesRow, 'status' | 'tone'> {
  if (status === 'completed') return { status: 'Completed', tone: 'done' }
  if (project === 'changes') return { status: 'Changes requested', tone: 'red' }
  if (status !== 'sent') return { status: 'Draft', tone: 'draft' }
  // Sent, and the work started before the PIC answered: nobody is waited for any more.
  return project === 'waiting_pic' ? { status: 'Waiting for PIC', tone: 'waiting' } : { status: 'Sent to PIC', tone: 'draft' }
}

/** mkt_minutes_list(), as the page draws it. */
export function minutesListFromRow(v: unknown): MinutesList {
  const o = isObj(v) ? v : {}
  const people = isObj(o.people) ? o.people : {}
  const subs = objs(o.subs).map(s => ({ id: str(s.id), name: str(s.name), emoji: str(s.emoji) || '🏢' }))
  const rows = objs(o.rows).map((r): MinutesRow => {
    const sub = subs.find(s => s.id === r.sub)
    const names = (x: unknown) => strs(x).map(id => str(people[id])).filter(Boolean)
    const day = str(r.day).slice(0, 10)
    const row = {
      id: str(r.id), code: str(r.code), by: str(r.by), day: /^\d{4}-\d\d-\d\d$/.test(day) ? day : str(r.made), title: str(r.title),
      sub: str(r.sub), project: sub?.name ?? '—', emoji: sub?.emoji ?? '🏢',
      task: str(r.projectTitle), of: str(r.project), trackId: str(r.trackId), href: `/marketing/projects/${str(r.project)}`,
      attendees: names(r.attendees), ...standing(str(r.status), str(r.projectStatus)),
    }
    return { ...row, find: [row.title, row.code, row.by, row.project, row.task, row.trackId, ...names(r.who), str(r.text)].join(' ').toLowerCase() }
  })
  return { rows, subs }
}

/** Every word typed is somewhere in the minutes; one subsidiary's, or all. */
export function findMinutes(rows: readonly MinutesRow[], q: string, sub: string): MinutesRow[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter(r => (!sub || r.sub === sub) && words.every(w => r.find.includes(w)))
}

const TONE: Record<MinutesRow['tone'], number> = { red: 0, waiting: 1, draft: 2, done: 3 }
const ORDER: Record<MinutesSort, (a: MinutesRow, b: MinutesRow) => number> = {
  day: (a, b) => b.day.localeCompare(a.day),
  title: (a, b) => a.title.localeCompare(b.title),
  project: (a, b) => a.project.localeCompare(b.project),
  task: (a, b) => a.task.localeCompare(b.task),
  attendees: (a, b) => Number(!a.attendees.length) - Number(!b.attendees.length) || a.attendees.join().localeCompare(b.attendees.join()),
  status: (a, b) => TONE[a.tone] - TONE[b.tone] || a.status.localeCompare(b.status),
}
/** By the column picked; the newest meeting first within it. */
export const sortMinutes = (rows: readonly MinutesRow[], by: MinutesSort) => [...rows].sort((a, b) => ORDER[by](a, b) || ORDER.day(a, b) || ORDER.title(a, b))
