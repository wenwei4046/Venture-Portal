'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { assignLead, blockLead, correctVoice, draftLeadReply, forwardMessage, giveToAi, readAdChats, readRuleOf, leadAgents, leadMediaLinks, markUnread, readMoreChats, reactToMessage, readThread, replyToLead, replyToMessage, sendLeadMedia, setDraftOutcome, startOver, type DraftForInbox } from '@/lib/leads/actions'
import { FILE_LIMIT, TOO_BIG } from '@/lib/leads/messenger'
import { createClient } from '@/lib/supabase/client'
import { useUpdateOnPlace } from '@/components/pwa/useUpdateOnPlace'
import { isTypingField } from '@/lib/app-update'
import { updateHere } from '@/lib/update-moment'
import { insertQuick, quickMatches, type Shortcut } from '@/lib/leads/quick'
import { outcomeOf } from '@/lib/leads/ai'
import { adLabel, adsManagerLink } from '@/lib/leads/ads'
import { inboxState, type InboxState } from '@/lib/leads/handoff'
import { replyingNow, unreadLabel, mediaKind, isMediaPlaceholder, brandCounts, receiptOf, noteOf, runsOf, inMessengerOrder, mediaFileName, rowStatus, chatSub, bylineOf, replyWindowOf, REPLY_DAYS, type Receipt } from '@/lib/leads/inbox'
import { EMOJI_GROUPS, insertAt, withRecent } from '@/lib/leads/emoji'
import { dayLabel, timeOf, whenFull, whenShort } from '@/lib/leads/time'
import { formatPhone } from '@/lib/leads/phone'
import { flash } from '@/components/hrv/toast'
import { editable } from '@/lib/leads/photo-edit'
import { setLeadUnread } from '@/lib/leads/unread-store'
import PhotoEditor from './PhotoEditor'
import ForwardDialog from './ForwardDialog'
import RichText from './RichText'
import WhatsAppTemplates from './WhatsAppTemplates'
import { VoiceNote } from '@/components/member/crm/shared/voice-note'
import { cancelVoice, recTime, startVoice, stopVoice } from '@/components/member/crm/shared/voice'
import { fitForWhatsApp } from '@/lib/leads/whatsapp-fit'
import { VOICE_OURS, VOICE_THEIRS } from './voice-palette'
import { confirmText, withTelling, writesChinese, type Telling } from '@/lib/bookings/model'
import { countOf, rowsToCount, type InboxGroup, type InboxTotals, type OlderFilter } from '@/lib/leads/inbox-totals'
import { useOlderChats } from '@/lib/leads/use-older-chats'
import { useVoiceWords } from '@/lib/leads/use-voice-words'
import OlderChats from '@/components/leads/OlderChats'
import VoiceFix from '@/components/leads/VoiceFix'
import VoiceWords, { type Fix } from '@/components/leads/VoiceWords'
import { outletCounts, passesOutlet, type LeadOutlet, type OutletFilter } from '@/lib/leads/outlets'
import { REPLIERS, adGroupMenu, adGroupOf, replierOf, type Replier } from '@/lib/leads/inbox-filters'
import { previewReplies, previewScope, previewSees, stopped, type TeamMember } from '@/lib/leads/team'
import type { LeadBrand, LeadConfig, LeadContact, LeadLabel, LeadMessage, LeadThread } from '@/lib/leads/types'
import { answeringNow, ruleReply, ruleSource, type RuleOf } from '@/lib/leads/rule-of'
import { infoEntries, infoShortcuts, type LeadInfo } from '@/lib/leads/info'
import { FILES_MAX, type StepFile } from '@/lib/leads/template'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import { CHANNEL_TAG, channelMenu, channelOf, chatName, type ChannelKey } from '@/lib/leads/channel'
import { CHANNEL_LABEL, initials } from './bits'
import Popover from './ui/Popover'
import ContextMenu, { MenuItem } from './ui/ContextMenu'
import CustomerPanel from './CustomerPanel'
import u from './ui/ui.module.css'
import s from './inbox.module.css'

/**
 * Lead View › Inbox (2026-11-02, the v2 handoff `docs/design_handoff_lead_view_v2` §7.1 — `Lead View App.dc.html` lines
 * 52–195, value for value): the conversations (All brands, the filter, All · Waiting · Answered · Handed), the chat (the
 * assignee, ⋯, the bubbles, the pill composer), the customer, and the 44px rail whose history opens as a slide-over.
 *
 * Kept from before, where the drawn screen is least disturbed (the user, 2026-11-02: keep every earlier feature): the
 * brand numbers in the brand menu; search, Unread and the labels behind the filter icon; a message's Reply, React and
 * Forward on hover, quotes, reactions, media, Messenger's grey notes, the read ticks; the runs (one byline over, one time
 * under); Mark as unread closing the chat; who replies now, the ad's links and the Seen state in ⋯; the photo editor;
 * the emoji picker, the shortcuts ("/"), General info and the AI draft card over the composer.
 */

type Filter = InboxState | 'all'
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'answered', label: 'Answered' },
  { id: 'handed', label: 'Handed' },
]
const LIST_REFRESH_MS = 15_000
/** The filter a menu's own counts leave out. */
type Skip = 'branch' | 'ad' | 'replier' | 'channel'

const CH_ICON: Record<ChannelKey, LeadIconName> = { messenger: 'message-circle', instagram: 'instagram', whatsapp: 'message-circle', comment: 'message-square-quote', ig_comment: 'message-square-quote' }

/** A message lands as a row or two (the message, a template's answer): read once, a moment after the last. */
const LIVE_SETTLE_MS = 300

