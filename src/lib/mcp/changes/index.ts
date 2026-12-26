import type { PortalChange } from '../change'
import { APPROVALS } from './approvals'
import { ROOMS } from './rooms'

/** Everything an AI may be allowed to change, module by module (2026-12-26): each page's level decides whose AI may. */
export const CHANGES: readonly PortalChange[] = [...ROOMS, ...APPROVALS]
