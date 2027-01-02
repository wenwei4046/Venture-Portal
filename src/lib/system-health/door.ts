import 'server-only'
import { WATCH_URL } from '@/lib/watch/config'

/**
 * The watch's one door for the portal's server, and the key to it: the portal's own service token of Cloudflare Access, two secrets of
 * Vercel's, read here and nowhere else — never logged, never sent to a browser, never in an error. Two files open it: watch.ts reads,
 * check-in.ts says that a job ran. Null: not set here, as on a computer or in a preview.
 */
export function door(): { feed: string; key: Record<string, string> } | null {
  const id = process.env.WATCH_FEED_CLIENT_ID?.trim()
  const secret = process.env.WATCH_FEED_CLIENT_SECRET?.trim()
  return WATCH_URL && id && secret ? { feed: `${WATCH_URL}/feed`, key: { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret } } : null
}
