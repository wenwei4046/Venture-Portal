// Why there is no button (Loo, 27 Dec 2026: "Task 没有按钮时写原因"): where whoever looks can press nothing on a task or a stage, what it
// waits for — in a few words, and true for them. One place for the task's page, My Space and the phone. Pure.

/** Somebody it waits for, as they are called; without a login nobody can press it themselves — a manager can, for them. */
export interface WhyWho {
  name: string
  login: boolean
}

export interface WhyFacts {
  /** Seen as somebody: read only. */
  as?: string | null
  /** The task stands still, or has not begun: in words of its own. */
  still?: string
  /** What comes next on it. null: nothing more. */
  next: 'accept' | 'start' | 'work' | 'yes' | null
  /** Whoever looks has it themselves, and may only look. */
  mine?: boolean
  who: readonly WhyWho[]
  /** All of them have to say yes, not one of them. */
  every?: boolean
}

export const PAUSED = 'Paused'
export const VIEW_ONLY = 'View only'
export const UNPLANNED = 'Not planned yet'
export const startsAfter = (stage: string) => `Starts after ${stage}`

export function whyNot({ as, still, next, mine, who, every }: WhyFacts): string {
  if (still) return still
  if (!next) return ''
  if (as) return `Viewing as ${as}`
  if (mine) return VIEW_ONLY
  if (!who.length) return 'Nobody has it'
  if (who.every(w => !w.login)) return who.length === 1 ? `${who[0].name} has no login` : `${who.map(w => w.name).join(' and ')} have no login`
  const names = who.map(w => w.name).join(every ? ' and ' : ' or ')
  if (next === 'yes') return `With ${names} to approve`
  return next === 'work' ? `With ${names}` : `Waiting for ${names} to ${next}`
}
