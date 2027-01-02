import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '@/lib/supabase/admin'
import { acceptedSecrets, providedSecret, secretMatchesAny } from '@/lib/erp-sync/auth'
import { storedFeedSecret } from '@/lib/erp-sync/feed-secret'
import { answerOf, askedOf } from '@/lib/erp-sync/product-photos'

/**
 * GET /api/erp/v1/product-photos — which photo each of 2990's products has in its POS's catalogue, as Marketing put it up (contract §17, 2027-01-02). Loo: "POS system 是从
 * Marketing View 这边来 upload 那个 product 的照片。原本 House ERP 那边 upload 照片，你就给它 sync 就好 … 以后换照片只能从 Marketing 这边换". Nothing is sent: the ERP asks, once a minute, and
 * fetches the photos it does not have by themselves (`[photoId]/route.ts`).
 *
 * A MACHINE READER, a new endpoint of a feed that is allowed (CLAUDE.md › Machine ingest): the key it has already, compared in constant time and failing closed; the service role
 * for the feed's own function alone, `erp_pos_photos_asked`, which answers ids — of no photo but those, no name, no story, no price — and notes when it was asked.
 *
 * `?have=<version>` says "that list is in place here", which is what the product's page goes by; `&not=<modelId,…>`: but for these, which could not be put in. 200 the list, or
 * `{ version, same: true }` · 401 wrong key · 500 a database fault · 503 no key set, or held off here: the ERP keeps what it has.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  const secrets = acceptedSecrets(process.env.ERP_SYNC_SECRET, await storedFeedSecret())
  if (secrets.length === 0) return NextResponse.json({ error: 'erp sync not configured' }, { status: 503, headers })
  if (!secretMatchesAny(providedSecret(request.headers), secrets)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })

  const { have, not } = askedOf(request.url)
  const { data, error } = await (adminClient() as unknown as SupabaseClient).rpc('erp_pos_photos_asked', { p_have: have, p_not: not })
  const answer = error ? null : answerOf(data)
  if (!answer) {
    console.error('[erp] the product photos could not be read', error?.message ?? 'no answer')
    return NextResponse.json({ error: 'the product photos could not be read' }, { status: 500, headers })
  }
  return answer.status === 503 ? NextResponse.json({ error: 'held off by the portal' }, { status: 503, headers }) : NextResponse.json(answer.body, { headers })
}
