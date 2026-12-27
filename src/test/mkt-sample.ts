import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { personHue } from '@/lib/marketing/shell'

// The handoff's made-up Marketing (docs/design_handoff_marketing_view_v2/sample-data), answered as the database answers it
// — `mkt_board()`, `mkt_project()`, `mkt_minutes_list()` — so a test reads it through the same parsers as a page, and a
// page drawn with it can be held against the handoff's pictures. Its now is Thursday 24 December 2026, 5:05 pm.

type Row = Record<string, unknown>
type Todo = [type: string, name: string, _?: 0, table?: { cols: string[]; rows: string[] }]
type Rec = [at: string, who: string, what: string, why?: string]
type Step = [name: string, who: string, due: string, days?: number, doneAt?: string, log?: Rec[], todo?: Todo[], ok?: string[]]
interface Sample {
  id: string
  name: string
  co: string
  status: string
  made: [string, string]
  who?: string
  path: Step[]
  said?: Record<string, Record<string, string>>
  start?: Record<string, string>
}

const read = (file: string) => JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data', file), 'utf8'))
const TASKS = read('tasks.json') as { tasks: Sample[]; briefs: Record<string, string> }
const FLOWS = (read('workflows.json') as { rows: { id: string; stages: { name: string; todo: Todo[]; ok: string[] }[] }[] }).rows
const MINUTES = (read('minutes.json') as { rows: { id: string; name: string; who: string; on: string; people: string[]; ok: string; done: boolean; tasks: string[]; signed?: { pic?: string }; parts: { t: string; v?: unknown }[] }[] }).rows

export const SAMPLE_TODAY = '2026-12-24'
export const SAMPLE_NOW = new Date('2026-12-24T17:05:00+08:00')

/** The people, each on the tint the pictures give them: an id whose hue is that one. */
const HUES: Record<string, number> = { Aina: 190, Ali: 300, Hafiz: 350, Jason: 230, Mei: 60, Rachel: 30, Siti: 330, 'Wei Lun': 265 }
const idOf = (name: string) => {
  const base = name.toLowerCase().replace(' ', '')
  for (let n = 0; ; n++) if (personHue(`${base}${n}`) === HUES[name]) return `${base}${n}`
}
const IDS = Object.fromEntries(Object.keys(HUES).map(n => [n, idOf(n)]))
export const sampleStaff = (name: string) => IDS[name] ?? null
const TEAM: Row[] = Object.keys(HUES).map(n => ({ id: IDS[n], user: `login-${IDS[n]}`, first: n, full: n, title: n === 'Rachel' ? 'MARKETING MANAGER' : null, capacity: 5 }))

const COMPANIES: Record<string, string> = {
  '2990 Home': '2990', Carres: 'CAR', Dreamcrafter: 'DC', 'Hookka Industries': 'HK', 'Houzs Century': 'HC', 'The Conts': 'CONTS', 'Lumen Café': 'LUME',
}
const SUBS: Row[] = Object.entries(COMPANIES).map(([name, code]) => ({ id: `co-${code}`, code, name, dot: 'gray', emoji: '', client: code === 'LUME' }))

/** Which workflow a task was made with: what each stage asks for and who says yes. */
const FLOW_OF: Record<string, string> = {
  'TSK-2990-2612-008': 'banner', 'TSK-HC-2612-020': 'booth', 'TSK-CAR-2612-013': 'banner', 'TSK-CAR-2612-014': 'reels', 'TSK-DC-2612-004': 'reels',
  'MKT-CAR-2612-003-D05': 'reels', 'TSK-2990-2612-009': 'banner', 'TSK-LUME-2612-001': 'banner', 'TSK-HC-2612-021': 'booth', 'TSK-HK-2612-006': 'shots',
  'TSK-HC-2612-018': 'ads', 'RCR-CONTS-2612-002-R04': 'weekly', 'MKT-CAR-2612-003-D01': 'photo', 'MKT-CAR-2612-003-D02': 'photo', 'MKT-CAR-2612-003-D03': 'photo',
  'TSK-CONTS-2612-003': 'landing',
}
const TYPE: Record<string, string> = { text: 'Text', table: 'Table', file: 'File', photo: 'File', video: 'File', tick: 'Checkbox', date: 'Date', link: 'Text', place: 'Text' }
const ANSWER: Record<string, string> = {
  Hook: 'Old sofa out, new sofa in.', 'Edit notes': '28 s cut, two endings', Caption: 'New year, new sofa.', 'Ad copy': 'Try every mattress at the fair this weekend.',
  Copy: 'Year-end clearance', Numbers: '82% full this week', 'Booth size': '6 m x 3 m', 'Script doc': 'Script v1.docx', 'Floor plan': 'Hall A floor plan.pdf',
}
const SHOTS = [['Old sofa goes out the door', 'Tired of the same sofa?', '8'], ['New sofa comes in, family sits down', 'Swap it, on subscription.', '16'], ['Logo and price', 'New year, new sofa.', '6']]

