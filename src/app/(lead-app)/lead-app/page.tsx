import { redirect } from 'next/navigation'
import { loginIsPersonal } from '@/lib/account/personal-login'
import { getUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { canDo } from '@/lib/permission-actions'
import { actionsOnPage, opensPage } from '@/lib/page-tabs'
import { opensLeadAppOnPhone } from '@/lib/one-app'
import { DEFAULT_HOURS, DEFAULT_INFO } from '@/lib/leads/info'
import {
  loadCampaigns, loadHours, loadInbox, loadInboxTotals, loadInfo, loadLabels, loadLeadConfig, loadLeave, loadOutlets, loadQuickReplies, loadThread, loadUnreadMarks,
} from '@/lib/leads/server'
import { readsWithoutSeeing, withMetaUnread } from '@/lib/leads/inbox'
import { metaUnread } from '@/lib/leads/meta-sync'
import LeadApp from '@/components/lead-app/LeadApp'
import type { Tab } from '@/components/lead-app/vm'

export const dynamic = 'force-dynamic'

/**
 * Lead View on a phone (2026-11-28). Whoever holds Lead View opens it; each tab opens as its desktop page would
 * (Inbox = /leads, Leads = /leads/list), and what the chat writes follows the Inbox's own boxes — the writes are the
 * desktop's Server Actions, gated on /leads. `?c=` opens a chat, `?t=leads|profile` a tab.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; t?: string }> }) {
  const user = await getUser()
  if (!user) redirect('/login?next=/lead-app')
  // Without Lead View (a Revenue member never holds it) the start sends them to their own face — it never sends here.
  if (!can(user, 'leads')) redirect('/')
  const { c, t } = await searchParams
  const open = {
    inbox: opensPage(user.tabs, '/leads'), leads: opensPage(user.tabs, '/leads/list'),
    // Part ③ (2026-11-28): Insight and Campaigns tabs, Profile › General info and Working hours — each as its desktop page opens.
    insight: opensPage(user.tabs, '/leads/insight'), campaigns: opensPage(user.tabs, '/leads/campaigns'),
    info: opensPage(user.tabs, '/leads/info'), hours: opensPage(user.tabs, '/leads/hours'),
  }
  // The Inbox's writes as its own boxes leave them (requirePage's narrowing, for this one page).
  const onInbox = { ...user, actions: actionsOnPage(user.actions ?? {}, user.closed ?? [], '/leads') }
  // Me on Profile (2026-11-28): a login of one's own only — never while viewing as somebody (askPersonalLogin says no then).
  // Part ③'s reads are the desktop pages' own and small, beside the Inbox's (Insight's figures are read when its tab opens).
  const none = Promise.resolve(null)
  const [config, inbox, labels, marks, outlets, personal, quick, info, hours, leave, campaigns, totals] = await Promise.all([
    loadLeadConfig(), loadInbox(), loadLabels(), loadUnreadMarks(), loadOutlets(), user.viewingAs ? Promise.resolve(false) : loginIsPersonal(),
    open.inbox ? loadQuickReplies() : none, open.info ? loadInfo() : none, open.hours ? loadHours() : none, open.hours ? loadLeave() : none,
    open.campaigns ? loadCampaigns() : none, loadInboxTotals(),
  ])
  const contacts = inbox.ok ? inbox.data : []
  // Messenger's own unread counts, as the desktop Inbox reads them; Meta not answering keeps Lead View's.
  const pages = contacts.filter(x => x.channel === 'messenger' && !x.isTest && x.pageId).map(x => x.pageId as string)
  // However old the chat is: the list holds the newest 500 alone. One that cannot be read leaves the list.
  const pick = open.inbox && c ? c : null
  const [counts, thread] = await Promise.all([metaUnread(pages, process.env.META_SYSTEM_USER_TOKEN?.trim()), pick ? loadThread(pick) : null])
  const tab: Tab = t === 'leads' || t === 'profile' || t === 'insight' || t === 'campaigns' ? t : 'inbox'
  return (
    <LeadApp
      config={config.ok ? config.data : { today: '', brands: [], waiting: 0, unhanded: 0 }}
      contacts={withMetaUnread(contacts, counts)}
      totals={totals.ok ? { ...totals.data, waiting: withMetaUnread(totals.data.waiting, counts) } : null}
      initialThread={thread?.ok ? thread.data : null}
      initialTab={tab}
      marked={marks.ok ? marks.data : []}
      labels={labels.ok ? labels.data : []}
      outlets={outlets.ok ? outlets.data : []}
      canReply={open.inbox && canDo(onInbox, 'leads', 'create')}
      canEdit={open.inbox && canDo(onInbox, 'leads', 'edit')}
      open={open}
      csName={user.name || 'Customer Service'}
      me={{ name: user.viewingAs?.name ?? user.name ?? '', sub: `${user.email} · Lead View` }}
      home={!opensLeadAppOnPhone(user)}
      canSwitch={!!user.canSwitchView && !user.viewingAs}
      viewingAs={user.viewingAs?.name ?? null}
      keepUnread={readsWithoutSeeing(user)}
      now={new Date().toISOString()}
      problem={!config.ok ? config.reason : !inbox.ok ? inbox.reason : null}
      personal={personal && !user.viewingAs}
      quick={quick?.ok ? quick.data : []}
      info={info?.ok ? info.data : open.info ? DEFAULT_INFO : null}
      hours={hours?.ok ? hours.data : open.hours ? DEFAULT_HOURS : null}
      leave={leave?.ok ? leave.data : null}
      campaigns={campaigns?.ok ? campaigns.data : []}
    />
  )
}
