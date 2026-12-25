import type { PortalTool } from '../tool'
import { CRM } from './crm'
import { EVERYONE } from './everyone'
import { FINANCE } from './finance'
import { HR } from './hr'
import { LEADS } from './leads'
import { MARKETING } from './marketing'
import { PRINCIPAL } from './principal'
import { REVENUE } from './revenue'

/**
 * Every function of the portal an AI has as a tool of its own (2026-12-25), in the order AI Connector lists them. A page
 * with none says why in coverage.ts, and coverage.test.ts holds every page of the portal to one or the other.
 */
export const TOOLKIT: readonly PortalTool[] = [...EVERYONE, ...PRINCIPAL, ...FINANCE, ...HR, ...REVENUE, ...CRM, ...MARKETING, ...LEADS]
