'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Campaign } from '@/lib/leads/campaign'
import { copyText } from '@/lib/leads/clipboard'
import type { BusinessHours, LeadInfo } from '@/lib/leads/info'
import type { PhoneInsight, PhonePeriod } from '@/lib/leads/insight'
import type { StaffLeave } from '@/lib/leads/pages'
import { bookedWords } from '@/lib/bookings/model'
import { insertAt } from '@/lib/leads/emoji'
import { handoffText } from '@/lib/leads/handoff'
import { phoneStage } from '@/lib/leads/inbox'
import { FILE_LIMIT, TOO_BIG } from '@/lib/leads/messenger'
import type { InboxTotals } from '@/lib/leads/inbox-totals'
import { useOlderChats } from '@/lib/leads/use-older-chats'
import { useVoiceWords } from '@/lib/leads/use-voice-words'
import VoiceFix from '@/components/leads/VoiceFix'
import type { Fix } from '@/components/leads/VoiceWords'
import OlderChats from '@/components/leads/OlderChats'
import { BRAND_BRANCH, branchLabel, passesBranch, type LeadOutlet } from '@/lib/leads/outlets'
import { stageOf, type LeadStage } from '@/lib/leads/stage'
import type { LeadCardFields, LeadConfig, LeadContact, LeadLabel, LeadThread } from '@/lib/leads/types'
import { createClient } from '@/lib/supabase/client'
import type { SwitchTarget } from '@/lib/view-switch'
import { figtree } from '@/components/layout/lead-fonts'
import { setViewAs } from '@/components/layout/view-as-actions'
import ViewAsPersonPicker from '@/components/layout/ViewAsPersonPicker'
import ViewingAsBanner from '@/components/layout/ViewingAsBanner'
import { useBackStep } from '@/components/member/app/useBackStep'
import { useUpdatePlace } from '@/components/pwa/useUpdateOnPlace'
import { cancelVoice, startVoice, stopVoice } from '@/components/member/crm/shared/voice'
import { CHANNEL_LABEL, channelMenu, channelOf, chatName, type ChannelKey } from '@/lib/leads/channel'
import { fitForWhatsApp } from '@/lib/leads/whatsapp-fit'
import type { Screen } from '@/components/me/HubScreen'
import { MeOverlay } from '@/components/me/MeOverlay'
import { MePunch } from '@/components/me/MePunch'
import { useClock, useMe, type MeHandle } from '@/components/me/useMe'
import { useStatusBar } from '@/components/pwa/status-bar'
import { hm } from '@/lib/me/format'
import { waitItems } from '@/lib/me/org'
import { todayCard } from '@/lib/me/today'
import { officeTime, officeToday } from '@/lib/office-time'
import BrandSheet from './BrandSheet'
import ChatScreen, { type MenuItem } from './ChatScreen'
import CustomerSheet from './CustomerSheet'
import EmojiSheet from './EmojiSheet'
import CampaignsScreen from './CampaignsScreen'
import InboxScreen from './InboxScreen'
import InsightScreen from './InsightScreen'
import { HoursBody, InfoBody, PushedPage } from './LeadPages'
import LeadsScreen from './LeadsScreen'
import { campaignCards, hoursNow, infoSections, leaveRows, specialRows, weekRows } from './pages-vm'
import type { IconName } from './icons'
import { meRows } from './me-rows'
import ProfileScreen from './ProfileScreen'
import PunchCard from './PunchCard'
import SignOutSheet from './SignOutSheet'
import SwitchViewSheet from './SwitchViewSheet'
import TabBar, { type TabItem } from './TabBar'
import { LIVE_ACTIONS, type LeadAppActions } from './live-actions'
import { Scrim, Sheet, TITLE, Toast, lv } from './parts'
import {
  branchPills, byLastUpdate, chatSub, inboxBadge, inboxChips, initials, leadRowOf, matchesLead, matchesQuery, passes, rowOf, salesGroup, stageChips, statusCounts,
  stripOf, wallOf, type InboxFilter, type PendingMessage, type SeenState, type Tab,
} from './vm'
import s from './lead-app.module.css'

/** Read again every 15 s while in view (the desktop Inbox's fallback), and 300 ms after the last ping of a burst. */
const LIST_REFRESH_MS = 15_000
const LIVE_SETTLE_MS = 300
/** Shorter than this, the mic was tapped, not held. */
const HOLD_MS = 600
const TOAST_MS = 2400
const TOAST_LONG_MS = 5000

type SheetKind = 'info' | 'brands' | 'channels' | 'emoji' | 'voice' | 'switch' | 'signout'

/** Insight's figures for a period are read again after this long (part ③). */
const INSIGHT_FRESH_MS = 5 * 60_000

/** Profile › Lead View's read-only pages (part ③). */
type LeadPage = 'info' | 'hours'
const LEAD_PAGE_TITLE: Record<LeadPage, string> = { info: 'General info', hours: 'Working hours' }

/** Profile's Me rows' glyphs: the HR set's four, and More's grid. */
const ME_ICON: Record<Screen, IconName> = {
  att: 'in', leave: 'calendar', pay: 'payroll', req: 'approve', hub: 'grid', lvhist: 'calendar', profile: 'userRound', hier: 'userRound', docs: 'file', team: 'userRound',
}

