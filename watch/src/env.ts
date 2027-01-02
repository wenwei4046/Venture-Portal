/** What the Worker is given: wrangler.jsonc's addresses, and the secrets it names — never their values. */
export interface Env {
  DB: D1Database
  WATCH_URL: string
  PORTAL_URL: string
  PORTAL_ORIGINS: string
  SUPABASE_URL: string
  /** The publishable key every browser already holds. check.ts sends no other. */
  SUPABASE_ANON_KEY?: string
  /** The watch's own push identity — not the portal's, whose key also opens the portal's push outbox. */
  WATCH_VAPID_PUBLIC_KEY?: string
  WATCH_VAPID_PRIVATE_KEY?: string
  /** `https://<team>.cloudflareaccess.com` */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  OWNER_EMAIL?: string
  /** Opens health_load() and nothing else (load.ts). Not set: how hard the database works is not asked. */
  WATCH_LOAD_KEY?: string
  /** /feed's: its own application of Access, and the two service tokens that may read it — each one's id, never its secret. */
  FEED_AUD?: string
  /** Claude's hourly reading. */
  FEED_CLIENT_ID?: string
  /** The portal's System Health page. */
  FEED_PORTAL_CLIENT_ID?: string
}
