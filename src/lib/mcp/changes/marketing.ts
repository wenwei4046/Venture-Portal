import { calledName } from '@/lib/marketing/called'
import { linkHost } from '@/lib/marketing/library'
import { heldTo } from '@/lib/marketing/stand'
import type { MktTaskPage } from '@/lib/marketing/task'
import { taskDoc, waitsOn } from '@/lib/marketing/task-doc'
import { TASK_TYPES, newStage, stagesPayload, type TaskType } from '@/lib/marketing/tasks'
import type { Card } from '../card'
import { change, mayDo, type PortalChange } from '../change'
import { ToolProblem, flag, needChoice, needDay, needText, needWords, text, words, type ToolContext } from '../tool'
import { openProject, personOf, subOf } from '../toolkit/marketing'
import { dayWords, many } from './shape'

/** Marketing (2026-12-26): a quick task, a subtask, a nudge, a key date, and an approver's answer — each the page's own action. */

const PROJECT = ['/marketing/projects/[id]'] as const
const NUDGED = ['/marketing', '/marketing/projects/[id]', '/marketing/tracking'] as const
const base = { area: 'Marketing', risk: 'normal' } as const
const TASK = needText('Its Track ID (TSK-CAR-2612-001), or its title.')
const onPage = (track: string) => `/marketing/projects/${encodeURIComponent(track)}`

type Answer = { ok: true } | { ok: false; reason: string }
function done<T extends Answer>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new ToolProblem(r.reason)
  return r as Extract<T, { ok: true }>
}
const actions = () => import('@/lib/marketing/actions')
const boardNow = async () => (await import('@/lib/marketing/server')).readBoard()

/** A task whose stages run: a product project's deliverables do, never the project itself. */
async function taskOf(ctx: ToolContext, asked: string): Promise<MktTaskPage> {
  const { task } = await openProject(ctx, asked)
  if (!task) throw new ToolProblem('That is a product project: name one of its deliverables, by its Track ID.')
  return task
}
const stageNow = (task: MktTaskPage) => {
  const stage = task.stages[task.project.cur]
  if (task.project.status !== 'active' || !stage) throw new ToolProblem(`${task.project.trackId} has no stage under way.`)
  return stage
}
const nameIn = (task: Pick<MktTaskPage, 'team' | 'gone'>, id: string | null) => [...task.team, ...(task.gone ?? [])].find(p => p.id === id)?.full ?? 'Nobody'
const taskName = (task: MktTaskPage) => `${task.project.trackId} · ${task.project.title}`

// ── A quick task's steps ────────────────────────────────────────────────────

interface Step { name: string; who: string; days: number; approver: string | null }
/** "Design | Vivian | 3 | Kai Yee": what, who, its working days, who approves it (nobody when left out). */
function stepsOf(written: string, person: (name: string) => string): Step[] {
  const steps = written.split(/\n|;/).map(l => l.trim()).filter(Boolean).map((line, i): Step => {
    const [name = '', who = '', days = '', approver = ''] = line.split('|').map(p => p.trim())
    if (!name || !who || !/^\d{1,2}$/.test(days) || Number(days) < 1 || Number(days) > 30) throw new ToolProblem(`Step ${i + 1} is written: what | who | working days, 1 to 30 | who approves it.`)
    return { name, who: person(who), days: Number(days), approver: approver ? person(approver) : null }
  })
  if (!steps.length || steps.length > 20) throw new ToolProblem('A task has 1 to 20 steps.')
  return steps
}

