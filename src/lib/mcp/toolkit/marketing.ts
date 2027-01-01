import type { OnMonth } from '@/lib/marketing/bill-book'
import type { MktBoard, MktPerson, MktSub } from '@/lib/marketing/board'
import type { CalEvent } from '@/lib/marketing/calendar'
import type { MinutesField } from '@/lib/marketing/minutes'
import type { MinDoc, MinPart } from '@/lib/marketing/minutes-doc'
import type { MarketingLedger } from '@/lib/marketing/pool-ledger'
import type { MinutesDoc, ProductProjectPage } from '@/lib/marketing/project'
import type { SpaceLane, SpaceTask, WeekRow } from '@/lib/marketing/space-lanes'
import type { Stand } from '@/lib/marketing/stand'
import type { ProductDoc } from '@/lib/marketing/stories'
import type { SubProjectRow } from '@/lib/marketing/subsidiary'
import type { MktTaskPage } from '@/lib/marketing/task'
import type { TaskRow } from '@/lib/marketing/task-table'
import type { FormField, StageWork } from '@/lib/marketing/tasks'
import type { Mood } from '@/lib/marketing/tracking'
import { officeDay, officeTime, officeToday } from '@/lib/office-time'
import { opensPage } from '@/lib/page-tabs'
import { canDo } from '@/lib/permission-actions'
import { can } from '@/lib/permissions'
import type { User } from '@/types'
import { ToolProblem, choice, flag, listTool, month, needText, optionalDay, optionalMonth, text, tool, type PortalTool, type ToolContext } from '../tool'
import { STATEMENT_MONTHS, cashFlowAnswer, pnlAnswer, statementMonths } from './months'
import { finds, onPortal, r2, said, sum } from './shape'

/** Marketing's pages as tools (2026-12-25): each runs its page's own reader (lib/marketing/server.ts) and the model the page draws from. */

// ── Who ─────────────────────────────────────────────────────────────────────

const reads = (user: User) => canDo(user, 'marketing', 'view')
/** The manager's pages: Marketing · Manage. */
const manages = (user: User) => canDo(user, 'marketing', 'manage')
/** Performance's pages an AI asks for in one tool: each is open until its own box is unticked. Products has 2990's own tools (revenue/report.ts). */
const PERFORMANCE = { posts: '/marketing/performance/social', outlets: '/marketing/performance', ads: '/marketing/performance/ads' } as const

// ── What the answers share ──────────────────────────────────────────────────

const server = () => import('@/lib/marketing/server')

const PERSON = text('Somebody on Marketing\'s team, by name — or "me", for the person asking.')
const SUBSIDIARY = text('A subsidiary or client, by its name or code: Carres, 2990, HOUZS Century …')

const minute = (at: string | number | null | undefined) => (at ? officeTime(at).format('YYYY-MM-DD HH:mm') : null)
const dayOf = (at: string | null | undefined) => (at ? officeDay(at).format('YYYY-MM-DD') : null)
/** A long text's start: the rest is read on the page. */
const cut = (words: string | null | undefined, max = 1500) => (words && words.length > max ? `${words.slice(0, max)}…` : words || null)
/** By when: the day whoever has it now is held to; the plan's beside it, where it came to them late and theirs is a later one. */
const byWhen = (due: string | null | undefined, s: Pick<Stand, 'plan' | 'behind' | 'late'>) => ({ due, planned_for: s.plan, days_late: s.late || null, days_behind_the_plan: s.behind || null })
/** The portal's own words without their signs: "🔗 PIC" is PIC. */
const plain = (words: string) => words.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/gu, '').trim()
const amount = (n: number | null | undefined) => (n === null || n === undefined ? null : r2(n))
/** The portal writes a dash for nothing. */
const some = (words: string | null | undefined) => (words && words !== '—' ? words : null)

/** The one a name stands for: said whole, by some of its words, or inside what was asked ("Carres Sdn Bhd"). */
function named<T>(asked: string, all: readonly T[], names: (x: T) => readonly string[], what: string): T {
  const wanted = asked.trim().toLowerCase()
  const by = (fits: (name: string) => boolean) => all.filter(x => names(x).some(n => n && fits(n.toLowerCase())))
  const whole = by(n => n === wanted)
  const partly = whole.length ? whole : all.filter(x => finds(asked, ...names(x)))
  const found = partly.length ? partly : by(n => n.length > 3 && wanted.includes(n))
  if (found.length === 1) return found[0]
  const list = (found.length ? found : all).map(x => names(x)[0]).join(', ')
  throw new ToolProblem(found.length ? `Which ${what} is ${asked}: ${list}?` : `There is no ${what} ${asked}. It is one of: ${list || 'none yet'}.`)
}

export function personOf<P extends Pick<MktPerson, 'id' | 'full' | 'first'>>(board: { team: readonly P[]; me: string | null }, asked: string): P {
  if (!/^(me|mine|myself)$/i.test(asked)) return named(asked, board.team, p => [p.full, p.first], 'person on Marketing\'s team')
  const me = board.team.find(p => p.id === board.me)
  if (!me) throw new ToolProblem('This login is nobody on Marketing\'s team, so nothing there is its own. Name a person instead, or ask for everybody.')
  return me
}
export const subOf = (board: Pick<MktBoard, 'subs'>, asked: string): MktSub => named(asked, board.subs, s => [s.name, s.code], 'subsidiary or client')
/** For a list that knows its subsidiaries by name alone: the board knows their codes too. */
const askedSub = async (asked: string | undefined) => (asked ? subOf(await (await server()).readBoard(), asked) : null)

/** Everybody it names: the team, and whoever has left it. */
const everyone = (page: { team: readonly MktPerson[]; gone?: readonly MktPerson[] }): readonly MktPerson[] => [...page.team, ...(page.gone ?? [])]
const nameIn = (team: readonly MktPerson[]) => (id: string) => {
  const p = team.find(x => x.id === id)
  return p ? p.full || p.first : 'somebody who left'
}
/** …of what is still theirs to do: that they have left. */
const holderIn = (team: readonly MktPerson[]) => (id: string) => {
  const p = team.find(x => x.id === id)
  return `${nameIn(team)(id)}${p?.left === undefined ? '' : p.left ? ` (left ${p.left})` : ' (left)'}`
}

/** A table as somebody filled it in: a row's cells by their columns, the empty ones left out; a person picked in one, by name. */
function tableOf(team: readonly MktPerson[], cols: readonly string[], rows: readonly (readonly string[])[], most = 100): Record<string, string | number>[] {
  const nameOf = nameIn(team)
  const filled = rows.filter(r => r.some(c => c?.trim()))
  const row = (r: readonly string[]) => Object.fromEntries(r.flatMap((c, i): [string, string][] => (c?.trim() ? [[cols[i] || `Column ${i + 1}`, team.some(p => p.id === c) ? nameOf(c) : c]] : [])))
  return [...filled.slice(0, most).map(row), ...(filled.length > most ? [{ rows_not_listed: filled.length - most }] : [])]
}

/** The newest lines of a trail. The daily reminder of a late stage is counted, not told: a late task has little else on it. */
function trailOf(lines: readonly { at: string; action: string; text: string }[]) {
  const kept = lines.filter(l => l.action !== 'overdue')
  return {
    trail: kept.slice(0, 20).map(l => `${minute(l.at)} ${l.text}`),
    ...(kept.length > 20 ? { trail_lines_in_all: kept.length } : {}),
    ...(lines.length > kept.length ? { late_reminders_sent: lines.length - kept.length } : {}),
  }
}

// ── One project ─────────────────────────────────────────────────────────────

/** A product project's own Track ID (MKT-CAR-2610-007), as its page tells it from a task's. */
const PRODUCT_TRACK = /^MKT-[A-Z0-9]{2,6}-\d{4}-\d{3}$/

/** A project said by its title: the search's, else one whose title holds the words in any order. */
async function trackOf(ctx: ToolContext, asked: string): Promise<string> {
  const { mktSearchFromRow } = await import('@/lib/marketing/shell')
  const { data, error } = await ctx.db.rpc('mkt_search', { p_q: asked.slice(0, 60) })
  if (error) throw new Error(error.message)
  let hits: readonly { trackId: string; title: string }[] = mktSearchFromRow(data).projects
  if (!hits.length) hits = (await (await server()).readBoard()).projects.filter(p => finds(asked, p.title))
  const same = hits.filter(h => h.title.trim().toLowerCase() === asked.toLowerCase())
  const found = same.length ? same : hits
  if (found.length === 1) return found[0].trackId
  throw new ToolProblem(found.length ? `Which project: ${found.slice(0, 20).map(h => `${h.trackId} ${h.title}`).join('; ')}? Give its Track ID.`
    : `No project is called ${asked}. marketing_projects lists them with their Track IDs.`)
}

type Opened = { task: MktTaskPage; product: null } | { task: null; product: ProductProjectPage }
/** A project as its page opens it: by its Track ID or its id — here by its title too; a sub-task's own ID opens its task. */
export async function openProject(ctx: ToolContext, asked: string): Promise<Opened> {
  const { readProductProject, readTask } = await server()
  const { partOf } = await import('@/lib/marketing/work-list')
  const key = /^(MKT|TSK|RCR)-/i.test(asked) ? (partOf(asked)?.task ?? asked).toUpperCase() : /^[0-9a-f-]{36}$/i.test(asked) ? asked : await trackOf(ctx, asked)
  const task = PRODUCT_TRACK.test(key) ? null : await readTask(key)
  if (task && task.project.kind !== 'product') return { task, product: null }
  const product = await readProductProject(task?.project.id ?? key)
  if (!product) throw new ToolProblem(`There is no project ${asked}. marketing_projects lists them with their Track IDs.`)
  return { task: null, product }
}

/** A meeting minutes, field by field, as it was written. */
async function minutesOf(doc: MinutesDoc, team: readonly MktPerson[], status: string) {
  const [{ tableAnswer }, { attendeesOf, isPeriod, minutesMissing, unsignedOf }] = await Promise.all([import('@/lib/marketing/minutes'), import('@/lib/marketing/project')])
  const nameOf = nameIn(team)
  const { fields } = doc.template
  const answerOf = (f: MinutesField) => {
    const v = doc.vals[f.name]
    if (f.type === 'Table') {
      const { cols, rows } = tableAnswer(f, v)
      return tableOf(team, cols, rows)
    }
    if (Array.isArray(v)) return v.map(nameOf).join(', ')
    if (isPeriod(v)) return [v.from, v.to].filter(Boolean).join(' to ')
    if (typeof v === 'object' && 'files' in v) return v.files.map(x => x.name).join(', ')
    return typeof v === 'object' ? tableOf(team, v.cols ?? [], v.rows) : cut(v, 4000)
  }
  // Who attended and signed stands apart; the project is the one it is on.
  const written = fields.filter(f => !['Title', 'Signature', 'Project link'].includes(f.type) && !(f.type === 'People' && f.lock)).flatMap(f => {
    const answer = answerOf(f)
    return answer?.length ? [{ field: f.name, answer }] : []
  })
  return said({
    title: doc.title, status, template: `${doc.template.name} v${doc.template.version}`,
    attended: attendeesOf(fields, doc.vals).map(nameOf), signed_by: Object.keys(doc.signed).map(nameOf), waiting_to_sign: unsignedOf(doc).map(nameOf),
    written, meeting_notes: cut(doc.notes, 4000), still_empty: doc.status === 'completed' ? [] : minutesMissing(fields, doc.vals),
    completed: minute(doc.completedAt), completed_by: doc.completedBy,
  })
}
const MINUTES_STATE: Record<MinutesDoc['status'], string> = { draft: 'Draft', sent: 'Sent to the PIC', completed: 'Completed' }

/** So many sittings of what was changed on minutes after they were done. */
const SITTINGS = 30
/** Minutes that stand on their own (2026-12-27), section by section, as they were written; who signed them, and what was changed since. */
async function ownMinutesOf(d: MinDoc, status: string) {
  const [{ calledMinutes, cellOf, colKind, files, full, isFiles, isLines, missing, onlyFull, partName, signers, word }, { editWords }, { readMinutesEdits }] = await Promise.all([import('@/lib/marketing/minutes-doc'), import('@/lib/marketing/minutes-changes'), server()])
  const signs = d.status === 'completed' ? signers(d) : []
  const edits = d.edited ? await readMinutesEdits(d) : []
  const nameOf = (id: string) => d.names[id] || 'somebody who left'
  const answerOf = (p: MinPart) => {
    const v = d.vals[p.k]
    if (isFiles(p.t)) return files(v).map(f => f.name)
    if (p.t === 'people') return onlyFull(v).map(l => nameOf(l.id))
    if (p.t === 'decide') return onlyFull(v).map(l => l.c[0])
    if (isLines(p.t)) return onlyFull(v).map(l => Object.fromEntries(p.cols.flatMap((c, i) => { const now = cellOf(p, l, i, d.links.find(x => x.item === l.id)); return now.trim() ? [[c.name || `Column ${i + 1}`, colKind(c) === 'Person' ? nameOf(now) : now]] : [] })))
    return cut(word(v).replace('|', ' to '), 4000)
  }
  return said({
    id: d.code, title: calledMinutes(d.title), status, template: d.template.name, written_by: d.writer ? nameOf(d.writer) : null, attended: d.people.map(nameOf),
    linked_to: d.links.map(l => `${l.track} ${l.title}`), campaigns: d.camps.map(c => `${c.code} ${c.name}`),
    signed_by: signs.flatMap(x => (x.sign ? [`${x.sign.name}, ${minute(x.sign.at)}${x.before ? ' (before the last change)' : ''}`] : [])), was_there_and_did_not_sign: signs.flatMap(x => (x.sign || !x.staff || !x.login ? [] : [nameOf(x.staff)])),
    was_there_and_has_no_login: signs.flatMap(x => (x.sign || !x.staff || x.login ? [] : [nameOf(x.staff)])),
    written: d.parts.filter(p => full(d.vals[p.k])).map(p => ({ field: partName(p), answer: answerOf(p) })),
    changed_after_done: edits.slice(0, SITTINGS).map(e => ({ by: e.by, when: minute(e.at), changes: e.parts.map(p => { const [w, at] = [editWords(p), minute(p.at)]; return said({ section: p.name, when: at === minute(e.at) ? null : at, before: w.before, after: w.after }) }) })),
    still_empty: d.status === 'draft' ? missing(d).map(k => (k === 'people' ? 'People' : partName(d.parts.find(p => p.k === k) as MinPart))) : [],
  })
}

/** A look, no action: what the page would let the viewer press is not the answer's business. */
const LOOKS = { me: null, edit: false, approve: false, manage: false }
/** Accept, then start: where a stage or a sub-task stands, said to somebody who does not see its sign. */
const STANDS: Partial<Record<Stand['lane'], string>> = { new: 'Assigned, not accepted yet', todo: 'Accepted, not started yet', back: 'Changes requested', ok: 'Waiting for approval' }
const standWords = (s: Stand) => (s.own.says === 'Draft' ? 'Draft' : STANDS[s.lane] ?? s.own.says)