const at = (t: string | undefined) => (t ? `${t.replace(' ', 'T')}:00+08:00` : null)
const level = (name: string) => ({ ids: [name === 'PIC' ? 'pic' : IDS[name]], rule: 'any' })
const over = (id: string) => /^(.*)-S\d+$/.exec(id)?.[1] ?? null
const all = TASKS.tasks.filter(t => !over(t.id))
const parts = TASKS.tasks.filter(t => over(t.id))

function asked(t: Sample, p: Step): { todo: Todo[]; ok: string[] } {
  if (p[6]) return { todo: p[6], ok: p[7] ?? [] }
  const mine = FLOWS.find(f => f.id === FLOW_OF[t.id])?.stages ?? []
  return mine.find(s => s.name === p[0]) ?? FLOWS.flatMap(f => f.stages).find(s => s.name === p[0]) ?? { todo: [], ok: [] }
}
const formOf = (todo: Todo[]) => todo.map(([type, label, , table]) => ({
  label, type: TYPE[type] ?? 'Text', ...(table ? { cols: ['', ...table.cols].map(name => ({ name: name || 'Part', type: 'Text' })), rows: table.rows.map(r => [r, ...table.cols.map(() => '')]) } : {}),
}))
function workOf(t: Sample, idx: number, todo: Todo[]): Row {
  const said = t.said?.[idx] ?? {}
  const vals: Row = {}
  const files: Row[] = []
  for (const [type, name] of todo) {
    const answer = said[name] ?? ANSWER[name]
    if (type === 'table') vals[name] = { rows: SHOTS.map((r, i) => [['Opening', 'Middle', 'Ending'][i], ...r]) }
    else if (type === 'tick') vals[name] = true
    else if (type === 'photo' || type === 'video' || type === 'file') {
      const list = type === 'photo' ? [`${name} 1.jpg`, `${name} 2.jpg`] : [type === 'video' ? `${name}.mp4` : answer ?? `${name}.pdf`]
      list.forEach((n, k) => files.push({
        path: `stage/${t.id}/${idx}-${k}/${n}`, name: n, size: 2048, mime: type === 'photo' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'application/pdf', field: name, by: 'Ali',
      }))
    } else vals[name] = answer ?? `Done by ${t.path[idx][1]}`
  }
  return { notes: '', links: [], vals, files }
}

const statusOf = (t: Sample) =>
  t.status === 'Assigned' ? 'todo' : t.status === 'Changes requested' ? 'changes' : /^(Needs|Waiting)/.test(t.status) ? 'review' : 'accepted'
const where = (t: Sample) => { const i = t.path.findIndex(p => !p[4]); return i < 0 ? t.path.length : i }

function stagesOf(t: Sample): Row[] {
  const cur = where(t)
  return t.path.map((p, idx): Row => {
    const { todo, ok } = asked(t, p)
    const log = p[5] ?? []
    const came = at(idx ? t.path[idx - 1][4] : t.made[0])
    const sentBack = [...log].reverse().find(l => l[2].startsWith('asked for'))
    const status = idx < cur ? 'done' : idx > cur ? 'planned' : statusOf(t)
    const taken = at(log.find(l => l[2] === 'accepted')?.[0]) ?? came
    const vers = log.filter(l => l[2].startsWith('submitted')).length
    return {
      project: t.id, idx, name: p[0], owner: IDS[p[1]] ?? null, levels: ok.map(level), appr: ok.map(level), sla: p[3] || 1, dueOn: p[2], status,
      apprIdx: 0, ver: vers || (status === 'done' || status === 'review' ? 1 : 0), apprOk: {}, enteredAt: idx <= cur ? came : null,
      acceptedAt: idx < cur || (idx === cur && status !== 'todo') ? taken : null, startedAt: idx < cur || (idx === cur && status !== 'todo' && t.status !== 'Pending') ? taken : null,
      submittedAt: null, doneAt: at(p[4]), changes: status === 'changes' ? { by: sentBack?.[1] ?? 'Rachel', reason: sentBack?.[3] ?? '' } : null,
      spec: { form: formOf(todo) }, work: idx < cur || status === 'review' || status === 'changes' || (idx === cur && t.said?.[idx]) ? workOf(t, idx, todo) : {},
    }
  })
}

