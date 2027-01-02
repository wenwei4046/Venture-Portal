import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { isPhotoId } from '@/lib/erp-sync/delivery-photos'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'
import type { FileBucketApi } from '@/lib/storage/server'

/**
 * GET /api/erp/v1/product-photos/<photoId> — the photo itself, its bytes as the answer (contract §17, 2027-01-02): one the ERP was told a product of 2990's has (`../route.ts`).
 * Under the same exception as the list. The service role asks `erp_pos_photo_file` where it lies — which answers for no other file of Marketing's, and for that one only while a
 * product has it — and reads it from the private bucket; nothing is written. 200 · 401 wrong key · 404 no product has it (any more): the next list says what does · 500 it could
 * not be read · 503 no key.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  const secrets = acceptedSecrets(process.env.ERP_SYNC_SECRET, await storedFeedSecret())
  if (secrets.length === 0) return NextResponse.json({ error: 'erp sync not configured' }, { status: 503, headers })
  if (!secretMatchesAny(providedSecret(request.headers), secrets)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })

  const { photoId } = await params
  const gone = () => NextResponse.json({ error: 'no product has this photo' }, { status: 404, headers })
  if (!isPhotoId(photoId)) return gone()
  const sb = adminClient() as unknown as SupabaseClient
  const { data, error } = await sb.rpc('erp_pos_photo_file', { p_photo: photoId })
  const { path, mime } = (data ?? {}) as { path?: unknown; mime?: unknown }
  if (!error && typeof path !== 'string') return gone()
  const file = error ? { data: null, error } : await (sb.storage.from('marketing') as unknown as FileBucketApi).download(String(path))
  if (!file.data) {
    console.error('[erp] a product photo could not be read', photoId, file.error?.message ?? 'no answer')
    return NextResponse.json({ error: 'the photo could not be read' }, { status: 500, headers })
  }
  const bytes = await file.data.arrayBuffer()
  return new NextResponse(bytes, { headers: { ...headers, 'Content-Type': typeof mime === 'string' ? mime : 'image/jpeg', 'Content-Length': String(bytes.byteLength) } })
}
