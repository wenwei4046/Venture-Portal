import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rowsOf } from '@/lib/marketing/board'
import { SAMPLE_TODAY, sampleBoard, sampleStaff } from './mkt-sample'

// What falls on a day of the handoff's made-up Marketing beside its tasks and its campaigns, answered as the database answers it
// — `mkt_calendar()` —: the dates its minutes set, the holidays the pictures show. And its board with every company in the
// colour the pictures give it.

type Row = Record<string, unknown>
interface Minutes { id: string; name: string; who: string; on: string; done: boolean; people: string[]; tasks: string[]; parts: { t: string; name: string; v: unknown }[] }
const root = join(process.cwd(), 'docs/design_handoff_marketing_view_v2')
const MINUTES = (JSON.parse(readFileSync(join(root, 'sample-data/minutes.json'), 'utf8')) as { rows: Minutes[] }).rows
/** The design's own holidays, out of its list of everything. */
const FEASTS = JSON.parse(`{${(/feasts = \{([^}]*)\}/.exec(readFileSync(join(root, 'design/TotalTask.dc.html'), 'utf8'))?.[1] ?? '').replace(/'/g, '"')}}`) as Record<string, string>

const COLOUR: Record<string, string> = {
  2990: 'rgb(238 108 53)', CAR: 'rgb(206 38 84)', DC: 'rgb(178 142 28)', HC: 'rgb(44 104 196)', HK: 'rgb(44 142 88)', CONTS: 'rgb(132 84 196)', LUME: 'rgb(20 142 152)',
}

/** mkt_board(), its companies in their colours. */
export const sampleCalBoard = (me = 'Rachel'): Row => {
  const board = sampleBoard(me)
  return { ...board, subs: rowsOf(board.subs).map(s => ({ ...s, dot: COLOUR[String(s.code)] ?? s.dot })) }
}

/** mkt_calendar(). */
export const sampleCalendar = (): Row => ({
  minutes: MINUTES.flatMap(m => {
    const dates = m.parts.filter(p => p.t === 'date' && /^\d{4}-\d\d-\d\d$/.test(String(p.v ?? ''))).map(p => ({ name: p.name, day: p.v }))
    return dates.length ? [{
      id: m.id, code: m.id, title: m.name, status: m.done ? 'completed' : 'draft', made: m.on, project: m.tasks[0] ?? null, trackId: m.tasks[0] ?? null,
      projectTitle: '', projectStatus: 'active', sub: null, dates, people: m.people.map(sampleStaff),
    }] : []
  }),
  keyDates: [],
  holidays: Object.entries(FEASTS).map(([day, name]) => ({ day, name })),
})
export { SAMPLE_TODAY }
