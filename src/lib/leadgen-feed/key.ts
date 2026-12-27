import { providedSecret } from '@/lib/erp-sync/auth'
import { keyMatchesHash } from '@/lib/pos-sync/stories'
import { LEADGEN_FEED_KEY_SHA256 } from './orders'

/**
 * Who may ask Lead Gen OS's feed (docs/leadgen-feed/contract.md): one key for every route of it, sent in `x-sync-secret`
 * (`Authorization: Bearer` is taken too). The portal holds its SHA-256 alone (orders.ts), compared in constant time, and
 * fails closed: no hash, nobody.
 *
 * Null: the caller holds the key. Else the answer to send — 503 no key set, 401 not the key.
 */
export function feedKeyRefusal(headers: Headers, sha256Hex: string = LEADGEN_FEED_KEY_SHA256): { status: 401 | 503; error: string } | null {
  if (!/^[0-9a-f]{64}$/.test(sha256Hex)) return { status: 503, error: 'leadgen feed not configured' }
  if (!keyMatchesHash(providedSecret(headers), sha256Hex)) return { status: 401, error: 'Unauthorized' }
  return null
}