export default function InboxView({
  config,
  contacts: listed,
  totals = null,
  initialThread,
  initialQuery = '',
  canReply,
  canEdit,
  canManage = false,
  keepUnread = false,
  csName,
  aiBrands,
  aiConnected,
  info,
  labels = [],
  marked = [],
  outlets = [],
  team = null,
}: {
  config: LeadConfig
  contacts: LeadContact[]
  /** Every chat counted, and those that wait whatever their age (mig 20261229170000); null counts the list alone. */
  totals?: InboxTotals | null
  initialThread: LeadThread | null
  /** The header's search, handed in on the address (`?q=`). */
  initialQuery?: string
  canReply: boolean
  canEdit: boolean
  /** Lead View · Manage: may give a conversation to a CS (mig 20261027150000). */
  canManage?: boolean
  /** A Principal: opening a chat leaves it unread (lib/leads/inbox.ts › readsWithoutSeeing). */
  keepUnread?: boolean
  /** Who is signed in — the hand-over's text and the assignee name them. */
  csName: string
  /** Brands whose AI agent is a copilot. */
  aiBrands: string[]
  /** Is there an API key for the AI Agent at all? */
  aiConnected: boolean
  /** General info (null before its migration): the composer's book. */
  info: LeadInfo | null
  /** Customer Service's labels (mig 20261027190000; empty before it). */
  labels?: LeadLabel[]
  /** The chats this person marked unread to answer later (mig 20261028110000). */
  marked?: string[]
  /** Every brand's outlets (v3 § 3): the Branch menu (the list's top-left) and the customer's Outlet row. */
  outlets?: LeadOutlet[]
  /** Settings › Team (v3 § 4), for Preview as — Lead View · Manage only; null hides the eye. */
  team?: TeamMember[] | null
}) {
  const [brand, setBrand] = useState<string>('all')
  const [brandOpen, setBrandOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState<Filter>(initialQuery ? 'all' : 'waiting')
  const [query, setQuery] = useState(initialQuery)
  const [label, setLabel] = useState<string>('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  // Blocked chats stay out of the list; this filter shows them alone (mig 20261102270000).
  const [blockedOnly, setBlockedOnly] = useState(false)
  // One outlet's chats, or those with none (v3 § 3 — "Inbox 都要能按 outlet 筛选").
  const [outlet, setOutlet] = useState<OutletFilter>('all')
  // Above the columns (2026-12-07): the ad campaign (or the ad, while Meta names no campaign) and who answers now.
  const [adGroup, setAdGroup] = useState<string>('all')
  // The list holds the newest 500 chats; an ad or campaign picked brings in all of its own (2026-12-10 — the user: Inbox
  // "All 33" for an ad Insight counts 239 for, "要，改"). Kept while it stays picked; the 500 win where both have a chat.
  const [adExtra, setAdExtra] = useState<{ key: string; rows: LeadContact[] }>({ key: '', rows: [] })
  const [replier, setReplier] = useState<Replier | 'all'>('all')
  // Messenger, Instagram, each one's comments (2026-12-30 — the user: "要让我分辨ig,fb,留言").
  const [channel, setChannel] = useState<ChannelKey | 'all'>('all')
  const [channelOpen, setChannelOpen] = useState(false)
  // Older than the 500: brought as the list is scrolled to its end, or by what is typed (lib/leads/use-older-chats.ts).
  const wanted: OlderFilter = {
    blocked: blockedOnly,
    ...(brand !== 'all' ? { brand } : {}), ...(outlet !== 'all' ? { outlet } : {}), ...(filter === 'handed' ? { handed: true } : {}),
    ...(adGroup === 'organic' ? { ad: 'none' } : adGroup.startsWith('a:') ? { ad: adGroup.slice(2) } : {}), ...(replier !== 'all' ? { replier } : {}), ...(label ? { label } : {}),
    ...(channel !== 'all' ? { channel } : {}),
  }
  const past = useOlderChats({ listed, waiting: totals?.waiting ?? null, query, filter: wanted, read: readMoreChats })
  const older = past.rows
  const contacts = useMemo(() => {
    const extra = [...(adExtra.key === adGroup ? adExtra.rows : []), ...older]
    if (!extra.length) return listed
    const have = new Set(listed.map(c => c.id))
    return [...listed, ...extra.filter(c => !have.has(c.id) && !!have.add(c.id))].sort((a, b) => (b.lastAt > a.lastAt ? 1 : b.lastAt < a.lastAt ? -1 : 0))
  }, [listed, adExtra, adGroup, older])
  useEffect(() => {
    if (adGroup === 'all' || adGroup === 'organic') return
    const ids = adGroup.startsWith('a:') ? [adGroup.slice(2)] : [...new Set(listed.filter(c => adGroupOf(c).key === adGroup).map(c => c.adId ?? ''))]
    let live = true
    void readAdChats(ids).then(r => { if (live && r.ok) setAdExtra({ key: adGroup, rows: r.data }) })
    return () => { live = false }
    // listed is left out on purpose: the 15-second refresh must not ask again; a new chat of the ad comes in the 500.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adGroup])
  const [adOpen, setAdOpen] = useState(false)
  const [replierOpen, setReplierOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(initialThread?.contact.id ?? contacts[0]?.id ?? null)
  const [threads, setThreads] = useState<Record<string, LeadThread>>(initialThread ? { [initialThread.contact.id]: initialThread } : {})
  const [loading, startLoading] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  // Preview as someone (README § 4): the list, counts and composer as that Team member would have them.
  const [viewAs, setViewAs] = useState<string | null>(null)
  const [vaMenu, setVaMenu] = useState(false)
  const va = (team ?? []).find(m => m.staffId === viewAs) ?? null
  const vaList = (team ?? []).filter(m => m.role !== 'admin')
  useEffect(() => { setQuery(initialQuery); if (initialQuery) setFilter('all') }, [initialQuery])

  // Read here since its last message (readThread marks it seen): its badge goes at once, before the list is read again.
  const [readAt, setReadAt] = useState<Record<string, string>>({})
  // Marked unread to answer later (mig 20261028110000): the server's list, with this screen's marks and opens over it.
  const [marks, setMarks] = useState<Set<string>>(() => new Set(marked))
  const markedKey = marked.join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- markedKey stands for marked
  useEffect(() => { setMarks(new Set(marked)) }, [markedKey])
  const brands = useMemo(() => new Map(config.brands.map(b => [b.id, b])), [config.brands])
  const q = query.trim().toLowerCase()
  const qDigits = q.replace(/[\s-]/g, '')
  const labelsOf = (c: LeadContact) => threads[c.id]?.contact.labels ?? c.labels ?? []
  const inScope = (c: LeadContact) => !va || previewSees(va, threads[c.id]?.contact.outletId ?? c.outletId)
  const outletOf = (c: LeadContact) => threads[c.id]?.contact.outletId ?? c.outletId
  // Every filter but `skip` — each menu counts the chats its own pick would show (2026-12-07).
  const passes = (c: LeadContact, skip?: Skip) => {
    if (!inScope(c)) return false
    if (skip !== 'channel' && channel !== 'all' && channelOf(c) !== channel) return false
    if (!!(threads[c.id]?.contact.blockedAt ?? c.blockedAt) !== blockedOnly) return false
    if (label && !labelsOf(c).some(l => l.id === label)) return false
    if (skip !== 'branch' && (!passesOutlet(outlet, outletOf(c)) || (brand !== 'all' && c.brandId !== brand))) return false
    if (skip !== 'ad' && adGroup !== 'all' && adGroupOf(c).key !== adGroup) return false
    if (skip !== 'replier' && replier !== 'all' && replierOf(threads[c.id]?.contact ?? c) !== replier) return false
    if (unreadOnly && !(c.unread ?? 0) && !marks.has(c.id)) return false
    if (!q) return true
    const hay = `${c.name} ${c.phone ?? ''} ${c.phone ? formatPhone(c.phone) : ''} ${c.lastText} ${adLabel(c)}`.toLowerCase()
    return hay.includes(q) || (qDigits.length >= 3 && /^\d+$/.test(qDigits) && (c.phone ?? '').includes(qDigits))
  }
  const unreadOf = (c: LeadContact) => (marks.has(c.id) ? Math.max(1, c.unread ?? 0) : readAt[c.id] === c.lastAt ? 0 : c.unread)
  const stateOf = (c: LeadContact) => inboxState({ ...c, unread: unreadOf(c) })
  const inTab = (c: LeadContact) => filter === 'all' || stateOf(c) === filter
  const searched = contacts.filter(c => passes(c))
  // Every chat, not only those read so far — unless what is asked can only be told from a chat itself.
  const groups = totals && !q && !label && !unreadOnly ? totals.groups : null
  const groupPasses = (g: InboxGroup, skip?: Skip) => (!va || previewSees(va, g.outletId)) && g.blocked === blockedOnly
    && (skip === 'branch' || (passesOutlet(outlet, g.outletId) && (brand === 'all' || g.brandId === brand)))
    && (skip === 'ad' || adGroup === 'all' || adGroupOf(g).key === adGroup)
    && (skip === 'replier' || replier === 'all' || g.replier === replier)
    && (skip === 'channel' || channel === 'all' || g.channel === channel)
  const rowsOf = (tab: Filter, skip?: Skip) => (groups
    ? rowsToCount(groups.filter(g => groupPasses(g, skip)), contacts.filter(c => passes(c, skip) && stateOf(c) === 'waiting')
      .map(c => ({ ...c, outletId: outletOf(c), replier: replierOf(threads[c.id]?.contact ?? c) })), tab)
    : contacts.filter(c => passes(c, skip) && inTab(c)).map(c => ({ ...c, outletId: outletOf(c), replier: replierOf(threads[c.id]?.contact ?? c), n: 1 })))
  const branchRows = rowsOf(filter, 'branch')
  const perBrand = brandCounts(branchRows)
  const perOutlet = outletCounts(branchRows, c => c.outletId)
  const adMenu = adGroupMenu(rowsOf(filter, 'ad'))
  const replierRows = rowsOf(filter, 'replier')
  const channels = channelMenu(rowsOf(filter, 'channel').map(c => ({ key: 'commentIg' in c ? channelOf(c as LeadContact) : c.channel ?? 'messenger', n: c.n })))
  const perReplier = (v: Replier) => countOf(replierRows.filter(c => c.replier === v))
  const ofList = useMemo(() => {
    const n: Record<Filter, number> = { waiting: 0, answered: 0, handed: 0, all: searched.length }
    for (const c of searched) n[stateOf(c)]++
    return n
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stateOf reads readAt, listed
  }, [searched, readAt, marks])
  const counts: Record<Filter, number> = groups
    ? { waiting: ofList.waiting, answered: countOf(rowsOf('answered')), handed: countOf(rowsOf('handed')), all: countOf(rowsOf('all')) }
    : ofList
  const shown = searched.filter(c => filter === 'all' || stateOf(c) === filter || c.id === selected)
  // Previewing: nothing they may see → the chat and customer columns are one empty state.
  const vaEmpty = !!va && !contacts.some(inScope)
  // The rail's Inbox dot: anything unread, kept for the shell (lib/leads/unread-store).
  const anyUnread = contacts.some(c => c.id !== selected && (unreadOf(c) ?? 0) > 0)
  useEffect(() => { setLeadUnread(anyUnread) }, [anyUnread])

  const load = useCallback((id: string) => {
    startLoading(async () => {
      const r = await readThread(id)
      if (!r.ok) setError(r.reason)
      else if (r.data) {
        setThreads(t => ({ ...t, [id]: r.data! }))
        if (keepUnread) return
        setReadAt(m => ({ ...m, [id]: r.data!.contact.lastAt }))
        setMarks(m => { if (!m.has(id)) return m; const n = new Set(m); n.delete(id); return n })
      }
    })
  }, [keepUnread])
  const pick = (id: string) => {
    setSelected(id)
    setError(null)
    window.history.replaceState(null, '', `/leads?c=${id}`)
    load(id)
  }
  // Customer Service answers here all day, never leaving the page: a new release is loaded as another chat opens, its
  // address (`?c=`) bringing it back. What was typed in the last chat went with it.
  useUpdateOnPlace(selected, () => isTypingField(document.activeElement), updateHere)
  // The list stays live: read again the moment a message is kept (the private channel `leads:inbox`, mig
  // 20261102260000 — a moment after the last of a burst), every 15 s as a fallback while this tab is in view, and at
  // once when it comes back.
  const router = useRouter()
  const onWords = useVoiceWords(selected, load)
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') router.refresh() }
    const timer = window.setInterval(fresh, LIST_REFRESH_MS)
    document.addEventListener('visibilitychange', fresh)
    let soon: ReturnType<typeof setTimeout> | undefined
    const ping = () => { clearTimeout(soon); soon = setTimeout(fresh, LIVE_SETTLE_MS) }
    const db = createClient()
    let channel: RealtimeChannel | null = null
    let gone = false
    // A private channel joins with the session's own token: Realtime asks realtime.messages' policy who may listen.
    void db.realtime.setAuth().catch(() => undefined).then(() => {
      if (gone) return
      channel = db.channel('leads:inbox', { config: { private: true } }).on('broadcast', { event: 'message' }, ping).on('broadcast', { event: 'words' }, onWords).subscribe()
    })
    return () => {
      gone = true
      clearTimeout(soon)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', fresh)
      if (channel) void db.removeChannel(channel)
    }
  }, [router, onWords])
  // On WhatsApp also what the customer did without writing: read it, received it, reacted; or a message Meta refused later.
  const open = contacts.find(c => c.id === selected)
  const lastAt = open && (open.channel === 'whatsapp' ? [open.lastAt, open.updatedAt, open.deliveredAt, open.readAt].join('|') : open.lastAt)
  const seen = useRef(lastAt)
  useEffect(() => {
    if (selected && lastAt && seen.current !== lastAt) load(selected)
    seen.current = lastAt
  }, [lastAt, selected, load])

  const thread = selected ? threads[selected] ?? null : null
  // A WhatsApp photo just in is still being copied here: the chat is read again until it is, for two minutes.
  useEffect(() => {
    if (!thread?.messages.some(m => m.mediaPending && Date.now() - Date.parse(m.at) < 120_000)) return
    const t = setTimeout(() => load(thread.contact.id), 4000)
    return () => clearTimeout(t)
  }, [thread, load])
  // Mark as unread, to answer later: the chat closes (an open chat would read as seen again) and waits with a badge.
  const markLater = (id: string) => {
    startLoading(async () => {
      const r = await markUnread(id)
      if (!r.ok) { setError(r.reason); return }
      setMarks(m => new Set(m).add(id))
      setReadAt(m => { const n = { ...m }; delete n[id]; return n })
      setSelected(null)
      window.history.replaceState(null, '', '/leads')
    })
  }
  const contact = thread?.contact ?? contacts.find(c => c.id === selected) ?? null
  // A visit booked beside the chat: what the customer is told of it, for the reply box. Nobody is written to until Send.
  const [told, setTold] = useState<(Telling & { id: string; taken: boolean }) | null>(null)
  const brandOf = contact ? brands.get(contact.brandId) : undefined
  // The branch (2026-12-07 — the user: "改成branch"): a brand's row takes the whole brand, an outlet just its chats.
  const pickBranch = (b: string, o: OutletFilter) => {
    setBrand(b)
    setOutlet(o)
    setBrandOpen(false)
  }
  const brandLabel = outlet === 'none' ? 'No branch'
    : outlet !== 'all' ? outlets.find(o => o.id === outlet)?.name ?? 'All branches'
    : brand === 'all' ? 'All branches' : brands.get(brand)?.name ?? 'All branches'
  const adPicked = adGroup === 'all' ? null : adMenu.find(g => g.key === adGroup) ?? null
  const adBtnLabel = adGroup === 'all' ? 'All campaigns' : adPicked?.label ?? (adGroup === 'organic' ? 'Organic' : 'Campaign')
  const replierLabel = replier === 'all' ? 'Anyone replying' : REPLIERS.find(r => r.v === replier)!.label
  const filtering = !!q || unreadOnly || !!label || blockedOnly

  return (
    <div className={s.page}>
    <div className={s.topBar} role="group" aria-label="Filter the conversations">
      <div className={s.topWrap}>
        <button type="button" className={s.topBtn} data-on={adGroup !== 'all' || undefined} onClick={() => setAdOpen(o => !o)} aria-haspopup="menu" aria-expanded={adOpen}>
          <LeadIcon name="megaphone" size={15} className={s.muteIcon} /><span>{adBtnLabel}</span><LeadIcon name="chevron-down" size={15} className={s.muteIcon} />
        </button>
        <Popover open={adOpen} onClose={() => setAdOpen(false)} style={{ top: 36, left: 0, width: 340 }} className={s.topPop} label="Ad campaign">
          <MenuItem selected={adGroup === 'all'} count={adMenu.reduce((n, g) => n + g.n, 0)} onSelect={() => { setAdGroup('all'); setAdOpen(false) }}>All campaigns</MenuItem>
          {adMenu.map(g => (
            <MenuItem key={g.key} selected={adGroup === g.key} count={g.n} onSelect={() => { setAdGroup(g.key); setAdOpen(false) }}>{g.label}</MenuItem>
          ))}
        </Popover>
      </div>
      <div className={s.topWrap}>
        <button type="button" className={s.topBtn} data-on={replier !== 'all' || undefined} onClick={() => setReplierOpen(o => !o)} aria-haspopup="menu" aria-expanded={replierOpen}>
          <LeadIcon name="workflow" size={15} className={s.muteIcon} /><span>{replierLabel}</span><LeadIcon name="chevron-down" size={15} className={s.muteIcon} />
        </button>
        <Popover open={replierOpen} onClose={() => setReplierOpen(false)} style={{ top: 36, left: 0, width: 240 }} label="Who replies">
          <MenuItem selected={replier === 'all'} count={countOf(replierRows)} onSelect={() => { setReplier('all'); setReplierOpen(false) }}>Anyone replying</MenuItem>
          {REPLIERS.map(r => (
            <MenuItem key={r.v} selected={replier === r.v} count={perReplier(r.v)} onSelect={() => { setReplier(r.v); setReplierOpen(false) }}>{r.label}</MenuItem>
          ))}
        </Popover>
      </div>
      <div className={s.topWrap}>
        <button type="button" className={s.topBtn} data-on={channel !== 'all' || undefined} onClick={() => setChannelOpen(o => !o)} aria-haspopup="menu" aria-expanded={channelOpen}>
          <LeadIcon name="message-circle" size={15} className={s.muteIcon} /><span>{channel === 'all' ? 'All channels' : CHANNEL_LABEL[channel]}</span><LeadIcon name="chevron-down" size={15} className={s.muteIcon} />
        </button>
        <Popover open={channelOpen} onClose={() => setChannelOpen(false)} style={{ top: 36, left: 0, width: 240 }} label="Channel">
          <MenuItem selected={channel === 'all'} count={channels.reduce((n, c) => n + c.n, 0)} onSelect={() => { setChannel('all'); setChannelOpen(false) }}>All channels</MenuItem>
          {channels.map(c => (
            <MenuItem key={c.key} selected={channel === c.key} count={c.n} onSelect={() => { setChannel(c.key); setChannelOpen(false) }}>{CHANNEL_LABEL[c.key]}</MenuItem>
          ))}
        </Popover>
      </div>
      {adGroup !== 'all' || replier !== 'all' || channel !== 'all' ? (
        <button type="button" className={s.topClear} onClick={() => { setAdGroup('all'); setReplier('all'); setChannel('all') }}>Clear</button>
      ) : null}
    </div>
    <div className={s.grid}>
      {/* ── Conversations ── */}
      <section className={s.card} aria-label="Conversations">
        <div className={s.listHead}>
          <div className={s.listTools}>
            <div className={s.brandWrap}>
              <button type="button" className={s.brandBtn} onClick={() => setBrandOpen(o => !o)} aria-haspopup="menu" aria-expanded={brandOpen}>
                <LeadIcon name="store" size={15} className={s.muteIcon} /><span>{brandLabel}</span><LeadIcon name="chevron-down" size={15} className={s.muteIcon} />
              </button>
              <Popover open={brandOpen} onClose={() => setBrandOpen(false)} style={{ top: 36, left: 0, right: 0 }} className={s.topPop} label="Branch">
                <MenuItem selected={brand === 'all' && outlet === 'all'} count={perBrand.all ?? 0} onSelect={() => pickBranch('all', 'all')}>All branches</MenuItem>
                {config.brands.map(b => (
                  <div key={b.id} className={s.branchGroup}>
                    <MenuItem selected={brand === b.id && outlet === 'all'} count={perBrand[b.id] ?? 0} onSelect={() => pickBranch(b.id, 'all')}><b>{b.name}</b></MenuItem>
                    {outlets.filter(o => o.brandId === b.id).map(o => (
                      <MenuItem key={o.id} selected={outlet === o.id} count={perOutlet.get(o.id) ?? 0} onSelect={() => pickBranch('all', o.id)}><span className={s.branchName}>{o.name}</span></MenuItem>
                    ))}
                  </div>
                ))}
                {outlets.length ? <MenuItem selected={outlet === 'none'} count={perOutlet.get('none') ?? 0} onSelect={() => pickBranch('all', 'none')}>No branch</MenuItem> : null}
              </Popover>
            </div>
            <div className={s.filterWrap}>
              <button type="button" className={s.filterBtn} data-on={filtering || undefined} title="Filters" aria-label="Filters" aria-expanded={filterOpen} onClick={() => setFilterOpen(o => !o)}>
                <LeadIcon name="sliders-horizontal" size={15} />
              </button>
              <Popover open={filterOpen} onClose={() => setFilterOpen(false)} style={{ top: 36, right: 0 }} className={s.filterPop} label="Filters">
                <label className={s.filterSearch}>
                  <LeadIcon name="search" size={14} />
                  <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, phone, message or ad" aria-label="Search conversations" autoFocus />
                </label>
                <div className={s.filterChips} role="group" aria-label="Show">
                  <span className={s.filterHead}>SHOW</span>
                  <button type="button" className={s.filterChip} aria-pressed={unreadOnly} onClick={() => setUnreadOnly(v => !v)}>Unread</button>
                  <button type="button" className={s.filterChip} aria-pressed={blockedOnly} onClick={() => setBlockedOnly(v => !v)}>Blocked</button>
                </div>
                {labels.length ? (
                  <div className={s.filterChips} role="group" aria-label="Labels">
                    <span className={s.filterHead}>LABELS</span>
                    {labels.map(l => (
                      <button key={l.id} type="button" className={s.filterChip} aria-pressed={label === l.id} onClick={() => setLabel(cur => (cur === l.id ? '' : l.id))}>{l.name}</button>
                    ))}
                  </div>
                ) : null}
              </Popover>
            </div>
            {team && vaList.length ? (
              <div className={s.filterWrap}>
                <button type="button" className={`${s.filterBtn} ${s.vaBtn}`} title="Preview as someone" aria-label="Preview as someone" aria-expanded={vaMenu} onClick={() => setVaMenu(o => !o)}>
                  <LeadIcon name="eye" size={15} />
                </button>
                <Popover open={vaMenu} onClose={() => setVaMenu(false)} style={{ top: 38, right: 0 }} className={s.vaPop} label="Preview as">
                  <span className={s.vaHead}>PREVIEW AS</span>
                  {vaList.map(m => (
                    <button key={m.staffId} type="button" className={s.vaItem} aria-pressed={viewAs === m.staffId} onClick={() => {
                      setViewAs(m.staffId)
                      setVaMenu(false)
                      const sees = (c: LeadContact) => previewSees(m, threads[c.id]?.contact.outletId ?? c.outletId)
                      const cur = contacts.find(c => c.id === selected)
                      if (!cur || !sees(cur)) { const first = contacts.find(sees); if (first) pick(first.id) }
                    }}>
                      <span className={s.vaName}>{m.name}</span>
                      <span className={s.vaSub}>{stopped(m) ? 'Access stopped' : m.role === 'outlet' ? m.outlets.map(id => outlets.find(o => o.id === id)?.name).filter(Boolean).join(', ') || 'No outlet yet' : 'All outlets'}</span>
                    </button>
                  ))}
                </Popover>
              </div>
            ) : null}
          </div>
          {va ? (
            <div className={s.vaBanner} role="status">
              <LeadIcon name="eye" size={14} className={s.vaEye} />
              <div className={s.vaText}><span className={s.vaTitle}>Viewing as {va.name}</span><span className={s.vaScope}>{previewScope(va, outlets)}</span></div>
              <button type="button" className={s.vaExit} onClick={() => setViewAs(null)}>Exit</button>
            </div>
          ) : null}
          <div className={s.tabs} role="group" aria-label="Where they stand">
            {FILTERS.map(f => (
              <button key={f.id} type="button" className={s.tab} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}<span className={s.tabCount} data-waiting={f.id === 'waiting' || undefined}>{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className={s.rows}>
          {shown.length === 0 ? (
            <div className={s.empty}>{contacts.length === 0 ? 'No conversations yet' : 'Nothing here'}</div>
          ) : shown.map(c => {
            const st = stateOf(c)
            const unread = c.id === selected && !keepUnread ? 0 : unreadOf(c)
            const status = rowStatus(c, st)
            const tags = [...labelsOf(c).map(l => l.name), ...(c.isTest ? ['Test'] : [])]
            return (
              <button key={c.id} type="button" className={s.row} aria-current={c.id === selected} onClick={() => pick(c.id)}>
                <span className={s.avatarWrap}>
                  <span className={s.avatar} aria-hidden="true">{initials(c.name)}</span>
                  <span className={s.chMark} data-ch={channelOf(c)} title={CHANNEL_LABEL[channelOf(c)]}><LeadIcon name={CH_ICON[channelOf(c)]} size={10} /></span>
                </span>
                <span className={s.rowBody}>
                  <span className={s.rowTop}>
                    <span className={s.rowName} data-waiting={st === 'waiting' || undefined}>{chatName(c, '—')}</span>
                    <span className={s.rowTime} data-unread={unread ? '' : undefined}>{whenShort(c.lastAt, config.today)}</span>
                  </span>
                  <span className={s.rowMid}>
                    <span className={s.rowLast}>{c.lastText}</span>
                    {unread ? <span className={s.badge} aria-label={`${unread} unread`}>{unreadLabel(unread)}</span> : null}
                  </span>
                  <span className={s.rowFoot}>
                    <span className={s.rowStatus} data-tone={status.tone}>{status.text}</span>
                    {tags.length ? <span className={s.rowLabels}>· {tags.join(' · ')}</span> : null}
                    <span className={s.fill} />
                    <span className={s.rowBrand}><span className={s.rowCh}>{CHANNEL_TAG[channelOf(c)]}</span> · {brands.get(c.brandId)?.name ?? '—'}</span>
                  </span>
                </span>
              </button>
            )
          })}
          {past.left && !(totals && (filter === 'waiting' || unreadOnly)) && !(groups && ofList[filter] >= counts[filter]) ? (
            <OlderChats className={s.older} onMore={past.more} busy={past.busy} failed={past.failed} />
          ) : null}
        </div>
      </section>

      {vaEmpty && va ? (
        <section className={`${s.card} ${s.vaEmpty}`} aria-label="Preview">
          <LeadIcon name={stopped(va) ? 'ban' : 'inbox'} size={22} className={s.vaEmptyIcon} />
          <span className={s.vaEmptyTitle}>{stopped(va) ? 'Access stopped' : `No chats for ${va.name}`}</span>
          <span className={s.vaEmptySub}>{va.why === 'erp' ? "Inactive in ERP, so they can't log in." : stopped(va) ? "Their access is stopped, so they can't log in." : 'Nothing in their outlets right now.'}</span>
        </section>
      ) : (<>
      {/* ── The chat ── */}
      <section className={s.card} aria-label="Chat">
        {contact ? (
          <Chat key={contact.id} contact={contact} thread={thread} brand={brandOf} csName={csName}
            canReply={canReply} canManage={canManage} aiOn={aiBrands.includes(contact.brandId)} aiConnected={aiConnected} info={info} today={config.today}
            loading={loading && !thread} onSent={() => load(contact.id)}
            others={contacts.filter(c => c.id !== contact.id)} brands={brands} onMarkUnread={() => markLater(contact.id)} canEdit={canEdit}
            viewOnly={va && !previewReplies(va) ? va.name : null} told={told?.id === contact.id && !told.taken ? told : null} onTold={() => setTold(x => x && { ...x, taken: true })} />
        ) : (
          <div className={s.empty}>Pick a conversation</div>
        )}
        {error ? <div className={s.error} role="alert" style={{ margin: 12 }}>{error}</div> : null}
      </section>

      {/* ── The customer ── */}
      <section className={s.card} aria-label="Customer">
        {contact ? (
          <CustomerPanel key={contact.id} contact={thread?.contact ?? contact} brand={brandOf} labels={labels} canManage={canManage}
            canEdit={canEdit} csName={csName} onSaved={() => load(contact.id)} outlets={outlets} booking={thread?.booking}
            onVisit={(b, shop, moved) => {
              const chinese = writesChinese((thread?.messages ?? []).filter(m => m.direction === 'in').map(m => m.body))
              if (canReply) setTold(x => ({ id: contact.id, taken: false, words: shop ? confirmText(b, shop, chinese, moved) : '', fresh: shop ? confirmText(b, shop, chinese) : '', was: x?.id === contact.id ? [x.words, x.fresh] : [] }))
              flash(!shop ? 'Cancelled' : canReply ? 'Saved. What to tell them is in the reply box.' : 'Saved')
            }} />
        ) : null}
      </section>
      </>)}

      {/* ── The rail: the history, as a slide-over ── */}
      <div className={s.rail}>
        <button type="button" className={s.railBtn} title="Audit log" aria-label="Audit log" aria-expanded={logOpen} onClick={() => setLogOpen(o => !o)}>
          <LeadIcon name="history" size={16} />
        </button>
      </div>
      {logOpen ? (
        <aside className={s.log} aria-label="Audit log">
          <div className={s.logHead}>
            <LeadIcon name="history" size={16} className={s.muteIcon} /><span className={s.logTitle}>Audit log</span>
            <button type="button" className={s.logClose} title="Collapse" aria-label="Collapse" onClick={() => setLogOpen(false)}><LeadIcon name="chevrons-right" size={16} /></button>
          </div>
          <div className={s.logBody}>
            {!contact ? <span className={s.eventAt}>Pick a chat</span>
              : !(thread?.events ?? []).length ? <span className={s.eventAt}>Nothing here</span>
              : (thread?.events ?? []).map((e, i) => (
                <div key={i} className={s.event}>
                  <div className={s.eventRail}><span className={s.eventDot} /><span className={s.eventLine} /></div>
                  <div className={s.eventText}>
                    <span>{e.what}{e.by ? ` · ${e.by}` : ''}</span>
                    <span className={s.eventAt}>{whenFull(e.at)}</span>
                  </div>
                </div>
              ))}
          </div>
        </aside>
      ) : null}
    </div>
    </div>
  )
}

function Chat({ contact, thread, brand, csName, canReply, canManage, canEdit, aiOn, aiConnected, info, today, loading, onSent, others, brands, onMarkUnread, viewOnly = null, told = null, onTold }: {
  contact: LeadContact
  thread: LeadThread | null
  brand: LeadBrand | undefined
  csName: string
  canReply: boolean
  canManage: boolean
  aiOn: boolean
  aiConnected: boolean
  info: LeadInfo | null
  today: string
  loading: boolean
  onSent: () => void
  others: LeadContact[]
  brands: Map<string, LeadBrand>
  onMarkUnread: () => void
  /** Lead View · Edit: may block or unblock the customer. */
  canEdit: boolean
  /** Previewing somebody who may not reply (README § 4): their name, and the composer is a locked pill. */
  viewOnly?: string | null
  /** What the customer is to be told of a visit booked beside the chat, and that it was taken. */
  told?: Telling | null
  onTold?: () => void
}) {
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<File | null>(null)
  const [forwarding, setForwarding] = useState<LeadMessage | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const replyBox = useRef<HTMLTextAreaElement>(null)
  // It goes when somebody presses Send.
  useEffect(() => {
    if (!told) return
    setText(t => withTelling(t, told).slice(0, 2000))
    onTold?.()
    requestAnimationFrame(() => replyBox.current?.focus())
  }, [told, onTold])
  const putEmoji = (emoji: string) => {
    const box = replyBox.current
    const r = insertAt(text, box?.selectionStart ?? text.length, box?.selectionEnd ?? text.length, emoji)
    setText(r.text.slice(0, 2000))
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(r.caret, r.caret) })
  }
  // "/word" at the end of the reply box: General info's shortcuts it may mean, with their pictures (2026-12-14).
  const infoList = useMemo(() => (info ? infoEntries(info, contact.brandId, today) : []), [info, contact.brandId, today])
  const qm = useMemo(() => quickMatches(text, infoShortcuts(infoList)), [text, infoList])
  /** Pictures of a General info card waiting to go after the words. */
  const [attached, setAttached] = useState<StepFile[]>([])
  const attach = (files: StepFile[]) => setAttached(a => [...a, ...files.filter(f => !a.some(x => x.path === f.path))].slice(0, FILES_MAX))
  const putQuick = (r: Shortcut) => {
    if (!qm) return
    const card = infoList.find(e => r.id === e.card.id)
    if (card) { setText(t => insertQuick(t, qm.typed, card.message).slice(0, 2000)); attach(card.files) }
  }
  const [sending, startSending] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftForInbox | null>(null)
  const [used, setUsed] = useState<DraftForInbox | null>(null)
  const [drafting, startDrafting] = useTransition()
  const [replyingTo, setReplyingTo] = useState<LeadMessage | null>(null)
  const [reacting, setReacting] = useState<number | null>(null)
  /** A word of a voice note being put right, and whose. */
  const [fix, setFix] = useState<(Fix & { id: number }) | null>(null)
  const byMid = useMemo(() => new Map((thread?.messages ?? []).filter(m => m.mid).map(m => [m.mid!, m])), [thread])
  const react = (m: LeadMessage, emoji: string | null) => {
    setReacting(null)
    setError(null)
    startSending(async () => {
      const r = await reactToMessage(m.id, emoji)
      if (!r.ok) { setError(r.reason); return }
      onSent()
    })
  }
  const scroller = useRef<HTMLDivElement>(null)
  const ordered = useMemo(() => inMessengerOrder(thread?.messages ?? []), [thread])
  const runs = useMemo(() => runsOf(ordered, iso => dayLabel(iso)), [ordered])
  const count = thread?.messages.length ?? 0
  // The customer's last message, for the 7-day reply window under the head.
  const lastInAt = useMemo(() => (thread?.messages ?? []).reduce<string | null>((a, m) => (m.direction === 'in' && (!a || m.at > a) ? m.at : a), null), [thread])
  const photoPick = useRef<HTMLInputElement>(null)
  const filePick = useRef<HTMLInputElement>(null)
  const [links, setLinks] = useState<Record<string, string>>({})
  const paths = useMemo(() => [...(thread?.messages ?? []).map(m => m.mediaPath).filter((x): x is string => !!x), ...attached.map(f => f.path)], [thread, attached])
  useEffect(() => {
    const missing = paths.filter(x => !links[x])
    if (!missing.length) return
    void leadMediaLinks(missing).then(r => { if (r.ok) setLinks(l => ({ ...l, ...r.data })) })
  }, [paths, links])
  // Auto-scroll to the newest message whenever the messages change (README §4.5), or its voice note has its words.
  const spoken = thread?.messages.at(-1)?.voice?.words
  useEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight }, [count, spoken])
  // The reply box grows with its words, as the pill does.
  useEffect(() => {
    const box = replyBox.current
    if (!box) return
    box.style.height = '0px'
    box.style.height = `${box.scrollHeight}px`
  }, [text])

  const now = replyingNow(contact, csName)
  const blockedAt = (thread?.contact ?? contact).blockedAt ?? null
  const botOn = now.kind !== 'cs'
  const state = inboxState({ ...contact, unread: 0 })
  const isWa = contact.channel === 'whatsapp'
  const isComment = contact.channel === 'comment'
  const igComment = channelOf(contact) === 'ig_comment'
  // WhatsApp past 24 hours: only an approved template goes (a test chat is only recorded, so it is never shut).
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => { if (!isWa) return; const t = window.setInterval(() => setClock(Date.now()), 30_000); return () => window.clearInterval(t) }, [isWa])
  const waShut = isWa && !contact.isTest && !!thread && (replyWindowOf(lastInAt, clock, 1)?.tone ?? 'shut') === 'shut'
  const [tplOpen, setTplOpen] = useState(false)
  const ad = adLabel(contact)
  const manager = adsManagerLink(contact.adAccount ?? '', contact.adId ?? '')
  const first = (contact.name || '').trim().split(/\s+/)[0] || 'the customer'

  const send = () => {
    const body = text.trim()
    if ((!body && !attached.length) || sending) return
    setError(null)
    startSending(async () => {
      if (body) {
        const r = replyingTo ? await replyToMessage(contact.id, body, replyingTo.id) : await replyToLead(contact.id, body)
        if (!r.ok) { setError(r.reason); return }
        if (used) void setDraftOutcome(used.id, outcomeOf(used.reply, body), body)
        setUsed(null)
        setReplyingTo(null)
        setText('')
        // Its pictures stay over the box: Messenger would refuse them for the same reason.
        if (r.data.notSent) { onSent(); setError('Saved but not sent: ' + r.data.notSent); return }
      }
      // The words first, then each picture, as a saved reply sends them; one that fails stays to be sent again.
      for (const f of attached) {
        const r = await forwardMessage(contact.id, { body: '', mediaPath: f.path, mediaMime: f.mime, mediaUrl: null })
        if (!r.ok) { onSent(); setError(r.reason); return }
        setAttached(a => a.filter(x => x.path !== f.path))
        if (r.data.notSent) { onSent(); setError('Saved but not sent: ' + r.data.notSent); return }
      }
      onSent()
    })
  }
  // A still photo opens the editor first; anything else goes as picked.
  const pickFile = (file: File | undefined) => {
    if (!file || sending) return
    setError(null)
    if (editable(file)) setEditing(file)
    else sendFile(file)
  }
  const sendFile = (picked: File | undefined, note = false) => {
    if (!picked || sending) return
    setError(null)
    if (!isWa && picked.size > FILE_LIMIT) { setError(TOO_BIG); return }
    const caption = note ? '' : text.trim()
    startSending(async () => {
      // As the CRM: made into what WhatsApp shows in place before it goes.
      const fit = isWa ? await fitForWhatsApp(picked) : { ok: true as const, file: picked }
      if (!fit.ok) { setError(fit.error); return }
      const file = fit.file
      if (file.size > FILE_LIMIT) { setError(TOO_BIG); return }
      const name = file.name.replace(/[\\/]/g, '_').slice(-120) || 'file'
      const path = `chat/${contact.id}/${crypto.randomUUID()}-${name}`
      const up = await createClient().storage.from('lead-media').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) { setError('The file could not be uploaded — 25 MB at most.'); return }
      const r = await sendLeadMedia(contact.id, path, file.type || 'application/octet-stream', caption)
      if (!r.ok) { setError(r.reason); return }
      if (!note) setText('')
      setEditing(null)
      onSent()
      if (r.data.notSent) setError('Saved but not sent: ' + r.data.notSent)
    })
  }
  // A voice note, as the CRM's: the mic starts it, then Cancel or Send (WhatsApp).
  const [rec, setRec] = useState<number | null>(null)
  const [recNow, setRecNow] = useState(0)
  useEffect(() => { if (rec === null) return; const t = window.setInterval(() => setRecNow(Date.now()), 500); return () => { window.clearInterval(t); cancelVoice() } }, [rec])
  const record = async () => {
    setError(null)
    const why = await startVoice()
    if (why) { setError(why); return }
    setRecNow(Date.now())
    setRec(Date.now())
  }
  const endRecord = async (go: boolean) => {
    const file = go ? await stopVoice() : null
    if (!go) cancelVoice()
    setRec(null)
    if (file) sendFile(file, true)
  }
  const askDraft = () => {
    setError(null)
    startDrafting(async () => {
      const r = await draftLeadReply(contact.id)
      if (!r.ok) setError(r.reason)
      else setDraft(r.data)
    })
  }
  const useDraft = () => {
    if (!draft) return
    setText(draft.reply)
    setUsed(draft)
    setDraft(null)
  }
  const dismissDraft = () => {
    if (!draft) return
    void setDraftOutcome(draft.id, 'dismissed')
    setDraft(null)
  }
  const aiTitle = !aiConnected ? 'AI not connected (no API key)' : !aiOn ? 'Set up this brand’s AI Agent first (AI Agent › Save)' : 'The AI writes a draft; you edit and send it'

  return (
    <>
      <div className={s.chatHead}>
        <span className={s.chatAvatar} aria-hidden="true">{initials(contact.name)}</span>
        <div className={s.who}>
          <span className={s.whoName}>{chatName(contact, '—')}</span>
          <span className={s.whoSub}>{chatSub(brand?.name ?? '', CHANNEL_LABEL[channelOf(contact)], ad, dayLabel(contact.createdAt))}</span>
        </div>
        {isWa ? null : <RuleChip contact={thread?.contact ?? contact} />}
        <Assignee contact={thread?.contact ?? contact} canManage={canManage} onChanged={onSent} />
        <div className={s.anchor}>
          <button type="button" className={s.more} title="More" aria-label="More" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
            <LeadIcon name="ellipsis" size={18} />
          </button>
          {menuOpen ? (
            <>
              <div className={s.catcher} onClick={() => setMenuOpen(false)} onContextMenu={e => { e.preventDefault(); setMenuOpen(false) }} aria-hidden="true" />
              <div className={s.moreMenu} role="menu">
                <button type="button" role="menuitem" className={s.moreItem} onClick={() => { setMenuOpen(false); onMarkUnread() }}>
                  <LeadIcon name="mail" size={16} className={s.moreIcon} />Mark as unread
                </button>
                {canReply && !isWa ? (
                  <button type="button" role="menuitem" className={s.moreItem} title="The customer's next message runs the reply rules again, as a first message does. Nothing is sent now."
                    onClick={() => {
                      setMenuOpen(false)
                      if (!window.confirm('Start over? The customer’s next message runs the reply rules again, as a first message does. Nothing is sent now.')) return
                      startSending(async () => { const r = await startOver(contact.id); if (!r.ok) setError(r.reason); else onSent() })
                    }}>
                    <LeadIcon name="rotate-ccw" size={16} className={s.moreIcon} />Start over
                  </button>
                ) : null}
                {canEdit ? (
                  // Block (2026-11-02 — the user: "增加block功能"; mig 20261102270000): Lead View's own — Meta lets a Page block only in Business Suite.
                  <button type="button" role="menuitem" className={s.moreItem}
                    onClick={() => {
                      setMenuOpen(false)
                      const on = !blockedAt
                      if (on && !window.confirm(`Block ${first}? No template or AI will answer them, and their chat leaves the Inbox list (Filters › Blocked shows it). Their messages still come in.`)) return
                      startSending(async () => { const r = await blockLead(contact.id, on); if (!r.ok) setError(r.reason); else onSent() })
                    }}>
                    <LeadIcon name="ban" size={16} className={s.moreIcon} />{blockedAt ? 'Unblock' : 'Block'}
                  </button>
                ) : null}
                {contact.adLink || manager || contact.commentUrl ? <div className={s.moreSep} /> : null}
                {contact.commentUrl ? (
                  <a role="menuitem" className={s.moreItem} href={contact.commentUrl} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>
                    <LeadIcon name="external-link" size={16} className={s.moreIcon} />{igComment ? 'View the post on Instagram' : 'View the comment'}
                  </a>
                ) : null}
                {contact.adLink ? (
                  <a role="menuitem" className={s.moreItem} href={contact.adLink} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>
                    <LeadIcon name="external-link" size={16} className={s.moreIcon} />View the ad
                  </a>
                ) : null}
                {manager ? (
                  <a role="menuitem" className={s.moreItem} href={manager} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>
                    <LeadIcon name="external-link" size={16} className={s.moreIcon} />Open in Ads Manager
                  </a>
                ) : null}
                <div className={s.moreSep} />
                <div className={s.moreHead}>NOW</div>
                <button type="button" role="menuitem" className={s.moreItem} disabled>
                  <LeadIcon name={botOn ? 'workflow' : 'headset'} size={16} className={s.moreIcon} />{now.label}
                </button>
                <button type="button" role="menuitem" className={s.moreItem} disabled>
                  <LeadIcon name="circle-dot" size={16} className={s.moreIcon} />{state === 'answered' && contact.lastDir === 'in' ? 'Seen' : state === 'waiting' ? 'Waiting' : state === 'handed' ? 'Handed' : 'Answered'}
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
      {isComment ? (
        <div className={s.onPost}>
          <LeadIcon name={igComment ? 'instagram' : 'facebook'} size={14} className={s.muteIcon} />
          <span className={s.ellipsis} title={contact.commentPost ?? undefined}>{contact.commentPost ? `On the post: ${contact.commentPost}` : 'On a post'}</span>
          {contact.commentUrl ? <a href={contact.commentUrl} target="_blank" rel="noopener noreferrer">{igComment ? 'Open on Instagram' : 'Open on Facebook'}</a> : null}
        </div>
      ) : null}
      <ReplyWindow lastInAt={lastInAt} whatsapp={isWa} comment={isComment} ig={igComment} />

      <div className={s.messages} ref={scroller} data-runs="">
        <div style={{ flex: 1 }} />
        {loading ? <div className={s.empty}>Loading…</div> : null}
        {ordered.map((m, i, all) => {
          const day = dayLabel(m.at)
          const newDay = i === 0 || dayLabel(all[i - 1].at) !== day
          const note = noteOf(m)
          const run = runs[i]
          const gap = i === 0 ? 0 : run.first || note || newDay ? 12 : 4
          const dayRule = newDay ? (
            <div className={s.dayRule}><span className={s.dayLine} /><span className={s.dayText}>{day}</span><span className={s.dayLine} /></div>
          ) : null
          if (note) {
            return (
              <div key={m.id} className={s.msgBlock} style={{ marginTop: gap }}>
                {dayRule}
                <div className={s.note}>{note} · {timeOf(m.at)}</div>
              </div>
            )
          }
          const out = m.direction === 'out'
          const media = m.mediaPath || m.mediaUrl
          return (
            <div key={m.id} className={s.msgBlock} style={{ marginTop: gap }}>
              {dayRule}
              <div className={s.msg} data-out={out || undefined}>
                {out && run.first ? <span className={s.byline}>{bylineOf(m)}</span> : null}
                {m.replyToMid ? <Quote m={byMid.get(m.replyToMid) ?? null} /> : null}
                {media ? <MessageMedia m={m} link={m.mediaPath ? links[m.mediaPath] : m.mediaUrl ?? undefined} onFix={canEdit && !viewOnly ? f => setFix({ ...f, id: m.id }) : undefined} /> : null}
                <div className={s.bubbleRow}>
                  {media && isMediaPlaceholder(m.body) ? null : <div className={s.bubble}><RichText text={m.body} /></div>}
                  {canReply && m.mid && !contact.isTest ? (
                    <span className={s.msgActions}>
                      {!out && !isComment ? (
                        <span className={s.reactWrap}>
                          <button type="button" className={s.msgAction} title="React" aria-label="React" onClick={() => setReacting(r => (r === m.id ? null : m.id))} disabled={sending}><LeadIcon name="smile" size={15} /></button>
                          {reacting === m.id ? (
                            <>
                              <div className={s.catcher} onClick={() => setReacting(null)} aria-hidden="true" />
                              <div className={s.reactMenu} role="menu" aria-label="React">
                                {QUICK_REACTIONS.map(e => (
                                  <button key={e} type="button" className={s.emojiBtn} aria-pressed={m.reaction === e} onClick={() => react(m, m.reaction === e ? null : e)}>{e}</button>
                                ))}
                                {m.reaction ? <button type="button" className={s.textBtn} onClick={() => react(m, null)}>Remove</button> : null}
                              </div>
                            </>
                          ) : null}
                        </span>
                      ) : null}
                      <button type="button" className={s.msgAction} title="Reply" aria-label="Reply" onClick={() => { setReplyingTo(m); replyBox.current?.focus() }}><LeadIcon name="reply" size={15} /></button>
                      <button type="button" className={s.msgAction} title="Forward" aria-label="Forward" onClick={() => setForwarding(m)}><LeadIcon name="forward" size={15} /></button>
                    </span>
                  ) : null}
                </div>
                {m.reaction ? <span className={s.reaction} title="The Page's reaction">{m.reaction}</span> : null}
                {m.theirReaction ? <span className={s.reaction} title="The customer's reaction">{m.theirReaction}</span> : null}
                {/* Its buttons as the customer sees them: one button each (2026-11-02 — the user: "button能弄成按钮式的吗？"). */}
                {m.buttons?.length ? <div className={s.buttons}>{m.buttons.map(b => <span key={b} className={s.buttonPill}>{b}</span>)}</div> : null}
                {m.phoneFound ? <span className={s.found}>Phone found · {formatPhone(m.phoneFound)}</span> : null}
                {run.last || (out && m.delivery !== 'sent') ? (
                  <span className={s.time}>
                    {timeOf(m.at)}
                    {out && m.delivery !== 'sent' ? <span className={s.timeWarn} title={m.error ?? undefined}>· {m.delivery === 'recorded' ? 'recorded' : 'not sent'}</span> : null}
                    <Ticks r={receiptOf(m, thread?.contact ?? contact)} />
                  </span>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>

      {fix ? (
        <ContextMenu at={fix.at} onClose={() => setFix(null)} width={260} form="Put it right">
          <VoiceFix fix={fix} onClose={() => setFix(null)} onSave={async (now, listen) => {
            const r = await correctVoice(fix.id, fix.words, now, listen)
            if (!r.ok) return r.reason
            setFix(null)
            onSent()
            return null
          }} />
        </ContextMenu>
      ) : null}
      {editing ? <PhotoEditor file={editing} busy={sending} onCancel={() => setEditing(null)} onSend={f => sendFile(f)} /> : null}
      {forwarding ? (
        <ForwardDialog message={forwarding} others={others} brands={brands} onClose={() => setForwarding(null)}
          onDone={note => { setForwarding(null); setNotice(note) }} />
      ) : null}

      {viewOnly ? (
        <div className={s.composeArea}>
          <div className={s.vaLocked}><LeadIcon name="lock" size={16} /><span className={s.ellipsis}>View only. {viewOnly} can&apos;t reply to customers.</span></div>
        </div>
      ) : canReply ? (
        <div className={s.composeArea}>
          {notice ? <div className={s.replyBar} role="status" onClick={() => setNotice(null)}>{notice}</div> : null}
          {error ? <div className={s.error} role="alert">{error}</div> : null}
          {replyingTo ? (
            <div className={s.replyBar}>
              <span className={s.replyBarText}>
                <span className={s.replyBarWho}>Replying to {replyingTo.direction === 'in' ? (contact.name || 'the customer') : 'the Page'}</span>
                <span className={s.ellipsis}>{replyingTo.body}</span>
              </span>
              <button type="button" className={s.x} onClick={() => setReplyingTo(null)} aria-label="Cancel the reply"><LeadIcon name="x" size={14} /></button>
            </div>
          ) : null}
          {draft ? (
            <div className={s.draft}>
              <div className={s.draftHead}>
                <LeadIcon name="sparkles" size={14} />AI draft · not sent
                <span className={s.draftUsed}>Used: {draft.used.length ? draft.used.map(x => x.title).join(', ') : 'none'}</span>
              </div>
              {draft.handoff || draft.note ? <div className={s.draftFlag}>{draft.handoff ? 'A person should take over' : ''}{draft.handoff && draft.note ? ' · ' : ''}{draft.note}</div> : null}
              <div className={s.draftText}>{draft.reply}</div>
              <div className={s.draftRow}>
                <button type="button" className={`${u.positive} ${u.small}`} onClick={useDraft}>Use</button>
                <button type="button" className={`${u.ghost} ${u.small}`} onClick={askDraft} disabled={drafting}>{drafting ? 'Drafting…' : 'Another'}</button>
                <button type="button" className={`${u.ghost} ${u.small}`} onClick={dismissDraft}>Dismiss</button>
              </div>
            </div>
          ) : null}
          {blockedAt ? <span className={s.composeNote}>Blocked{(thread?.contact ?? contact).blockedBy ? ` by ${(thread?.contact ?? contact).blockedBy}` : ''} — no template or AI answers this chat.</span> : null}
          {used ? <span className={s.composeNote}>From an AI draft — check it before sending.</span> : null}
          {attached.length ? (
            <div className={s.attached}>
              {attached.map(f => (
                <span key={f.path} className={s.attachedPic} title={f.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to a private file */}
                  {links[f.path] ? <img src={links[f.path]} alt={f.name} /> : <LeadIcon name="image" size={18} />}
                  <button type="button" className={s.attachedX} disabled={sending} title="Remove" aria-label={`Remove ${f.name}`} onClick={() => setAttached(a => a.filter(x => x.path !== f.path))}><LeadIcon name="x" size={11} /></button>
                </span>
              ))}
            </div>
          ) : null}
          {waShut ? (
            <button type="button" className={s.waTpl} onClick={() => setTplOpen(true)}><LeadIcon name="send" size={16} />Send a template</button>
          ) : rec !== null ? (
            <div className={s.composer} role="group" aria-label="Recording a voice note">
              <LeadIcon name="mic" size={18} />
              <span className={s.recTime}>{recTime(rec, recNow)}</span>
              <button type="button" className={s.textBtn} onClick={() => void endRecord(false)}>Cancel</button>
              <button type="button" className={s.send} title="Send the voice note" aria-label="Send the voice note" onClick={() => void endRecord(true)}><LeadIcon name="arrow-up" size={18} /></button>
            </div>
          ) : (
          <div className={s.composer}>
            <Popover open={!!(qm && qm.matches.length)} onClose={() => setText(t => t + ' ')} className={`${s.popUp} ${s.quickMenu}`} label="Shortcuts">
              {(qm?.matches ?? []).slice(0, 6).map(r => (
                <button key={r.id} type="button" role="option" aria-selected={false} className={`${u.menuItem} ${s.quickItem}`} onMouseDown={e => e.preventDefault()} onClick={() => putQuick(r)}>
                  <span className={s.quickKey}>{r.shortcut}</span><span className={s.quickText}>{r.body}</span>
                </button>
              ))}
            </Popover>
            <div className={s.composerTools}>
              <button type="button" className={s.tool} title="File" aria-label="File" disabled={sending || isComment} onClick={() => filePick.current?.click()}><LeadIcon name="paperclip" size={18} /></button>
              <button type="button" className={s.tool} title="Photo or video" aria-label="Photo or video" disabled={sending || isComment} onClick={() => photoPick.current?.click()}><LeadIcon name="image" size={18} /></button>
              <button type="button" className={s.tool} title="Emoji" aria-label="Emoji" disabled={sending} aria-expanded={emojiOpen} onClick={() => setEmojiOpen(o => !o)}><LeadIcon name="smile" size={18} /></button>
              {isWa ? <button type="button" className={s.tool} title="Voice note" aria-label="Voice note" disabled={sending} onClick={() => void record()}><LeadIcon name="mic" size={18} /></button> : null}
              <input ref={photoPick} type="file" accept="image/*,video/*" hidden onChange={e => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
              <input ref={filePick} type="file" hidden onChange={e => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            <EmojiMenu open={emojiOpen} onClose={() => setEmojiOpen(false)} onPick={putEmoji} />
            <textarea ref={replyBox} className={s.reply} rows={1} value={text} onChange={e => setText(e.target.value)} maxLength={2000}
              aria-label="Reply" placeholder={isComment ? 'Your reply goes to their Messenger — one for each comment, within 7 days' : botOn ? `${now.label} is waiting on ${first} — a reply from you stops it` : `Type your reply to ${first}, or / for shortcuts`}
              onKeyDown={e => {
                // Tab takes the first shortcut offered; Enter sends, Shift+Enter starts a new line.
                if (e.key === 'Tab' && qm?.matches.length) { e.preventDefault(); putQuick(qm.matches[0]); return }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
              }} />
            <button type="button" className={s.infoBtn} title="General info" aria-label="General info" disabled={!info} aria-expanded={infoOpen} onClick={() => setInfoOpen(o => !o)}><LeadIcon name="book-open" size={18} /></button>
            <InfoMenu open={infoOpen} info={info} brandId={contact.brandId} today={today} onClose={() => setInfoOpen(false)}
              onInsert={(v, files) => {
                if (v) setText(t => ((files ? (t.trim() ? t.replace(/\s*$/, '') + '\n\n' : '') : t + (t && !/\s$/.test(t) ? ' ' : '')) + v).slice(0, 2000))
                if (files) attach(files)
                // Back into the reply box, at its end, so Enter sends (2026-12-11 — the user: "点了之后无法发送").
                window.requestAnimationFrame(() => { const el = replyBox.current; if (!el) return; el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
              }} />
            {!draft ? (
              <button type="button" className={s.aiPill} onClick={askDraft} disabled={drafting || !aiOn || !aiConnected} title={aiTitle}>
                <LeadIcon name="sparkles" size={14} />{drafting ? 'Drafting…' : 'AI draft'}
              </button>
            ) : null}
            <button type="button" className={s.send} title="Send" aria-label="Send" onClick={send} disabled={sending || (!text.trim() && !attached.length)}><LeadIcon name="arrow-up" size={18} /></button>
          </div>
          )}
          {tplOpen ? (
            <WhatsAppTemplates contactId={contact.id} firstName={first === 'the customer' ? '' : first} onClose={() => setTplOpen(false)}
              onSent={notSent => { setTplOpen(false); onSent(); setError(notSent ? 'Saved but not sent: ' + notSent : null) }} />
          ) : null}
        </div>
      ) : null}
    </>
  )
}

/** The assignee (the reference's "Mei Ling" chip): the CS who handles the chat; Lead View · Manage may give it to another. */
/**
 * Which reply rule this chat follows and who answers it now (2026-11-02 — the user: "是否能显示目前这个对话是用什么回复
 * 规则呢？"): the rule read when the chat opens or changes (lead_rule_of), the details and a way to Reply rules on a click.
 */
function RuleChip({ contact }: { contact: LeadContact }) {
  const [open, setOpen] = useState(false)
  const [rule, setRule] = useState<{ id: string; r: RuleOf | null; error?: string } | null>(null)
  const stamp = `${contact.id}|${contact.aiOn}|${contact.flowState}|${contact.lastAt}`
  useEffect(() => {
    let live = true
    void readRuleOf(contact.id).then(r => { if (live) setRule(r.ok ? { id: stamp, r: r.data } : { id: stamp, r: null, error: r.reason }) })
    return () => { live = false }
  }, [contact.id, stamp])
  const r = rule?.r ?? null
  const label = r ? ruleReply(r) : rule?.error ? 'Rule ?' : '…'
  return (
    <span className={s.anchor}>
      <button type="button" className={s.assignee} onClick={() => setOpen(o => !o)} aria-haspopup="dialog" aria-expanded={open} title="Which reply rule this chat follows">
        <LeadIcon name="workflow" size={15} className={s.assigneeIcon} />Rule · {label}<LeadIcon name="chevron-down" size={14} className={s.assigneeChev} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ top: 38, right: 0, width: 320 }} label="This chat’s reply rule">
        <div className={s.moreHead}>REPLY RULE</div>
        <div className={s.ruleLine}>{r ? `${ruleReply(r)} — ${ruleSource(r)}` : rule?.error ?? 'Reading…'}</div>
        <div className={s.moreHead}>NOW</div>
        <div className={s.ruleLine}>{answeringNow(contact)}</div>
        {r ? <div className={s.ruleLine}>{r.open ? 'Inside working hours.' : 'Outside working hours.'}</div> : null}
        <a className={s.ruleLink} href="/leads/rules">Open Reply rules ›</a>
      </Popover>
    </span>
  )
}

function Assignee({ contact, canManage, onChanged }: { contact: LeadContact; canManage: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [agents, setAgents] = useState<Array<{ id: string; name: string }> | null>(null)
  const [busy, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const label = contact.aiOn ? 'AI Agent' : contact.assignedTo ? (contact.assignedName || 'A colleague') : 'No CS yet'
  const body = <><LeadIcon name={contact.aiOn ? 'sparkles' : 'headset'} size={15} className={s.assigneeIcon} />{label}<LeadIcon name="chevron-down" size={14} className={s.assigneeChev} /></>
  if (!canManage) return <span className={s.assignee} title="Who handles this chat">{body}</span>
  const toggle = () => {
    setOpen(o => !o)
    if (!agents) void leadAgents().then(r => { if (r.ok) setAgents(r.data); else setError(r.reason) })
  }
  const give = (id: string | null) => start(async () => {
    setError(null)
    // A person (or Nobody) picked takes the chat back from the AI Agent first.
    if (contact.aiOn) { const off = await giveToAi(contact.id, false); if (!off.ok) { setError(off.reason); return } }
    const r = await assignLead(contact.id, id)
    if (!r.ok) { setError(r.reason); return }
    setOpen(false)
    onChanged()
  })
  // ✦ AI Agent: the chat goes to the AI, which answers at once (or says why it could not).
  const toAi = () => start(async () => {
    setError(null)
    const r = await giveToAi(contact.id, true)
    if (!r.ok) { setError(r.reason); return }
    onChanged()
    if (r.data.answered) setOpen(false)
    else setError('Given to the AI Agent. It did not answer yet — it answers within Meta’s 24 hours of the customer’s last message, once its brand is set up on AI Agent (see the timeline).')
  })
  return (
    <span className={s.anchor}>
      <button type="button" className={s.assignee} onClick={toggle} aria-haspopup="menu" aria-expanded={open} disabled={busy} title="Give this chat to a CS">{body}</button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ top: 38, right: 0 }} label="Give this chat to">
        {agents === null && !error ? <div className={s.moreHead}>Loading…</div> : null}
        {contact.channel === 'whatsapp' || contact.channel === 'comment' ? null : <MenuItem selected={!!contact.aiOn} disabled={busy || !!contact.aiOn} onSelect={toAi}>✦ AI Agent</MenuItem>}
        {(agents ?? []).map(a => (
          <MenuItem key={a.id} selected={!contact.aiOn && contact.assignedTo === a.id} disabled={busy} onSelect={() => give(a.id)}>{a.name}</MenuItem>
        ))}
        <MenuItem selected={!contact.aiOn && !contact.assignedTo} disabled={busy} onSelect={() => give(null)}>Nobody</MenuItem>
        {error ? <div className={s.moreHead} role="alert">{error}</div> : null}
      </Popover>
    </span>
  )
}

/** A message's photo, video or file: shown in place; a file opens in a tab. */
function MessageMedia({ m, link, onFix }: { m: LeadMessage; link: string | undefined; onFix?: (fix: Fix) => void }) {
  const kind = mediaKind(m.mediaMime, m.body)
  const [gone, setGone] = useState(false)
  const what = kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : kind === 'audio' ? 'Voice message' : 'File'
  if (!link) return <div className={s.mediaWait}>{what} · loading…</div>
  if (gone) return <div className={s.mediaWait}>{what} · no longer available</div>
  // A short-lived signed link (or Meta's): nothing for next/image to optimise.
  // eslint-disable-next-line @next/next/no-img-element
  if (kind === 'image') return <a href={link} target="_blank" rel="noopener noreferrer"><img className={s.media} src={link} alt={m.body} onError={() => setGone(true)} /></a>
  if (kind === 'video') return <video className={s.media} src={link} controls preload="metadata" onError={() => setGone(true)} />
  // The CRM's voice note (handoff v3 § 1): one plays at a time (one-audio), Lead View's bubble and colours.
  if (kind === 'audio') {
    const out = m.direction !== 'in'
    return <div className={s.voice}><VoiceNote src={link} palette={out ? VOICE_OURS : VOICE_THEIRS} onError={() => setGone(true)} /><VoiceWords voice={m.voice} onFix={onFix} /></div>
  }
  return <a className={s.mediaFile} href={link} target="_blank" rel="noopener noreferrer"><LeadIcon name="paperclip" size={14} />{mediaFileName(m)}</a>
}

/** Quick reactions, as Messenger's row; the Page's emoji on a customer's message (mig 20261027220000). */
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

/** The message a reply answers, quoted above it. */
function Quote({ m }: { m: LeadMessage | null }) {
  return (
    <div className={s.quote}>
      <span>↩ {m ? (m.direction === 'in' ? 'Customer' : 'Page') : 'Replied to a message'}</span>
      {m ? <span className={s.quoteText}>{m.body}</span> : null}
    </div>
  )
}

/** ✓ sent, ✓✓ delivered, blue ✓✓ read — from Meta's receipts. */
function Ticks({ r }: { r: Receipt | null }) {
  if (r !== 'sent' && r !== 'delivered' && r !== 'read') return null
  const title = r === 'read' ? 'Read' : r === 'delivered' ? 'Delivered' : 'Sent'
  return <span className={s.ticks} data-r={r} title={title} aria-label={title}>{r === 'sent' ? '✓' : '✓✓'}</span>
}

const RECENT_KEY = 'lead-emoji-recent'

/** The composer's emoji: the viewer's recent ones, then the groups. Stays open for several. */
function EmojiMenu({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (emoji: string) => void }) {
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); setRecent(Array.isArray(r) ? r.filter((e): e is string => typeof e === 'string').slice(0, 8) : []) } catch { setRecent([]) }
  }, [open])
  const pick = (emoji: string) => {
    onPick(emoji)
    const next = withRecent(recent, emoji)
    setRecent(next)
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* a private window: no recent row */ }
  }
  const groups = recent.length ? [{ name: 'Recent', emoji: recent }, ...EMOJI_GROUPS] : EMOJI_GROUPS
  return (
    <Popover open={open} onClose={onClose} className={`${s.popUp} ${s.emojiMenu}`} label="Emoji">
      {groups.map(g => (
        <div key={g.name}>
          <div className={u.menuHead}>{g.name}</div>
          <div className={s.emojiGrid}>
            {g.emoji.map(e => (
              <button key={e} type="button" className={s.emojiBtn} onMouseDown={ev => ev.preventDefault()} onClick={() => pick(e)} aria-label={e}>{e}</button>
            ))}
          </div>
        </div>
      ))}
    </Popover>
  )
}

/** The composer's General info (the book): a card inserts its message and pictures; a card still in rows, one row alone too. */
function InfoMenu({ open, info, brandId, today, onClose, onInsert }: {
  open: boolean
  info: LeadInfo | null
  brandId: string
  today: string
  onClose: () => void
  /** `files` given: the whole card (none for one row). */
  onInsert: (value: string, files?: StepFile[]) => void
}) {
  // Messenger's saved replies (2026-12-11 — the user: "general info 能不能像样？"): a search, a category, one row a card —
  // the row inserts the whole card; ⋯ opens its lines, each inserted alone.
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [lines, setLines] = useState<string | null>(null)
  const entries = info ? infoEntries(info, brandId, today) : []
  const cats = [...new Map(entries.filter(e => e.cat).map(e => [e.cat!.id, e.cat!])).values()]
  const needle = q.trim().toLowerCase()
  const shown = entries.filter(e => (!cat || e.card.catId === cat)
    && (!needle || [e.card.name, e.card.code, e.message].some(x => (x || '').toLowerCase().includes(needle))))
  // Each card's first picture, as Messenger's list shows it.
  const [pics, setPics] = useState<Record<string, string>>({})
  const wanted = open ? entries.map(e => e.files.find(f => f.mime.startsWith('image/'))?.path).filter((p): p is string => !!p && !pics[p]).join('|') : ''
  useEffect(() => {
    if (!wanted) return
    let live = true
    void leadMediaLinks(wanted.split('|')).then(r => { if (live && r.ok) setPics(x => ({ ...x, ...r.data })) })
    return () => { live = false }
  }, [wanted])
  const picOf = (e: (typeof entries)[number]) => pics[e.files.find(f => f.mime.startsWith('image/'))?.path ?? '']
  return (
    <Popover open={open && !!info} onClose={onClose} className={`${s.popUp} ${s.giPanel}`} style={{ left: 'auto', right: 0 }} label="General info">
      <div className={s.giHead}>
        <span className={s.giTitle}>General info</span>
        <a className={s.giAdd} href="/leads/info">+ Add</a>
      </div>
      <div className={s.giTools}>
        <label className={s.giSearch}>
          <LeadIcon name="search" size={15} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" aria-label="Search General info" />
        </label>
        {cats.length > 1 ? (
          <select className={s.giCat} value={cat} onChange={e => setCat(e.target.value)} aria-label="Category">
            <option value="">All</option>
            {cats.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        ) : null}
      </div>
      <div className={s.giList}>
        {shown.length === 0 ? <div className={s.giEmpty}>{entries.length ? 'Nothing matches' : 'Nothing in use'}</div> : shown.map(e => (
          <div key={e.card.id}>
            <div className={s.giRow}>
              <button type="button" className={s.giMain} title="Insert" onClick={() => { onInsert(e.message, e.files); onClose() }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to a private file */}
                <span className={s.giIcon}>{picOf(e) ? <img src={picOf(e)} alt="" /> : <LeadIcon name={giIcon(e.cat?.icon)} size={18} />}</span>
                <span className={s.giText}>
                  <span className={s.giName}>{e.card.name || e.card.code}</span>
                  <span className={s.giBody}><RichText flat text={e.message} /></span>
                </span>
              </button>
              {e.fields.length > 1 ? (
                <button type="button" className={s.giMore} title="Insert one line" aria-label="Insert one line" aria-expanded={lines === e.card.id}
                  onClick={() => setLines(l => (l === e.card.id ? null : e.card.id))}><LeadIcon name="ellipsis" size={16} /></button>
              ) : null}
            </div>
            {lines === e.card.id ? (
              <div className={s.giLines}>
                {e.fields.map((f, i) => (
                  <button key={i} type="button" className={s.giLine} title="Insert this line" onClick={() => { onInsert(f.value); onClose() }}>
                    <span className={s.giLineLabel}>{f.label}</span>
                    <span className={s.giLineValue}><RichText flat text={f.value} /></span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </Popover>
  )
}

const GI_ICONS = new Set(['folder', 'store', 'tag', 'credit-card', 'truck', 'gift', 'calendar', 'map-pin', 'phone', 'shield-check', 'star', 'sofa', 'bed-double', 'percent', 'clock', 'info'])
const GI_ALIAS: Record<string, string> = { mapPin: 'map-pin', creditCard: 'credit-card', shieldCheck: 'shield-check' }
function giIcon(n: string | undefined): LeadIconName {
  const k = n ? (GI_ALIAS[n] ?? n) : ''
  return (GI_ICONS.has(k) ? k : 'info') as LeadIconName
}

/**
 * Messenger's 7-day reply window as a timeline under the chat's head (2026-12-11 — the user's reference picture: nodes on a
 * line, the current one glowing; "颜色还是以我们的主色调为主"). A node a day from the customer's last message, the 24-hour one
 * dashed (templates and the AI stop there); the glow is now, its pill the time left.
 */
function ReplyWindow({ lastInAt, whatsapp = false, comment = false, ig = false }: { lastInAt: string | null; whatsapp?: boolean; comment?: boolean; ig?: boolean }) {
  const days = whatsapp ? 1 : REPLY_DAYS
  // Messenger: a node a day. WhatsApp: its one day, a node every six hours.
  const nodes = whatsapp ? 4 : REPLY_DAYS
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(t) }, [])
  const w = replyWindowOf(lastInAt, now, days)
  // Keeps its height while the chat loads (2026-12-11 — the user: "点不同的聊天室，会有跳的感觉": the line came in after the
  // messages and pushed them down).
  if (!w || !lastInAt) return <div className={s.window} aria-hidden="true"><div className={s.wTrack} /></div>
  const start = Date.parse(lastInAt)
  const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString('en-GB', { ...o, timeZone: 'Asia/Kuala_Lumpur' })
  const until = fmt(w.endsAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
  return (
    <div className={s.window} data-tone={w.tone} title={whatsapp ? "WhatsApp lets you reply for 24 hours after the customer's last message; after that, only an approved template." : comment ? `${ig ? 'Instagram' : 'Facebook'} lets you answer a comment once, in ${ig ? 'a private message' : 'Messenger'}, within 7 days.` : `Messenger lets you reply for ${REPLY_DAYS} days after the customer's last message; templates and the AI only for the first 24 hours.`}>
      <div className={s.wTrack} aria-label={`Reply window: ${w.left}`}>
        <span className={s.wLine} />
        <span className={s.wFill} style={{ width: `${w.pct}%` }} />
        {Array.from({ length: nodes + 1 }, (_, i) => {
          const at = (i / nodes) * 100
          const past = at <= w.pct ? '' : undefined
          return (
            <span key={i}>
              <span className={s.wNode} style={{ left: `${at}%` }} data-past={past} data-auto={!whatsapp && !comment && i === 1 ? '' : undefined} />
              <span className={s.wDate} style={{ left: `${at}%` }} data-past={past}>
                {i === 0 ? (comment ? 'Comment' : 'Last msg') : whatsapp ? `${i * 6}h` : i === 1 && !comment ? '24h · auto off' : fmt(start + i * 864e5, { day: 'numeric', month: 'short' })}
              </span>
            </span>
          )
        })}
        {w.tone !== 'shut' ? (
          <>
            <span className={s.wNow} style={{ left: `${w.pct}%` }} />
            <span className={s.wPill} style={{ left: `${Math.min(94, Math.max(6, w.pct))}%` }}>{w.left}</span>
          </>
        ) : null}
      </div>
      <div className={s.wSide}>
        {w.tone === 'shut' ? <span className={s.wUntil}>{whatsapp ? 'Closed — send a template' : comment ? 'Closed — 7 days have passed' : 'Closed — the customer must write first'}</span> : <span className={s.wUntil}>Reply by {until}</span>}
        {w.tone !== 'shut' && !whatsapp && !comment ? <span className={s.wAuto}>{w.autoOpen ? 'Auto replies on' : 'Person only'}</span> : null}
      </div>
    </div>
  )
}
