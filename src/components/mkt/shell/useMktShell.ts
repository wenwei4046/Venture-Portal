'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { mktNoticesFromRow, mktShellFromRow, type MktNotice, type MktShellData } from '@/lib/marketing/shell'
import { BELL, MINUTE, tell, usePulse } from './pulse'

/**
 * The sidebar's counts and subsidiaries (`mkt_shell()`), read on the person's own session from the browser: when the
 * shell mounts, as something is new for them or was changed here (pulse.ts), and with another page or the window looked at
 * again once they are a minute old. Never a Server Action fired by a navigation (speed.md). Null until the first answer —
 * the rows draw without their counts meanwhile.
 */
export function useMktShell(pathname: string): MktShellData | null {
  const [data, setData] = useState<MktShellData | null>(null)
  const { now, due } = usePulse(async () => {
    try {
      const db = createClient() as unknown as SupabaseClient
      const { data: row, error } = await db.rpc('mkt_shell')
      if (!error) setData(mktShellFromRow(row))
      return !error
    } catch {
      // The sidebar keeps what it drew.
      return false
    }
  }, { on: ['notice', 'wrote', 'read'], live: BELL, deaf: 2 * MINUTE })
  useEffect(() => { if (due()) now() }, [pathname, due, now])
  useEffect(() => {
    // A page that changed what the shell counts (an accepted quotation's notice, 2026-11-12) says so.
    const wrote = () => tell('wrote')
    window.addEventListener('mkt:shell-reload', wrote)
    return () => window.removeEventListener('mkt:shell-reload', wrote)
  }, [])
  useEffect(() => {
    // How many photos from deliveries are new still: said with the answer to each press on one (deliveries/useDeliveries.ts), so nobody asks for it again.
    const photos = (e: Event) => { const n: unknown = (e as CustomEvent).detail; if (typeof n === 'number') setData(was => was && { ...was, counts: { ...was.counts, product: n } }) }
    window.addEventListener('mkt:new-photos', photos)
    return () => window.removeEventListener('mkt:new-photos', photos)
  }, [])
  return data
}
/** A line of the bell or a comment was read here: what counts them asks again. */
export const countAgain = () => tell('read')

export interface QuoteState { status: string; tasks: number | null }

/** Whether each accepted quotation the bell names has its work assigned yet (`mkt_quote_states`, mig 20261113100000) —
 * read with the bell's list; nothing for anybody but Marketing's managers. */
export async function readQuoteStates(ids: string[]): Promise<Record<string, QuoteState>> {
  try {
    const db = createClient() as unknown as SupabaseClient
    const { data, error } = await db.rpc('mkt_quote_states', { p_ids: ids })
    if (error || !data || typeof data !== 'object') return {}
    const out: Record<string, QuoteState> = {}
    for (const [id, v] of Object.entries(data as Record<string, { status?: unknown; tasks?: unknown }>)) {
      out[id] = { status: String(v?.status ?? ''), tasks: typeof v?.tasks === 'number' ? v.tasks : null }
    }
    return out
  } catch {
    return {}
  }
}

/** The bell's list (`mkt_notices()`), read when the panel opens: a hundred, so a comment nobody has read is among them. */
export async function readMktNotices(): Promise<MktNotice[] | null> {
  try {
    const db = createClient() as unknown as SupabaseClient
    const { data, error } = await db.rpc('mkt_notices', { p_limit: 100 })
    return error ? null : mktNoticesFromRow(data)
  } catch {
    return null
  }
}
