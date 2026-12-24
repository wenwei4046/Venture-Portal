import { NextResponse } from 'next/server'

/**
 * Where an AI agent learns who signs people in for /api/mcp/v1 (RFC 9728, 2026-12-24): the portal's own Supabase Auth.
 * Public by design — it names two addresses and nothing else. Asked at the bare address and with the connector's path after it.
 */
export const dynamic = 'force-dynamic'

const CONNECTOR = 'api/mcp/v1'

export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path } = await params
  if (path?.length && path.join('/') !== CONNECTOR) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    resource: `${new URL(request.url).origin}/${CONNECTOR}`,
    resource_name: 'HOUZS Venture Portal',
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ['header'],
  })
}
