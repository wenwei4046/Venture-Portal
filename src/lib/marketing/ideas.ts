// The Ideation Bank (2026-12-20, mig 20261220180000 — the user: "想要做一个给他们存放 Ideation 的地方，因为 Task 是会 Done
// 的"): an idea kept until somebody takes it off; a task opened from it leaves it there. Pure.

import { calledName } from './called'

export interface Idea {
  id: string
  title: string
  note: string
  link: string | null
  /** The subsidiary it is for; null: none yet. */
  sub: string | null
  by: string
  day: string
  /** The viewer wrote it, or manages Marketing: theirs to change and to delete. */
  mine: boolean
}
export interface IdeaSub { id: string; name: string; emoji: string; closed?: true }
export interface IdeaBank { ideas: Idea[]; subs: IdeaSub[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])

/** mkt_ideas_list(), as the page draws it. */
export function ideasFromRow(v: unknown): IdeaBank {
  const o = isObj(v) ? v : {}
  return {
    ideas: objs(o.ideas).filter(i => str(i.id)).map(i => ({
      id: str(i.id), title: str(i.title), note: str(i.note), link: /^https?:\/\//i.test(str(i.link)) ? str(i.link) : null,
      sub: str(i.sub) || null, by: calledName(str(i.by)), day: str(i.day).slice(0, 10), mine: i.mine === true,
    })),
    subs: objs(o.subs).filter(x => str(x.id)).map(x => ({ id: str(x.id), name: str(x.name), emoji: str(x.emoji) || '🏢', ...(x.closed === true ? { closed: true } : {}) })),
  }
}

/** What the search and the subsidiary picked leave — every word somewhere in the idea. */
export function findIdeas(ideas: readonly Idea[], q: string, sub: string): Idea[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return ideas.filter(i => (!sub || i.sub === sub) && words.every(w => `${i.title} ${i.note} ${i.by}`.toLowerCase().includes(w)))
}

/** What New Project's Task Detail starts with when a task is opened from an idea. */
export const ideaBrief = (i: Pick<Idea, 'note' | 'link'>) => [i.note, i.link].filter(Boolean).join('\n').slice(0, 4000)
