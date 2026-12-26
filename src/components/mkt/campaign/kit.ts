import { useEffect, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { campKitFromRow, EMPTY_KIT, type CampKit } from '@/lib/marketing/campaigns'
import { createClient } from '@/lib/supabase/client'

// What a campaign is made with, read in the browser as its window opens and kept five minutes, as the router keeps a page.

const FRESH = 5 * 60_000
let kit = EMPTY_KIT
let at = 0
let going = false
const ears = new Set<() => void>()

/** The kit a page of the server's brought along. */
export function seedKit(next: CampKit) {
  kit = next
  at = Date.now()
  ears.forEach(e => e())
}
/** A name was typed that the list has not yet: it is read again when a window opens next. */
export const forgetKit = () => { at = 0 }
async function read() {
  if (going || Date.now() - at < FRESH) return
  going = true
  const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_campaign_kit').then(r => r, () => ({ data: null, error: true }))
  going = false
  if (!error) seedKit(campKitFromRow(data))
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export function useKit(on: boolean): CampKit {
  useEffect(() => { if (on) void read() }, [on])
  return useSyncExternalStore(hear, () => kit, () => EMPTY_KIT)
}
