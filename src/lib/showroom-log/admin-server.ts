import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { Setup } from './admin'
import { setupOf } from './setup-of'

/** Each showroom's link and lists; the database asks Marketing · Manage again. */
export async function readShowroomAdmin(): Promise<Setup> {
  const { data, error } = await ((await createClient()) as unknown as SupabaseClient).rpc('showroom_log_admin')
  if (error) throw new Error('The showroom link could not be read')
  return setupOf(data)
}
