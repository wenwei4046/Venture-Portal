// An ad's status on Insight › By ad (2026-12-10 — the user: "我是否能知道目前正在跑的广告有哪些？帮我做筛选条件（running, pause,
// delete)", then "按建议做"). Meta's effective_status where the system user can read the ad's account; else an estimate from
// the chats: one in the last 7 days = Running, else Paused (the CRM's rule, lib/member/crm-ad-running.ts). An estimate is
// never Deleted. Pure; tested in ad-status.test.ts. The reading is ad-status-server.ts.

export type AdStatus = 'running' | 'paused' | 'deleted'
export interface AdState { status: AdStatus; estimated: boolean }

export const AD_STATUS_LABEL: Record<AdStatus, string> = { running: 'Running', paused: 'Paused', deleted: 'Deleted' }
export const AD_QUIET_DAYS = 7

const PAUSED = new Set(['PAUSED', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED', 'DISAPPROVED'])
const GONE = new Set(['DELETED', 'ARCHIVED'])

/** Meta's effective_status in the filter's three words; null when Meta said nothing we know. */
export function statusOfMeta(effective: string | null | undefined): AdStatus | null {
  const st = (effective ?? '').toUpperCase()
  if (!st) return null
  if (GONE.has(st)) return 'deleted'
  if (PAUSED.has(st)) return 'paused'
  return 'running' // ACTIVE, WITH_ISSUES, IN_PROCESS, PENDING_REVIEW, PREAPPROVED, PENDING_BILLING_INFO
}

/** Meta's word, else the estimate from the ad's last chat. */
export function adStateOf(effective: string | null | undefined, lastChatAt: string | null | undefined, now: Date): AdState {
  const meta = statusOfMeta(effective)
  if (meta) return { status: meta, estimated: false }
  const last = lastChatAt ? Date.parse(lastChatAt) : NaN
  const recent = Number.isFinite(last) && now.getTime() - last <= AD_QUIET_DAYS * 864e5
  return { status: recent ? 'running' : 'paused', estimated: true }
}

/** The Graph Batch answer (one per ad, in order) as ad id → effective_status; refused or missing ads left out. */
export function parseStatusBatch(ids: string[], answers: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!Array.isArray(answers)) return out
  ids.forEach((id, i) => {
    const a = answers[i] as { code?: number; body?: string } | null
    if (!a || a.code !== 200 || typeof a.body !== 'string') return
    try {
      const b = JSON.parse(a.body) as { effective_status?: unknown }
      if (typeof b.effective_status === 'string' && b.effective_status) out[id] = b.effective_status.slice(0, 40)
    } catch { /* not JSON: left out */ }
  })
  return out
}

/** How many of the rows each status has. */
export function statusCounts(states: Array<AdState | null | undefined>): Record<AdStatus | 'all', number> {
  const n = { all: 0, running: 0, paused: 0, deleted: 0 }
  for (const s of states) { if (!s) continue; n.all++; n[s.status]++ }
  return n
}
