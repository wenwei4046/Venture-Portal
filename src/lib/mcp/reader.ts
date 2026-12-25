import { closedBoxes, storedTabsFrom } from '@/lib/page-tabs'
import { actionsFromJson } from '@/lib/permission-actions'
import { isSensitiveField } from '@/lib/permission-matrix'
import { reachFromJson } from '@/lib/sub-department-reach'
import type { User } from '@/types'
import { heldBoxes, mineFrom, scopeOf, type Scope } from './scope'

/** What the database says of one person: to their own session, or `ai_connector_persons()` to whoever opens AI Connector. */
export interface Access {
  /** `ai_connector_mine()`'s answer. */
  mine: unknown
  permissions: unknown
  actions: unknown
  tabs: unknown
  sensitive: unknown
  reach: unknown
}

/** The person as the portal's pages know them while their AI reads — a page taken off it is one the readers find shut. */
export function readerOf(row: Omit<User, 'permissions'>, access: Access): { scope: Scope; user: User } {
  const permissions = Array.isArray(access.permissions) ? access.permissions.filter((k): k is string => typeof k === 'string') : []
  const holder = { permissions, actions: access.actions, tabs: access.tabs }
  const scope = scopeOf(mineFrom(access.mine), holder)
  const boxes = heldBoxes(holder)
  return {
    scope,
    user: {
      ...row,
      permissions,
      actions: actionsFromJson(access.actions),
      sensitive: (Array.isArray(access.sensitive) ? access.sensitive : []).filter(isSensitiveField),
      reach: reachFromJson(access.reach),
      tabs: scope.pages ? boxes.filter(box => scope.pages!.includes(box.slice(0, box.lastIndexOf('.')))) : boxes,
      closed: closedBoxes(storedTabsFrom(access.tabs)),
      canSwitchView: permissions.includes('view_switch'),
    },
  }
}
