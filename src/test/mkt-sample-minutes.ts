import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleBoard, sampleStaff, SAMPLE_TODAY } from './mkt-sample'

// The handoff's minutes and minutes templates (docs/design_handoff_marketing_view_v2/sample-data/minutes*.json), answered as the
// database answers them — `mkt_minutes_whole()`, `mkt_minutes_templates()`, `mkt_minutes_picker()` (mig 20261227060000) — so that a
// test reads them as a page does, and a page drawn with them can be held against the pictures 09a–09d.

type Row = Record<string, unknown>
type Kind = 'text' | 'points' | 'decide' | 'action' | 'table' | 'date' | 'place' | 'photo' | 'file' | 'sign'
interface Part { k: string; t: Kind; name: string; req: boolean; pic: boolean; cols?: [string, string][]; pre?: unknown; v?: unknown }
interface Note { id: string; name: string; icon: string; who: string; on: string; people: string[]; ok: string; done: boolean; tasks: string[]; signed?: { by?: string; pic?: string }; parts: Part[] }
interface Form { id: string; name: string; icon: string; people: string[]; ok: string; parts: Part[] }

const read = <T,>(file: string) => (JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data', file), 'utf8')) as { rows: T[] }).rows
export const SAMPLE_NOTES = read<Note>('minutes.json')
export const SAMPLE_FORMS = read<Form>('minutes-templates.json')

const TYPES: Record<Kind, Row> = {
  text: { type: 'Long text' }, points: { type: 'Table', ask: 'points' }, decide: { type: 'Table', ask: 'decide' }, action: { type: 'Table', ask: 'action' }, table: { type: 'Table' },
  date: { type: 'Date' }, place: { type: 'Short text', ask: 'place' }, photo: { type: 'File', ask: 'photo' }, file: { type: 'File', ask: 'file' }, sign: { type: 'Signature' },
}
const COLS: Partial<Record<Kind, [string, string][]>> = { points: [['Topic', 'text'], ['Notes', 'text']], decide: [['Decision', 'text']], action: [['What', 'text'], ['Who', 'who'], ['Due', 'date']] }
const CELL: Record<string, string> = { text: 'Text', num: 'Number', who: 'Person', date: 'Date' }
const colsOf = (p: Part) => p.cols ?? COLS[p.t]
/** A line as it is kept: a person by their id. */
const rowsOf = (p: Part, v: unknown) => (v as (string | string[])[]).map(l => (Array.isArray(l) ? l : [l]).map((c, i) => (colsOf(p)?.[i]?.[1] === 'who' && c ? sampleStaff(c) ?? c : c)))

export const TOP_FIELDS = (name: string): Row[] => [
  { id: 'title', name, type: 'Title', req: false, pic: true, lock: false }, { id: 'project', name: 'Project (from Projects)', type: 'Project link', req: false, pic: true, lock: true },
  { id: 'people', name: 'Attendees', type: 'People', req: false, pic: true, lock: true },
]
const fieldOf = (p: Part): Row => ({
  id: p.k, name: p.name, req: p.req, pic: p.pic, lock: false, ...TYPES[p.t],
  ...(TYPES[p.t].type === 'Table' ? { cols: colsOf(p)?.map(([name, t]) => ({ name, type: CELL[t] })), staffRows: true, staffCols: false, ...(p.pre ? { rows: rowsOf(p, p.pre) } : {}) } : {}),
  ...(typeof p.pre === 'string' ? { pre: p.pre } : {}),
})
const rulesOf = (ok: string) => ({ sign: false, pic: ok === 'PIC', picAll: false, project: false, file: false, lock: false })
const FILES: Record<string, Row[]> = {
  '2 photos': ['Bedroom, evening light.jpg', 'Headboard close-up.jpg'].map((name, i) => ({ path: `minutes/00000000-0000-4000-8000-00000000000${i}/${name}`, name, size: 240_000, mime: 'image/jpeg' })),
  'Hall 2 floor plan.pdf': [{ path: 'minutes/00000000-0000-4000-8000-000000000009/Hall 2 floor plan.pdf', name: 'Hall 2 floor plan.pdf', size: 820_000, mime: 'application/pdf' }],
}
const valOf = (p: Part): unknown => (TYPES[p.t].type === 'File' ? FILES[String(p.v)] : TYPES[p.t].type === 'Table' ? { rows: rowsOf(p, p.v), ids: (p.v as unknown[]).map((_, i) => `${p.k}${i}`) } : p.v)
const at = (t: string) => `${t.replace(' ', 'T')}:00+08:00`

/** mkt_minutes_whole(): one minutes, its sections' keys the sample's own. */
export function sampleNote(code: string, over: Row = {}): Row {
  const n = SAMPLE_NOTES.find(x => x.id === code) as Note
  const tasks = (sampleBoard().projects as Row[])
  const waits = n.done && n.ok === 'PIC' && !n.signed?.pic
  return {
    id: n.id, code: n.id, intake: false, project: null, title: n.name, on: n.on, writer: sampleStaff(n.who), people: n.people.map(sampleStaff), status: !n.done ? 'draft' : waits ? 'sent' : 'completed', rev: 4,
    vals: Object.fromEntries(n.parts.filter(p => p.v !== undefined).map(p => [p.name, valOf(p)])),
    signed: { ...(n.signed?.by ? { by: { name: n.who, staff: sampleStaff(n.who), at: at(n.signed.by) } } : {}), ...(n.signed?.pic ? { pic: { name: 'Kelvin Tan', at: at(n.signed.pic) } } : {}) },
    today: SAMPLE_TODAY, madeAt: `${n.on}T09:00:00+08:00`, updatedAt: `${n.on}T17:00:00+08:00`, updatedBy: n.who, mine: true,
    template: { id: `form-${n.icon}`, version: 1, name: SAMPLE_FORMS.find(f => f.icon === n.icon)?.name ?? '', icon: n.icon, fields: [...TOP_FIELDS(n.name), ...n.parts.map(fieldOf)], rules: rulesOf(n.ok) },
    pic: { name: n.ok ? 'Kelvin Tan' : null, wa: n.ok ? '012-345 6789' : null, sentAt: n.ok && n.signed?.by ? at(n.signed.by) : null, reply: null, linkCode: waits ? 'a'.repeat(32) : null }, picFor: null,
    links: n.tasks.map(id => { const p = tasks.find(t => t.id === id); return { id, trackId: id, title: p?.title ?? id, sub: p?.sub ?? '', item: null } }), campaigns: [],
    names: Object.fromEntries(['Aina', 'Ali', 'Hafiz', 'Jason', 'Mei', 'Rachel', 'Siti', 'Wei Lun'].map(x => [sampleStaff(x), x])), ...over,
  }
}

/** mkt_minutes_templates(): the five, all saved once. */
export const sampleForms = (): Row => ({
  folders: [], templates: SAMPLE_FORMS.map((f, i) => {
    const fields = [...TOP_FIELDS(f.name), ...f.parts.map(fieldOf)]
    const [icon, people, rules] = [f.icon, f.people.map(sampleStaff), rulesOf(f.ok)]
    return { id: `form-${f.id}`, name: f.name, icon, people, fields, rules, rev: 1, version: 1, changed: false, folder: null, sort: i, inUse: false, usedBy: [], open: 0, openOnLive: 0, published: { name: f.name, icon, people, fields, rules } }
  }),
})
/** mkt_minutes_picker(). */
export const samplePicks = (): Row[] => (sampleForms().templates as Row[]).map(({ id, name, icon, people, version, fields, rules }) => ({ id, name, icon, people, version, fields, rules }))
