// Every meeting minutes written (`mkt_minutes_list()`, migs 20261220120000, 20261227060000) — its ID, its day, who writes it, who
// attended, the tasks it is linked to, what was decided, where it stands: the Work List's minutes (work-list.ts) and the AI
// connector's, which searches and sorts them here. Read only. Pure.

export type MinutesSort = 'day' | 'title' | 'project' | 'task' | 'attendees' | 'status'

export interface MinutesRow {
  id: string
  /** MIN-2612-005 (mig 20261227010000). */
  code: string
  /** Who wrote it, by the name they are called. */
  by: string
  /** The meeting's day — the day the minutes were made when none is written. */
  day: string
  title: string
  /** A project's own, written on that project's page. */
  intake: boolean
  /** The companies of the tasks it is linked to; the first of them, by name. */
  subs: string[]
  project: string
  emoji: string
  /** The first task it is linked to — of a project's own, that project. */
  task: string
  of: string
  trackId: string
  tasks: { id: string; track: string; title: string; sub: string }[]
  href: string
  attendees: string[]
  /** What was decided, and who does what until when: the first few. */
  decided: string[]
  acts: { what: string; who: string; due: string }[]
  /** Whoever looks may delete it. */
  mine: boolean
  /** Written and signed, whether or not the PIC has answered. */
  written: boolean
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

function standing(status: string, project: string, reply: string, intake: boolean): Pick<MinutesRow, 'status' | 'tone'> {
  if (status === 'completed') return { status: 'Completed', tone: 'done' }
  if (!intake) return reply === 'changes' ? { status: 'Changes requested', tone: 'red' } : status === 'sent' ? { status: 'Waiting for PIC', tone: 'waiting' } : { status: 'Draft', tone: 'draft' }
  if (project === 'changes') return { status: 'Changes requested', tone: 'red' }
  if (status !== 'sent') return { status: 'Draft', tone: 'draft' }
  // Sent, and the work started before the PIC answered: nobody is waited for any more.
  return project === 'waiting_pic' ? { status: 'Waiting for PIC', tone: 'waiting' } : { status: 'Sent to PIC', tone: 'draft' }
}

/** Its page. */
export const minutesHref = (key: string) => `/marketing/meeting-minutes/${encodeURIComponent(key)}`
/** An ID that is minutes': the older addresses, and a notice, open them by it. */
export const isMinutesCode = (key: string) => /^MIN-\d{4}-\d{3,}$/i.test(key.trim())

/** mkt_minutes_list(), as the page draws it. */
export function minutesListFromRow(v: unknown): MinutesList {
  const o = isObj(v) ? v : {}
  const people = isObj(o.people) ? o.people : {}
  const subs = objs(o.subs).map(s => ({ id: str(s.id), name: str(s.name), emoji: str(s.emoji) || '🏢' }))
  const rows = objs(o.rows).map((r): MinutesRow => {
    const names = (x: unknown) => strs(x).map(id => str(people[id])).filter(Boolean)
    const day = str(r.day).slice(0, 10)
    const intake = r.intake !== false
    const own = { id: str(r.project), track: str(r.trackId), title: str(r.projectTitle), sub: str(r.sub) }
    const linked = objs(r.links).map(l => ({ id: str(l.id), track: str(l.trackId), title: str(l.title), sub: str(l.sub) })).filter(l => l.id)
    const tasks = own.id ? [own, ...linked.filter(l => l.id !== own.id)] : linked
    const of = [...new Set(tasks.map(t => t.sub).filter(Boolean))]
    const sub = subs.find(s => s.id === of[0])
    const code = str(r.code)
    const row = {
      id: str(r.id), code, by: str(r.by), day: /^\d{4}-\d\d-\d\d$/.test(day) ? day : str(r.made), title: str(r.title).trim() || 'Minutes', intake,
      subs: of, project: sub?.name ?? '—', emoji: sub?.emoji ?? '🏢', task: tasks[0]?.title ?? '', of: tasks[0]?.id ?? '', trackId: tasks[0]?.track ?? '', tasks,
      href: intake ? `/marketing/projects/${own.id}?minutes=1` : minutesHref(code || str(r.id)), attendees: names(r.attendees),
      decided: strs(r.decided), acts: (Array.isArray(r.acts) ? r.acts : []).filter(Array.isArray).map(a => ({ what: str(a[0]), who: str(people[str(a[1])]), due: str(a[2]) })),
      mine: !intake && r.mine === true, written: r.status !== 'draft', ...standing(str(r.status), str(r.projectStatus), str(r.reply), intake),
    }
    return { ...row, find: [row.title, row.code, row.by, ...of.map(id => subs.find(s => s.id === id)?.name ?? ''), ...tasks.flatMap(t => [t.title, t.track]), ...names(r.who), str(r.text)].join(' ').toLowerCase() }
  })
  return { rows, subs }
}

/** One of them as a task links it: its name, its day, the tasks it has. */
export interface MinutesPick {
  id: string
  code: string
  title: string
  day: string
  written: boolean
  href: string
  tasks: readonly string[]
  /** The project whose own they are, which they stay with; '' for minutes that stand on their own. */
  of: string
  find: string
}
export const minutesPicks = (rows: readonly MinutesRow[]): MinutesPick[] =>
  rows.map(m => ({ id: m.id, code: m.code, title: m.title, day: m.day, written: m.written, href: m.href, tasks: m.tasks.map(t => t.id), of: m.intake ? m.of : '', find: [m.code, m.by, ...m.tasks.flatMap(t => [t.track, t.title])].join(' ') }))

/** Every word typed is somewhere in the minutes; one subsidiary's, or all. */
export function findMinutes(rows: readonly MinutesRow[], q: string, sub: string): MinutesRow[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter(r => (!sub || r.subs.includes(sub)) && words.every(w => r.find.includes(w)))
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
