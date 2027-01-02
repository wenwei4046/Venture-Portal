import type { SupabaseClient } from '@supabase/supabase-js'

/** At most this many files go in one hourly run. */
export const LEFTOVERS_PER_RUN = 200

/**
 * The hourly job's part in the photos drivers take (2027-01-02, mig 20270102010000): the files nobody needs any more — of a photo the ERP took off a day ago and nobody uses, of
 * one not used for ninety days, of an edit that stands for no photo — are let go and named by `mkt_delivery_leftovers`, the service role's alone, and taken out of the bucket here.
 * What the bucket did not take out is named again the next hour. The member-queue cron hands in its own client: this module imports nothing from admin.ts. Counts only; null: the
 * list could not be read.
 */
export async function sweepDeliveryPhotos(db: SupabaseClient, wrong?: (error: unknown) => void): Promise<{ listed: number; deleted: number } | null> {
  const { data, error } = await db.rpc('mkt_delivery_leftovers', { p_limit: LEFTOVERS_PER_RUN })
  if (error) wrong?.(error)
  if (error || !Array.isArray(data)) return null
  const names = data.filter((n): n is string => typeof n === 'string')
  if (!names.length) return { listed: 0, deleted: 0 }
  const gone = await db.storage.from('marketing').remove(names).then(r => r, () => null)
  const deleted = gone && !gone.error ? gone.data?.length ?? 0 : 0
  if (!deleted && names.length >= 3) wrong?.('not-deleted')
  return { listed: names.length, deleted }
}
