import { adLabel } from './ads'
import type { LeadContact } from './types'

/**
 * The Inbox's filters over the list (2026-12-07 — the user: "上方我希望可以筛选广告活动；使用CS or template or ai agent").
 * A chat's ad group is its campaign when Meta named one, else the ad itself (Lead View's ads have no campaign names
 * until Settings › Ads fetches them), else Organic.
 */
export type AdGroup = { key: string; label: string }

export function adGroupOf(c: Pick<LeadContact, 'adId' | 'adCampaign' | 'adName' | 'sourceAd'>): AdGroup {
  if (!c.adId) return { key: 'organic', label: 'Organic' }
  const camp = c.adCampaign?.trim()
  if (camp) return { key: 'c:' + camp, label: camp }
  return { key: 'a:' + c.adId, label: adLabel(c) || `Ad ${c.adId}` }
}

/** Who answers the chat now — the Rule chip's NOW: the AI Agent, a template waiting on the customer, else CS. */
export type Replier = 'cs' | 'template' | 'ai'
export const REPLIERS: Array<{ v: Replier; label: string }> = [
  { v: 'cs', label: 'Customer Service' },
  { v: 'template', label: 'Template' },
  { v: 'ai', label: 'AI Agent' },
]

export function replierOf(c: Pick<LeadContact, 'aiOn' | 'flowState'>): Replier {
  if (c.aiOn) return 'ai'
  if (c.flowState === 'running') return 'template'
  return 'cs'
}

/** The ad groups in a list, most chats first (Organic last), each with its count. */
export function adGroupMenu(rows: Array<Pick<LeadContact, 'adId' | 'adCampaign' | 'adName' | 'sourceAd'> & { n?: number }>): Array<AdGroup & { n: number }> {
  const m = new Map<string, AdGroup & { n: number }>()
  for (const r of rows) {
    const g = adGroupOf(r)
    const cur = m.get(g.key)
    if (cur) cur.n += r.n ?? 1
    else m.set(g.key, { ...g, n: r.n ?? 1 })
  }
  return [...m.values()].filter(g => g.n > 0).sort((a, b) => (a.key === 'organic' ? 1 : 0) - (b.key === 'organic' ? 1 : 0) || b.n - a.n || a.label.localeCompare(b.label))
}
