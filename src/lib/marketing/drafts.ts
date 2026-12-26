// New Task kept as a draft while it is typed (mig 20261025211000 — 2026-10-25, the user: "New Project 一有输入就会自动进
// draft（草稿）那边，这样的话内容就不会丢了"): the form as a login typed it, one draft for each it started (a login shared on
// two PCs keeps each its own), dropped once the task is made from it. A draft is the form, not a task: no Track ID, on
// nobody's board, never checked until Create. What stands in one: new-task.ts (`draftOf`, `formOfDraft`); who keeps it:
// components/mkt/newtask/keep.ts.

export type NewMode = 'product' | 'task' | 'recurring'
export const NEW_MODES: readonly NewMode[] = ['product', 'task', 'recurring']

/** A draft on the list — what it is, for whom, when it was last kept; never its form. */
export interface DraftRow {
  id: string
  rev: number
  mode: NewMode | null
  title: string
  sub: string | null
  product: string | null
  updatedAt: string
}

/** One draft opened, with its form as kept. */
export interface OpenDraft {
  id: string
  rev: number
  data: unknown
  /** When it was last kept. */
  at: string
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** mkt_new_drafts(): the caller's drafts, newest first — anything else left out. */
export function draftsFromRow(v: unknown): DraftRow[] {
  if (!Array.isArray(v)) return []
  return v.filter(isObj).flatMap(r => {
    const id = str(r.id)
    if (!id) return []
    return [{
      id,
      rev: Number.isInteger(r.rev) ? (r.rev as number) : 1,
      mode: NEW_MODES.find(m => m === r.mode) ?? null,
      title: str(r.title).trim(),
      sub: str(r.sub) || null,
      product: str(r.product) || null,
      updatedAt: str(r.updatedAt),
    }]
  })
}

/** mkt_new_draft(id): one draft with its form — null when it is not the caller's, or not there. */
export function openDraftFromRow(v: unknown): OpenDraft | null {
  if (!isObj(v) || !str(v.id)) return null
  return { id: str(v.id), rev: Number.isInteger(v.rev) ? (v.rev as number) : 1, data: v.data, at: str(v.updatedAt) }
}
