import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FileBucketApi } from '@/lib/storage/server'

/**
 * The public copies of a published story's photos (2026-12-27 — the 2990 POS reads its stories from here, docs/pos-sync/contract.md;
 * mig 20261227223000). A tablet cannot sign in, so what a story shows customers is copied into the public bucket
 * `product-stories`, under names that tell nothing, and taken away again once it is shown no more. WHICH is the database's to say
 * (`mkt_product_copies`: never a draft's, never a home's nobody put in use), and its policies take nothing else into that
 * bucket nor out of it: this module only does what it is handed. Asked after a save, under the writer's own session, and every
 * hour for whatever was left (api/member-queue).
 */

const PUBLIC = 'product-stories'
/** Whoever a photo was given to may keep it this long: taken down, it is gone from everywhere within two minutes (Loo, 2027-01-01), for the POS
 * hears of it within half a one. */
const KEEP = 'public, max-age=60'
/** So many at once, and so many a run: the rest goes with the next. */
const AT_ONCE = 4
const A_RUN = 200

interface Plan { make: { name: string; from: string }[]; drop: string[] }
const planOf = (v: unknown): Plan => {
  const p = (v ?? {}) as { make?: unknown; drop?: unknown }
  return {
    make: (Array.isArray(p.make) ? p.make : []).filter((x): x is Plan['make'][number] => typeof x?.name === 'string' && typeof x?.from === 'string'),
    drop: (Array.isArray(p.drop) ? p.drop : []).filter((x): x is string => typeof x === 'string'),
  }
}
const files = (db: SupabaseClient, bucket: string) => db.storage.from(bucket) as unknown as FileBucketApi

/** `key`: one product's; null: every product's (the hourly job alone). What does not go now is asked for again the next time. `wrong` is told what was refused. */
export async function syncProductPhotos(db: SupabaseClient, key: string | null, wrong?: (error: unknown) => void): Promise<{ made: number; gone: number } | null> {
  const ask = (done: string[]) => db.rpc('mkt_product_copies', { p_key: key, p_done: done })
  const { data, error } = await ask([])
  if (error) {
    console.error('[product photos] not asked', error.code ?? 'unknown')
    wrong?.(error)
    return null
  }
  const plan = planOf(data)
  const [make, drop] = [plan.make.slice(0, A_RUN), plan.drop.slice(0, A_RUN)]
  const made: string[] = []
  let next = 0
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let i = next++; i < make.length; i = next++) {
      const r = await files(db, 'marketing').copyTo(PUBLIC, make[i].from, make[i].name, { cacheControl: KEEP })
      if (r.error) console.error('[product photos] not copied', r.error.status)
      else made.push(make[i].name)
    }
  }))
  if (!made.length && make.length >= 3) wrong?.('not-copied')
  const gone = drop.length ? await files(db, PUBLIC).remove(drop) : null
  if (gone?.error) {
    console.error('[product photos] not taken away', gone.error.status)
    wrong?.('not-deleted')
  }
  let [there, away] = [made.length, gone?.data?.length ?? 0]
  // Said once they are there: from now on a story is told with them.
  if (there || away) {
    const told = await ask(made)
    if (told.error) {
      console.error('[product photos] not noted', told.error.code ?? 'unknown')
      wrong?.(told.error)
    }
    // Not wanted any more by the time it was there — a home taken down meanwhile: it goes again at once.
    const late = planOf(told.data).drop.filter(name => made.includes(name))
    if (late.length) {
      const off = await files(db, PUBLIC).remove(late)
      if (off.error) console.error('[product photos] not taken away', off.error.status)
      there -= late.length
      away += off.data?.length ?? 0
    }
  }
  return { made: there, gone: away }
}