function projectOf(t: Sample): Row {
  const cur = where(t)
  const done = cur === t.path.length
  return {
    id: t.id, trackId: t.id, kind: t.id.startsWith('RCR') ? 'recurring' : t.id.startsWith('MKT') ? 'deliverable' : 'quick', series: t.id.startsWith('RCR') ? 'series' : null, run: 4,
    sub: `co-${COMPANIES[t.co]}`, title: t.name, status: done ? 'done' : 'active', owner: IDS[t.made[1]] ?? null, by: t.made[1], pic: t.co === 'Carres' ? 'Kelvin' : null,
    cur: Math.min(cur, t.path.length - 1), dueOn: t.path.at(-1)?.[2], createdAt: at(t.made[0]), updatedAt: at(t.made[0]), doneAt: done ? at(t.path.at(-1)?.[4]) : null,
    brief: TASKS.briefs[t.id] ?? null,
  }
}

function partOf(t: Sample): Row {
  const [taken, sent] = [t.path.find(p => p[0] === 'Accepted'), t.path.find(p => p[0] === 'Delivered')]
  const doer = t.who ?? t.path[0][1]
  return {
    id: t.id, code: t.id, project: over(t.id), stage: 0, title: t.name, assignee: IDS[doer], by: `login-${IDS[t.made[1]]}`, createdAt: at(t.made[0]),
    dueOn: t.path.find(p => p[0] !== 'Accepted')?.[2], status: sent ? 'ready' : 'working', returns: 0, field: null, acceptedAt: at(taken?.[4]), startedAt: at(taken?.[4]),
    sentAt: at(sent?.[4]), v: sent ? 1 : 0, ask: null, work: sent ? { notes: '6.0 m wide, 2.8 m high' } : {},
    delivery: sent ? { v: 1, note: '6.0 m wide, 2.8 m high', files: [], links: [], at: at(sent[4]) } : null,
  }
}

/** mkt_board(). */
export const sampleBoard = (me = 'Rachel'): Row => ({
  today: SAMPLE_TODAY, me: IDS[me], team: TEAM, subs: SUBS, projects: all.map(projectOf), stages: all.flatMap(stagesOf), subtasks: parts.map(partOf), holidays: [], dates: [], ads: [],
})

/** mkt_minutes_list(). */
export const sampleMinutes = (): Row => ({
  subs: SUBS.map(({ id, name, emoji }) => ({ id, name, emoji })), people: Object.fromEntries(Object.entries(IDS).map(([name, id]) => [id, name])),
  rows: MINUTES.map(m => {
    const written = (t: string) => (m.parts.find(p => p.t === t)?.v ?? []) as string[]
    return {
      id: m.id, code: m.id, title: m.name, intake: false, status: !m.done ? 'draft' : m.ok && !m.signed?.pic ? 'sent' : 'completed', writer: IDS[m.who], by: m.who, mine: true, day: m.on, made: m.on, madeAt: at(`${m.on} 09:00`), updatedAt: at(`${m.on} 09:00`),
      project: null, trackId: null, attendees: m.people.map(n => IDS[n]), who: m.people.map(n => IDS[n]), text: '', decided: written('decide').slice(0, 3),
      acts: (written('action') as unknown as string[][]).slice(0, 4).map(([what, who, due]) => [what, IDS[who], due]),
      links: m.tasks.map(id => { const t = all.find(x => x.id === id); return { id, trackId: id, title: t?.name ?? id, sub: t ? `co-${COMPANIES[t.co]}` : '' } }),
    }
  }),
})

const WHAT: readonly [RegExp, string][] = [
  [/^submitted/, 'submitted'], [/^approved/, 'approved'], [/^asked for/, 'changes'], [/^accepted/, 'accepted'], [/^moved/, 'moved'], [/^reassigned/, 'reassigned'], [/^nudged/, 'nudged'],
]
/** mkt_project(). */
export function sampleTask(code: string, me = 'Rachel', manages = me === 'Rachel'): Row {
  const t = all.find(x => x.id === (over(code) ?? code)) as Sample
  let id = 0
  const events = [{ id: ++id, at: at(t.made[0]), actor: t.made[1], action: 'created' } as Row].concat(t.path.flatMap((p, stage) => (p[5] ?? []).flatMap((l): Row[] => {
    const action = WHAT.find(([re]) => re.test(l[2]))?.[1]
    return action ? [{ id: ++id, at: at(l[0]), actor: l[1], action, stage, stageName: p[0], version: /v\d+/.exec(l[2])?.[0] ?? null, reason: l[3] ?? null, fromTo: l[2].includes(', ') ? l[2].split(', ').pop() : null }] : []
  })))
  return {
    today: SAMPLE_TODAY, me: IDS[me], manages, team: TEAM, sub: SUBS.find(s => s.id === `co-${COMPANIES[t.co]}`), project: projectOf(t), stages: stagesOf(t),
    subtasks: parts.filter(x => over(x.id) === t.id).map(partOf), events, holidays: [], minutes: null, series: null,
  }
}