export const MARKETING_CHANGES: readonly PortalChange[] = [
  change({
    ...base,
    name: 'create_marketing_task',
    title: 'Start a quick task',
    about: 'Starts a quick task on Marketing, with who does each step. It begins today.',
    also: 'new project task assign create job request design post video',
    pages: ['/marketing/new'],
    may: mayDo(['/marketing/new'], 'marketing', 'create'),
    input: {
      title: needText('What it is called.'),
      subsidiary: needText('Who it is for, by name or code: Carres, 2990 …'),
      kind: needChoice('The kind of work; content is video.', TASK_TYPES.map(t => t.key)),
      brief: words('What needs to be done.', 4000),
      steps: needWords('Its steps in order, a line each: what | who | working days | who approves it. The approver may be left out.', 2000),
      in_charge: text('Who is in charge of all of it, by name, a comma between two. Left out: nobody.'),
    },
    async settle(a) {
      const board = await boardNow(), sub = subOf(board, a.subsidiary)
      // As New Task, which does not offer it.
      if (sub.closed) throw new ToolProblem(`Marketing starts nothing new for ${sub.name}.`)
      return { title: a.title, sub: sub.id, kind: a.kind, brief: a.brief ?? '', steps: stepsOf(a.steps, name => personOf(board, name).id),
        charge: [...new Set((a.in_charge ?? '').split(',').map(n => n.trim()).filter(Boolean).map(name => personOf(board, name).id))] }
    },
    async card(s): Promise<Card> {
      const board = await boardNow(), sub = board.subs.find(x => x.id === s.sub)
      const nameOf = (id: string) => {
        const p = board.team.find(x => x.id === id)
        if (!p) throw new ToolProblem('Somebody on it is not on Marketing’s team any more.')
        return p.full
      }
      if (!sub) throw new ToolProblem('That subsidiary is not there any more.')
      return {
        title: `Start “${s.title}”`,
        lines: [
          { label: 'For', after: sub.name }, { label: 'Kind', after: TASK_TYPES.find(t => t.key === s.kind)?.label ?? s.kind }, ...(s.brief ? [{ label: 'To do', after: s.brief }] : []),
          ...(s.charge.length ? [{ label: 'In charge', after: s.charge.map(nameOf).join(', ') }] : []),
          ...s.steps.map((step, i) => ({ label: `${i + 1}. ${step.name}`, after: [nameOf(step.who), many(step.days, 'working day'), step.approver ? `${nameOf(step.approver)} approves` : null].filter(Boolean).join(' · ') })),
        ],
        also: [s.charge.length ? 'Whoever has a step, or is in charge, is told.' : 'Whoever has a step is told.'],
      }
    },
    async run(s) {
      const stages = stagesPayload(s.steps.map(step => ({ ...newStage(), name: step.name, who: step.who, sla: step.days, appr: step.approver ? [step.approver] : [] })))
      const made = done(await (await actions()).createMktTask({ sub: s.sub, kind: 'quick', title: s.title, type: s.kind as TaskType, brief: s.brief, stages, recur: null, inCharge: s.charge }))
      return { said: `Started: ${made.track}.`, path: onPage(made.track) }
    },
  }),
  change({
    ...base,
    name: 'add_marketing_subtask',
    title: 'Split off a subtask',
    about: 'Gives somebody else on the team one piece of the stage the person is working on.',
    also: 'subtask delegate deliverable split assign part',
    pages: PROJECT,
    may: mayDo(PROJECT, 'marketing', 'edit'),
    input: { task: TASK, what: needText('The piece to deliver, 120 characters at most.'), who: needText('Who does it, by name.'), due: needDay('Its deadline, YYYY-MM-DD: the stage’s own at the latest, today once that has passed.') },
    async settle(a, ctx) {
      const task = await taskOf(ctx, a.task), stage = stageNow(task), to = personOf(task, a.who)
      if (stage.owner !== task.viewer.staff) throw new ToolProblem(`${stage.name} is ${nameIn(task, stage.owner)}’s stage, not this person’s.`)
      if (task.project.kind === 'deliverable' && !stage.split) throw new ToolProblem(`${stage.name} does not split into subtasks.`)
      // The page's own word on it: started, and not with its approver yet.
      if (!taskDoc(task, { me: task.viewer.staff, edit: true, approve: false, manage: false }, new Date()).splits) throw new ToolProblem(`${stage.name} takes a subtask once it is started, and until it is submitted.`)
      if (to.id === task.viewer.staff) throw new ToolProblem('A subtask goes to somebody else on the team.')
      if (a.what.length > 120) throw new ToolProblem('what is 120 characters at most.')
      // On or before its stage's day — today when that day has passed.
      const day = heldTo(stage)
      const last = day && day > ctx.today ? day : ctx.today
      if (a.due < ctx.today || (day && a.due > last)) throw new ToolProblem(!day ? 'due is a day from today.' : last === ctx.today ? 'due is today: the stage’s own day is today or passed.' : `due is a day from today to ${last}, the stage’s own.`)
      return { task: task.project.id, track: task.project.trackId, stage: stage.idx, what: a.what, who: to.id, due: a.due }
    },
    async card(s, ctx): Promise<Card> {
      const task = await taskOf(ctx, s.task), stage = stageNow(task)
      if (stage.idx !== s.stage) throw new ToolProblem('That stage is over.')
      return { title: `Subtask of ${taskName(task)}`, lines: [{ label: 'Stage', after: stage.name }, { label: 'What', after: s.what }, { label: 'Who', after: nameIn(task, s.who) }, { label: 'Due', after: dayWords(s.due) }], also: [`${nameIn(task, s.who)} is told.`] }
    },
    async run(s) {
      done(await (await actions()).addMktSubtask(s.task, s.what, s.who, s.due))
      return { said: 'The subtask is given.', path: onPage(s.track) }
    },
  }),
  change({
    ...base,
    name: 'nudge_marketing_task',
    title: 'Nudge whoever holds a task',
    about: 'Reminds whoever a Marketing task waits on now, once an hour at most: for whoever waits for it, or a manager.',
    also: 'remind chase follow up late overdue push',
    pages: NUDGED,
    may: user => mayDo(NUDGED, 'marketing', 'edit')(user) || mayDo(NUDGED, 'marketing', 'manage')(user),
    input: { task: TASK },
    async settle(a, ctx) {
      const task = await taskOf(ctx, a.task)
      stageNow(task)
      return { task: task.project.id, track: task.project.trackId }
    },
    async card(s, ctx): Promise<Card> {
      const [task, { waitsNow }] = await Promise.all([taskOf(ctx, s.task), import('@/lib/marketing/board')]), stage = stageNow(task)
      const waits = waitsNow(stage)
      const who = stage.status === 'review' ? waits.find(id => task.team.some(p => p.id === id)) ?? waits.find(id => task.gone?.some(p => p.id === id)) : stage.owner
      if (task.gone?.some(p => p.id === who && p.left !== undefined)) throw new ToolProblem(`${nameIn(task, who ?? null)} has left: pass it on instead.`)
      if (!who) throw new ToolProblem('It waits for the PIC: there is nobody here to nudge.')
      if (who === task.me) throw new ToolProblem('It waits for this person.')
      if (!mayDo(NUDGED, 'marketing', 'manage')(ctx.user) && !waitsOn(task.project, task.stages, task.me ?? '')) throw new ToolProblem('Only whoever waits for it, or Marketing’s managers, may nudge.')
      return { title: `Nudge ${nameIn(task, who)}`, lines: [{ label: 'Task', after: taskName(task) }, { label: 'Waiting for', after: stage.status === 'review' ? `Approval of ${stage.name}` : stage.name }] }
    },
    async run(s) {
      const r = done(await (await actions()).nudgeMkt(s.task))
      return { said: r.already ? `${calledName(r.who)} was nudged within the hour already.` : `${calledName(r.who)} is nudged.`, path: onPage(s.track) }
    },
  }),
  change({
    ...base,
    name: 'add_marketing_key_date',
    title: 'Add a key date',
    about: 'Puts a day that matters to a subsidiary on Marketing’s calendar.',
    also: 'key date anniversary launch event calendar festival',
    pages: ['/marketing/subsidiaries/[code]'],
    may: mayDo(['/marketing/subsidiaries/[code]'], 'marketing', 'edit'),
    input: { subsidiary: needText('Whose, by name or code.'), day: needDay(), name: needText('What it is, 80 characters at most.'), every_year: flag('It comes back every year.') },
    async settle(a) {
      const sub = subOf(await boardNow(), a.subsidiary)
      if (a.name.length > 80) throw new ToolProblem('name is 80 characters at most.')
      return { sub: sub.id, code: sub.code, day: a.day, name: a.name, yearly: a.every_year }
    },
    async card(s): Promise<Card> {
      const sub = (await boardNow()).subs.find(x => x.id === s.sub)
      if (!sub) throw new ToolProblem('That subsidiary is not there any more.')
      return { title: `Key date for ${sub.name}`, lines: [{ label: 'What', after: s.name }, { label: 'When', after: `${dayWords(s.day)}${s.yearly ? ', every year' : ''}` }] }
    },
    async run(s) {
      done(await (await actions()).saveMktKeyDate(s.sub, null, { day: s.day, name: s.name, yearly: s.yearly }))
      return { said: 'It is on the calendar.', path: `/marketing/subsidiaries/${encodeURIComponent(s.code)}` }
    },
  }),
  change({
    ...base,
    risk: 'high',
    name: 'decide_marketing_stage',
    title: 'Approve a stage',
    about: 'Approves the stage of a Marketing task that waits for this person, or asks for changes with why.',
    also: 'approve reject request changes sign off review design stage',
    pages: PROJECT,
    may: user => mayDo(PROJECT, 'marketing', 'approve')(user) || mayDo(PROJECT, 'marketing', 'edit')(user),
    input: { task: TASK, decision: needChoice('The answer.', ['approve', 'ask_for_changes']), reason: text('Changes: what to change.') },
    async settle(a, ctx) {
      const task = await taskOf(ctx, a.task), stage = stageNow(task)
      if (a.decision === 'ask_for_changes' && !a.reason) throw new ToolProblem('Give reason: what to change.')
      return { task: task.project.id, track: task.project.trackId, stage: stage.idx, ver: stage.ver, approve: a.decision === 'approve', reason: a.decision === 'approve' ? null : a.reason! }
    },
    async card(s, ctx): Promise<Card> {
      const [task, { waitsNow }] = await Promise.all([taskOf(ctx, s.task), import('@/lib/marketing/board')]), stage = stageNow(task)
      if (stage.idx !== s.stage || stage.ver !== s.ver || !task.viewer.staff || !waitsNow(stage).includes(task.viewer.staff)) throw new ToolProblem(`${stage.name} of ${task.project.trackId} is not waiting for this person’s approval.`)
      const { files, links, notes } = stage.work
      // Changes may send it back to an earlier stage, and to whoever did that one.
      const back = stage.back !== null && stage.back < stage.idx ? task.stages[stage.back] : null
      return {
        title: `${s.approve ? 'Approve' : 'Ask for changes to'} ${stage.name}`,
        lines: [
          { label: 'Task', after: taskName(task) }, { label: 'Done by', after: nameIn(task, stage.owner) }, { label: 'Version', after: `v${stage.ver}` },
          ...(files.length ? [{ label: 'Files', after: files.map(f => f.name).join(', ') }] : []), ...(links.length ? [{ label: 'Links', after: links.map(l => (l.label ? `${l.label} (${linkHost(l.url)})` : linkHost(l.url))).join(', ') }] : []), ...(notes.trim() ? [{ label: 'Notes', after: notes.trim() }] : []),
          ...(s.reason ? [{ label: 'Changes', after: s.reason }] : []),
        ],
        also: [s.approve ? 'The work goes on to whoever is next.' : back ? `It goes back to ${back.name}: ${nameIn(task, back.owner)} is told.` : `${nameIn(task, stage.owner)} is told.`],
      }
    },
    async run(s) {
      done(await (await actions()).decideMktStage(s.task, s.approve, s.reason ?? undefined, { stage: s.stage, ver: s.ver, level: null }))
      return { said: s.approve ? 'Approved.' : 'Sent back with the changes.', path: onPage(s.track) }
    },
  }),
]