async function taskAnswer(page: MktTaskPage) {
  const [{ readTaskContents, readTaskFiles }, { approvalText, eventText, extraColsOf, seriesView }, { TASK_TYPES, tableRows }, { answerWords }, { lateDays }, { linkHost }, { picNames }, { minutesState }, { taskDoc }, { heldTo, subtaskStand }] = await Promise.all([
    server(), import('@/lib/marketing/task'), import('@/lib/marketing/tasks'), import('@/lib/marketing/options'), import('@/lib/marketing/flow'),
    import('@/lib/marketing/library'), import('@/lib/marketing/clients'), import('@/lib/marketing/task-minutes'), import('@/lib/marketing/task-doc'), import('@/lib/marketing/stand'),
  ])
  const { project: p } = page
  const team = everyone(page)
  const now = new Date()
  const [nameOf, holds] = [nameIn(team), holderIn(team)]
  // Where a link leads, never the address: some open a file to whoever holds them.
  const linkWords = (l: { url: string; label: string }) => (l.label ? `${l.label} (${linkHost(l.url)})` : linkHost(l.url))
  const pattern = p.kind === 'recurring' && !p.series
  const [files, contents] = await Promise.all([pattern ? [] : readTaskFiles(p.id), readTaskContents(p.id)])
  // The page's own model: what it draws of each stage is what is told here.
  const doc = taskDoc(page, LOOKS, now)
  const kind = p.kind === 'deliverable' ? `Deliverable${p.deliv && p.deliv.of > 1 ? `, ${p.deliv.n} of ${p.deliv.of}` : ''}`
    : [p.kind === 'quick' ? 'Quick task' : pattern ? 'Recurring task' : `Run ${p.run ?? ''} of a recurring task`, TASK_TYPES.find(t => t.key === p.qType)?.label].filter(Boolean).join(' · ')
  const at = doc.stages[doc.at]
  const nowWith = at ? (doc.sent ? at.log.filter(l => l.look === 'now').map(l => l.who).join(' ') : at.who) : null

  const answerOf = (f: FormField, work: StageWork) => {
    const v = work.vals[f.label]
    if (f.type === 'Table') return tableOf(team, [...(f.cols ?? []), ...extraColsOf(p, f)].map(c => c.name), tableRows(v))
    if (f.type === 'File') return [...work.files.filter(x => x.field === f.label).map(x => x.name), ...(typeof v === 'string' && v.trim() ? [linkWords({ url: v, label: '' })] : [])].join(', ')
    return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : cut(answerWords(v))
  }
  const answersOf = (form: readonly FormField[], work: StageWork) => form.filter(f => f.type !== 'Note').flatMap(f => {
    const answer = answerOf(f, work)
    return answer?.length ? [{ field: f.label, answer }] : []
  })
  const stages = page.stages.map((s, i) => {
    const is = doc.stages[i].at
    const day = heldTo(s)
    const given = s.submittedAt ?? s.doneAt
    return said({
      stage: s.idx + 1, name: s.name, state: is === 'done' ? 'Done' : is === 'next' ? 'Not started' : standWords(doc.stand), doing_it: s.owner ? (is === 'done' ? nameOf : holds)(s.owner) : doc.stages[i].who,
      approval: s.levels.length ? plain(approvalText(team, s)) : 'None', starts: s.startsOn, due: day, planned_for: day === s.dueOn ? null : s.dueOn, [p.everyDay ? 'days' : 'working_days']: s.sla,
      days_late: is === 'next' ? null : lateDays(day, is === 'done' && given ? new Date(given) : now) || null, days_behind_the_plan: is === 'now' ? doc.stand.behind || null : null,
      accepted: minute(s.acceptedAt), started: minute(s.startedAt), handed_in: minute(s.submittedAt), version: s.ver || null, finished: minute(s.doneAt),
      changes_asked: s.changes && is === 'now' ? said({ by: s.changes.by, reason: s.changes.reason, from_stage: s.changes.from }) : null,
      ...(is === 'next' ? {} : {
        answers: answersOf(s.form, s.work), notes: cut(s.work.notes),
        files: s.work.files.filter(f => !f.field).map(f => f.name), links: s.work.links.map(linkWords),
      }),
    })
  })
  const subtasks = page.subtasks.map(t => {
    const stand = subtaskStand(t, now)
    return said({
      track_id: t.code, subtask: t.title, for_field: t.field, stage: page.stages.find(s => s.idx === t.stage)?.name, doing_it: (t.status === 'approved' ? nameOf : holds)(t.assignee), ...byWhen(heldTo(t), stand),
      status: t.status === 'ready' ? 'Delivered, waiting for its review' : standWords(stand), times_returned: t.returns || null,
      why_returned: t.status === 'revising' ? page.events.filter(e => e.action === 'delivery returned' && e.data?.subtask === t.id).at(-1)?.reason : null,
      delivered: t.delivery ? [...t.delivery.files.map(f => f.name), ...t.delivery.links.map(linkWords)] : [], delivery_note: cut(t.delivery?.note),
    })
  })
  const series = seriesView(page, now)
  // The runs around today: a daily task has hundreds.
  const runs = [...(page.series?.runs ?? [])].sort((a, b) => a.run - b.run)
  const ahead = runs.findIndex(r => (r.startsOn ?? '') > page.today)
  const near = runs.slice(Math.max(0, (ahead < 0 ? runs.length : ahead) - 10)).slice(0, 20)

  return said({
    track_id: p.trackId, title: p.title, kind, subsidiary: page.sub?.name, status: standWords(doc.stand), days_late: doc.stand.late || null, days_behind_the_plan: doc.stand.behind || null, now_with: some(nowWith), owner: p.owner ? nameOf(p.owner) : p.createdBy,
    pic_asked_for: doc.asked ? `${doc.asked.says}: ${doc.asked.why}` : null,
    in_charge: (p.inCharge ?? []).map(holds).join(', ') || null, days_counted: p.everyDay ? 'Every day, weekends too' : null,
    pic: picNames(p.pic, p.pic2), part_of: p.parentProject ? `${p.parentProject.trackId} ${p.parentProject.title}` : null, opened_from: p.source ? `${p.source.trackId} ${p.source.title}` : null,
    workflow: p.wf ? `${p.wf.category} · ${p.wf.tname} v${p.wf.version}` : null, opened: dayOf(p.createdAt), starts: p.startsOn, due: doc.due || null, finished: dayOf(p.doneAt),
    what_to_do: page.minutes ? null : cut(p.brief, 4000), stages, subtasks,
    repeats: series ? said({
      track_id: series.trackId, rule: series.rule, period: series.period, status: series.status, runs_in_all: runs.length,
      runs: near.map(r => said({ run: r.run, track_id: r.trackId, opens: r.startsOn, due: r.dueOn, status: standWords(series.runs.find(x => x.id === r.id)!.stand) })),
    }) : null,
    library_files: files.map(f => `${f.name} (${f.folder})`), contents: contents.map(c => said({ id: c.code, title: c.title, stage: c.overall, day: c.day, post_link: c.postLink })),
    posted: Object.entries(p.posted).map(([k, m]) => ({ post: k.slice(k.indexOf(':') + 1), by: m.name, at: minute(m.at), link: m.link })),
    free_space: cut(p.free.filter(b => b.type !== 'divider' && b.text.trim()).map(b => (b.type === 'check' ? `${b.done ? '[done]' : '[to do]'} ${b.text}` : b.text)).join('\n'), 4000),
    minutes: page.minutes ? await minutesOf(page.minutes, team, minutesState(page.minutes, nameOf, p.picMinutes).label) : null,
    ...trailOf(page.events.filter(e => e.action !== 'free').map(e => ({ at: e.at, action: e.action, text: plain(eventText(e, page)) })).reverse()),
  })
}

async function productAnswer(page: ProductProjectPage) {
  const [{ bothWaiting, campaignLine, deliverableProgress, deliverableState, productEventText, productStatus, runsLine }, { projectBillWords }, { picNames }, { heldTo }] = await Promise.all([
    import('@/lib/marketing/project'), import('@/lib/marketing/billing'), import('@/lib/marketing/clients'), import('@/lib/marketing/stand'),
  ])
  const p = page.project
  const made = deliverableProgress(page.deliverables)
  return said({
    track_id: p.track, title: p.title, kind: 'Product project', subsidiary: page.sub?.name, status: productStatus(p.status).label, owner: p.ownerName, pic: picNames(p.pic, p.pic2),
    product: p.product ? said({ name: p.product.name, version: p.product.version, sold: p.product.kind === 'recurring' ? 'Every month' : 'Once', includes: p.product.note }) : null,
    opened: dayOf(p.createdAt), opened_from: p.source ? `${p.source.trackId} ${p.source.title}` : null,
    sent_to_pic: minute(p.linkSentAt), waiting_for: bothWaiting(page),
    pic_answer: p.picReply ? said({ answer: p.picReply.decision === 'approved' ? 'Approved' : 'Asked for changes', by: p.picReply.name, reason: p.picReply.reason, at: minute(p.picReply.at) }) : null,
    started_before_approval: p.override ? said({ by: p.override.by, reason: p.override.reason, at: minute(p.override.at) }) : null,
    campaign: p.campaign ? { from: p.campaign.from, until: p.campaign.until, now: campaignLine(p.campaign, page.today).text } : null,
    monthly_work: p.runs ? runsLine(p.runs, p.status === 'paused') : null,
    deliverables_done: made.all ? `${made.done} of ${made.all}` : null,
    deliverables: page.deliverables.slice(0, 80).map(d => said({
      track_id: d.trackId, title: d.title, status: deliverableState(d, everyone(page), page.today).label, starts: d.startsOn, due: (d.stage && heldTo(d.stage)) ?? d.dueOn, finished: dayOf(d.doneAt),
    })),
    deliverables_not_listed: Math.max(0, page.deliverables.length - 80) || null,
    // The database hands the amount to a manager alone.
    billing: page.bill && p.product ? said({ amount: page.bill.amount, when: projectBillWords(p.product.kind, page.bill, p.status) }) : null,
    minutes: await Promise.all(page.minutes.map(m => minutesOf(m, everyone(page), MINUTES_STATE[m.status]))),
    ...trailOf(page.trail.map(e => ({ at: e.at, action: e.action, text: plain(productEventText(e, p.product)) }))),
  })
}

/** The page's Formal log, newest first, a line a record. */
async function formalLog(ctx: ToolContext, project: string) {
  const { auditRows, projectLogFromRow } = await import('@/lib/marketing/audit')
  const { data, error } = await ctx.db.rpc('mkt_project_log', { p_project: project })
  if (error) throw new Error(error.message)
  const log = projectLogFromRow(data)
  const reminders = new Set(log?.rows.filter(e => e.action === 'overdue').map(e => e.id))
  const rows = (log ? auditRows(log) : []).filter(r => !reminders.has(r.id)).reverse()
  return { records: rows.length, newest: rows.slice(0, 200).map(r => [`#${r.no}`, minute(r.at), r.actor, r.action, r.stage, r.fromTo, r.reason, r.version].filter(some).join(' · ')) }
}

/** A project as the lists say it. */
function projectRowsOf(board: MktBoard, lateDays: (due: string, now: Date) => number, picNames: (pic: string | null, pic2?: string | null) => string) {
  const now = new Date()
  const byId = new Map(board.projects.map(p => [p.id, p]))
  return (r: SubProjectRow) => {
    const p = byId.get(r.id)
    const parent = r.parent ? byId.get(r.parent) : undefined
    return said({
      track_id: r.trackId, title: r.title, kind: r.kindLabel, subsidiary: r.sub?.name, status: r.label, stage: some(r.stage), now_with: some(r.who), owner: some(r.owner),
      due: r.due, days_late: r.label.startsWith('Overdue') && r.due ? lateDays(r.due, now) || null : null, stages_done: r.total ? `${r.done} of ${r.total}` : null,
      starts: p?.startsOn, project_due: p?.dueOn !== r.due ? p?.dueOn : null, finished: dayOf(p?.doneAt), pic: picNames(p?.pic ?? null),
      campaign: p?.campaign ? `${p.campaign.from} to ${p.campaign.until}` : null, part_of: parent ? `${parent.trackId} ${parent.title}` : null,
    })
  }
}

// ── Tasks, the calendar, projects ───────────────────────────────────────────

const TASK_STATES = {
  late: (r: TaskRow) => r.late > 0,
  waiting_for_approval: (r: TaskRow) => r.tone === 'waiting',
  changes_requested: (r: TaskRow) => r.tone === 'red',
  in_progress: (r: TaskRow) => r.tone === 'progress',
  not_started: (r: TaskRow) => r.tone === 'draft',
}
/** One person's own lists, as My Space keeps them. */
const LIST_OF = { running: 'mine', given_out: 'assigned', waiting_on_others: 'pending' } as const

const CALENDAR_KINDS = { stages: 'due', posts: 'post', shoots_and_meetings: 'meet', ads_and_reports: 'ads' } as const
/** What stands on a day of the calendar, as the answer says it. */
type OnDay = Pick<CalEvent, 'kind' | 'day' | 'title' | 'line2' | 'trackId' | 'sub' | 'people' | 'who' | 'label' | 'tone' | 'kindLabel' | 'postLink'>

/** My Space's lanes as its page draws them (lib/marketing/space-lanes.ts): what each task needs, who has it. */
async function lanesOfSpace(tasks: readonly SpaceTask[], me: string, board: MktBoard, month: string | undefined, now: Date) {
  const [{ aheadOf, cardOf, dayOf: doneOn, facesOf, hasIt, inMonth, isTheirs, lanesOf, monthAt, monthsTo, SPACE_LANES, standNow, weekBoard }, { goneMates, mktMates }] = await Promise.all([import('@/lib/marketing/space-lanes'), import('@/lib/marketing/work-list')])
  const faces = facesOf([...goneMates(board), ...mktMates(board)])
  const at = monthAt(board.today, month ? monthsTo(month, board.today) : 0)
  const all = lanesOf(tasks, me, now)
  const shown = inMonth(all, at)
  const row = (t: SpaceTask, lane: SpaceLane) => {
    const stand = standNow(t, now)
    const card = cardOf(t, lane, me, faces, now)
    const over = lane === 'done'
    return said({
      track_id: t.row.code, title: t.row.name, subtask_of: t.over, subsidiary: t.row.co?.name, stage: over ? null : t.stages[t.at]?.name, ...byWhen(over ? null : t.stages[t.at]?.due, stand),
      not_accepted_in_4_working_hours: (stand.sign === 'late' && !stand.late) || null, changes_asked: t.lane === 'back' || null, came: lane === 'new' ? minute(t.came) : null, from: card.from?.name,
      with: isTheirs(lane) ? hasIt(t, faces).name : null, all_due: lane === 'charge' ? t.stages.at(-1)?.plan : null, finished: lane === 'done' ? doneOn(t, lane) : null,
      next_step: card.act?.says, still_to_fill_in: lane === 'way' ? t.missing.filter(x => x !== '…') : null, sub_tasks_not_approved: lane === 'way' ? t.open || null : null,
    })
  }
  const week = month ? undefined : weekBoard(tasks, me, at, board.today, now, faces).weeks.find(w => w.here)
  const line = (r: WeekRow) => said({ track_id: r.turn.t.row.code, title: r.turn.t.row.name, stage: r.stage, due: r.turn.t.stages[r.turn.i].due, state: r.sign, late: r.late || null })
  return {
    month: at.month, counts: Object.fromEntries(SPACE_LANES.map(l => [l.name, shown[l.key].length])), ...said({ accepted_for_later_months: aheadOf(all, at) || null }),
    lanes: Object.fromEntries(SPACE_LANES.filter(l => shown[l.key].length).map(l => [l.name, shown[l.key].map(t => row(t, l.key))])),
    ...(week ? { this_week: { from: week.from, to: week.to, to_do: week.todo.map(line), done: week.done.map(line) } } : {}),
  }
}

