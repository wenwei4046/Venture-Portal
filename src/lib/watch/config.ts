/**
 * The watch that stands outside Venture (watch/, `.claude/rules/portal-wide/watch.md`), as the app knows it: where it is, and the
 * public half of its push key — not the portal's (lib/push/config.ts). Neither is a secret. Both are Vercel's environment; until
 * both are set the app offers nothing of it, and everything else runs as it did.
 */
export const WATCH_URL = (process.env.NEXT_PUBLIC_WATCH_URL ?? '').replace(/\/+$/, '')
export const WATCH_PUSH_KEY = process.env.NEXT_PUBLIC_WATCH_PUSH_KEY ?? ''
export const WATCH_IS_SET = WATCH_URL !== '' && WATCH_PUSH_KEY !== ''

/** The scope of the outage alerts' own service worker, public/watch-sw.js. No page of the portal lives under it. */
export const WATCH_SCOPE = '/outage-alerts/'

/** Where a phone keeps what it remembers of the watch (components/pwa/watch-phone.ts): there at all, it is one of its phones. */
export const WATCH_MARK = 'vp-watch-phone'
