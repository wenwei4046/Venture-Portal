import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { campKitFromRow, EMPTY_KIT, type CampKit } from '@/lib/marketing/campaigns'
import { createClient } from '@/lib/supabase/client'

// What a campaign is made with, read in the browser each time its window opens — a company added since, a name typed on the last
// one, is there —, what was read before standing in it until then.

let kit = EMPTY_KIT
let going: Promise<boolean> | null = null
const ears = new Set<() => void>()

/** The kit a page of the server's brought along. */
export function seedKit(next: CampKit) {
  kit = next
  ears.forEach(e => e())
}
/** One read at a time; false when it did not come. */
function read(): Promise<boolean> {
  going ??= (async () => (createClient() as unknown as SupabaseClient).rpc('mkt_campaign_kit'))()
    .then(({ data, error }) => {
      if (!error) seedKit(campKitFromRow(data))
      return !error
    }, () => false)
    .finally(() => { going = null })
  return going
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
/** `on`: what the window was opened with — another, and it is read again; `missed`: told when it could not be. */
export function useKit(on: object | null, missed: () => void): CampKit {
  const tell = useRef(missed)
  useEffect(() => { tell.current = missed })
  useEffect(() => { if (on) void read().then(ok => { if (!ok) tell.current() }) }, [on])
  return useSyncExternalStore(hear, () => kit, () => EMPTY_KIT)
}
