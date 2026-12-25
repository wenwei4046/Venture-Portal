import type { PortalTool } from '../tool'
import { REVENUE_APP } from './revenue/app'
import { COMM_CAL } from './revenue/comm-cal'
import { DEPARTMENT } from './revenue/department'
import { PRODUCTS } from './revenue/products'
import { REPORT } from './revenue/report'

/** The Revenue Department's pages and the Revenue app's screens as tools (2026-12-25): each runs its page's own reader. */
export const REVENUE: readonly PortalTool[] = [...COMM_CAL, ...DEPARTMENT, ...PRODUCTS, ...REPORT, ...REVENUE_APP]
