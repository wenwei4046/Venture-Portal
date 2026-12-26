import type { User } from '@/types'
import { actionsOnPage, opensPath } from '@/lib/page-tabs'
import { canDo } from '@/lib/permission-actions'
import { NEW_TASK } from './new-task-links'

/** Who may open New Task: Marketing · Create as its page keeps it — never while viewing as somebody. `tabs`: as the view lists them. */
export function mayNewTask(user: User, tabs: readonly string[] | undefined = user.tabs): boolean {
  if (user.viewingAs || !opensPath(tabs, NEW_TASK)) return false
  return canDo(user.closed?.length ? { ...user, actions: actionsOnPage(user.actions ?? {}, user.closed, NEW_TASK) } : user, 'marketing', 'create')
}