const WORK: readonly PortalTool[] = [
  listTool({
    name: 'marketing_tasks',
    title: 'Work List',
    area: 'Marketing',
    about: 'Marketing\'s tasks and sub-tasks running now, the longest due first: the stage each is at, who is doing it, who is in charge of it, who it waits for, its due date and how many days late it is — a due date is one\'s own: planned_for is the plan\'s, where the stage came to them late. For one person: what is on them, what they gave out, what they wait on. Finished tasks with show = done.',
    also: 'my tasks to do todo task assigned pending overdue late deadline approval changes finished completed who is doing what person in charge pic between two dates',
    pages: ['/marketing/projects'],
    may: reads,
    input: {
      show: choice('running: every task on now; with a person, what is on them (to do or to approve). given_out: what the person gave to others. waiting_on_others: what the person is on and somebody else has now. done: finished tasks, the latest first.',
        ['running', 'given_out', 'waiting_on_others', 'done'], 'running'),
      person: PERSON,
      subsidiary: SUBSIDIARY,
      status: choice('Only the tasks in this state.', ['any', 'late', 'waiting_for_approval', 'changes_requested', 'in_progress', 'not_started'], 'any'),
      from: optionalDay('Due on this day or later (done: finished).'),
      to: optionalDay('Due on this day or earlier (done: finished).'),
      search: text('Words in the task, its stage, its Track ID, who does it or who is in charge of it.'),
    },
    async run(a, ctx) {
      const [{ readBoard, readDoneTasks }, { findTasks, runningTasks, sortTasks, taskTable }] = await Promise.all([server(), import('@/lib/marketing/task-table')])
      const done = a.show === 'done'
      const [board, finished] = await Promise.all([readBoard(), done ? readDoneTasks(false) : []])
      const asked = a.person ?? (a.show === 'given_out' || a.show === 'waiting_on_others' ? 'me' : undefined)
      const person = asked ? personOf({ ...board, team: everyone(board) }, asked) : null
      const mine = !!person && person.id === board.me
      const now = new Date()
      let rows: TaskRow[]
      if (a.show === 'done') rows = finished.filter(r => !person || (mine ? r.mine : r.status === 'Done' && r.assignee?.name === person.full))
      else {
        // Somebody else's list is said as anybody reads it: "Needs your approval" would be theirs, not the asker's.
        rows = runningTasks(person && !mine ? { ...board, me: null } : board, now)
        if (person) {
          const theirs = new Set(taskTable({ ...board, me: person.id }, now)[LIST_OF[a.show]].map(r => r.key))
          rows = rows.filter(r => theirs.has(r.key))
        }
      }
      const sub = a.subsidiary ? subOf(board, a.subsidiary) : null
      const kept = findTasks(rows, a.search ?? '', sub?.name ?? '').filter(r => (!a.from || (r.due ?? '') >= a.from) && (!a.to || (!!r.due && r.due <= a.to)))
      return {
        today: board.today, ...said({ person: person?.full, subsidiary: sub?.name }),
        ...(done ? {} : { counts: { running: kept.length, ...Object.fromEntries(Object.entries(TASK_STATES).map(([k, is]) => [k, kept.filter(is).length])) } }),
        rows: sortTasks(a.status === 'any' || done ? kept : kept.filter(TASK_STATES[a.status]), 'due', done).map(r => said({
          track_id: r.trackId, task: r.title, ...(r.key.startsWith('sub:') ? { subtask_of: r.detail } : { stage: done && r.detail === r.trackId ? null : r.detail }), subsidiary: some(r.project), status: r.status,
          ...(done ? { opened_by: r.assignee?.name, finished: r.due } : { doing_it: r.assignee?.name ?? 'Nobody yet', in_charge: r.charge.join(', ') || null, ...byWhen(r.due, r) }),
        })),
        ...onPortal(ctx, '/marketing/projects'),
      }
    },
  }),
  listTool({
    name: 'marketing_calendar',
    title: 'Calendar',
    area: 'Marketing',
    about: 'What is on Marketing\'s calendar between two days, day by day: stages and sub-tasks due, the runs of a recurring task still to come, posts, shoot days, meetings and the dates their minutes set, ads going live or ending and Ads report days — each with whose it is and whether it is done or overdue — and the campaigns running then, the public holidays and the companies\' key dates.',
    also: 'schedule deadlines due this week next week post day posting shoot meeting event holiday key date campaign running',
    pages: ['/marketing/calendar'],
    may: reads,
    input: {
      from: optionalDay('First day. The first of this month when left out.'),
      to: optionalDay('Last day, at most 400 days on. The end of that month when left out.'),
      kind: choice('Only this kind of date.', ['all', 'stages', 'posts', 'shoots_and_meetings', 'ads_and_reports'], 'all'),
      person: PERSON,
      subsidiary: SUBSIDIARY,
      open_only: flag('Leave out what is done.'),
      search: text('Words in the task, its stage or its Track ID.'),
    },
    async run(a, ctx) {
      const [{ readBoard, readCalendar, readCampaigns, readMinutesList }, { ALL_LAYERS, calendarEvents, passes }, { addDays, addMonths, daysBetween, shortDay }, { namedDays }, { heldTo, subtaskStand }] = await Promise.all([
        server(), import('@/lib/marketing/calendar'), import('@/lib/marketing/board'), import('@/lib/marketing/cal-days'), import('@/lib/marketing/stand'),
      ])
      const from = a.from ?? `${(a.to ?? ctx.today).slice(0, 7)}-01`
      const to = a.to ?? addDays(addMonths(from, 1), -1)
      if (from > to) throw new ToolProblem('from is after to.')
      if (daysBetween(from, to) > 400) throw new ToolProblem('The calendar answers 400 days at a time. Ask for a shorter period.')
      const [board, beside, minutes, camps] = await Promise.all([readBoard({ from, to }), readCalendar({ from, to }), readMinutesList(), readCampaigns({ from, until: to })])
      const person = a.person ? personOf({ ...board, team: everyone(board) }, a.person) : null
      const sub = a.subsidiary ? subOf(board, a.subsidiary) : null
      const now = new Date()
      const task = new Map(board.projects.filter(p => p.status !== 'cancelled').map(p => [p.id, p]))
      const whose = (id: string | null) => board.subs.find(s => s.id === id) ?? null
      const all: OnDay[] = [
        // A run to come stands on the day it is due, as on the page.
        ...calendarEvents(board).map((e): OnDay => (e.due ? { ...e, day: e.due, line2: `${e.line2.replace(' opens', '')} · opens ${shortDay(e.day)}` } : e)),
        ...board.subtasks.flatMap((t): OnDay[] => {
          const of = task.get(t.project)
          const day = heldTo(t)
          if (!of || !day) return []
          const stand = subtaskStand(t, now)
          return [{
            kind: 'due', day, title: t.title, line2: `Sub-task of ${of.title}`, trackId: t.code, sub: whose(of.sub), people: [t.assignee], who: '',
            label: standWords(stand), tone: t.status === 'approved' ? 'done' : stand.late ? 'red' : 'waiting', kindLabel: 'Sub-task',
          }]
        }),
        ...beside.dates.flatMap((d): OnDay[] => minutes.rows.filter(m => m.id === d.id).map(m => (
          { kind: 'meet', day: d.day, title: m.title, line2: d.name, trackId: m.code, sub: whose(sub && m.subs.includes(sub.id) ? sub.id : m.subs[0] ?? null), people: d.people, who: '', label: '', tone: 'meet', kindLabel: 'Meeting minutes' }))),
      ]
      const layers = a.kind === 'all' ? ALL_LAYERS : { post: false, due: false, meet: false, ads: false, [CALENDAR_KINDS[a.kind]]: true }
      const dates = all.filter(e => e.day >= from && e.day <= to && passes(e, { layers, subs: sub ? [sub.id] : [], who: person?.id ?? null })
        && finds(a.search, e.title, e.line2, e.trackId, e.who, e.sub?.name)).sort((x, y) => x.day.localeCompare(y.day))
      const running = a.kind === 'all' ? camps.rows.filter(c => (!sub || c.co.code === sub.code) && finds(a.search, c.name, c.code, c.co.name)) : []
      const named = namedDays(beside, board.subs, from, to).filter(d => !d.co || !sub || d.co.code === sub.code)
      const nameOf = nameIn(everyone(board))
      return {
        from, to, ...said({ person: person?.full, subsidiary: sub?.name }),
        counts: { dates: dates.length, done: dates.filter(e => e.tone === 'done').length, overdue: dates.filter(e => e.tone === 'red').length },
        ...said({
          campaigns: running.map(c => ({ id: c.code, campaign: c.name, subsidiary: c.co.name, from: c.from, until: c.until })),
          public_holidays: named.filter(d => !d.co).map(({ day, name }) => ({ day, name })),
          key_dates: named.flatMap(({ day, name, co }) => (co ? [{ day, name, subsidiary: co.name }] : [])),
        }),
        rows: dates.filter(e => !a.open_only || e.tone !== 'done').map(e => said({
          day: e.day, task: e.title, what: e.line2, kind: e.kindLabel, subsidiary: e.sub?.name, who: e.people.map(nameOf).join(', '), status: e.who ? e.label.replace(` · ${e.who}`, '') : e.label, track_id: e.trackId, post_link: e.postLink,
        })),
        ...onPortal(ctx, '/marketing/calendar', { d: from, view: 'days', who: person?.id }),
      }
    },
  }),
  tool({
    name: 'marketing_month',
    title: 'The month\'s posts and workload',
    area: 'Marketing',
    about: 'Marketing\'s month at a glance: how many of this month\'s posts are out, what needs attention and why, and the workload — the working days a month\'s stages take, week by week, by person and by kind of work, against the days those people have.',
    also: 'workload capacity overloaded busy busiest who is overloaded posts progress needs attention at risk',
    pages: ['/marketing/calendar'],
    may: reads,
    input: { month: month('The month whose workload is asked, YYYY-MM. This month when left out.') },
    async run(a, ctx) {
      const [{ readBoard }, { calendarEvents, readWindow }, { projectOf, taskPaths }, { DASH_STATES, DASH_WORDS, dashOf }, { stageDays, WEEK_DAYS, weekRange, workloadOf, workOf }] = await Promise.all([
        server(), import('@/lib/marketing/calendar'), import('@/lib/marketing/calendar-cards'), import('@/lib/marketing/dash'), import('@/lib/marketing/plan-weeks'),
      ])
      const first = `${a.month}-01`
      const board = await readBoard(readWindow(first))
      const events = calendarEvents(board)
      const dash = a.month === ctx.month ? dashOf(events, taskPaths(board, new Set(events.map(projectOf))), board.today) : null
      const load = workloadOf(first, workOf(events, stageDays(board)), nameIn(everyone(board)))
      const byWeek = (cells: readonly { days: number }[]) => Object.fromEntries(cells.flatMap((c, i) => (c.days ? [[weekRange(load.weeks[i]), c.days]] : [])))
      return {
        ...(dash ? {
          posts_this_month: Object.fromEntries(DASH_STATES.map(s => [DASH_WORDS[s].toLowerCase().replace(/ /g, '_'), dash.posts.filter(p => p.state === s).length])),
          posts_by_subsidiary: dash.rows.map(r => ({ subsidiary: r.sub?.name ?? 'None', posts: r.posts.map(p => said({ track_id: p.track, title: p.title, state: DASH_WORDS[p.state], day: p.day, late: p.late || null })) })),
          needs_attention: dash.alerts.map(x => said({ track_id: x.track, title: x.title, subsidiary: x.sub?.name, late: x.late || null, why: x.words })),
        } : {}),
        workload: {
          month: a.month, working_days_of_work: load.total, working_days_they_have: load.people ? load.room : 0, people_with_work: load.people, days_a_person_has_a_week: WEEK_DAYS,
          by_week: load.weeks.map((w, i) => ({ week: weekRange(w), days: load.byWeek[i].days, stages: load.byWeek[i].tasks })),
          by_person: load.persons.map(p => said({
            person: p.name, days: p.total.days, stages: p.total.tasks, days_by_week: byWeek(p.cells),
            over_their_days_in: p.key ? p.cells.flatMap((c, i) => (c.days > WEEK_DAYS ? [weekRange(load.weeks[i])] : [])) : [],
          })),
          by_kind_of_work: load.kinds.filter(k => k.total.days).map(k => ({ kind: k.name, days: k.total.days, stages: k.total.tasks, share_percent: k.share })),
        },
        ...onPortal(ctx, '/marketing/calendar', { d: first, view: 'full' }),
      }
    },
  }),
  listTool({
    name: 'marketing_projects',
    title: 'Projects',
    area: 'Marketing',
    about: 'Marketing\'s projects, quick tasks, recurring runs and deliverables: status, the stage each is at and with whom, its owner, PIC, dates and how many of its stages are done. Open ones by default; by subsidiary, person or words.',
    also: 'project list status pic progress open done paused campaign deliverable quick task recurring job',
    pages: ['/marketing/projects'],
    may: reads,
    input: {
      show: choice('open, done (the last 60 days) or all.', ['open', 'done', 'all'], 'open'),
      subsidiary: SUBSIDIARY,
      person: text('Somebody on Marketing\'s team, by name or "me": the projects they own, or whose stage now is theirs.'),
      late: flag('Only the ones past their due date.'),
      search: text('Words in the title or the Track ID.'),
    },
    async run(a, ctx) {
      const [{ readBoard }, { subProjects }, { indexBoard }, { picNames }, { lateDays }] = await Promise.all([
        server(), import('@/lib/marketing/subsidiary'), import('@/lib/marketing/board'), import('@/lib/marketing/clients'), import('@/lib/marketing/flow'),
      ])
      const board = await readBoard()
      const sub = a.subsidiary ? subOf(board, a.subsidiary) : null
      const person = a.person ? personOf({ ...board, team: everyone(board) }, a.person) : null
      const ix = indexBoard(board)
      const theirs = person && new Set(board.projects.filter(p => p.owner === person.id || ix.stagesOf(p.id).some(s => s.idx === p.cur && s.owner === person.id)).map(p => p.id))
      const all = (sub ? [sub] : board.subs).flatMap(s => subProjects(board, s.id)).filter(r => (!theirs || theirs.has(r.id)) && finds(a.search, r.trackId, r.title))
        .sort((x, y) => Number(y.open) - Number(x.open) || y.updatedAt.localeCompare(x.updatedAt))
      const late = (r: SubProjectRow) => r.label.startsWith('Overdue')
      return {
        ...said({ subsidiary: sub?.name, person: person?.full }),
        counts: { open: all.filter(r => r.open).length, late: all.filter(late).length, done_or_cancelled: all.filter(r => !r.open).length },
        ...(a.show === 'open' ? {} : { note: 'Finished ones are here for 60 days; marketing_tasks with show = done has every finished task.' }),
        rows: all.filter(r => (a.show === 'all' || r.open === (a.show === 'open')) && (!a.late || late(r))).map(projectRowsOf(board, lateDays, picNames)),
        ...onPortal(ctx, '/marketing/projects', { sub: sub?.code, q: a.search }),
      }
    },
  }),
  tool({
    name: 'marketing_project',
    title: 'Project',
    area: 'Marketing',
    about: 'One project, task, recurring task or deliverable, whole: every stage with who does it, who approves it, its dates and what was filled in, the subtasks, files by name, its meeting minutes, the PIC\'s answer, a product project\'s deliverables, and what happened on it.',
    also: 'task detail stage stages progress who approved history audit trail formal log minutes requirements brief files deliverables track id',
    pages: ['/marketing/projects/[id]'],
    may: reads,
    input: {
      project: needText('Its Track ID (TSK-CAR-2612-001), or its title.'),
      whole_log: flag('Its formal log too: up to 200 records, the newest first.'),
    },
    async run(a, ctx) {
      const { task, product } = await openProject(ctx, a.project)
      const { auditExportHref, NO_AUDIT_FILTER } = await import('@/lib/marketing/audit')
      const [id, track] = task ? [task.project.id, task.project.trackId] : [product.project.id, product.project.track]
      const [answer, log] = await Promise.all([task ? taskAnswer(task) : productAnswer(product), a.whole_log ? formalLog(ctx, id) : null])
      return {
        ...answer, ...(log ? { formal_log: log } : {}),
        ...onPortal(ctx, `/marketing/projects/${encodeURIComponent(track)}`),
        formal_log_files: { pdf: ctx.link(auditExportHref(id, 'pdf', NO_AUDIT_FILTER)), csv: ctx.link(auditExportHref(id, 'csv', NO_AUDIT_FILTER)) },
      }
    },
  }),
  listTool({
    name: 'marketing_campaigns',
    title: 'Campaigns',
    area: 'Marketing',
    about: 'Marketing\'s campaigns — promotions, launches, fairs, festive and branding: whose it is, its theme, on which products, what the customer gets (discount, gift, voucher) and from when to when. Those running or still to come by default; by subsidiary, by days, by words.',
    also: 'campaign promotion promo offer discount voucher gift launch fair booth roadshow festive raya cny christmas sale until when period',
    pages: ['/marketing/campaigns/[id]', '/marketing/projects'],
    may: reads,
    input: {
      show: choice('open (running or still to come), running, ended or all.', ['open', 'running', 'ended', 'all'], 'open'),
      subsidiary: SUBSIDIARY,
      from: optionalDay('Campaigns that run on this day or later. With a day given, ended ones count too.'),
      to: optionalDay('Campaigns that run on this day or earlier.'),
      search: text('Words in its name, ID, theme, products or offers.'),
    },
    async run(a, ctx) {
      const [{ readCampaigns }, { campFinds, campLength, campStand, kindOf, offersOf, offerWords }] = await Promise.all([server(), import('@/lib/marketing/campaigns')])
      if (a.from && a.to && a.from > a.to) throw new ToolProblem('from is after to.')
      const [list, sub] = await Promise.all([readCampaigns({ from: a.from, until: a.to }), askedSub(a.subsidiary)])
      const days = !!a.from || !!a.to
      const fits = { open: days ? ['Planned', 'Running', 'Ended'] : ['Planned', 'Running'], running: ['Running'], ended: ['Ended'], all: ['Planned', 'Running', 'Ended'] }[a.show]
      const rows = list.rows.map(c => ({ c, status: campStand(c, list.today || ctx.today).own.says }))
        .filter(({ c, status }) => fits.includes(status) && (!sub || c.co.code === sub.code) && finds(a.search, c.name, c.co.name, campFinds(c)))
        .sort((x, y) => Number(x.status === 'Ended') - Number(y.status === 'Ended') || x.c.from.localeCompare(y.c.from))
      return {
        today: list.today || ctx.today, ...said({ subsidiary: sub?.name }),
        note: 'What Marketing planned: a price, a voucher or a gift that works at the till is made in the POS.',
        rows: rows.map(({ c, status }) => said({
          id: c.code, campaign: c.name, subsidiary: c.co.name, type: kindOf(c.kind).name, status, from: c.from, until: c.until, days: campLength(c), theme: c.theme,
          products: c.products.map(p => p.name), what_the_customer_gets: offersOf(c).map(offerWords), tasks: c.tasks.length || null, made_by: c.by,
        })),
        ...onPortal(ctx, '/marketing/projects'),
      }
    },
  }),
  tool({
    name: 'marketing_campaign',
    title: 'Campaign',
    area: 'Marketing',
    about: 'One campaign, whole: whose it is, its type, theme, products, what the customer gets, its days, photos and files by name, and the tasks made for it with who has each and by when.',
    also: 'campaign promotion offer details voucher value stock products period tasks photos cmp',
    pages: ['/marketing/campaigns/[id]'],
    may: reads,
    input: { campaign: needText('Its ID (CMP-CAR-2612-001), or its name.') },
    async run(a, ctx) {
      const [{ readCampaign, readCampaigns }, { aiReads, campHref, campLine }] = await Promise.all([server(), import('@/lib/marketing/campaigns')])
      const asked = a.campaign
      const key = /^CMP-/i.test(asked) || /^[0-9a-f-]{36}$/i.test(asked) ? asked : named(asked, (await readCampaigns()).rows, c => [`${c.name} (${c.co.name}, ${c.code})`, c.name], 'campaign').code
      const doc = await readCampaign(key)
      if (!doc) throw new ToolProblem(`There is no campaign ${asked}. marketing_campaigns lists them with their IDs.`)
      const now = new Date()
      // The page's own What AI reads, said field by field; what is empty is said to be empty.
      const read = aiReads(doc, now).filter(r => r.k !== 'Tasks')
      return {
        today: doc.today, ...Object.fromEntries(read.filter(r => r.lines.length).map(r => [r.k.toLowerCase(), r.lines.length > 1 ? r.lines : r.lines[0]])),
        ...said({ nothing_written_for: read.filter(r => !r.lines.length).map(r => r.k) }),
        from: doc.from, until: doc.until, made_by: doc.by, made: dayOf(doc.madeAt),
        tasks: doc.tasks.map(t => campLine(t, now)).map(l => said({ track_id: l.code, task: l.name, status: l.done ? 'Done' : standWords(l.stand), stage: l.stage, doing_it: l.who, [l.done ? 'finished' : 'due']: l.due, days_late: l.stand.late || null })),
        note: 'What Marketing planned: a price, a voucher or a gift that works at the till is made in the POS.',
        ...onPortal(ctx, campHref(doc.code)),
      }
    },
  }),
  tool({
    name: 'marketing_comments',
    title: 'Comments',
    area: 'Marketing',
    about: 'What people said on a task, a sub-task, a campaign or meeting minutes: each conversation with the part it stands on, the words it quotes, who said what and when, and whether it is still open.',
    also: 'comment comments reply remark feedback said conversation discussion thread open resolved question answered photo artwork',
    pages: ['/marketing/projects/[id]', '/marketing/campaigns/[id]'],
    may: reads,
    input: {
      page: needText('The ID of a task (TSK-CAR-2612-014), a sub-task (TSK-CAR-2612-014-S1), a campaign (CMP-CAR-2612-001) or minutes (MIN-2612-004) — or a task\'s title.'),
      show: choice('open, resolved or all.', ['open', 'resolved', 'all'], 'all'),
    },
    async run(a, ctx) {
      const [{ readTalkOf }, { talkHref, talkName }, { saidPlain }] = await Promise.all([server(), import('@/lib/marketing/talk'), import('@/lib/marketing/things')])
      const doc = await readTalkOf(/^[A-Z]{3}-[A-Z0-9-]+$/i.test(a.page) || /^[0-9a-f-]{36}$/i.test(a.page) ? a.page : await trackOf(ctx, a.page))
      if (!doc) throw new ToolProblem(`There is no page ${a.page}. marketing_projects and marketing_campaigns list them with their IDs.`)
      const open = doc.threads.filter(t => !t.doneAt)
      return {
        id: doc.code, page: doc.name, open: open.length, resolved: doc.threads.length - open.length,
        conversations: doc.threads.filter(t => a.show === 'all' || (a.show === 'open') === !t.doneAt).map(t => said({
          about: talkName(t) || 'The whole page', on_a_spot_of_the_photo: t.x === null ? null : true, quotes: t.quote, status: t.doneAt ? 'Resolved' : 'Open', resolved_by: t.doneBy, resolved: dayOf(t.doneAt),
          said: t.says.map(m => `${minute(m.at)} ${m.who}: ${saidPlain(m.body, m.things)}`),
        })),
        ...onPortal(ctx, talkHref(doc.code)),
      }
    },
  }),
  tool({
    name: 'marketing_subsidiary',
    title: 'Subsidiaries',
    area: 'Marketing',
    about: 'A subsidiary or client as Marketing works for it: its open projects, what is overdue, campaigns and where they overlap, posts and shoots this month, key dates, what comes next and what happened lately. Without a name: every one of them with how much is open and late.',
    also: 'client company clients list key dates campaign campaigns overlap activity feed pic contact brand',
    pages: ['/marketing/subsidiaries/[code]'],
    may: reads,
    input: { subsidiary: text('Its name or code: Carres, 2990, HOUZS Century … All of them, a line each, when left out.') },
    async run(a, ctx) {
      const [{ readBoard, readClientBill, readSubFeed, readSubKeyDates }, { calendarEvents, readWindow }, { addDays }, { picNames }, { lateDays }] = await Promise.all([
        server(), import('@/lib/marketing/calendar'), import('@/lib/marketing/board'), import('@/lib/marketing/clients'), import('@/lib/marketing/flow'),
      ])
      const board = await readBoard(readWindow(ctx.today))
      const kindOf = (s: MktSub) => (s.client ? 'Marketing\'s own client' : 'Group company')
      if (!a.subsidiary) {
        const [{ driveLevel }, { projectRows }] = await Promise.all([import('@/lib/marketing/drive'), import('@/lib/marketing/projects')])
        const level = driveLevel(projectRows(board), board.subs, { sub: null, project: null }, 'open', '')
        return {
          subsidiaries: level.subFolders.map(f => said({ subsidiary: f.sub.name, code: f.sub.code, kind: kindOf(f.sub), open: f.items, late_or_sent_back: f.late, pic: picNames(f.sub.pic, f.sub.pic2), not_offered_for_new_work: f.sub.closed })),
          ...onPortal(ctx, '/marketing/projects'),
        }
      }
      const sub = subOf(board, a.subsidiary)
      const manager = manages(ctx.user)
      const [{ campaignOverlaps, feedLine, overlapNote, subCampaigns, subProjects, subStats }, { keyDateRows }, { libSchedule }, { billPartyLines }, feed, keys, bill] = await Promise.all([
        import('@/lib/marketing/subsidiary'), import('@/lib/marketing/key-dates'), import('@/lib/marketing/library'), import('@/lib/marketing/billing'),
        readSubFeed(sub.id, 50), readSubKeyDates(sub.id), manager && sub.client ? readClientBill(sub.id) : null,
      ])
      const events = calendarEvents(board).filter(e => e.sub?.id === sub.id)
      const projects = subProjects(board, sub.id)
      const open = projects.filter(r => r.open)
      const campaigns = subCampaigns(board, sub.id)
      const holidays = board.holidays.filter(h => h.day >= board.today && h.day <= addDays(board.today, 60))
      const pics = [{ name: sub.pic, whatsapp: sub.whatsapp }, { name: sub.pic2, whatsapp: sub.whatsapp2 }].filter(x => x.name)
      return {
        subsidiary: sub.name, code: sub.code, kind: kindOf(sub),
        // The number is on Edit, the manager's.
        ...(pics.length ? { pic: pics.map(x => (manager ? said(x) : { name: x.name })) } : {}),
        now: subStats(board, sub.id, events).map(s => said({ what: s.key === 'overdue' ? 'Stages overdue' : s.key === 'posts' || s.key === 'shoots' ? `${s.label} this month` : s.label, count: s.value, note: s.sub })),
        ...said({
          open_projects: open.slice(0, 40).map(projectRowsOf(board, lateDays, picNames)).map(r => said({ ...r, subsidiary: null })), more_open: open.length > 40 ? open.length - 40 : null, done_in_60_days: projects.length - open.length,
          campaigns: campaigns.map(c => ({ track_id: c.trackId, campaign: c.short, from: c.from, until: c.until, running: c.live })), campaign_overlaps: campaigns.length > 1 ? overlapNote(campaignOverlaps(campaigns)) : null,
          key_dates: keyDateRows(keys, board.today).map(k => said({ day: k.next ?? k.key.day, name: k.key.name, every_year: k.key.yearly || null, passed: k.next ? null : true })), public_holidays_ahead: holidays,
          coming_up: libSchedule(events, sub.id, board.today, 12).map(s => said({ day: s.day, what: s.title, track_id: s.trackId })),
          recent_activity: feed.filter(e => e.action !== 'overdue').slice(0, 15).map(e => `${minute(e.at)} ${e.project.track}: ${plain(feedLine(e).text)}`),
          billing_details: billPartyLines(bill),
        }),
        ...onPortal(ctx, `/marketing/subsidiaries/${encodeURIComponent(sub.code)}`),
      }
    },
  }),
]