export interface LeadAppProps {
  config: LeadConfig
  contacts: LeadContact[]
  /** Every chat counted, and those that wait whatever their age; null counts the list alone. */
  totals?: InboxTotals | null
  /** The chat `?c=` named, read with the page. */
  initialThread: LeadThread | null
  initialTab: Tab
  /** The chats this person marked unread to answer later. */
  marked: string[]
  labels: LeadLabel[]
  outlets: LeadOutlet[]
  /** Lead View · Create / Edit, as the Inbox's own boxes leave them. */
  canReply: boolean
  canEdit: boolean
  /** Which tabs open — each as its desktop page would. */
  open: { inbox: boolean; leads: boolean; insight: boolean; campaigns: boolean; info: boolean; hours: boolean }
  /** Part ③: the reads of the pages that open (the desktop pages' own) — General info,
   * the business hours and who is on leave, the campaigns. Insight's figures are read when its tab opens. */
  info: LeadInfo | null
  hours: BusinessHours | null
  leave: StaffLeave[] | null
  campaigns: Campaign[]
  /** Who is signed in: the hand-over's text names them. */
  csName: string
  me: { name: string; sub: string }
  /** The house goes back to where the app was opened from; not for an account whose phone opens here. */
  home: boolean
  canSwitch: boolean
  /** Viewing the portal as this person (read-only). */
  viewingAs: string | null
  /** A Principal: opening a chat leaves it unread (lib/leads/inbox.ts › readsWithoutSeeing). */
  keepUnread?: boolean
  /** The server's clock when the page was drawn (the rows' times start from it). */
  now: string
  /** Why the Inbox could not be read, in words. */
  problem: string | null
  /** What it reads and writes (the desktop Inbox's own); the preview and the tests hand in theirs. */
  actions?: LeadAppActions
  /** The preview's clock stands still at `now` (its sample's waits stay the handoff's). */
  stillClock?: boolean
  /** A login of one's own with a People record, not viewing as anybody: Profile carries Me — the punch card and its rows. */
  personal: boolean
  /** Me's reads (useMe); the preview and the tests hand in theirs. */
  meHandle?: MeHandle
}

/**
 * Lead View on a phone (2026-11-28 — the Claude Design handoff `docs/design_handoff_lead_view_phone`, LeadPhone.dc.html):
 * the Revenue CRM's phone frame in Lead View's colours. One screen: the tab on show (Inbox · Leads · Profile), the chat
 * sliding in from the right over it, the sheets rising from the bottom, the toast. Every read is Lead View's own (the
 * desktop Inbox's), every write the desktop's own Server Action — gated on `/leads`, so a box unticked there closes it
 * here too.
 */
