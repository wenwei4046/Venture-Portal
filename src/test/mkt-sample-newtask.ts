import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { boardFromRow } from '@/lib/marketing/board'
import { mktMates } from '@/lib/marketing/work-list'
import { sampleBoard, sampleStaff, SAMPLE_TODAY } from './mkt-sample'

// The handoff's nine workflows (docs/design_handoff_marketing_view_v2/sample-data/workflows.json), answered as the database
// answers them: mkt_workflows() for Builder › Workflow, mkt_new_task() for New Task's window.

type Row = Record<string, unknown>
type Todo = [type: string, name: string, _?: 0, table?: { cols: string[]; rows: string[] }]
interface SampleFlow {
  id: string
  name: string
  icon: string
  stages: { name: string; who: string; days: number; todo: Todo[]; ok: string[] }[]
}
export const SAMPLE_FLOWS = (JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/workflows.json'), 'utf8')) as { rows: SampleFlow[] }).rows

const FIELD: Record<string, { type: string; ask?: string }> = {
  text: { type: 'Text', ask: 'text' }, table: { type: 'Table' }, file: { type: 'File', ask: 'file' }, link: { type: 'Text', ask: 'link' }, photo: { type: 'File', ask: 'photo' },
  video: { type: 'File', ask: 'video' }, tick: { type: 'Checkbox' }, date: { type: 'Date' }, place: { type: 'Text', ask: 'place' },
}
const sidOf = (w: SampleFlow, i: number) => `s${w.id}${i}stage`

export function sampleFlowDoc(w: SampleFlow): { stages: Row[]; canvas: Row } {
  return {
    stages: w.stages.map((s, i) => ({
      sid: sidOf(w, i), name: s.name, dept: '', who: { mode: 'assign', cands: [sampleStaff(s.who)] }, sla: s.days, appr: s.ok.map(n => ({ ids: [n === 'PIC' ? 'pic' : sampleStaff(n)], rule: 'any' })), split: false, back: null, picText: '',
    })),
    canvas: { req: { pic: true }, sections: w.stages.flatMap((s, i) => (s.todo.length ? [{
      id: `x${w.id}${i}`, emoji: '🎯', title: s.name, stage: sidOf(w, i), locked: false, req: true, pic: true,
      fields: s.todo.map(([kind, label, , table], k) => ({
        id: `f${w.id}${i}${k}`, label, ...FIELD[kind], stage: sidOf(w, i), req: true, pic: true,
        ...(table ? {
          cols: [{ id: `rowhead${w.id}${i}${k}`, name: 'Part', type: 'Text', stage: sidOf(w, i), req: false, pic: true }, ...table.cols.map((name, c) => ({ id: `k${w.id}${i}${k}${c}`, name, type: 'Text', stage: sidOf(w, i), req: true, pic: true }))],
          rows: table.rows.map(r => [r, ...table.cols.map(() => '')]),
        } : {}),
      })),
    }] : [])) },
  }
}
const idOf = (n: number) => `00000000-0000-4000-9000-${String(n + 1).padStart(12, '0')}`
export const sampleFlowId = (name: string) => idOf(SAMPLE_FLOWS.findIndex(w => w.name === name))

/** mkt_workflows(). */
export const sampleWorkflows = (): Row => ({
  categories: [], groups: [], workflows: SAMPLE_FLOWS.map((w, n) => {
    const doc = sampleFlowDoc(w)
    return { id: idOf(n), categoryId: '', action: w.name, tname: 'Standard', icon: w.icon, rev: 1, version: 1, changed: false, live: 0, inUse: n < 3, promise: null, draft: doc.stages, canvas: doc.canvas }
  }),
})

/** mkt_new_task(). */
export function sampleNewTask(over: Row = {}): Row {
  const board = sampleBoard()
  const load = new Map(mktMates(boardFromRow(board)).map(m => [m.id, m.load]))
  return {
    today: SAMPLE_TODAY, me: sampleStaff('Rachel'), team: (board.team as Row[]).map(p => ({ id: p.id, first: p.first, full: p.full, title: p.title, load: load.get(p.id as string) ?? 0, login: true })),
    subs: (board.subs as Row[]).map(s => ({ id: s.id, code: s.code, name: s.name, pic: s.code === 'CAR' ? 'Kelvin' : null, whatsapp: s.code === 'CAR' ? '012-345 6789' : null, pic2: null, whatsapp2: null })),
    workflows: SAMPLE_FLOWS.map((w, n) => ({ id: idOf(n), version: 1, category: w.name, name: 'Standard', icon: w.icon, ...sampleFlowDoc(w) })), drafts: [], from: null, ...over,
  }
}