// ── The team ────────────────────────────────────────────────────────────────

const STATE_WORDS: Record<Mood, string> = { late: 'Overdue', risk: 'At risk', ok: 'On track' }
const TRACK_STATES = { all: null, overdue: 'late', at_risk: 'risk', on_track: 'ok' } as const
/** The runs of days the page offers, by their names there. */
const TRACK_RUNS = { last_30_days: null, last_7_days: 'Last 7 days', this_month: 'This month', last_month: 'Last month', last_90_days: 'Last 90 days' } as const
const rate = (x: number | null) => (x === null ? null : Math.round(x * 100))
/** What a person has in hand now: neither done, nor waiting for somebody's yes. */
const IN_HAND: readonly Stand['lane'][] = ['new', 'todo', 'way', 'back']

const TEAM: readonly PortalTool[] = [
  tool({
    name: 'marketing_team',
    title: 'Who has what',
    area: 'Marketing',
    about: 'Who in Marketing has what in hand now — tasks and sub-tasks given to them, neither finished nor waiting for somebody\'s approval — each with where it stands and its due date, and who has nothing.',
    also: 'staff people members load overloaded busy free who has room junior senior workload',
    pages: ['/marketing/projects'],
    may: reads,
    input: { person: PERSON },
    async run(a, ctx) {
      const [{ readBoard }, { workRows }] = await Promise.all([server(), import('@/lib/marketing/work-list')])
      const board = await readBoard()
      const one = a.person ? personOf({ ...board, team: everyone(board) }, a.person) : null
      const work = workRows(board, [], { me: board.me, manage: false, own: false }, new Date()).filter(r => IN_HAND.includes(r.stand.lane))
      const listed = !!one || work.length <= 60
      // Whoever has left and still has something in hand is told too: it wants somebody else.
      const team = [...board.team, ...(board.gone ?? []).filter(p => p.id === one?.id || (p.left !== undefined && work.some(r => r.staff === p.id)))]
      const people = team.filter(p => !one || p.id === one.id).map(p => ({ p, mine: work.filter(r => r.staff === p.id) })).sort((x, y) => y.mine.length - x.mine.length || x.p.full.localeCompare(y.p.full))
      return {
        people: people.map(({ p, mine }) => said({
          person: p.full || p.first, role: p.role || p.title, has_left: p.left === undefined ? null : p.left || true, in_hand: mine.length, late: mine.filter(r => r.stand.late).length || null,
          tasks: listed ? mine.map(r => said({ track_id: r.code, task: r.name, subsidiary: r.co?.name, state: r.stand.own.says, ...byWhen(r.due, r.stand) })) : [],
        })),
        ...(listed ? {} : { note: 'Name a person for their tasks.' }),
        ...onPortal(ctx, '/marketing/projects'),
      }
    },
  }),
  listTool({
    name: 'marketing_tracking',
    title: 'Tracking Dashboard',
    area: 'Marketing',
    about: 'The manager\'s dashboard over Marketing\'s people. Productivity is the planned days of the stages somebody finished against the working days in those days, leave and holidays taken off: 100% is as fast as the workflow plans it. With it: handed in on time, approved at the first try, how long answers take, which jobs are overdue, at risk or on track and why, and who is free, now or next. Late is one\'s own: a stage that came to somebody late has its working days from then, so a job may be behind the plan (planned_for) with nobody late — it is at risk.',
    also: 'manager overview productivity on time rate first-time ok performance of staff overdue at risk waiting for approval free next four weeks load kpi',
    pages: ['/marketing/tracking'],
    may: manages,
    input: {
      state: choice('Only the jobs that stand so.', ['all', 'overdue', 'at_risk', 'on_track'], 'all'),
      person: PERSON,
      subsidiary: SUBSIDIARY,
      period: choice('The days the figures are counted over.', ['last_30_days', 'last_7_days', 'this_month', 'last_month', 'last_90_days'], 'last_30_days'),
      from: optionalDay('…or their first day, with to.'),
      to: optionalDay('…and their last day.'),
    },
    async run(a, ctx) {
      if (!!a.from !== !!a.to || (a.from && a.to && a.from > a.to)) throw new ToolProblem('Give both from and to, from first.')
      const [{ readTracking }, m, { daysWord, runsOf }] = await Promise.all([server(), import('@/lib/marketing/tracking'), import('@/lib/marketing/range')])
      const sub = await askedSub(a.subsidiary)
      const run = runsOf(officeToday(), '2000-01-01').find(r => r.name === TRACK_RUNS[a.period])
      const { data, runs } = await readTracking(a.from && a.to ? daysWord({ from: a.from, to: a.to }) : run ? daysWord(run) : null, sub?.code ?? null)
      const t = m.trackOf(data, runs, sub?.code ?? null, new Date())
      const person = a.person ? personOf({ team: data.people.map(p => ({ ...p, first: p.name })), me: data.me }, a.person) : null
      const figures = (who: string) => {
        const [now, was] = [m.figOf(t, who, t.days), t.was ? m.figOf(t, who, t.was) : null]
        if (now.none && !now.timed && !now.asked) return { nothing_finished_yet: true }
        return {
          ...(now.none ? { nothing_finished_yet: true } : {
            // Under ten working days one job more or less decides a percentage; one company's is its share of the time.
            ...(t.few ? {} : t.co ? { share_of_time_percent: rate(now.p) } : { productivity_percent: rate(now.p), productivity_percent_before: was && rate(was.p) }),
            days_of_work_finished: now.plan, working_days: now.days, leave_days_taken_off: now.away || null, stages_finished: now.n,
          }),
          on_time_percent: rate(now.t), handed_in_by_the_due_date: now.timed ? `${now.good} of ${now.timed}` : null, first_time_ok_percent: rate(now.f), answers_take_hours: r2(m.answerTime(t, who) ?? 0) || null,
        }
      }
      const mood = TRACK_STATES[a.state]
      const jobs = (person ? m.jobsOf(t, person.id) : t.open).filter(j => !mood || j.mood === mood)
      const leftOn = (p: { left?: string }) => (p.left === undefined ? null : p.left || true)
      const nameOf = (id: string | null, name: string) => {
        const p = data.people.find(x => x.id === id)
        return p ? `${p.full}${p.left === undefined ? '' : p.left ? ` (left ${p.left})` : ' (left)'}` : name
      }
      const counts = Object.fromEntries(m.tilesOf(person ? { ...t, open: m.jobsOf(t, person.id) } : t).map(x => [x.v, x.n]))
      return {
        ...said({ person: person?.full, subsidiary: sub?.name }),
        figures_over: t.days, compared_with: t.was,
        counts: { overdue: counts.late, at_risk: counts.risk, on_track: counts.ok, waiting_for_approval: m.waitsFor(t, person?.id ?? m.TEAM).length },
        ...(person ? {} : { team: said(figures(m.TEAM)) }),
        by_person: m.peopleRows(t, 'p', 'mark', true).filter(r => !person || r.person.id === person.id).map(({ person: p }) => said({
          person: p.full, role: p.role, has_left: leftOn(p), ...(p.left !== undefined && figures(p.id).nothing_finished_yet ? {} : figures(p.id)), jobs_in_hand: m.jobsOf(t, p.id).length, on_leave_today: m.isOut(t, p.id) || null, free_now: m.isFree(t, p.id) || null,
          next_free: p.left === undefined ? m.nextFree(t, p.id) : null,
        })),
        rows: jobs.map(j => said({
          track_id: j.code, task: j.name, subsidiary: j.co?.name, stage: j.stage, doing_it: j.doer && nameOf(j.doer.id, j.doer.name), waits_for: j.yes && nameOf(j.yes.id, j.yes.id ? j.yes.name : `${j.yes.name} (PIC)`),
          state: STATE_WORDS[j.mood], why: j.why, due: j.due, planned_for: j.planned === j.due ? null : j.planned, days_late: j.days || null, days_behind_the_plan: j.behind || null, planned_days: j.plan || null,
        })),
        ...onPortal(ctx, '/marketing/tracking', { days: a.from || run ? daysWord(t.days) : undefined, co: sub?.code, who: person?.id }),
      }
    },
  }),
  tool({
    name: 'marketing_handover',
    title: 'Replace Person',
    area: 'Marketing',
    about: 'Everywhere a person stands in Marketing\'s work, for when they leave or hand over: workflow templates, recurring tasks, stages to come, what is in their hands, approvals and projects they own. Without a name: who stands in how many places. It only tells; replacing them is done on the page.',
    also: 'resign resigned leave take over transfer reassign replacement what does somebody hold',
    pages: ['/marketing/replace'],
    may: manages,
    input: { person: text('By name, somebody who left included.') },
    async run(a, ctx) {
      const [{ readBoard, readReplaceCounts, readReplacePlaces }, { placeWords, REPLACE_GROUPS, replaceWho }] = await Promise.all([server(), import('@/lib/marketing/replace')])
      const [board, counts] = await Promise.all([readBoard(), readReplaceCounts()])
      const who = replaceWho(board.team, counts)
      if (!a.person) {
        return { people: who.filter(p => p.places).map(p => said({ person: p.full, title: p.title, places: p.places })), standing_nowhere: who.filter(p => !p.places).map(p => p.full), ...onPortal(ctx, '/marketing/replace') }
      }
      const one = named(a.person, who, p => [p.full, p.first], 'person in Marketing')
      const places = (await readReplacePlaces(one.id))?.places ?? []
      const names = new Map([...counts, ...everyone(board)].map(p => [p.id, p.full || p.first]))
      const nameOf = (id: string) => names.get(id) ?? 'somebody who left'
      return {
        ...said({ person: one.full, title: one.title }), places: places.length,
        stands_in: REPLACE_GROUPS.flatMap(g => {
          const here = places.filter(p => p.grp === g.key)
          const words = here.slice(0, 100).map(p => placeWords(p, nameOf))
          return here.length ? [{ where: g.title(one.first), count: here.length, places: words.map(w => said({ what: plain(w.title), how: plain(w.detail), when: w.meta, late: w.red || null })) }] : []
        }),
        ...onPortal(ctx, '/marketing/replace', { p: one.id }),
      }
    },
  }),
  tool({
    name: 'my_marketing_space',
    title: 'My Space',
    area: 'Marketing',
    about: 'The first page of the person asking, theirs alone: every task they have a part in, by whose turn it is — Coming soon: theirs as soon as whoever has it hands it on; Waiting: theirs later —, and under In charge every task they are in charge of, for one month — this one also holds what is late from before and all that is going on now — and this week\'s to do and done; their unread Marketing notices, the projects they helped finish and the trophies won this quarter, their unfinished New Project drafts.',
    also: 'my space my turn my work assigned pending ongoing on the way approval coming soon next waiting in charge person in charge pic done my notices notifications my trophies drafts what should i do today this week',
    pages: ['/marketing'],
    may: user => can(user, 'marketing'),
    input: { month: optionalMonth('YYYY-MM: another month\'s tasks. This month when left out.') },
    async run(a, ctx) {
      const [{ readBoard, readHomes, readNewDrafts, readNotices, readSpaceWork, readTrophies }, { readWindow }, { spaceTasks }, { CUPS }] = await Promise.all([
        server(), import('@/lib/marketing/calendar'), import('@/lib/marketing/space-tasks'), import('@/lib/marketing/home/catalogue'),
      ])
      const window = readWindow(a.month ? `${a.month}-01` : ctx.today)
      const [board, work, notices, trophies, homes, drafts] = await Promise.all([
        readBoard(window), readSpaceWork(null, window.from), readNotices(30), readTrophies(), readHomes(), canDo(ctx.user, 'marketing', 'create') ? readNewDrafts() : [],
      ])
      const me = board.team.find(p => p.id === board.me)
      const now = new Date()
      return {
        person: me?.full ?? ctx.user.name,
        ...(me && work ? await lanesOfSpace(spaceTasks(board, work, { me: me.id, own: false, manage: false }, now), me.id, board, a.month, now)
          : { note: 'This login is nobody on Marketing\'s team, so no task is its own.' }),
        ...said({
          unread_notices: notices.filter(n => !n.read).map(n => said({ at: minute(n.at), notice: n.title, more: n.body })), finished_this_quarter: trophies?.trophyCount, some_of_them: trophies?.trophies.map(t => `${t.track} ${t.title}`),
          my_trophies: me ? CUPS.map(([k, name, how, goal]) => ({ trophy: name, for: how, count: homes.me.cups[k], won: homes.me.cups[k] >= goal })) : null,
          my_drafts: drafts.map(d => said({ title: d.title || 'Untitled', for: board.subs.find(s => s.id === d.sub)?.name, kept: minute(d.updatedAt) })),
        }),
        ...onPortal(ctx, '/marketing', { month: me ? a.month : undefined }),
      }
    },
  }),
]

