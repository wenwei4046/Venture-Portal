import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rowsOf } from '@/lib/marketing/board'
import { fieldPart, filePart } from '@/lib/marketing/talk'
import { sampleBoard, sampleStaff, sampleTask } from './mkt-sample'
import { sampleCampaign } from './mkt-sample-campaigns'

// The handoff's made-up comments (docs/design_handoff_marketing_view_v2/sample-data/comments.json), answered as the database
// answers them — `mkt_talk()`, `mkt_talk_counts()` — on the tasks of mkt-sample.ts and the campaigns of mkt-sample-campaigns.ts.

type Row = Record<string, unknown>
interface Said {
  doc: string
  /** "f:<stage>|<field>|<which photo>" or "offer:<which>". */
  at: string
  name: string
  x?: number
  y?: number
  to: string
  fresh?: boolean
  done?: boolean
  says: [who: string, at: string, words: string][]
}
const TALKS = (JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/comments.json'), 'utf8')) as { rows: Said[] }).rows

const uuid = (n: number) => `0b5f1c3e-0000-4000-8000-${String(n).padStart(12, '0')}`
const at = (t: string) => `${t.replace(' ', 'T')}:00+08:00`
const isCampaign = (code: string) => code.startsWith('CMP-')

/** The part of its page, as the page itself calls it. */
function partOf(t: Said): string {
  if (t.at.startsWith('offer:')) return `offer:o${+t.at.slice(6) + 1}`
  const [stageName, label, photo] = t.at.slice(2).split('|')
  const stage = rowsOf(sampleTask(t.doc).stages).find(s => s.name === stageName) as Row
  const field = fieldPart(Number(stage.idx), rowsOf((stage.spec as Row).form).findIndex(f => f.label === label), label)
  if (photo === undefined) return field
  const file = rowsOf((stage.work as Row).files).filter(f => f.field === label)[+photo]
  return file ? filePart(field, String(file.path)) : field
}
const threadOf = (t: Said, i: number, me: string): Row => ({
  id: uuid(i + 1), part: partOf(t), name: t.name, x: t.x ?? null, y: t.y ?? null, quote: null, gone: null, doneAt: t.done ? at(t.says[t.says.length - 1][1]) : null, doneBy: t.done ? t.says[0][0] : null,
  fresh: !!t.fresh && toldTo(t, me),
  says: t.says.map(([who, when, body], k) => ({
    id: uuid(100 * (i + 1) + k), by: sampleStaff(who), who, mine: who === me, body, names: rowsOf(sampleBoard().team).filter(p => body.includes(`@${p.first}`)).map(p => p.id), at: at(when),
  })),
})
/** Whoever it was to; Rachel, who has to say yes to the reels' Edit, hears of that one too. */
const toldTo = (t: Said, who: string) => t.to === who || who === 'Rachel'
const last = (t: Said) => t.says[t.says.length - 1][1]
const of = (code: string) => TALKS.map((t, i) => ({ t, i })).filter(x => x.t.doc === code).sort((a, b) => last(b.t).localeCompare(last(a.t)))

/** mkt_talk(). */
export function sampleTalk(code: string, me = 'Rachel'): Row {
  const head = isCampaign(code) ? sampleCampaign(code, me) : (sampleTask(code, me).project as Row)
  return {
    doc: { kind: isCampaign(code) ? 'campaign' : 'task', id: head.id, code, name: head.name ?? head.title }, user: `login-${sampleStaff(me)}`, me: sampleStaff(me),
    people: rowsOf(sampleBoard(me).team).map(p => ({ id: p.id, first: p.first, full: p.full, login: true })), threads: of(code).map(x => threadOf(x.t, x.i, me)),
  }
}

/** mkt_talk_counts(). */
export function sampleTalkCounts(me = 'Rachel'): Row {
  const open = TALKS.map((t, i) => ({ t, i })).filter(x => !x.t.done)
  const mine = open.filter(x => x.t.fresh && toldTo(x.t, me)).sort((a, b) => last(b.t).localeCompare(last(a.t)))
  return {
    rows: [...new Set(open.map(x => x.t.doc))].map((doc): Row => {
      const here = open.filter(x => x.t.doc === doc)
      return { doc, n: here.length, fresh: here.some(x => mine.includes(x)), one: here.length === 1 ? uuid(here[0].i + 1) : null }
    }),
    unread: mine.length,
    news: mine.length ? {
      thread: uuid(mine[0].i + 1), code: mine[0].t.doc, page: (sampleTalk(mine[0].t.doc, me).doc as Row).name, name: mine[0].t.name, who: mine[0].t.says[0][0], words: mine[0].t.says[0][2], at: at(last(mine[0].t)),
    } : null,
  }
}
