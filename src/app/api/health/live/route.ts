import { NextResponse } from 'next/server'

/**
 * GET /api/health/live — does the portal's own server answer, and which build is it? The watch that stands outside Venture
 * asks every minute (watch/, `.claude/rules/portal-wide/watch.md`); anybody may.
 *
 * It asks nothing of anybody: no database, no cookie, no session. So when it fails it is the portal itself, and while only the
 * database is down it still answers — a read added here would have the watch blame the wrong place.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json(
    // The build's own name (next.config.ts), the one /sw.js answers with. Empty off Vercel.
    { ok: true, build: process.env.NEXT_PUBLIC_APP_VERSION || 'local', at: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