// ── What is written and kept ────────────────────────────────────────────────

const UNITS = { rm: 'RM', rm2: 'RM', pct: '%', x: 'times', n: null }

// ── Its products ────────────────────────────────────────────────────────────

const BRAND = choice('Whose products: 2990 Home\'s, Carres\'s, or both.', ['both', '2990', 'carres'], 'both')
const stories = () => import('@/lib/marketing/stories')
const PUBLISHED_IS = 'Published: a customer may be told it.'
/** Where what is published of a product of 2990's stands on the tablets of its POS. */
const TABLETS = {
  on: 'They show it.', way: 'It is on its way to them.', other: 'The POS could not take it.', leaving: 'It is taken back; they show it until the POS asks next.', off: 'It is turned off in the POS.', none: 'They show nothing of it.',
  not_yet: 'They show what was written in the POS; it does not read from here yet.',
}
/** Of one that is not published they have at most the homes it stands in. */
const onTablets = (d: ProductDoc) => (d.typed ? {} : { tablets: !d.live && d.tablet?.is === 'on' ? 'They show the homes it stands in, nothing else of it.' : TABLETS[d.tablet ? d.tablet.is ?? 'none' : 'not_yet'] })

/** What a customer may be told of a product, as the Product page's AI card has it: no cost, no margin, no fact kept from
 * customers, no home nobody put in use. */
const PRODUCTS: readonly PortalTool[] = [
  listTool({
    name: 'marketing_product_stories',
    title: 'Product stories',
    area: 'Marketing',
    about: 'Every furniture product of 2990 Home and Carres and how much Marketing has told of it: its kind, its series, what it costs a customer, whether its story is not begun, a draft or published, and how many of the facts there are to know are known — and the warranty of each kind. By brand, kind, series, where its story stands, words. marketing_product_story reads one.',
    also: 'find product furniture sofa mattress bedframe dining accessory catalogue series signature beyond atelier spec specification story description photos no info draft published missing facts default warranty years covered 2990 carres',
    pages: ['/marketing/product'],
    may: reads,
    input: {
      brand: BRAND,
      kind: text('One kind: sofa, mattress, bedframe, dining, accessory or sofa accessory.'),
      series: text('One series, by its name — or "none" for those in no series.'),
      story: choice('Where its story stands.', ['any', 'no info', 'draft', 'published'], 'any'),
      search: text('Words in its name, its code, its story or its spec.'),
    },
    async run(a, ctx) {
      const [{ readStories }, { BRANDS, IS, isOf, kindName, knownOf, priceWords, shortSeries, specsOf, told, toldIn }] = await Promise.all([server(), stories()])
      const brands = BRANDS.filter(b => a.brand === 'both' || b.id === a.brand)
      const read = await Promise.all(brands.map(b => readStories(b.code)))
      const all = read.flatMap(({ shop, docs }, i) => docs.map(d => ({ d, b: brands[i], s: toldIn(d, shop.series) })))
      const kind = a.kind ? named(a.kind, [...new Set(all.map(x => x.d.kind))], k => [kindName(k)], 'kind of product') : null
      const none = !!a.series && /^(none|no series|non-series)$/i.test(a.series)
      const series = a.series && !none ? named(a.series, read.flatMap(r => r.shop.series), s => [shortSeries(s.name), s.name], 'series') : null
      const fits = all.filter(({ d, s }) => (!kind || d.kind === kind) && (!none || !s) && (!series || s?.id === series.id)
        && finds(a.search, d.name, d.code, ...told(d).flatMap(x => [x.name, x.h, x.t, x.f]), ...specsOf(d).map(f => `${f.name} ${f.v}`)))
      const at = (is: 'none' | 'draft' | 'live') => fits.filter(x => isOf(x.d) === is).length
      const covers = read.flatMap(({ shop }, i) => Object.entries(shop.warranty.of).filter(([k, v]) => v.trim() && (!kind || k === kind)).map(([k, v]) => ({ brand: brands[i].name, kind: kindName(k), warranty: v.trim() })))
      return {
        counts: { products: fits.length, no_info: at('none'), draft: at('draft'), published: at('live') }, note: PUBLISHED_IS,
        // Said by every product of the kind whose own spec says nothing else.
        ...(covers.length ? { default_warranty: covers } : {}),
        rows: fits.filter(({ d }) => a.story === 'any' || IS[isOf(d)].name.toLowerCase() === a.story).map(({ d, b, s }) => {
          const known = knownOf(d, s, b)
          return said({ product: d.name, brand: b.name, code: d.code, kind: kindName(d.kind), on_sale: d.on, series: s && shortSeries(s.name), price: b.priced ? priceWords(d, s) : null, story: IS[isOf(d)].name, facts_known: known.on, of: known.all })
        }),
        ...onPortal(ctx, '/marketing/product', { brand: a.brand === 'both' ? undefined : a.brand }),
      }
    },
  }),
  tool({
    name: 'marketing_product_story',
    title: 'Product story',
    area: 'Marketing',
    about: 'One furniture product as a customer may be told of it: its kind and series, its price, the sizes, modules, heights and fabrics there are, its spec (material, foam, legs, care, warranty …), its story in Marketing\'s words, its photos, the real homes it was delivered to, each with its layout and colour, those Marketing likes best first — and what nobody has written yet. No cost and no margin.',
    also: 'read product 2392 sofa mattress bedframe material leather foam frame legs cover washable care warranty size seat height dimensions fabric colours recliner what is it made of customer question',
    pages: ['/marketing/product'],
    may: reads,
    input: { product: needText('Its name or its code: 2392, Annsa, B1201F …'), brand: BRAND },
    async run(a, ctx) {
      const [{ readProduct, readShop }, { BRANDS, IS, aiCard, isOf, kindName, toldIn }] = await Promise.all([server(), stories()])
      const brands = BRANDS.filter(b => a.brand === 'both' || b.id === a.brand)
      const read = (word: string) => Promise.all(brands.map(async b => ({ b, d: await readProduct(b.code, word) }))).then(l => l.flatMap(({ b, d }) => (d ? [{ b, d }] : [])))
      let found = await read(a.product)
      if (!found.length) {
        // Said with its kind, or in part: "the Annsa sofa".
        const lists = await Promise.all(brands.map(b => readShop(b.code)))
        const near = lists.flatMap((l, i) => l.rows.filter(r => finds(a.product.replace(/^the /i, ''), r.name, r.code, kindName(r.kind))).map(r => ({ key: r.key, says: `${r.name} (${brands[i].name})` })))
        if (near.length !== 1) throw new ToolProblem(near.length ? `Which product is ${a.product}: ${near.slice(0, 20).map(x => x.says).join(', ')}?` : `There is no product ${a.product}. marketing_product_stories lists them.`)
        found = await read(near[0].key)
      }
      if (found.length !== 1) throw new ToolProblem(found.length ? `Whose ${a.product}: ${found.map(x => x.b.name).join(' or ')}? Give brand.` : `There is no product ${a.product}. marketing_product_stories lists them.`)
      const [{ b, d }] = found
      const series = d.series || d.shown?.series ? toldIn(d, (await readShop(b.code)).series) : null
      return { ...aiCard(d, series, b), story_stands: IS[isOf(d)].name, note: PUBLISHED_IS, ...onTablets(d), ...onPortal(ctx, '/marketing/product', { brand: b.id, model: d.name }) }
    },
  }),
  tool({
    name: 'marketing_product_series',
    title: 'Product series',
    area: 'Marketing',
    about: 'What a series of furniture stands for, in Marketing\'s words: its description, its tone, what sets it apart, what its products cost a customer, and which they are. Without a name: every series of 2990 Home and Carres.',
    also: 'read series signature beyond atelier collection range line description tone features price what is the difference between',
    pages: ['/marketing/product'],
    may: reads,
    input: { series: text('Its name: Signature, Beyond, Atelier … Every one when left out.'), brand: BRAND },
    async run(a, ctx) {
      const [{ readShop }, { BRANDS, IS, isOf, kindName, seriesPrice, shortSeries }] = await Promise.all([server(), stories()])
      const brands = BRANDS.filter(b => a.brand === 'both' || b.id === a.brand)
      const all = (await Promise.all(brands.map(b => readShop(b.code)))).flatMap((shop, i) => shop.series.map(s => ({ s, b: brands[i], rows: shop.rows.filter(r => r.series === s.id) })))
      const tell = ({ s, b }: (typeof all)[number]) => said({
        series: shortSeries(s.name), brand: b.name, price: b.priced ? seriesPrice(s) : null, description: s.text, tone: s.tone, features: s.feat,
        nothing_written_for: ([['description', s.text], ['tone', s.tone], ['features', s.feat]] as const).filter(x => !x[1].trim()).map(x => x[0]),
      })
      const one = a.series ? named(a.series, all, x => [shortSeries(x.s.name), x.s.name], 'series') : null
      return {
        ...(one ? { ...tell(one), products: one.rows.map(r => said({ product: r.name, kind: kindName(r.kind), on_sale: r.on, story: IS[isOf(r)].name })) } : { series: all.map(x => ({ ...tell(x), products: x.rows.length })) }),
        ...onPortal(ctx, '/marketing/product', { brand: one?.b.id ?? (a.brand === 'both' ? undefined : a.brand) }),
      }
    },
  }),
]

