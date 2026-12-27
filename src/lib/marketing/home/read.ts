import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { homesOf, type Homes } from './room'

/** Everybody's homes again, on the person's own session from the browser — as the chat reads its threads: when one goes to a
 * colleague's home a while after the page was read. Null when it cannot be. */
export async function readHomesNow(): Promise<Homes | null> {
  try {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_homes')
    return error ? null : homesOf(data)
  } catch {
    return null
  }
}
