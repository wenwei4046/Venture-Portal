'use server'

import { updateTag } from 'next/cache'
import { requirePermission } from '@/lib/auth'
import { AD_STATUS_TAG } from './ad-status-server'

/** At most one forced read every 10 s, whoever presses (the token is shared with the CRM's ad figures). */
const GAP_MS = 10_000
let lastAt = 0

/**
 * Insight › By ad's *Refresh status* (2026-12-10, the owner: an ad paused in Ads Manager shows at once, not after the minute's
 * cache): drops the kept statuses so the next read asks Meta. Lead View · View, as the page. The screen reads the page again.
 */
export async function refreshAdStatuses(): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requirePermission('leads')
  const now = Date.now()
  if (now - lastAt < GAP_MS) return { ok: true }
  lastAt = now
  updateTag(AD_STATUS_TAG)
  return { ok: true }
}
