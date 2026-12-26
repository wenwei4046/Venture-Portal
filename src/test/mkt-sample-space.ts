import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleBoard, sampleStaff } from './mkt-sample'

// The handoff's sample Marketing (mkt-sample.ts) as My Space reads it: its board with when each stage was handed in, and what
// `mkt_space_work()` answers for one of its people — read off the same tasks and their records.

type Row = Record<string, unknown>
type Rec = [at: string, who: string, what: string, why?: string]
interface Sample {
  id: string
  made: [string, string]
  status: string
  who?: string
  path: [name: string, who: string, due: string, days?: number, doneAt?: string, log?: Rec[]][]
}
const TASKS = (JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/tasks.json'), 'utf8')) as { tasks: Sample[] }).tasks
const at = (t: string | undefined) => (t ? `${t.replace(' ', 'T')}:00+08:00` : null)
const now = (t: Sample) => t.path.findIndex(p => !p[4])
/** A run is opened by whoever set it going. */
const opener = (t: Sample) => (/ run \d+$/.test(t.made[1]) ? 'Rachel' : t.made[1])

/** mkt_board(), each stage with when it was last handed in. */
export function sampleSpaceBoard(me = 'Rachel'): Row {
  const board = sampleBoard(me) as { stages: Row[]; projects: Row[] } & Row
  const by = new Map(TASKS.map(t => [t.id, t]))
  return {
    ...board,
    projects: board.projects.map(p => ({ ...p, owner: sampleStaff(opener(by.get(String(p.id)) as Sample)) })),
    stages: board.stages.map(s => ({
      ...s, submittedAt: at((by.get(String(s.project))?.path[Number(s.idx)]?.[5] ?? []).filter(l => /^(submitted|sent)/.test(l[2])).at(-1)?.[0]),
    })),
  }
}

/** What is still to be filled in on what is in hand, as its page says it. */
const MISSING: Record<string, { missing: string[]; open?: number }> = { 'TSK-HC-2612-021': { missing: ['Booth size', 'Floor plan'], open: 2 }, 'TSK-CONTS-2612-003': { missing: ['Artwork'] } }

/** mkt_space_work(). */
export function sampleSpaceWork(who = 'Rachel', nudges: Row[] = []): Row {
  const staff = sampleStaff(who)
  return {
    staff, nudges,
    parts: TASKS.filter(t => opener(t) === who || t.path.some(p => (p[4] && p[1] === who) || (p[5] ?? []).some(l => l[1] === who && !l[2].startsWith('nudged')))).map(t => t.id),
    hands: TASKS.filter(t => now(t) >= 0 && (t.who ?? t.path[now(t)][1]) === who).map(t => {
      const by = (t.path[now(t)][5] ?? []).filter(l => l[2].startsWith('reassigned')).at(-1)?.[1]
      return { key: t.id, open: MISSING[t.id]?.open ?? 0, missing: MISSING[t.id]?.missing ?? [], from: by ? { staff: sampleStaff(by), name: by } : null }
    }),
  }
}
