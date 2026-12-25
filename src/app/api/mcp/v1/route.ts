import { NextResponse } from 'next/server'
import { agentCaller } from '@/lib/mcp/caller'
import { handleMessage, refusal } from '@/lib/mcp/protocol'

/**
 * POST /api/mcp/v1 — the AI connector (2026-12-24): an AI agent (Claude, and Duet through it) reads the portal as the
 * person who connected it. A POST because the Model Context Protocol is one; by itself it writes nothing: what the Principal
 * opened may be changed through the page's own action, once the person said yes (2026-12-26). The third system let past
 * the no-POST rule, and unlike the two feeds it has a person behind it: their own OAuth key, RLS, no service role
 * (.claude/rules/portal-wide/ai-connector.md).
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const BODY_LIMIT = 100_000

export async function POST(request: Request) {
  const caller = await agentCaller(request)
  if (caller === null) {
    // What tells the agent where to sign in (RFC 9728).
    const metadata = `${new URL(request.url).origin}/.well-known/oauth-protected-resource/api/mcp/v1`
    return NextResponse.json(refusal(null, -32001, 'Sign in to the portal to connect.'), {
      status: 401,
      headers: { ...NO_STORE, 'WWW-Authenticate': `Bearer resource_metadata="${metadata}"` },
    })
  }
  if (caller === 'refused') {
    return NextResponse.json(refusal(null, -32002, 'This account may not connect an AI agent.'), { status: 403, headers: NO_STORE })
  }

  const body = await request.text()
  if (body.length > BODY_LIMIT) return NextResponse.json(refusal(null, -32600, 'Too large'), { status: 413, headers: NO_STORE })
  let message: unknown
  try {
    message = JSON.parse(body)
  } catch {
    return NextResponse.json(refusal(null, -32700, 'Parse error'), { status: 400, headers: NO_STORE })
  }

  const answer = await handleMessage(message, caller)
  if (!answer) return new Response(null, { status: 202, headers: NO_STORE })
  return NextResponse.json(answer, { headers: NO_STORE })
}

/** No server-sent stream and no sessions: the protocol's own answer for that is 405. */
export async function GET() {
  return NextResponse.json({ error: 'POST Model Context Protocol messages here.' }, { status: 405, headers: { Allow: 'POST' } })
}
