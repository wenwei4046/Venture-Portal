/** What the Worker is given: wrangler.jsonc's addresses, and the secrets it names — never their values. */
export interface Env {
  DB: D1Database
  WATCH_URL: string
  PORTAL_URL: string
  PORTAL_ORIGINS: string
  SUPABASE_URL: string
  /** The publishable key every browser already holds. Never the service role's: check.ts refuses to send one. */
  SUPABASE_ANON_KEY?: string
  /** The watch's own push identity — not the portal's, whose key also opens the portal's push outbox. */
  WATCH_VAPID_PUBLIC_KEY?: string
  WATCH_VAPID_PRIVATE_KEY?: string
  /** `https://<team>.cloudflareaccess.com` */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  OWNER_EMAIL?: string
}