const KEPT: readonly PortalTool[] = [
  listTool({
    name: 'marketing_minutes',
    title: 'Meeting Minutes',
    area: 'Marketing',
    about: 'The meeting minutes written in Marketing, the newest meeting first: their ID, day and title, the tasks they are linked to, who attended and where they stand. The words search the whole minutes; when one is left it comes in full, with everything written in it (decisions, action items, notes), who signed it and what was changed after it was done.',
    also: 'meeting minutes notes of meeting decisions action items attendees signed changed edited history mom',
    pages: ['/marketing/projects', '/marketing/meeting-minutes/[id]'],
    may: reads,
    input: {
      search: text('Words anywhere in the minutes, their title, their ID (MIN-2612-005), a task they are linked to or who was there.'),
      subsidiary: SUBSIDIARY,
      from: optionalDay('Meetings on this day or later.'),
      to: optionalDay('Meetings on this day or earlier.'),
    },
    async run(a, ctx) {
      const [{ readMinutesDoc, readMinutesList }, { findMinutes, sortMinutes }] = await Promise.all([server(), import('@/lib/marketing/minutes-list')])
      const [list, sub] = await Promise.all([readMinutesList(), askedSub(a.subsidiary)])
      const rows = sortMinutes(findMinutes(list.rows, a.search ?? '', sub?.id ?? '').filter(r => (!a.from || r.day >= a.from) && (!a.to || r.day <= a.to)), 'day')
      let whole = null
      const one = rows.length === 1 ? rows[0] : null
      if (one?.intake) {
        const { task, product } = await openProject(ctx, one.of)
        const doc = task ? task.minutes : product.minutes.find(m => m.id === one.id)
        whole = doc ? await minutesOf(doc, everyone(task ?? product ?? { team: [] }), one.status) : null
      } else if (one) {
        const doc = await readMinutesDoc(one.id)
        whole = doc && !('intake' in doc) ? await ownMinutesOf(doc, one.status) : null
      }
      return {
        ...said({ subsidiary: sub?.name }), ...(whole ? { in_full: whole } : {}),
        rows: rows.map(r => said({ id: r.code, day: r.day, title: r.title, status: r.status, subsidiary: some(r.project), written_by: r.by, linked_to: r.tasks.map(t => `${t.track} ${t.title}`), attended: r.attendees })),
        ...onPortal(ctx, one ? one.href : '/marketing/projects'),
      }
    },
  }),
  listTool({
    name: 'marketing_ideas',
    title: 'Ideation Bank',
    area: 'Marketing',
    about: 'The ideas Marketing keeps for later, the newest first: the idea, its note and reference link, the subsidiary it is for, who wrote it and when.',
    also: 'idea ideas inspiration brainstorm concept reference',
    pages: ['/marketing/ideas'],
    may: reads,
    input: { search: text('Words in the idea, its note or who wrote it.'), subsidiary: SUBSIDIARY },
    async run(a, ctx) {
      const [{ readIdeas }, { findIdeas }] = await Promise.all([server(), import('@/lib/marketing/ideas')])
      const [bank, sub] = await Promise.all([readIdeas(), askedSub(a.subsidiary)])
      return {
        ...said({ subsidiary: sub?.name }),
        rows: findIdeas(bank.ideas, a.search ?? '', sub?.id ?? '').map(i => said({ idea: i.title, note: cut(i.note, 1000), link: i.link, subsidiary: bank.subs.find(s => s.id === i.sub)?.name, by: i.by, day: i.day })),
        ...onPortal(ctx, '/marketing/ideas'),
      }
    },
  }),
  listTool({
    name: 'marketing_contents',
    title: 'Content Tracker',
    area: 'Marketing',
    about: 'The contents Marketing follows after their tasks are done — image ads, video ads and social media posts: the stage each is at (preparing, shooting, ready, testing, winning, published …), its campaign, owner, launch or publish day and tasks. When one is left, its brief and script too.',
    also: 'content image ads video ads social media creative winning scaling fatigue published script campaign reels',
    pages: ['/marketing/content'],
    may: reads,
    input: {
      kind: choice('Only this kind.', ['all', 'image_ads', 'video_ads', 'social_media'], 'all'),
      month: optionalMonth('Launched, published or (without a day) added in this month, YYYY-MM.'),
      subsidiary: SUBSIDIARY,
      stage: text('The stage or status it is at: Pending Review, Ready to Launch, Winning, Published …'),
      search: text('Words in its title, ID (SOC-0003), campaign or owner.'),
    },
    async run(a, ctx) {
      const [{ readContents }, { CONTENT_KINDS, countContents, findContents, KINDS, NO_FILTER, overallOf }] = await Promise.all([server(), import('@/lib/marketing/contents')])
      const [book, sub] = await Promise.all([readContents(), askedSub(a.subsidiary)])
      const kinds = KINDS.filter(k => a.kind === 'all' || a.kind.startsWith(k))
      const found = findContents(book.contents, { ...NO_FILTER, q: a.search ?? '', month: a.month ?? '', sub: sub?.id ?? '' }).filter(c => kinds.includes(c.kind))
      const rows = found.filter(c => !a.stage || overallOf(c).toLowerCase() === a.stage.toLowerCase())
      const one = rows.length === 1 ? rows[0] : null
      return {
        ...said({ subsidiary: sub?.name }),
        counts: Object.fromEntries(kinds.map(k => {
          const n = countContents(k, found.filter(c => c.kind === k))
          return [CONTENT_KINDS[k].label, { total: n.total, in_production: n.production, ready: n.ready, ...(n.overall.length ? { by_stage: Object.fromEntries(n.overall) } : {}) }]
        })),
        ...(one ? { in_full: said({ id: one.code, title: one.title, brief: cut(one.brief, 6000), references: cut(one.refs, 3000), script: cut(one.script, 12000) }) } : {}),
        rows: rows.map(c => said({
          id: c.code, title: c.title, kind: CONTENT_KINDS[c.kind].label, stage: overallOf(c), subsidiary: book.subs.find(s => s.id === c.sub)?.name, campaign: c.campaign, owner: c.ownerName,
          [CONTENT_KINDS[c.kind].dayLabel.toLowerCase().replace(/ /g, '_')]: c.day, went_out: minute(c.liveAt), post_link: c.postLink, added: c.made, tasks: c.tasks.map(t => [t.track, t.title, t.at].filter(Boolean).join(' · ')),
        })),
        ...onPortal(ctx, '/marketing/content'),
      }
    },
  }),
  listTool({
    name: 'marketing_library',
    title: 'Library',
    area: 'Marketing',
    about: 'Marketing\'s Library: each company\'s folders and the files in them — who added one and when, which tasks and campaigns use it, and what is in it: what a picture or a film shows, the words printed on it, a film\'s script, a paper\'s text, what is inside a link or a ZIP. A search looks through those words too. The file itself is opened on the page.',
    also: 'files folders logo brand assets photos pictures videos films documents posters storyboard characters where is the file which picture shows what does it say script brand book vision mission drive recently deleted dustbin storage',
    pages: ['/marketing/library'],
    may: reads,
    input: {
      show: choice('Files, folders, the companies themselves (vision, mission, brand book), the files whose contents nobody has written down or read yet, or what was recently deleted.', ['files', 'folders', 'companies', 'not_read_yet', 'recently_deleted'], 'files'),
      subsidiary: SUBSIDIARY,
      folder: text('Only this folder and those in it, by its name.'),
      kind: choice('Only this kind of file.', ['all', 'photo', 'video', 'paper', 'link', 'zip'], 'all'),
      search: text('Words in the file\'s name, its folders\', or in the file itself: "white sofa", "RM2,990", "Christmas".'),
    },
    async run(a, ctx) {
      const [{ readLibPage, readLibTree }, { binLeft, kindName, libIx, linkHost, shareEnds, shareOf, sizeLabel }] = await Promise.all([server(), import('@/lib/marketing/library')])
      const tree = await readLibTree()
      const ix = libIx(tree)
      const co = a.subsidiary ? named(a.subsidiary, tree.subs, c => [c.name, c.code], 'subsidiary or client') : undefined
      const wayOf = (id: string | null | undefined) => (id ? ix.way(id).map(d => d.name).join(' / ') : '') || null
      const dir = a.folder ? named(a.folder, tree.folders.filter(d => !co || d.sub === co.id), d => [`${ix.co(d.sub)?.name} / ${wayOf(d.id)}`, d.name], 'folder') : undefined
      const nameOf = (sub: string | undefined) => ix.co(sub)?.name
      // That a guest link is out, and until when — never the link: whoever holds it opens the file.
      const guest = (kind: 'file' | 'folder', id: string) => {
        const share = shareOf(tree, kind, id)
        return share ? shareEnds(share.expires) : null
      }
      const at = onPortal(ctx, '/marketing/library', { co: dir ? undefined : co?.code, folder: dir?.id, bin: a.show === 'recently_deleted' ? '1' : undefined, q: a.show === 'files' ? a.search : undefined })
      const inside = tree.folders.filter(d => (!co || d.sub === co.id) && (!dir || ix.way(d.id).some(x => x.id === dir.id)))
      const head = said({ subsidiary: co?.name, folder: wayOf(dir?.id) })
      if (a.show === 'folders') {
        return { ...head, rows: inside.filter(d => finds(a.search, wayOf(d.id), nameOf(d.sub))).map(d => said({ folder: wayOf(d.id), subsidiary: nameOf(d.sub), files: ix.count(d.id), newest_file: dayOf(ix.last(d.id)), guest_link: guest('folder', d.id) })), ...at }
      }
      if (a.show === 'companies') {
        return {
          ...head, ...at,
          rows: tree.subs.filter(c => (!co || c.id === co.id) && finds(a.search, c.name, c.vision, c.mission))
            .map(c => said({ company: c.name, code: c.code, not_offered_for_new_work: c.closed, files: ix.count(c.id), folders: ix.inside(c.id).map(d => d.name), vision: c.vision, mission: c.mission, brand_book: c.book?.name })),
        }
      }
      const bin = a.show === 'recently_deleted'
      const ask = {
        in: bin ? 'bin' : a.show === 'not_read_yet' ? 'missing' : a.search ? 'find' : 'recent', full: true, q: a.search || undefined, sub: co?.id, folder: bin ? undefined : dir?.id,
        ...(a.kind === 'all' ? {} : { kinds: [a.kind] }),
      } as const
      const first = await readLibPage(ask)
      const files = [...first.files]
      while (files.length < Math.min(first.total, 2000)) {
        const more = (await readLibPage({ ...ask, from: files.length })).files
        if (!more.length) break
        files.push(...more)
      }
      const fits = bin && a.search ? files.filter(x => finds(a.search, x.name, wayOf(x.folder))) : files
      const now = Date.now()
      return {
        ...head, counts: { files: bin ? fits.length : first.total, folders: inside.length }, ...(first.total > files.length ? { newest_listed: files.length } : {}),
        rows: [
          ...(bin ? first.folders.filter(d => finds(a.search, d.name)).map(d => said({ folder: d.name, subsidiary: nameOf(d.sub), deleted_by: d.by, deleted: dayOf(d.at), gone_for_good_in_days: binLeft(d.at, now) })) : []),
          ...fits.map(x => said({
            file: x.name, kind: kindName(x), size: x.url ? null : sizeLabel(x.size), kept_on: x.url ? linkHost(x.url) : null, folder: wayOf(x.folder), subsidiary: nameOf(ix.dir(x.folder)?.sub), added_by: x.by, added: dayOf(x.at),
            shows: x.reads?.shows, words_on_it: cut(x.reads?.words), script: cut(x.reads?.script), text: cut(x.reads?.text), inside: cut(x.reads?.inside), contents_known: x.known ? null : false,
            used_in: x.uses.length ? x.uses.map(u => `${u.track} ${u.title}${u.open ? '' : ' (done)'}`) : null, guest_link: guest('file', x.id), gone_for_good_in_days: x.gone ? binLeft(x.gone, now) : null,
          })),
        ],
        ...at,
      }
    },
  }),
  tool({
    name: 'marketing_ads',
    title: 'Ads report',
    area: 'Marketing',
    about: 'The Ads reports Marketing sends a client\'s PIC. Without a project: every one with how often it reports, how many are out and which is due or overdue. With one: its targets and each report\'s figures against them (spend, leads, cost per lead, appointments, won, ROAS …).',
    also: 'ads advertising report facebook meta campaign spend leads cost per lead cpl roas appointments target budget',
    pages: ['/marketing/projects/[id]'],
    may: reads,
    input: { project: text('The project\'s Track ID or title. Every Ads report when left out.') },
    async run(a, ctx) {
      const [{ readAdsPage, readBoard }, { adsReportPdfUrl, adsRows, EVERY_WORDS, figureOf, reportCards, reportDays, reportRange }] = await Promise.all([server(), import('@/lib/marketing/ads')])
      if (!a.project) {
        const board = await readBoard()
        return {
          reports: board.ads.map(plan => {
            const p = board.projects.find(x => x.id === plan.project)
            const out = new Set(plan.published)
            const days = reportDays(plan.every, plan.startsOn, plan.lastNo, board.today)
            const late = days.filter(d => !out.has(d.no) && d.day < board.today)
            const next = days.find(d => !out.has(d.no) && d.day >= board.today)
            return said({
              track_id: p?.trackId, title: p?.title, subsidiary: board.subs.find(s => s.id === p?.sub)?.name, reports: EVERY_WORDS[plan.every], first_day: plan.startsOn, sent: plan.published.length,
              overdue: late.map(d => `#${d.no} (${reportRange(d)}), due ${d.day}`), next: next ? `#${next.no} (${reportRange(next)}), due ${next.day}` : null,
            })
          }),
          ...onPortal(ctx, '/marketing/projects'),
        }
      }
      const { task, product } = await openProject(ctx, a.project)
      const [track, title] = task ? [task.project.trackId, task.project.title] : [product.project.track, product.project.title]
      // A product project has one, or an Ads task — a recurring one's is its series', not its runs'.
      const id = product ? product.project.id : task.project.qType === 'ads' && task.project.kind !== 'deliverable' ? task.project.series ?? task.project.id : null
      const page = id ? await readAdsPage(id) : null
      if (!id || !page?.setup) throw new ToolProblem(`No Ads report is set up on ${track} ${title}. Without a project this tool lists every one there is.`)
      const { setup } = page
      return {
        track_id: track, title, ...said({ subsidiary: page.project?.sub }), reports: EVERY_WORDS[setup.every], first_day: setup.startsOn, ...(setup.lastNo ? { last_report: setup.lastNo } : {}), ads_followed: setup.ads.length,
        targets: said({ budget: setup.targets.budget, cost_per_lead_at_most: setup.targets.cpl, roas_at_least: setup.targets.roas, appointment_rate_percent_at_least: setup.targets.apptRate }),
        sent: page.reports.length,
        // The newest fourteen of its reports: the one running, those due, those sent.
        report: adsRows(setup, page.reports, page.today).slice(0, 14).map(({ report, ...period }) => said({
          no: period.no, from: period.from, until: period.until, state: report ? 'Sent' : period.due ? 'Due, not sent yet' : 'Running',
          ...(report ? {
            figures: reportCards(report, setup.figures).map(c => said({ figure: c.label, value: amount(report.values[c.key]), unit: UNITS[figureOf(c.key).fmt], against: c.sub })),
            note: cut(report.note), sent_by: report.by, sent: minute(report.updatedAt ?? report.at), pdf: ctx.link(adsReportPdfUrl(id, period.no)),
          } : {}),
        })),
        ...onPortal(ctx, `/marketing/projects/${encodeURIComponent(track)}`),
      }
    },
  }),
  listTool({
    name: 'marketing_performance',
    title: 'Performance',
    area: 'Marketing',
    about: 'How a month\'s Facebook and Instagram posts of the brands did, as Meta counts them: views, reach, likes, comments, shares, saves, and the task or content that made each. show = outlets: from money to sales at each outlet — ad spend, inquiries, visits, orders, sales, what each cost — beside the same days of the month before, and by salesperson; show = ads: every ad\'s spend and the inquiries it brought (chats, or forms filled in), times shown and clicks, by campaign.',
    also: 'inhub social media insights engagement reach views likes followers instagram facebook post performance ad spend campaign cost per message overview outlet showroom sales orders visits roas cpl conversion salesperson',
    pages: Object.values(PERFORMANCE),
    may: reads,
    input: {
      month: month(),
      show: choice('posts, outlets or ads: each a page of its own, open or not.', ['posts', 'outlets', 'ads'], 'posts'),
      channel: choice('Only the posts of this channel.', ['all', 'facebook', 'instagram'], 'all'),
      search: text('Words in the post, the Page, the outlet, the ad or its campaign.'),
    },
    async run(a, ctx) {
      if (a.month > ctx.month) throw new ToolProblem(`${a.month} is still to come.`)
      const open = (['posts', 'outlets', 'ads'] as const).filter(k => opensPage(ctx.user.tabs, PERFORMANCE[k]))
      if (!open.includes(a.show)) throw new ToolProblem(`The ${a.show} are not open to this account. Of Performance it may ask for: ${open.join(', ')}.`)
      const { monthRange } = await import('@/lib/marketing/performance')
      const range = monthRange(a.month, ctx.today)
      const days = `${range.from}~${range.to}`
      const cost = (spend: number, n: number) => amount(n > 0 ? spend / n : null)
      // What Meta would not say, in its own words: those figures are missing below, never nought.
      const missing = (refused: string[]) => (refused.length ? { not_read_from_meta: refused } : {})
      /** Beside a sum: whose part it is without, and whose is as Meta said it before, when it does not answer now. */
      const lacks = (without: string[], late: string[]) => said({ without, as_meta_last_gave_them: late })
      if (a.show === 'outlets') {
        const [{ readOutlets }, { FIGURES, notWhole, outletRows, pathOf, sellerRows, unsaidIn, unspentIn }, { daysBefore, daysLong, sayDays }, { PERF_MONTHS }, { addMonths }] = await Promise.all([
          import('@/lib/marketing/outlets-server'), import('@/lib/marketing/outlets'), import('@/lib/marketing/range'), import('@/lib/marketing/performance-days'), import('@/lib/marketing/board'),
        ])
        const first = addMonths(ctx.today, -PERF_MONTHS.sales)
        if (range.from < first) throw new ToolProblem(`The outlets are read from ${first} on.`)
        const before = daysBefore(range, first)
        // As the page: a customer counts on the day they came or bought, however long ago they first wrote.
        const got = await readOutlets(before?.from ?? range.from, range.to, true)
        if (!got.ok) throw new ToolProblem(got.reason)
        const outlets = got.outlets.filter(o => finds(a.search, o.name, o.brand.name, ...o.also))
        /** Days Meta did not answer for: their spend and visits are in no rate over inquiries. */
        const all = { from: before?.from ?? range.from, to: range.to }
        const gone = (of: typeof unsaidIn) => outlets.flatMap(o => of(o, all).map(d => `${o.name}: ${sayDays(d, ctx.today)}`))
        /** The page's own formulas; one nobody can work out (no order, no visit) is left out — and, of the days before, one that
         * is not known whole in both: a rise or a fall would be Meta's silence. */
        const figures = (l: typeof outlets, d: { from: string; to: string }) => {
          const p = pathOf(l, d)
          const now = d === before ? pathOf(l, range) : null
          const of = (k: keyof typeof FIGURES) => (now && (notWhole(k, now) || notWhole(k, p)) ? null : FIGURES[k].of(p, daysLong(d)))
          const share = (k: keyof typeof FIGURES) => { const v = of(k); return v === null ? null : r2(v * 100) }
          return said({
            sales: amount(of('sales')), orders: p.orders, orders_without_an_amount: p.blank || null, average_order: amount(of('aov')), ad_spend: amount(of('spend')), roas: amount(of('roas')), inquiries: of('inq'), cost_per_inquiry: amount(of('cpl')),
            visits: p.visits, visits_from_ads: p.ads, visits_organic: p.organic, inquiries_from_ads: of('inq') === null ? null : p.meta, visit_rate_pct: share('vr'), orders_of_visits_pct: share('cv'), cost_per_visit: amount(of('pv')), cost_per_order: amount(of('cpa')), ad_spend_of_sales_pct: share('cost'),
          })
        }
        return {
          month: range.month, from: range.from, to: range.to, money: 'RM; the ad spend with SST',
          visit_rate: 'visits_from_ads (whose Source says Facebook or Instagram) ÷ inquiries_from_ads; orders_of_visits_pct is of every visit',
          ...said({
            inquiries_nobody_counted: gone(unsaidIn), ad_spend_not_known: gone(unspentIn), ad_figures_as_meta_last_gave_them: outlets.flatMap(o => (o.late ? [`${o.name}: ${minute(o.late)}`] : [])),
            orders_not_read: got.noOrders && `${got.noOrders} Its sales here are the visit log's.` }),
          all_outlets: figures(outlets, range), ...(before ? { days_before: { ...before, ...figures(outlets, before) } } : {}),
          // The visit logs name whoever served: walk-ins too, so these are not the outlets' own numbers again.
          salespeople: sellerRows(got.sellers, outlets, range).map(x => ({ name: x.name || 'Not named', outlet: x.outlet, visits: x.visits, orders: x.orders, sales: r2(x.sales) })),
          rows: outletRows(outlets, range).map(({ outlet: o }) => ({ outlet: o.name, brand: o.brand.name, ...said({ also_sells: o.also }), ...figures([o], range), ...(before ? { days_before: figures([o], before) } : {}),
            ...((o.parts?.length ?? 0) > 1 ? { by_brand: outletRows(o.parts!, range).map(({ outlet: p }) => ({ brand: p.name, ...figures([p], range) })) } : {}) })),
          ...onPortal(ctx, '/marketing/performance', { days }),
        }
      }
      if (a.show === 'ads') {
        const [{ readAdsFeed }, { AD_KINDS, adSum, COUNTS_AS }, { sayDays }] = await Promise.all([import('@/lib/marketing/ads-server'), import('@/lib/marketing/ads-feed'), import('@/lib/marketing/range')])
        const at = (outlet: string) => `The ads of ${feed.outlets[outlet]?.name ?? 'an outlet'}`
        const feed = await readAdsFeed(range.from, ctx.today, range.to)
        const rows = feed.ads.map(ad => ({ ad, campaign: feed.camps[ad.camp]?.name ?? '–', ...adSum(feed, [ad], range) }))
          .filter(x => (x.rm || x.got || x.shown) && finds(a.search, x.ad.name, x.campaign)).sort((x, y) => y.rm - x.rm || x.ad.name.localeCompare(y.ad.name))
        // As the page counts: an excluded campaign's money is in no total.
        const counted = rows.filter(x => x.ad.as !== 'out')
        const figures = (l: typeof rows) => {
          const t = adSum(feed, l.map(x => x.ad), range)
          return said({ spend: r2(t.rm), inquiries: t.got, cost_per_inquiry: cost(t.rm, t.got), times_shown: t.shown, link_clicks: t.clicks, cost_per_click: cost(t.rm, t.clicks) })
        }
        const campaigns = [...new Set(rows.map(x => x.ad.camp))].map(id => rows.filter(x => x.ad.camp === id))
        return {
          month: range.month, from: range.from, to: range.to, ...missing(feed.refused),
          totals: { ads: counted.length, ...figures(counted), ...lacks(feed.gaps.map(g => `${at(g.outlet)}: ${sayDays(g, ctx.today)}`), feed.late.map(l => `${at(l.outlet)}: ${minute(l.at)}`)) },
          by_campaign: campaigns.map(l => ({ campaign: l[0].campaign, counts_as: COUNTS_AS[l[0].ad.as], ads: l.length, ...figures(l) })),
          rows: rows.map(x => said({ ad: x.ad.name, campaign: x.campaign, counts_as: COUNTS_AS[x.ad.as], inquiries_are: x.ad.goal === 'lead' ? 'forms filled in' : 'chats', type: x.ad.kind && AD_KINDS[x.ad.kind], running: x.ad.on, ...figures([x]) })),
          ...onPortal(ctx, '/marketing/performance/ads', { days }),
        }
      }
      const [{ readPostRows }, { NETS, POST_KINDS }, { sayDays }] = await Promise.all([import('@/lib/marketing/social-server'), import('@/lib/marketing/social'), import('@/lib/marketing/range')])
      const { posts, refused, tasksMissing, gaps, asked } = await readPostRows(range.from, range.to, ctx.today)
      const on = <T extends { net: 'facebook' | 'instagram' }>(l: readonly T[]) => l.filter(x => a.channel === 'all' || x.net === a.channel)
      const where = (x: { net: 'facebook' | 'instagram'; brand: { name: string } | null }) => `${NETS[x.net].name}${x.brand ? ` of ${x.brand.name}` : ''}`
      const kept = posts.filter(x => (a.channel === 'all' || x.net === a.channel) && finds(a.search, x.title, x.page, x.track, x.code))
      type Post = (typeof kept)[number]
      /** Likes, comments, shares and saves; null while the likes are not known — the rest alone would read as a quiet post. */
      const engaged = (x: Post) => (x.likes === null ? null : x.likes + (x.comments ?? 0) + (x.shares ?? 0) + (x.saves ?? 0))
      const add = (l: Post[], of: (x: Post) => number | null) => {
        const known = l.map(of).filter(n => n !== null)
        return known.length ? known.reduce((x, y) => x + y, 0) : null
      }
      const figures = (l: Post[]) => said({
        posts: l.length, views: add(l, x => x.views), reach_added_up_by_post: add(l, x => x.reach), likes: add(l, x => x.likes), comments: add(l, x => x.comments), shares: add(l, x => x.shares), saves: add(l, x => x.saves),
        engagement: add(l, engaged),
      })
      return {
        month: range.month, from: range.from, to: range.to, ...missing(refused), ...(tasksMissing ? { note: 'Which task or content made each post could not be read just now.' } : {}), totals: { ...figures(kept), ...lacks(on(gaps).map(g => `${where(g)}${g.what.length ? `, ${g.what.join(', ')}` : ''}: ${sayDays(g, ctx.today)}`), on(asked).flatMap(x => (x.late ? [`${where(x)}: ${minute(x.at)}`] : []))) },
        by_page: [...new Set(kept.map(x => x.page))].map(page => ({ page: page || 'No subsidiary', ...figures(kept.filter(x => x.page === page)) })).sort((x, y) => (y.engagement ?? 0) - (x.engagement ?? 0)),
        rows: kept.map(x => said({
          day: x.day, post: x.title || POST_KINDS[x.kind], page: x.page, channel: x.net, kind: POST_KINDS[x.kind], views: x.views, reach: x.reach, likes: x.likes, comments: x.comments, shares: x.shares, saves: x.saves, engagement: engaged(x),
          track_id: x.track, content: x.code, link: x.url, no_figures_from_meta: x.read ? null : true,
        })),
        ...onPortal(ctx, '/marketing/performance/social', { days }),
      }
    },
  }),
]