export default function LeadApp(p: LeadAppProps) {
  const router = useRouter()
  const act = p.actions ?? LIVE_ACTIONS
  const brands = useMemo(() => new Map(p.config.brands.map(b => [b.id, b])), [p.config.brands])
  const brandName = useCallback((id: string) => brands.get(id)?.name ?? '', [brands])
  const firstTab: Tab = p.open.inbox ? 'inbox' : p.open.leads ? 'leads' : p.open.insight ? 'insight' : p.open.campaigns ? 'campaigns' : 'profile'
  const [tab, setTab] = useState<Tab>(() => {
    const t = p.initialTab
    return t === 'profile' || (t === 'leads' && p.open.leads) || (t === 'insight' && p.open.insight) || (t === 'campaigns' && p.open.campaigns) ? t : firstTab
  })
  const [now, setNow] = useState(() => new Date(p.now))
  const still = !!p.stillClock
  useEffect(() => {
    if (still) return
    const t = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(t)
  }, [still])

  // ── The toast ──
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const flash = useCallback((text: string, long = false) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), long ? TOAST_LONG_MS : TOAST_MS)
  }, [])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // ── What this screen knows on top of the list ──
  const [threads, setThreads] = useState<Record<string, LeadThread>>(() => (p.initialThread ? { [p.initialThread.contact.id]: p.initialThread } : {}))
  const [readAt, setReadAt] = useState<Record<string, string>>({})
  const [marks, setMarks] = useState<Set<string>>(() => new Set(p.marked))
  const markedKey = p.marked.join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- markedKey stands for marked
  useEffect(() => { setMarks(new Set(p.marked)) }, [markedKey])
  const seen: SeenState = useMemo(() => ({ readAt, marks }), [readAt, marks])
  // A chat's own copy (read with it) knows its newest outlet, labels and block (the desktop Inbox's rule); the rest is
  // the list's, read again after every write.
  const live = useCallback((c: LeadContact): LeadContact => {
    const t = threads[c.id]?.contact
    return t ? { ...c, outletId: t.outletId, outletBy: t.outletBy, labels: t.labels, blockedAt: t.blockedAt } : c
  }, [threads])
  // The Inbox's and Leads' own filters, here because the chats older than the list's 500 are asked for by them
  // (lib/leads/use-older-chats.ts): as the list is scrolled to its end, or by what is typed.
  const [filter, setFilter] = useState<InboxFilter>('waiting')
  // The Branch sheet (2026-12-10): a brand, one outlet, or the chats with none (lib/leads/outlets.ts › passesBranch).
  const [brand, setBrand] = useState<string>('all')
  const [channel, setChannel] = useState<ChannelKey | 'all'>('all')
  const [q, setQ] = useState('')
  const [stage, setStage] = useState<LeadStage | 'all'>('all')
  const [lq, setLq] = useState('')
  const past = useOlderChats({
    listed: p.contacts, waiting: p.totals?.waiting ?? null, query: tab === 'leads' ? lq : q, read: act.readMoreChats,
    filter: tab === 'leads' ? { blocked: false, ...(stage === 'all' ? {} : { stage }) } : {
      blocked: false, ...(brand === 'all' ? {} : brand.startsWith(BRAND_BRANCH) ? { brand: brand.slice(BRAND_BRANCH.length) } : { outlet: brand }),
      ...(filter === 'handed' ? { handed: true } : {}), ...(filter.startsWith('label:') ? { label: filter.slice(6) } : {}),
      ...(channel === 'all' ? {} : { channel }),
    },
  })
  const contacts = useMemo(() => [...p.contacts, ...past.rows].map(live), [p.contacts, past.rows, live])

  // ── The chat ──
  const [chatId, setChatId] = useState<string | null>(p.initialThread?.contact.id ?? null)
  // What the layer shows while it slides out.
  const [lastChat, setLastChat] = useState<string | null>(chatId)
  const [menu, setMenu] = useState(false)
  const [sheet, setSheet] = useState<SheetKind | null>(null)
  /** A word of a voice note being put right, and whose; `n`: each time it is opened afresh. */
  const [fix, setFix] = useState<(Fix & { id: number; n: number }) | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Record<string, PendingMessage[]>>({})
  const [links, setLinks] = useState<Record<string, string>>({})
  const [busy, startBusy] = useTransition()
  const listRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)

  const readNow = useCallback(async (id: string): Promise<boolean> => {
    const r = await act.readThread(id)
    if (!r.ok) { flash(r.reason, true); return false }
    if (r.data) {
      const t = r.data
      setThreads(m => ({ ...m, [id]: t }))
      if (!p.keepUnread) {
        setReadAt(m => ({ ...m, [id]: t.contact.lastAt }))
        setMarks(m => { if (!m.has(id)) return m; const n = new Set(m); n.delete(id); return n })
      }
    }
    return true
  }, [flash, act, p.keepUnread])
  const reload = useCallback((id: string) => { startBusy(async () => { await readNow(id) }) }, [readNow])

  const openChat = (id: string) => {
    if (!p.open.inbox) { flash('Chats open in the Inbox, which is not open to you'); return }
    setChatId(id)
    setLastChat(id)
    setMenu(false)
    reload(id)
  }
  const closeChat = useCallback(() => {
    setChatId(null)
    setMenu(false)
    setSheet(k => (k === 'info' || k === 'emoji' || k === 'voice' ? null : k))
  }, [])
  // The phone's Back closes what is on top: a sheet, then the chat.
  useBackStep('lead-chat', closeChat, chatId !== null)
  const closeSheet = useCallback(() => setSheet(null), [])
  useBackStep('lead-sheet', closeSheet, sheet !== null)

  // The list stays live (the desktop Inbox's: the private channel `leads:inbox`, every 15 s, and on coming back).
  const onWords = useVoiceWords(chatId, reload)
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') router.refresh() }
    const timer = window.setInterval(fresh, LIST_REFRESH_MS)
    document.addEventListener('visibilitychange', fresh)
    let soon: ReturnType<typeof setTimeout> | undefined
    const ping = () => { clearTimeout(soon); soon = setTimeout(fresh, LIVE_SETTLE_MS) }
    const db = createClient()
    let channel: RealtimeChannel | null = null
    let gone = false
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
  // The open chat follows the list: a new message there reads it again.
  const openLastAt = p.contacts.find(c => c.id === chatId)?.lastAt
  const seenLast = useRef(openLastAt)
  useEffect(() => {
    if (chatId && openLastAt && seenLast.current !== openLastAt) reload(chatId)
    seenLast.current = openLastAt
  }, [openLastAt, chatId, reload])

  const shownId = chatId ?? lastChat
  const thread = shownId ? threads[shownId] ?? null : null
  const chatContact = shownId ? thread?.contact ?? contacts.find(c => c.id === shownId) ?? null : null
  const chatBrand = chatContact ? brandName(chatContact.brandId) : ''
  const wall = useMemo(() => (shownId && thread ? wallOf(thread.messages, thread.contact, now, pending[shownId] ?? []) : []),
    [shownId, thread, now, pending])
  // Files Customer Service sent are ours (lead-media): a signed link each, asked once.
  useEffect(() => {
    const missing = [...new Set((thread?.messages ?? []).map(m => m.mediaPath).filter((x): x is string => !!x && !links[x]))]
    if (!missing.length) return
    void act.leadMediaLinks(missing).then(r => { if (r.ok) setLinks(l => ({ ...l, ...r.data })) })
  }, [thread, links, act])
  // A new bubble, its voice note's words, or the chat opened: the wall to its foot.
  const wallCount = wall.length, spoken = thread?.messages.at(-1)?.voice?.words
  useLayoutEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight }, [wallCount, shownId, spoken])

  // ── Writes ──
  const draft = shownId ? drafts[shownId] ?? '' : ''
  const setDraft = (text: string) => { if (shownId) setDrafts(d => ({ ...d, [shownId]: text })) }
  const send = () => {
    const id = chatId
    if (!id) return
    const text = draft.trim()
    if (!text) { flash('Hold to record a voice note'); return }
    const mine: PendingMessage = { id: -Date.now(), body: text, at: new Date().toISOString() }
    setPending(m => ({ ...m, [id]: [...(m[id] ?? []), mine] }))
    setDrafts(d => ({ ...d, [id]: '' }))
    startBusy(async () => {
      const r = await act.replyToLead(id, text)
      if (!r.ok) {
        flash(r.reason, true)
        setDrafts(d => ({ ...d, [id]: d[id] ? d[id] : text }))
      } else if (r.data.notSent) flash('Saved but not sent: ' + r.data.notSent, true)
      await readNow(id)
      setPending(m => ({ ...m, [id]: (m[id] ?? []).filter(x => x.id !== mine.id) }))
      router.refresh()
    })
  }
  const sendMedia = (picked: File, caption: string) => {
    const id = chatId
    if (!id) return
    const isWa = chatContact?.channel === 'whatsapp'
    if (!isWa && picked.size > FILE_LIMIT) { flash(TOO_BIG, true); return }
    const kind = picked.type.startsWith('image/') ? 'photo' : picked.type.startsWith('video/') ? 'video' : picked.type.startsWith('audio/') ? 'voice note' : 'file'
    const mine: PendingMessage = { id: -Date.now(), body: `Sending ${kind}…`, at: new Date().toISOString() }
    setPending(m => ({ ...m, [id]: [...(m[id] ?? []), mine] }))
    if (caption) setDrafts(d => ({ ...d, [id]: '' }))
    startBusy(async () => {
      const fit = isWa ? await fitForWhatsApp(picked) : { ok: true as const, file: picked }
      const file = fit.ok ? fit.file : picked
      const why = !fit.ok ? fit.error : file.size > FILE_LIMIT ? TOO_BIG : null
      if (why) {
        flash(why, true)
        if (caption) setDrafts(d => ({ ...d, [id]: d[id] ? d[id] : caption }))
        setPending(m => ({ ...m, [id]: (m[id] ?? []).filter(x => x.id !== mine.id) }))
        return
      }
      const name = file.name.replace(/[\\/]/g, '_').slice(-120) || 'file'
      const path = `chat/${id}/${crypto.randomUUID()}-${name}`
      const mime = file.type || 'application/octet-stream'
      const refused = await act.upload(path, file, mime)
      if (refused) flash(refused, true)
      else {
        const r = await act.sendLeadMedia(id, path, mime, caption)
        if (!r.ok) flash(r.reason, true)
        else if (r.data.notSent) flash('Saved but not sent: ' + r.data.notSent, true)
        await readNow(id)
        router.refresh()
      }
      setPending(m => ({ ...m, [id]: (m[id] ?? []).filter(x => x.id !== mine.id) }))
    })
  }
  const pickFile = (file: File) => sendMedia(file, draft.trim())

  // The mic: held, it records; released, the note goes; slid off or tapped, nothing is sent.
  const [rec, setRec] = useState<number | null>(null)
  const holding = useRef(false)
  const recOn = useRef(false)
  const pressedAt = useRef(0)
  const micDown = () => {
    holding.current = true
    pressedAt.current = Date.now()
    void startVoice().then(why => {
      if (why) { holding.current = false; flash(why, true); return }
      if (!holding.current) { cancelVoice(); return }
      recOn.current = true
      setRec(Date.now())
    })
  }
  const micEnd = (sendIt: boolean) => {
    if (!holding.current) return
    holding.current = false
    const held = Date.now() - pressedAt.current
    const started = recOn.current
    recOn.current = false
    setRec(null)
    if (!started) { if (sendIt) flash('Hold to record a voice note'); return }
    if (!sendIt || held < HOLD_MS) { cancelVoice(); if (sendIt) flash('Hold to record a voice note'); return }
    void stopVoice().then(file => { if (file) sendMedia(file, '') })
  }
  useEffect(() => () => { if (recOn.current) cancelVoice() }, [])

  const pickEmoji = (emoji: string) => {
    const ta = boxRef.current
    const start = ta?.selectionStart ?? draft.length
    const end = ta?.selectionEnd ?? start
    const r = insertAt(draft, start, end, emoji)
    setDraft(r.text)
    requestAnimationFrame(() => { const el = boxRef.current; if (el) el.setSelectionRange(r.caret, r.caret) })
  }

  const saveCard = (c: LeadContact, fields: LeadCardFields, done: string) => {
    startBusy(async () => {
      const r = await act.saveLeadCard(c.id, fields)
      if (!r.ok) { flash(r.reason, true); return }
      flash(done)
      await readNow(c.id)
      router.refresh()
    })
  }
  const confirmPhone = (c: LeadContact) => saveCard(c, { phone: c.phone ?? '' }, 'Number confirmed')
  const notPhone = (c: LeadContact) => saveCard(c, { phone: '' }, 'Removed — not a phone')
  const saveInfo = async (c: LeadContact, fields: LeadCardFields): Promise<string | null> => {
    const r = await act.saveLeadCard(c.id, fields)
    if (!r.ok) return r.reason
    flash('Saved')
    await readNow(c.id)
    router.refresh()
    return null
  }
  const pickOutlet = (c: LeadContact, choice: string) => {
    startBusy(async () => {
      const r = await act.setContactOutlet(c.id, choice)
      if (!r.ok) { flash(r.reason, true); return }
      await readNow(c.id)
      router.refresh()
    })
  }
  const copyDetails = (c: LeadContact) => {
    void copyText(handoffText(c, brandName(c.brandId), null, p.csName, bookedWords(threads[c.id]?.booking))).then(ok => flash(ok ? 'Copied — paste it to the sales group' : 'Could not copy — try again'))
  }
  // Hand over: the message to the brand's sales group, copied and opened in WhatsApp in the tap, then recorded.
  const handOver = (c: LeadContact) => {
    if (c.handedAt) return
    const brand = brandName(c.brandId)
    const stage = phoneStage(c)
    if (stage === 'detected') { flash('Confirm the number first'); return }
    if (stage !== 'confirmed') {
      void copyText(handoffText(c, brand, null, p.csName, bookedWords(threads[c.id]?.booking))).then(ok => flash(ok ? 'No phone yet — details copied for the sales group' : 'Could not copy — try again'))
      return
    }
    if (!p.canEdit) { flash('View only — you can’t hand over'); return }
    const text = handoffText(c, brand, null, p.csName, bookedWords(threads[c.id]?.booking))
    void copyText(text)
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
    setSheet(null)
    setMenu(false)
    startBusy(async () => {
      const r = await act.handLeadToGroup(c.id)
      if (!r.ok) { flash(r.reason, true); return }
      flash(`Handed to ${brand} sales · WhatsApp opened`)
      await readNow(c.id)
      router.refresh()
    })
  }
  const putRight = async (f: Fix & { id: number }, now: string, listen: string) => {
    const r = await act.correctVoice(f.id, f.words, now, listen)
    if (!r.ok) return r.reason
    setSheet(null)
    if (chatId) reload(chatId)
    return null
  }
  const markLater = (c: LeadContact) => {
    setMenu(false)
    startBusy(async () => {
      const r = await act.markUnread(c.id)
      if (!r.ok) { flash(r.reason, true); return }
      setMarks(m => new Set(m).add(c.id))
      setReadAt(m => { const n = { ...m }; delete n[c.id]; return n })
      closeChat()
      flash('Marked unread')
    })
  }
  const menuItems: MenuItem[] = chatContact ? [
    { label: 'Customer info', icon: 'userRound', bg: lv('avatar-bg'), fg: lv('pos'), go: () => { setMenu(false); setSheet('info') } },
    { label: chatContact.handedAt ? 'Handed over' : 'Hand over', sub: salesGroup(chatBrand), icon: 'send', bg: lv('accent-tint'), fg: lv('accent'), go: () => { setMenu(false); handOver(chatContact) } },
    { label: 'Mark unread', icon: 'clock', bg: lv('surface-sel'), fg: lv('fg-2'), go: () => markLater(chatContact) },
    ...(chatContact.commentUrl ? [{ label: channelOf(chatContact) === 'ig_comment' ? 'Open on Instagram' : 'Open on Facebook', sub: chatContact.commentPost ?? undefined, icon: 'externalLink' as const, bg: lv('surface-sel'), fg: lv('fg-2'),
      go: () => { setMenu(false); window.open(chatContact.commentUrl!, '_blank', 'noopener,noreferrer') } }] : []),
  ] : []

  // ── The Inbox ──
  const [searchOpen, setSearchOpen] = useState(false)
  // Worked out again only when what they read changes — never on a key typed in the reply box.
  const listed = useMemo(() => contacts.filter(c => !c.blockedAt), [contacts])
  const inBranch = useMemo(() => listed.filter(c => passesBranch(brand, c.outletId, c.brandId) && matchesQuery(c, q)), [listed, brand, q])
  const pool = useMemo(() => (channel === 'all' ? inBranch : inBranch.filter(c => channelOf(c) === channel)), [inBranch, channel])
  const everyChat = p.totals?.groups ?? null
  const counts = useMemo(() => (everyChat && !q.trim() ? statusCounts(everyChat.filter(g => !g.blocked && passesBranch(brand, g.outletId, g.brandId) && (channel === 'all' || g.channel === channel)), pool, seen) : null), [everyChat, q, brand, channel, pool, seen])
  const channelPills = useMemo(() => {
    const rows = everyChat && !q.trim() ? everyChat.filter(g => !g.blocked && passesBranch(brand, g.outletId, g.brandId)).map(g => ({ key: g.channel ?? 'messenger' as const, n: g.n })) : inBranch.map(c => ({ key: channelOf(c), n: 1 }))
    return [{ id: 'all', label: 'All channels', n: rows.reduce((sum, r) => sum + r.n, 0) }, ...channelMenu(rows).map(r => ({ id: r.key as string, label: CHANNEL_LABEL[r.key], n: r.n }))]
  }, [everyChat, q, brand, inBranch])
  const chips = useMemo(() => inboxChips(pool, p.labels, filter, seen, counts), [pool, p.labels, filter, seen, counts])
  const rows = useMemo(() => pool.filter(c => passes(c, filter, seen) || c.id === chatId).map(c => rowOf(c, brandName(c.brandId), seen, now)),
    [pool, filter, seen, chatId, brandName, now])
  const badge = useMemo(() => inboxBadge(contacts, seen), [contacts, seen])
  const pills = useMemo(() => branchPills(everyChat ?? contacts, p.config.brands, p.outlets), [everyChat, contacts, p.config.brands, p.outlets])
  const brandLabel = branchLabel(p.outlets, p.config.brands, brand)

  // ── Leads ──
  const leadPool = useMemo(() => byLastUpdate(listed), [listed])
  const leadChips = useMemo(() => stageChips(leadPool, stage, everyChat), [leadPool, stage, everyChat])
  const leadRows = useMemo(() => leadPool.filter(c => matchesLead(c, lq) && (stage === 'all' || stageOf(c) === stage))
    .map(c => leadRowOf(c, brandName(c.brandId), p.outlets)), [leadPool, lq, stage, brandName, p.outlets])

  const olderEnd = past.left && !(tab === 'inbox' && filter === 'waiting' && p.totals) ? (
    <OlderChats onMore={past.more} busy={past.busy} failed={past.failed}
      style={{ flex: 'none', width: '100%', padding: '16px 20px', textAlign: 'center', fontSize: 13, color: lv('fg-4') }} />
  ) : null

  // ── Profile ──
  const [switching, startSwitch] = useTransition()
  const [picking, setPicking] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const switchTo = (to: SwitchTarget) => {
    if (to === 'person') { setSheet(null); setPicking(true); return }
    const form = new FormData()
    form.set('role', to)
    startSwitch(async () => { await setViewAs(form) })
  }
  const signOut = async () => {
    setSigningOut(true)
    await createClient().auth.signOut({ scope: 'local' })
    router.push('/login')
    router.refresh()
  }
  const goHome = p.home ? () => { window.location.href = '/' } : null

  // ── Me (part ②): Profile's punch card and Me rows; Me's pages pushed over Profile; the camera straight over it ──
  // A login of one's own only (a shared login has nothing to punch), never while viewing as somebody. Today is read
  // while Profile is up (useMe: again every five minutes and on coming back), the rows' month and payslips each visit.
  const mine = p.personal && !p.viewingAs
  const onProfile = tab === 'profile' && chatId === null
  const liveMe = useMe(mine && onProfile && !p.meHandle)
  const me = p.meHandle ?? liveMe
  const nowSec = useClock(me.s.today?.now, me.s.todayAt)
  const card = mine ? todayCard(me.s.today, nowSec, officeToday()) : null
  useEffect(() => {
    if (!mine || !onProfile || p.meHandle) return
    void me.loadMe()
    void me.loadPayslips()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each time Profile comes up
  }, [mine, onProfile])
  const [meAt, setMeAt] = useState<Screen | null>(null)
  const [punching, setPunching] = useState<'in' | 'out' | null>(null)
  const closeMe = useCallback(() => setMeAt(null), [])
  const closePunch = useCallback(() => setPunching(null), [])
  useBackStep('lead-me', closeMe, meAt !== null)
  useBackStep('lead-punch', closePunch, punching !== null)
  // Clock in before Me's month is read: the camera opens once it is — unless it could not be read.
  const meProblem = me.s.dataError
  useEffect(() => {
    if (punching && !me.s.data && meProblem) { setPunching(null); flash(meProblem, true) }
  }, [punching, me.s.data, meProblem, flash])
  const waiting = me.s.data && me.s.team ? waitItems(me.s.data, me.s.team).length : 0
  const upline = (me.s.data?.reports ?? 0) > 0 || waiting > 0
  const meGroup = card ? [{
    title: 'Me',
    rows: meRows({ card, data: me.s.data, prev: me.s.prev, payslips: me.s.payslips, waiting, upline })
      .map(r => ({ key: r.key, label: r.label, icon: ME_ICON[r.key], sub: r.sub, n: r.n, badge: !!r.n, go: () => setMeAt(r.key) })),
  }] : []

  // ── Part ③: Insight, Campaigns, Profile › Lead View's three pages ──
  // Insight's figures, a period at a time, read when the tab is up and the period is picked (the person's own move),
  // kept five minutes; the desktop Insight's read worked on the server (readPhoneInsight).
  const [period, setPeriod] = useState<PhonePeriod>('30')
  const [insight, setInsight] = useState<Partial<Record<PhonePeriod, { at: number; data: PhoneInsight | null; problem: string | null }>>>({})
  const onInsight = tab === 'insight' && chatId === null
  useEffect(() => {
    if (!onInsight) return
    const had = insight[period]
    if (had?.data && Date.now() - had.at < INSIGHT_FRESH_MS) return
    const asked = period
    const keep = (data: PhoneInsight | null, problem: string | null) =>
      setInsight(m => ({ ...m, [asked]: { at: Date.now(), data: data ?? m[asked]?.data ?? null, problem } }))
    // A refusal says why; a throw (the network, a gate) says so too — the figures read again when the tab comes back.
    act.readInsight(asked).then(r => keep(r.ok ? r.data : null, r.ok ? null : r.reason), () => keep(null, 'Insight could not be read — try again'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read on the tab and the period, not on what was read
  }, [onInsight, period, act])
  const campaignList = useMemo(() => campaignCards(p.campaigns, brandName), [p.campaigns, brandName])
  const [leadPage, setLeadPage] = useState<LeadPage | null>(null)
  // What the layer shows while it slides out.
  const [lastLeadPage, setLastLeadPage] = useState<LeadPage | null>(null)
  const openLeadPage = (k: LeadPage) => { setLeadPage(k); setLastLeadPage(k) }
  const closeLeadPage = useCallback(() => setLeadPage(null), [])
  useBackStep('lead-page', closeLeadPage, leadPage !== null)
  const today = p.config.today || officeToday()
  const hoursLine = p.hours ? hoursNow(p.hours, today, officeTime(now).format('HH:mm')).line : null
  // Each row only where its desktop page opens; their lines are live or none.
  const leadViewRows = [
    ...(p.open.info && p.info ? [{ key: 'info', label: 'General info', icon: 'bookOpen' as const, go: () => openLeadPage('info') }] : []),
    ...(p.open.hours && p.hours ? [{ key: 'hours', label: 'Working hours', icon: 'clock' as const, sub: hoursLine ?? undefined, go: () => openLeadPage('hours') }] : []),
  ]

  const groups = [...meGroup, ...(leadViewRows.length ? [{ title: 'Lead View', rows: leadViewRows }] : []), {
    title: 'The portal',
    rows: [
      ...(p.canSwitch ? [{ key: 'switch', label: 'Switch view', icon: 'eye' as const, n: 'Lead View', go: () => setSheet('switch') }] : []),
      { key: 'signout', label: 'Sign out', icon: 'logOut' as const, go: () => setSheet('signout') },
    ],
  }]

  // ── The frame ──
  const tabs: TabItem[] = [
    ...(p.open.inbox ? [{ id: 'inbox' as const, label: 'Inbox', icon: 'inbox' as const, badge }] : []),
    ...(p.open.leads ? [{ id: 'leads' as const, label: 'Leads', icon: 'contact' as const }] : []),
    ...(p.open.insight ? [{ id: 'insight' as const, label: 'Insight', icon: 'trendingUp' as const }] : []),
    ...(p.open.campaigns ? [{ id: 'campaigns' as const, label: 'Campaigns', icon: 'megaphone' as const }] : []),
    { id: 'profile', label: 'Profile', icon: 'userRound' },
  ]
  const pickTab = (t: Tab) => { setTab(t); setSearchOpen(false); setQ('') }
  // A new release opens the app again where it stands — never over a reply not sent, in whichever chat, or a recording.
  useUpdatePlace(
    'lead-app',
    meAt ? undefined : sheet || menu || picking || punching || leadPage ? null : { tab, chat: chatId, filter, brand, stage, period },
    () => rec !== null || Object.values(drafts).some(t => t.trim() !== ''),
    at => {
      if (!tabs.some(t => t.id === at.tab)) return
      setTab(at.tab)
      setFilter(at.filter)
      setBrand(at.brand)
      setStage(at.stage)
      setPeriod(at.period)
      if (at.chat) openChat(at.chat)
      else setChatId(null)
    },
  )
  // The phone's status bar in the colour under it: the wash's top on Profile, else white (Me's pages too; the camera
  // holds its own).
  const root = useRef<HTMLDivElement | null>(null)
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const rootRef = useCallback((el: HTMLDivElement | null) => { root.current = el; setRootEl(el) }, [])
  const [bar, setBar] = useState<string | null>(null)
  const barToken = chatId === null && tab === 'profile' && meAt === null && leadPage === null ? 'rail' : 'surface'
  useLayoutEffect(() => {
    const el = root.current
    const v = el ? getComputedStyle(el).getPropertyValue(`--lv-${barToken}`).trim() : ''
    setBar(v ? `rgb(${v})` : null)
  }, [barToken])
  useStatusBar(bar, bar !== null)
  const scrimOn = sheet !== null

  return (
    <div ref={rootRef} data-lead-view="" data-lead-app="" className={`${s.app} ${figtree.variable}`} style={{ display: 'flex', flexDirection: 'column' }}>
      {p.viewingAs ? <ViewingAsBanner name={p.viewingAs} /> : null}
      {/* The top inset in the colour of the screen's top: Profile's wash, else white. */}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingTop: 'var(--lv-top)',
        background: tab === 'profile' ? lv('rail') : lv('surface') }}>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {tab === 'inbox' ? (
            p.problem ? (
              <div role="alert" style={{ margin: 20, padding: '14px 16px', borderRadius: 14, background: lv('accent-tint'), color: lv('accent'), fontSize: 14 }}>{p.problem}</div>
            ) : (
              <InboxScreen rows={rows} chips={chips} brandLabel={brandLabel} channelLabel={channel === 'all' ? 'All channels' : CHANNEL_LABEL[channel]} searchOpen={searchOpen} q={q} onQuery={setQ}
                onToggleSearch={() => { setSearchOpen(o => !o); setQ('') }} onBrands={() => setSheet('brands')} onChannels={() => setSheet('channels')} onChip={setFilter} onOpen={openChat}
                onBell={() => flash('No new notifications')} onHome={goHome} older={olderEnd} />
            )
          ) : tab === 'leads' ? (
            <LeadsScreen count={leadChips.find(c => c.id === 'all')?.n ?? leadPool.length} q={lq} onQuery={setLq} chips={leadChips} onChip={setStage} rows={leadRows} onOpen={openChat} older={olderEnd} />
          ) : tab === 'insight' ? (
            <InsightScreen period={period} onPeriod={setPeriod} data={insight[period]?.data ?? null} problem={insight[period]?.problem ?? null} />
          ) : tab === 'campaigns' ? (
            <CampaignsScreen cards={campaignList} onOpen={() => flash('Campaign details open on a computer')} />
          ) : (
            <ProfileScreen name={p.me.name} sub={p.me.sub} ini={initials(p.me.name || '?')} groups={groups} onHome={goHome}>
              {card ? (
                <PunchCard clock={hm(nowSec)} title={card.chip} sub={card.line} button={card.punch === 'in' ? 'Clock in' : card.punch === 'out' ? 'Clock out' : null}
                  onPunch={() => { if (card.punch) setPunching(card.punch) }} />
              ) : null}
            </ProfileScreen>
          )}
        </div>
        <TabBar tabs={tabs} on={tab} onPick={pickTab} />
      </div>

      {chatContact ? (
        <ChatScreen open={chatId !== null} name={chatName(chatContact)} ini={initials(chatContact.name || '?')} sub={chatSub(chatContact, chatBrand)}
          strip={stripOf(chatContact, chatBrand, p.canEdit)} wall={wall} links={links} menu={menuItems} menuOpen={menu}
          onToggleMenu={() => setMenu(m => !m)} onCloseMenu={() => { if (menu) setMenu(false) }} onBack={closeChat} onInfo={() => setSheet('info')}
          onConfirm={() => confirmPhone(chatContact)} onNotPhone={() => notPhone(chatContact)} onHand={() => handOver(chatContact)}
          draft={draft} onDraft={setDraft} onSend={send} onMicDown={micDown} onMicUp={() => micEnd(true)} onMicCancel={() => micEnd(false)} rec={rec}
          onPickFile={pickFile} onPickCamera={pickFile} onEmoji={() => setSheet('emoji')}
          onFix={p.canEdit ? (id, f) => { setFix(x => ({ ...f, id, n: (x?.n ?? 0) + 1 })); setSheet('voice') } : undefined} canReply={p.canReply} busy={busy} listRef={listRef} boxRef={boxRef} />
      ) : null}

      {/* Profile › Lead View's pages, slid in over Profile as Me's are (read only). */}
      {lastLeadPage ? (
        <PushedPage open={leadPage !== null} title={LEAD_PAGE_TITLE[lastLeadPage]} line={lastLeadPage === 'hours' ? hoursLine : null} onBack={closeLeadPage}>
          {lastLeadPage === 'info' ? <InfoBody sections={p.info ? infoSections(p.info, today, brandName) : []} />
            : <HoursBody week={p.hours ? weekRows(p.hours, today) : []} specials={p.hours ? specialRows(p.hours, today) : []} leave={p.leave ? leaveRows(p.leave, today) : null} />}
        </PushedPage>
      ) : null}

      <Scrim open={scrimOn} onClose={closeSheet} />
      <CustomerSheet open={sheet === 'info'} contact={chatContact} brandName={chatBrand} outlets={p.outlets} canEdit={p.canEdit} busy={busy} now={now}
        onConfirm={() => chatContact && confirmPhone(chatContact)} onNotPhone={() => chatContact && notPhone(chatContact)}
        onCopy={() => chatContact && copyDetails(chatContact)} onHand={() => chatContact && handOver(chatContact)}
        onSave={fields => (chatContact ? saveInfo(chatContact, fields) : Promise.resolve('No customer open.'))}
        onOutlet={choice => chatContact && pickOutlet(chatContact, choice)} />
      <BrandSheet open={sheet === 'brands'} pills={pills} picked={brand} onPick={id => { setBrand(id); setSheet(null) }} />
      <BrandSheet open={sheet === 'channels'} title="Channels" pills={channelPills} picked={channel} onPick={id => { setChannel(id as ChannelKey | 'all'); setSheet(null) }} />
      <EmojiSheet open={sheet === 'emoji'} onPick={pickEmoji} />
      <Sheet open={sheet === 'voice'} label="Put it right" radius={26}>
        <span aria-hidden="true" style={{ alignSelf: 'center', flex: 'none', width: 40, height: 5, borderRadius: 3, background: lv('line') }} />
        <h2 style={{ ...TITLE, margin: 0, fontSize: 22, color: lv('fg') }}>Put it right</h2>
        {fix ? <VoiceFix key={fix.n} phone fix={fix} onClose={closeSheet} onSave={(now, listen) => putRight(fix, now, listen)} /> : null}
      </Sheet>
      {p.canSwitch ? <SwitchViewSheet open={sheet === 'switch'} busy={switching} onPick={switchTo} /> : null}
      <SignOutSheet open={sheet === 'signout'} busy={signingOut} onCancel={closeSheet} onSignOut={() => void signOut()} />
      {p.canSwitch ? <ViewAsPersonPicker open={picking} onClose={() => setPicking(false)} z={90} /> : null}

      {/* Me's pages, slid in over Profile from the right, in Lead View's colours (inside this frame, where its tokens are). */}
      {mine ? (
        <MeOverlay me={me} open={meAt !== null} onClose={closeMe} backLabel="Profile" startScreen={meAt} look="lead" container={rootEl} motion="push" />
      ) : null}
      {/* The punch card's camera: straight over Profile, as the handoff draws it (its camera z 40, under the toast's 50) —
          so a punch that does not go in says why over the camera, and the one that does says so on Profile. */}
      {punching && me.s.data ? (
        <div data-me="" data-me-look="lead" style={{ position: 'absolute', inset: 0, zIndex: 45 }}>
          <MePunch me={me} dir={punching} source="app" phone nowSec={nowSec} onClose={closePunch} onFail={r => flash(r, true)}
            onPunched={t => { setPunching(null); flash(t); void me.loadToday(); void me.loadMe() }} />
        </div>
      ) : null}
      <Toast text={toast} inChat={chatId !== null} />
    </div>
  )
}
