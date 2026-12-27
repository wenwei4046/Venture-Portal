import {
  acceptMktStage, addMktSubtask, decideMktStage, deliverMktSubtask, markMktPost, pressMktFor, reviewMktSubtask, saveMktStageFiles, saveMktSubtask, saveMktWork,
  startMktStage, submitMktStage, takeMktSubtask, unmarkMktPost, type Clash, type Kept, type MktPress, type MktWorkPatch,
} from '@/lib/marketing/actions'
import type { StageAt } from '@/lib/marketing/board'
import { addMktStageOption } from '@/lib/marketing/task-actions'
import type { MktTaskPage } from '@/lib/marketing/task'

// The steps of a task's page in the hands of whoever takes them: one's own, each by its own action — or, `who`, a colleague's, every
// one of them through the one door a manager presses for somebody by (`pressMktFor`). The page asks for a step; for whom it is stands here.

/** The stage in hand of a task, or a sub-task of it. */
export interface HandOf {
  project: string
  part: string | null
}
export type Pressed = { ok: true; page?: MktTaskPage | null } | { ok: false; reason: string }
/** Files as they are saved: the whole list, and the one it was made from. */
type Files = NonNullable<MktWorkPatch['files']>
type FilesWere = NonNullable<MktWorkPatch['was']>['files']

export function handsOf(who: string | null) {
  const press = (p: MktPress) => pressMktFor(who as string, p)
  return {
    who,
    accept: ({ project, part }: HandOf, at: StageAt | null): Promise<Pressed> =>
      who ? press(part ? { step: 'sub_accept', project, subtask: part } : { step: 'accept', project, at }) : part ? takeMktSubtask(project, part, false) : acceptMktStage(project, at),
    start: ({ project, part }: HandOf, at: StageAt | null): Promise<Pressed> =>
      who ? press(part ? { step: 'sub_start', project, subtask: part } : { step: 'start', project, at }) : part ? takeMktSubtask(project, part, true) : startMktStage(project, at),
    /** Handed in, or — a sub-task — sent to whoever gave it. */
    send: ({ project, part }: HandOf, at: StageAt | null, pick: string | null): Promise<Pressed> =>
      who ? press(part ? { step: 'sub_send', project, subtask: part } : { step: 'submit', project, at, pick }) : part ? deliverMktSubtask(project, part) : submitMktStage(project, pick, at),
    /** The yes it waits for; `why`: not yet, and what should change. `v`: which one of a sub-task was looked at. */
    answer: ({ project, part }: HandOf, at: StageAt | null, v: number, why?: string): Promise<Pressed> => {
      if (who && part) return press(why === undefined ? { step: 'sub_approve', project, subtask: part, v } : { step: 'sub_changes', project, subtask: part, v, reason: why })
      if (who) return press(why === undefined ? { step: 'approve', project, at } : { step: 'changes', project, at, reason: why })
      if (part) return why === undefined ? reviewMktSubtask(project, part, true) : reviewMktSubtask(project, part, false, why)
      return decideMktStage(project, why === undefined, why, at)
    },
    give: ({ project }: HandOf, stage: number, sub: { title: string; staff: string; due: string; field: string | null }): Promise<Pressed> =>
      who ? press({ step: 'sub_add', project, stage, ...sub }) : addMktSubtask(project, sub.title, sub.staff, sub.due, sub.field),
    /** What is typed: only what changed. */
    save: ({ project, part }: HandOf, stage: number, work: Omit<MktWorkPatch, 'files'>): Promise<Kept<{ at: string; theirs?: Clash }>> =>
      who ? press(part ? { step: 'sub_save', project, subtask: part, work } : { step: 'save', project, stage, work }) : part ? saveMktSubtask(project, part, work) : saveMktWork(project, stage, work),
    files: ({ project, part }: HandOf, stage: number, files: Files, was: FilesWere): Promise<Kept<{ page: MktTaskPage | null; at: string }>> => {
      const work = { files, was: { files: was } }
      return who ? press(part ? { step: 'sub_save', project, subtask: part, work } : { step: 'save', project, stage, work })
        : part ? saveMktSubtask(project, part, work) : saveMktStageFiles(project, stage, files, was)
    },
    /** An option of a choice of this task alone. */
    option: ({ project }: HandOf, stage: number, field: string, option: string): Promise<{ ok: true; option: string; page: MktTaskPage | null } | { ok: false; reason: string }> =>
      who ? press({ step: 'option', project, stage, field, option }) : addMktStageOption(project, stage, field, option),
    /** A post's day marked posted, with its link; null: not posted. */
    post: ({ project }: HandOf, stage: number, field: string, link: string | null): Promise<Pressed> => {
      if (who) return press(link === null ? { step: 'unpost', project, stage, field } : { step: 'post', project, stage, field, link })
      return link === null ? unmarkMktPost(project, stage, field) : markMktPost(project, stage, field, link)
    },
  }
}
export type TaskHands = ReturnType<typeof handsOf>
