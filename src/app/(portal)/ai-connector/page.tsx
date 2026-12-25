import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { requirePage, requirePermission } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { EVERYTHING } from '@/lib/mcp/activity'
import { withoutTool } from '@/lib/mcp/coverage'
import { HvPage, PageHead } from '@/components/hrv/kit'
import AiConnectorView from './_components/AiConnectorView'
import { loadActivity, loadMain, loadPeople, loadTools } from './_lib/load'

export const dynamic = 'force-dynamic'

/** AI Connector (2026-12-24): whose AI reads the portal and may change it, what each asked, and every tool there is. The Principal's, with Settings. */
export default async function AiConnectorPage() {
  await requirePage('/ai-connector')
  const user = await requirePermission('settings')
  if (user.viewingAs) redirect('/dashboard')
  const [people, activity, tools, main, head] = await Promise.all([loadPeople(), loadActivity(EVERYTHING), loadTools(), loadMain(), headers()])
  const host = head.get('x-forwarded-host') ?? head.get('host') ?? 'erp.houzsventure.com'
  return (
    <HvPage>
      <PageHead eyebrow="Setting" title="AI Connector" />
      <AiConnectorView
        people={people} activity={activity} tools={tools} main={main} without={withoutTool()}
        address={`https://${host}/api/mcp/v1`} canEdit={canDo(user, 'settings', 'manage')}
      />
    </HvPage>
  )
}
