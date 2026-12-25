import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/paginate'

// Claims Summary, read: the claims of both kinds by where they stand, paid ones counted as approved. The page and the
// AI connector's claims_report (lib/mcp/toolkit/finance.ts) say the same figures.

type Client = Awaited<ReturnType<typeof createClient>>

export async function readClaimsSummary(supabase: Client) {
  const claims = await fetchAllRows((lo, hi) => supabase.from('claims').select('claim_type, status, amount').order('id', { ascending: true }).range(lo, hi))

  const stats = {
    benefit: { approved: 0, pending: 0, rejected: 0, approvedAmt: 0, pendingAmt: 0 },
    project: { approved: 0, pending: 0, rejected: 0, approvedAmt: 0, pendingAmt: 0 },
  }

  for (const c of claims ?? []) {
    const type = c.claim_type as 'benefit' | 'project'
    const amt = Number(c.amount)
    if (c.status === 'approved' || c.status === 'paid') {
      stats[type].approved++
      stats[type].approvedAmt += amt
    } else if (c.status === 'pending') {
      stats[type].pending++
      stats[type].pendingAmt += amt
    } else if (c.status === 'rejected') {
      stats[type].rejected++
    }
  }

  return stats
}
