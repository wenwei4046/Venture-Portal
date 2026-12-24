import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requirePage, requirePermission } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { createClient } from '@/lib/supabase/server'
import type { ConnectorPerson } from '@/lib/mcp/people'
import { HvPage, PageHead } from '@/components/hrv/kit'
import AiConnectorView from './_components/AiConnectorView'

export const dynamic = 'force-dynamic'

/** AI Connector (2026-12-24): whose AI reads the portal, and which of their pages. The Principal's, with Settings. */
export default async function AiConnectorPage() {
  await requirePage('/ai-connector')
  const user = await requirePermission('settings')
  if (user.viewingAs) redirect('/dashboard')
  const supabase = (await createClient()) as unknown as SupabaseClient
  const [{ data, error }, head] = await Promise.all([supabase.rpc('ai_connector_people'), headers()])
  if (error) throw new Error(`Could not load AI Connector: ${error.message}`)
  const host = head.get('x-forwarded-host') ?? head.get('host') ?? 'erp.houzsventure.com'
  return (
    <HvPage>
      <PageHead eyebrow="Setting" title="AI Connector" />
      <AiConnectorView people={(data ?? []) as ConnectorPerson[]} address={`https://${host}/api/mcp/v1`} canEdit={canDo(user, 'settings', 'manage')} />
    </HvPage>
  )
}
