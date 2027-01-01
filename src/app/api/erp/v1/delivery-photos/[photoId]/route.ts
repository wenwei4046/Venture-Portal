import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { isPhotoId, photoPath, PHOTO_MAX_BYTES, pictureOf } from '@/lib/erp-sync/delivery-photos'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'
import type { FileBucketApi } from '@/lib/storage/server'

/**
 * PUT /api/erp/v1/delivery-photos/<photoId> — one photo of a delivery, its bytes as the body (contract §16, 2027-01-01): a photo the portal asked for in its answer to the
 * text (`../route.ts`). The one PUT there is: a photo is no JSON, and the same one sent twice is the same once.
 *
 * Under the same exception as its text — the ERP's key, constant time, failing closed; the service role for `ingest_erp_delivery_photo`, which says whether it is wanted and
 * notes that it is here, and for putting the file into the private bucket in between. 200 it is here (or was) · 404 not known: send the text first · 410 taken off
 * meanwhile · 413 over 4 MB · 415 not a JPG, WebP or PNG, whatever it is called · 401 wrong key · 500 a database fault · 503 no key, or the file store did not take it.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DOC = 'delivery-photos'
type Is = 'unknown' | 'off' | 'here' | 'want' | 'kept'

export async function PUT(request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  const secrets = acceptedSecrets(process.env.ERP_SYNC_SECRET, await storedFeedSecret())
  if (secrets.length === 0) return NextResponse.json({ error: 'erp sync not configured' }, { status: 503 })
  if (!secretMatchesAny(providedSecret(request.headers), secrets)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { photoId } = await params
  const sb = adminClient() as unknown as SupabaseClient
  const say = async (http: number, status: string, message: string) => {
    await sb.from('erp_sync_events').insert({ doc_no: DOC, status, message: `photo ${isPhotoId(photoId) ? photoId : 'without an id'}: ${message}` })
    return NextResponse.json(http === 200 ? { ok: true } : { error: message }, { status: http })
  }
  const ask = async (path?: string) => {
    const { data, error } = await sb.rpc('ingest_erp_delivery_photo', { p_photo: photoId, ...(path ? { p_path: path } : {}) })
    return error ? { fault: error.message } : { is: data as Is }
  }
  const answer = (is: Is) => (is === 'unknown' ? say(404, 'skipped', 'not known, send the text of its delivery first') : is === 'off' ? say(410, 'skipped', 'taken off meanwhile') : say(200, 'duplicate', 'here already'))

  if (!isPhotoId(photoId)) return answer('unknown')
  const first = await ask()
  if (first.fault !== undefined) return say(500, 'error', first.fault)
  if (first.is !== 'want') return answer(first.is)

  const over = () => say(413, 'rejected', 'over 4 MB')
  if (Number(request.headers.get('content-length')) > PHOTO_MAX_BYTES) return over()
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.byteLength > PHOTO_MAX_BYTES) return over()
  const picture = pictureOf(bytes)
  if (!picture) return say(415, 'rejected', 'not a JPG, WebP or PNG')

  const files = sb.storage.from('marketing') as unknown as FileBucketApi
  const path = photoPath(photoId, picture)
  let put = await files.upload(path, bytes, { contentType: picture.mime })
  if (put.error?.status === 409) {
    // Left by a try that stopped half way — or put there this very moment by another one.
    const now = await ask()
    if (now.fault !== undefined) return say(500, 'error', now.fault)
    if (now.is !== 'want') return answer(now.is)
    await files.remove([path])
    put = await files.upload(path, bytes, { contentType: picture.mime })
  }
  if (put.error) return say(503, 'error', put.error.message)

  const kept = await ask(path)
  // Not noted: the next try finds the file there and puts its own in its place.
  if (kept.fault !== undefined) return say(500, 'error', kept.fault)
  if (kept.is === 'off' || kept.is === 'unknown') {
    await files.remove([path])
    return answer(kept.is)
  }
  return say(200, 'applied', `kept, ${Math.ceil(bytes.byteLength / 1024)} KB`)
}
