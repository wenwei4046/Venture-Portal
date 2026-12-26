import type { PortalChange } from '../change'
import { APPROVALS } from './approvals'
import { ATTENDANCE_CHANGES } from './attendance'
import { CRM_CHANGES } from './crm'
import { LEAD_CHANGES } from './leads'
import { MARKETING_CHANGES } from './marketing'
import { ROOMS } from './rooms'

/** Everything an AI may be allowed to change, module by module (2026-12-26): each page's level decides whose AI may. */
export const CHANGES: readonly PortalChange[] = [...ROOMS, ...APPROVALS, ...ATTENDANCE_CHANGES, ...CRM_CHANGES, ...MARKETING_CHANGES, ...LEAD_CHANGES]
