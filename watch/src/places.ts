/** The three places the watch asks, and the whole of what it ever asks of Venture. */
export type Place = 'web' | 'auth' | 'db'

export const PLACES: readonly Place[] = ['web', 'auth', 'db']

export const NAME: Readonly<Record<Place, string>> = { web: '网页', auth: '登入', db: '资料库' }

export const PATH: Readonly<Record<Place, string>> = {
  // The portal's own server: no database, no cookie (src/app/api/health/live).
  web: '/api/health/live',
  // Supabase Auth's own health.
  auth: '/auth/v1/health',
  // Postgres, through PostgREST: says the time, reads no table (mig health_ping). A GET, so its transaction is READ ONLY.
  db: '/rest/v1/rpc/health_ping',
}

/** 登入、资料库 — in one order, whichever stopped first. */
export const names = (places: readonly Place[]) => PLACES.filter((p) => places.includes(p)).map((p) => NAME[p]).join('、')