// ── The manager's money and templates ───────────────────────────────────────

/** Billing's book with what reckons it, and how a line is said in a month: on Billing, and of what was sold. */
async function bills() {
  const [{ readBillBook }, book] = await Promise.all([server(), import('@/lib/marketing/bill-book')])
  const now = await readBillBook()
  const STATES = { open: 'To submit', soon: 'Its month has not begun', going: 'Submitting', sub: 'Submitted to Finance', sent: 'Billed', paid: 'Paid' }
  const says = ({ line, cell }: OnMonth) => said({
    product: line.name, what_for: line.note, sold: line.kind === 'recurring' ? 'Every month' : line.over > 1 ? `Once, over ${line.over} months: part ${cell.part}` : 'Once',
    since: book.monthName(line.first), until: line.last && book.monthName(line.last), amount: cell.amount,
    state: now.closed.includes(cell.month) && cell.is === 'open' ? 'Never submitted, and Finance has closed the month' : cell.amount === null ? 'No price yet' : STATES[cell.is],
    submitted: cell.bill?.on, submitted_by: cell.bill?.by, invoice: cell.bill?.no, billed_on: cell.bill?.billed, paid_on: cell.bill?.paid, project: line.project, tasks: line.tasks.map(t => t.code),
  })
  return { ...book, book: now, says, OWN_IS: { draft: 'Draft', sent: STATES.sent, paid: STATES.paid } }
}
const TOO_FAR = (asked: string) => new ToolProblem(`${asked} is over a year away: Marketing sells a year ahead at most.`)

