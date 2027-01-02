import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { whatsAppMediaInfo } from '@/lib/whatsapp/media'

/**
 * Every photo, video and file kept (mig 20261028110000 — the user: "要确保不论是客户还是客服发的图片，影片，文件都是直接
 * 显示的"): Meta's addresses expire after a while, so what a customer or the Page sent is copied into the bucket
 * lead-media under its conversation's folder and the message points at our copy. Handed the webhook's client (the
 * service role's — lead_media_to_keep / lead_media_kept are its alone). Never throws: a file Meta no longer serves,
 * or one over the bucket's 25 MB, stays at Meta's address. WhatsApp gives an id, not an address (mig 20261214200000): the
 * address is asked for with the token, and fetched with it.
 */

export const KEEP_LIMIT = 25 * 1024 * 1024
const AT_ONCE = 6

/** Meta's own CDN only — nothing else is fetched. */
export function metaCdnUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\/[A-Za-z0-9.-]+\.(fbcdn\.net|fbsbx\.com|facebook\.com)\//.test(url) ? url : null
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'application/pdf': 'pdf',
}

/** Where a message's file goes: its conversation's folder, by the message's id — a file keeps its own name. */
export function keptPath(contactId: string, messageId: number, mime: string, body: string): string {
  const named = /^\[File\] (.+)$/.exec(body.trim())?.[1]?.replace(/[\\/]/g, '_').slice(-120)
  return `chat/${contactId}/meta-${messageId}-${named ?? `file.${EXT[mime] ?? mime.split('/')[1]?.replace(/[^a-z0-9]/g, '') ?? 'bin'}`}`
}

/** Storage's "that name is taken" (R2's own words or Supabase Storage's). */
function alreadyThere(e: { message?: string; statusCode?: string | number; status?: number }): boolean {
  return Number(e.status ?? e.statusCode) === 409 || /already exists/i.test(e.message ?? '')
}

interface Row { id: number; contactId: string; url: string | null; mediaId?: string | null; body: string }

export async function keepMedia(client: SupabaseClient, fetchImpl: typeof fetch = fetch, wrong?: (error: unknown) => void): Promise<number> {
  const listed = await client.rpc('lead_media_to_keep')
  if (listed.error) {
    console.error('lead_media_to_keep failed:', listed.error.message)
    wrong?.(listed.error)
    return 0
  }
  const kept: Array<{ id: number; path: string; mime: string }> = []
  let refused = 0
  const one = async (row: Row) => {
    const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
    const info = row.mediaId && token ? await whatsAppMediaInfo(row.mediaId, token, fetchImpl) : null
    const url = info ? (info.ok ? info.url.toString() : null) : metaCdnUrl(row.url)
    if (!url) return
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(15000), ...(info ? { headers: { Authorization: `Bearer ${token}` } } : {}) })
      if (!res.ok) return
      const blob = await res.blob()
      if (!blob.size || blob.size > KEEP_LIMIT) return
      const mime = ((info?.ok && info.mime) || res.headers.get('content-type') || blob.type || '').split(';')[0].trim() || 'application/octet-stream'
      const path = keptPath(row.contactId, row.id, mime, row.body)
      // Never upsert (2026-12-15): lead-media is on R2 since 2026-10-23, which refuses to replace a file, so every copy
      // failed and photos stayed on Meta's expiring address. The name is the message's own: one already there is its copy.
      const up = await client.storage.from('lead-media').upload(path, blob, { contentType: mime, upsert: false })
      if (up.error && alreadyThere(up.error)) {
        kept.push({ id: row.id, path, mime })
        return
      }
      if (up.error) {
        console.error('lead media copy failed:', up.error.message)
        refused++
        return
      }
      kept.push({ id: row.id, path, mime })
    } catch {
      // Meta did not answer: asked again after the next delivery.
    }
  }
  // Six at a time (2026-12-30): one by one, the 15,000 of the imported chats would have expired at Meta first.
  const rows = (listed.data ?? []) as Row[]
  for (let i = 0; i < rows.length; i += AT_ONCE) await Promise.all(rows.slice(i, i + AT_ONCE).map(one))
  // One odd file is its own trouble; three, where none was kept, are not.
  if (!kept.length && refused >= 3) wrong?.('not-copied')
  if (!kept.length) return 0
  const done = await client.rpc('lead_media_kept', { p_rows: kept })
  if (done.error) {
    console.error('lead_media_kept failed:', done.error.message)
    wrong?.(done.error)
    return 0
  }
  return Number(done.data ?? 0)
}
