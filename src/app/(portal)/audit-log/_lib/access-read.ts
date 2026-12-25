import type { createClient } from '@/lib/supabase/server'

// Audit Log › Access: who read what, newest first (2026-12-25, lifted out of the page so that an AI's access_history
// reads the very same — lib/mcp/toolkit/principal.ts).

type Client = Awaited<ReturnType<typeof createClient>>

/**
 * The log under one of the page's filters: '' the privileged reads alone, 'page' the page views, 'all' everything, else
 * one kind of record.
 */
export function accessLog(supabase: Client, resource: string | undefined) {
  let query = supabase
    .from('access_log')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })

  // Page views arrived on 2026-09-01 and outnumber everything else by an order
  // of magnitude, so the default view is the one this page was built for — the
  // privileged reads. 'page' and 'all' are a click away, and neither is hidden.
  if (resource === 'page') {
    query = query.eq('resource_type', 'page')
  } else if (resource && resource !== 'all') {
    query = query.eq('resource_type', resource)
  } else if (!resource) {
    query = query.neq('resource_type', 'page')
  }
  return query
}

/** What a kind of record is called; its own word when it has no name here. */
export function formatResource(type: string): string {
  const labels: Record<string, string> = {
    director_payouts: 'Director Payouts',
    director_salary_print: 'Director Print',
    hr_staff_costs: 'HR Staff Costs',
    page: 'Page',
  }
  return labels[type] ?? type
}