const MANAGER: readonly PortalTool[] = [
  tool({
    name: 'marketing_billing',
    title: 'Billing',
    area: 'Marketing',
    about: 'What Marketing bills each company for a month: the products it bought — every month, or once, over some months — with their amounts, and how each stands: to submit, submitted to Finance, billed with its invoice number, or paid. A month to come says what is already sold for it. Beside it, counted in none of these, Marketing\'s invoices Finance made by hand.',
    also: 'marketing bill charge invoice what did we bill how much month subsidiary company client fee recurring one-time submitted paid',
    pages: ['/marketing/billing'],
    may: manages,
    input: { month: month(), subsidiary: SUBSIDIARY },
    async run(a, ctx) {
      const [{ book, says, onMonth, openBefore, ownOn, ownTotal, totalOf, OWN_IS }, sub] = await Promise.all([bills(), askedSub(a.subsidiary)])
      if (a.month > book.to) throw TOO_FAR(a.month)
      const list = onMonth(book.lines, a.month, sub?.id), own = ownOn(book.own, a.month, sub?.id)
      const of = (is: OnMonth['cell']['is']) => totalOf(list.filter(x => x.cell.is === is))
      const shut = book.closed.includes(a.month)
      return {
        month: a.month, ...said({ subsidiary: sub?.name }), total: totalOf(list), recurring: totalOf(list.filter(x => x.line.kind === 'recurring')), one_time: totalOf(list.filter(x => x.line.kind === 'one')),
        ...said({ closed_by_finance: shut || undefined }),
        to_submit: shut ? 0 : totalOf(list.filter(x => x.cell.is === 'open' || x.cell.is === 'soon')), submitted: of('sub'), billed: of('sent'), paid: of('paid'),
        companies: book.cos.map(co => ({ co, mine: list.filter(x => x.line.co === co.id) })).filter(c => c.mine.length).map(({ co, mine }) => ({
          company: co.name, total: totalOf(mine), lines: mine.map(says),
        })),
        ...said({ earlier_months_to_submit: openBefore(book.lines, book, a.month, sub?.id) }),
        ...(a.month < book.from ? { note: `Billing goes back to ${book.from}: nothing of an earlier month is kept there.` } : {}),
        // As the page: shown, and counted nowhere.
        ...(own.length ? { invoices_by_finance: {
          total: ownTotal(own), invoices: own.map(o => ({ invoice: o.no, company: book.cos.find(c => c.id === o.co)?.name ?? '', amount: o.total, state: OWN_IS[o.is] })),
          note: 'Made by Finance by hand, on no line above and in none of its totals: the same work may be in both. Those to anybody who is no company of Marketing\'s are on Finance\'s Invoices alone.',
        } } : {}),
        ...onPortal(ctx, '/marketing/billing', { m: a.month }),
      }
    },
  }),
  listTool({
    name: 'marketing_sold',
    title: 'What was sold',
    area: 'Marketing',
    about: 'What Marketing sold, every company together (Builder › Product › Sold): the products that come every month and run now — whose, what for, since when, how much a month —, what was sold once, and which recurring ones stopped in the last twelve months. Another month says what fell in it. Each with how its money stands: to submit, submitted, billed or paid.',
    also: 'sold sale running recurring subscription retainer stopped cancelled ended which company buys has product every month one-time',
    pages: ['/marketing/products'],
    may: manages,
    input: { month: month(), subsidiary: SUBSIDIARY, search: text('Words in the product\'s name, or in what it was sold for.') },
    async run(a, ctx) {
      const { book, says, monthName, priceAt, soldOn, totalOf } = await bills()
      if (a.month > book.to) throw TOO_FAR(a.month)
      const co = a.subsidiary ? named(a.subsidiary, book.cos, c => [c.name, c.code], 'company') : null
      const { every, once, ended } = soldOn(book.lines.filter(l => (!co || l.co === co.id) && finds(a.search, l.name, l.note)), book.cos, a.month, book)
      const [now, companies] = [a.month === book.now, new Map(book.cos.map(c => [c.id, c.name]))]
      return {
        month: a.month, ...said({ subsidiary: co?.name }), ...(now ? { running_now: every.length, running_a_month: totalOf(every) } : { recurring: totalOf(every) }), one_time: totalOf(once),
        rows: [
          ...[...every, ...once].map(x => ({ company: companies.get(x.line.co), ...says(x) })),
          ...ended.map(l => said({ company: companies.get(l.co), product: l.name, what_for: l.note, sold: 'Every month', state: 'Stopped', since: monthName(l.first), until: l.last && monthName(l.last), amount: priceAt(l, l.last ?? l.first) })),
        ],
        ...onPortal(ctx, '/marketing/products', { tab: 'sold', m: now ? undefined : a.month, co: co?.code }),
      }
    },
  }),
  listTool({
    name: 'marketing_products',
    title: 'Products',
    area: 'Marketing',
    about: 'What Marketing sells and at what price (Builder › Product): each product with the workflows in it and how many of each, its price, once or every month, whether it is saved, how many projects run on it; and the older price list of single items (price, cost, margin, days).',
    also: 'product price price list package packages cost margin rate card services what do we sell',
    pages: ['/marketing/products'],
    may: manages,
    input: {
      show: choice('Both, the products, or the price list\'s single items.', ['all', 'products', 'items'], 'all'),
      status: choice('Only the products at this status (active: saved, on Billing\'s list).', ['any', 'active', 'draft', 'retired'], 'any'),
      search: text('Words in the name, code, description or what it includes.'),
    },
    async run(a, ctx) {
      const [{ readProducts, readQuoteBook }, { accountLabel, margin }, { extrasOf, itemMargin }, { flowCalled }] = await Promise.all([server(), import('@/lib/marketing/products'), import('@/lib/marketing/catalog'), import('@/lib/marketing/flows')])
      const [book, quotes] = await Promise.all([a.show === 'items' ? null : readProducts(), a.show === 'products' ? null : readQuoteBook()])
      const flows = new Map(book?.workflows.map(w => [w.id, flowCalled(w.action, w.tname)]))
      // A workflow in a draft has no name of its own: it is called what the workflow is called.
      const called = (i: { name: string; workflow: string | null }) => i.name || flows.get(i.workflow ?? '') || ''
      const products = (book?.products ?? []).filter(p => (a.status === 'any' || p.status === a.status) && finds(a.search, p.name, p.code, p.description, ...p.groups.flatMap(g => g.items.map(called))))
      const items = (a.status === 'any' ? quotes?.items ?? [] : []).filter(i => i.name.trim() && finds(a.search, i.name, i.cat, i.desc))
      return {
        counts: { products: products.length, items: items.length },
        rows: [
          ...products.map(p => said({
            product: p.name || 'New product', code: p.code, status: p.status, sold: p.kind === 'recurring' ? 'Every month' : 'Once', price: p.price, cost: p.cost, margin_percent: margin(p.price, p.cost), description: cut(p.description, 500),
            includes: p.groups.flatMap(g => g.items.map(i => said({ item: called(i), quantity: i.qty, unit_price: i.price, workflow: i.name ? flows.get(i.workflow ?? '') : null }))),
            version: p.version || 'Never saved', changes_not_saved: p.version > 0 && p.changed ? true : null, on_sale_from: p.effectiveFrom, on_sale_until: p.effectiveTo, retired: p.retiredOn, projects_running: p.live,
            meeting_minutes_template: book?.minutes.find(m => m.id === p.intake)?.name, revenue_account: p.account && book ? accountLabel(p.account, book.accounts) : null,
          })),
          ...items.map(i => said({
            item: i.name, catalogue: i.cat, price: i.price, cost: i.cost, margin_percent: itemMargin(i.price, i.cost), working_days: i.days, description: cut(i.desc, 500), remarks: cut(i.remarks, 300), for_the_team_only: i.internal || null,
            more: extrasOf(i, quotes?.columns ?? [], () => true).map(x => `${x.name}: ${x.text}`),
          })),
        ],
        ...onPortal(ctx, '/marketing/products', { tab: a.show === 'items' ? 'catalog' : undefined }),
      }
    },
  }),
  listTool({
    name: 'marketing_quotations',
    title: 'Quotations',
    area: 'Marketing',
    about: 'Marketing\'s quotations: number, client, date, valid until, status (draft, sent, accepted), total, cost and margin. When one is left it comes in full: each line, the versions sent, the tasks it became, and its PDF.',
    also: 'quotation quote quotes proposal price offered sent accepted expired client total',
    pages: ['/marketing/products'],
    may: manages,
    input: {
      search: text('Its number (QT-2611-001), client or a product on it.'),
      status: choice('Only this status.', ['any', 'draft', 'sent', 'accepted'], 'any'),
      archived: choice('The archived ones: listed with the rest, left out, or alone.', ['with', 'without', 'only'], 'with'),
    },
    async run(a, ctx) {
      const [{ readQuoteBook }, { addDays, coreOf, includedOf, lastSent, lineCalc, quoteStatusLabel, quoteTotals, termOf }] = await Promise.all([server(), import('@/lib/marketing/quotes')])
      const book = await readQuoteBook()
      const clientOf = (q: { other: boolean; client: string; sub: string | null }) => (q.other ? q.client.trim() : book.clients.find(c => c.id === q.sub)?.name ?? '')
      const quotes = book.quotes.filter(q => (a.archived === 'with' || (a.archived === 'only') === !!q.archivedAt) && (a.status === 'any' || q.status === a.status) && finds(a.search, q.no, clientOf(q), ...q.lines.map(l => l.name)))
        .map(q => ({ q, client: clientOf(q), t: quoteTotals(coreOf(q, clientOf(q))) }))
      const people = new Map(book.people.map(p => [p.id, p.full || p.name]))
      const one = quotes.length === 1 ? quotes[0] : null
      const sent = one ? lastSent(one.q) : null
      return {
        counts: { quotations: quotes.length, total: sum(quotes, x => x.t.total), accepted: sum(quotes.filter(x => x.q.status === 'accepted'), x => x.t.total) },
        ...(one ? { in_full: said({
          lines: one.q.lines.map(l => ({ l, c: lineCalc(l) })).map(({ l, c }) => said({
            line: l.name, includes: includedOf(l), term: termOf(l), list_price: r2(c.listTotal), quoted: r2(c.amount), cost: amount(c.cost), est_delivery: l.eta, remark: l.remark,
          })),
          note: cut(one.q.note), versions: one.q.history.map(h => said({ version: h.rev, what: h.kind === 'accepted' ? 'Accepted' : 'Sent', on: h.at, total: h.total })),
          tasks: (one.q.tasks ?? []).map(t => said({ task: t.name, from: t.from, who: t.who ? people.get(t.who) : null, starts: t.start, due: t.due, track_id: t.track })),
          pdf: ctx.link(`/marketing/products/pdf?q=${encodeURIComponent(one.q.id)}${sent && one.q.status !== 'draft' ? `&v=${sent.rev}` : ''}`),
        }) } : {}),
        rows: quotes.map(({ q, client, t }) => said({
          number: q.no, client, contact: q.contact, date: q.date, valid_until: q.date ? addDays(q.date, q.valid) : null, status: quoteStatusLabel(q.status), accepted: q.acceptedOn, products: q.lines.map(l => l.name).join(', '),
          total: r2(t.total), a_month: t.monthly ? r2(t.monthly) : null, discount_percent: t.disc || null, cost: t.hasCost ? r2(t.cost) : null, margin_percent: t.margin, version_sent: lastSent(q)?.rev, tasks_assigned: q.assignedOn, archived: dayOf(q.archivedAt),
        })),
        ...onPortal(ctx, '/marketing/products', one ? { q: one.q.id } : { tab: 'quotes' }),
      }
    },
  }),
  listTool({
    name: 'marketing_builders',
    title: 'Workflow & Minutes Builder',
    area: 'Marketing',
    about: 'What Marketing\'s work starts from: each workflow New Task offers, its stages with who does and who approves them and how many working days they take, what each asks for, its version and the tasks running on it, and whether it is still a draft; each meeting minutes template\'s sections and who is always there; and the shared option lists.',
    also: 'workflow template templates sop process stages approval builder minutes template sections fields option list locations',
    pages: ['/marketing/workflows', '/marketing/minutes'],
    may: manages,
    input: { kind: choice('Both, or one of them.', ['all', 'workflow', 'minutes'], 'all'), search: text('Words in the template\'s name, category, stages or sections.') },
    async run(a, ctx) {
      const [{ readBoard, readMinutesForms, readMinutesPicks, readOptionLists, readWorkflows }, { apprSummary, asRun, groupNameOf, totalDays, wfWarnings, whoSummary }, { PARTS, partName }, { calledForm }, { overdueSummary }, { flowCalled }] = await Promise.all([
        server(), import('@/lib/marketing/workflows'), import('@/lib/marketing/minutes-doc'), import('@/lib/marketing/minutes-form'), import('@/lib/marketing/flow'), import('@/lib/marketing/flows'),
      ])
      const forMinutes = a.kind !== 'workflow'
      const [flows, forms, picks, board, lists] = await Promise.all([
        a.kind === 'minutes' ? null : readWorkflows(), forMinutes ? readMinutesForms() : [], forMinutes && canDo(ctx.user, 'marketing', 'create') ? readMinutesPicks() : [], readBoard(), readOptionLists(),
      ])
      const nameOf = nameIn(board.team)
      const workflows = (flows?.templates ?? []).map(t => {
        // The version running; the draft while there is none.
        const now = t.published ?? { stages: t.draft, promise: t.promise }
        const stages = asRun(now.stages, t.locked)
        const draftOnly = !t.published || !t.changed
        return { find: [t.category, t.tname, ...stages.map(s => s.name)], row: said({
          workflow: flowCalled(t.category, t.tname), version: t.version || 'Draft, never saved', running_now: t.live, working_days: totalDays(stages), promised_days: now.promise, locked: t.locked || null,
          stages: stages.map((s, i) => said({
            stage: i + 1, name: s.name, group: some(groupNameOf(flows?.groups ?? [], s.dept)), who: plain(whoSummary(s, i, t.locked, nameOf)), working_days: s.sla, approval: plain(apprSummary(s.appr, nameOf)), changes_go_back_to: s.back === null ? null : stages[s.back]?.name,
            filled_in: draftOnly ? t.canvas.sections.flatMap(x => x.fields).filter(f => f.stage === s.sid && f.type !== 'Note').map(f => `${f.label} (${f.type})`) : [],
          })),
          when_late: plain(overdueSummary(t.overdue)), warnings: wfWarnings(now.stages, t.locked, now.promise).map(w => plain(w.text)), draft_not_published: t.version > 0 && t.changed ? `${t.draft.length} stages` : null,
          published: dayOf(t.publishedAt), published_by: t.publishedBy,
        }) }
      })
      const minutes = forms.map(t => {
        // What New Minutes offers: the one last saved; the draft while there is none.
        const now = picks.find(x => x.id === t.id) ?? { ...t, name: calledForm(t) }
        return { find: [now.name, ...now.parts.map(partName)], row: said({
          minutes_template: now.name, version: t.version || 'Draft, never saved', in_use: t.inUse || null, always_there: now.people.map(nameOf),
          sections: now.parts.map(p => said({ section: partName(p), kind: PARTS[p.t].name, has_to_be_filled_in: p.req || null, columns: p.t === 'table' ? p.cols.map(c => c.name) : [], hint: p.help })),
          draft_not_saved: (t.version > 0 && t.edited) || null,
        }) }
      })
      return {
        counts: { workflows: workflows.length, minutes_templates: minutes.length }, option_lists: lists,
        rows: [...workflows, ...minutes].filter(t => finds(a.search, ...t.find)).map(t => t.row),
        ...onPortal(ctx, a.kind === 'minutes' ? '/marketing/minutes' : '/marketing/workflows'),
      }
    },
  }),
  tool({
    name: 'marketing_pool',
    title: 'Pool',
    area: 'Marketing',
    about: 'Marketing\'s own Cash Flow or Profit & Loss month by month, as its Pool page draws it: every account\'s figure for each month, the totals, opening and closing cash; and its Excel and PDF. It may run back eleven months, across the financial year.',
    also: 'marketing department finance status pool cash flow cashflow profit and loss p&l pnl income expenses balance statement excel pdf',
    pages: ['/marketing/pool'],
    may: user => canDo(user, 'marketing_pool', 'view'),
    input: STATEMENT_MONTHS,
    async run(a, ctx) {
      const [{ statementHref }, { MARKETING_POOL, marketingPoolExport }, { marketingSources }, { monthlyCashFlowOf, monthlyPnlOf }, { fetchCoaAccounts }, { view, range, kept, args }] = await Promise.all([
        import('@/lib/dept-statements'), import('@/lib/marketing/pool'), import('@/lib/marketing/pool-ledger'), import('@/lib/monthly-statements'), import('@/lib/gl-reports'), statementMonths(a, ctx.month),
      ])
      const [{ data: ledger, error }, accounts] = await Promise.all([ctx.db.rpc('marketing_pool_ledger'), fetchCoaAccounts(ctx.db)])
      if (error) throw new Error(error.message)
      const sources = marketingSources(ledger as MarketingLedger, accounts), whose = { ...args, segment: [MARKETING_POOL.segment] }
      return {
        department: MARKETING_POOL.label,
        ...(view === 'pnl' ? await pnlAnswer(monthlyPnlOf(sources.pnl, whose), range) : await cashFlowAnswer(monthlyCashFlowOf(sources.cashFlow, whose), range)),
        open_in_portal: ctx.link(statementHref(MARKETING_POOL.path, view, kept)),
        ...(canDo(ctx.user, 'marketing_pool', 'export') ? { download: { excel: ctx.link(marketingPoolExport(view, 'xlsx', range)), pdf: ctx.link(marketingPoolExport(view, 'pdf', range)) } } : {}),
      }
    },
  }),
]

export const MARKETING: readonly PortalTool[] = [...WORK, ...TEAM, ...KEPT, ...PRODUCTS, ...MANAGER]
