'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import { flash, FLASH_LONG } from '@/components/hrv/toast'
import { campHref } from '@/lib/marketing/campaigns'
import { filesOf, isUsed, paperTotal, type Paper } from '@/lib/marketing/claim-form'
import {
  groupsOf, monthCosts, monthName, monthYear, paidTo, senderOf, sentIn, standName, standOf, stepMonth, sumOf, type AttachOptions, type Cost, type Group, type Names,
} from '@/lib/marketing/claims'
import { shortDay } from '@/lib/marketing/board'
import { calledName, personHue } from '@/lib/marketing/shell'
import { taskHref } from '@/lib/marketing/work-list'
import { approveRequests, cancelRequest, sendBackRequests } from '@/lib/payment-requests/actions'
import { canEdit, mayEdit, orWords, requestDay, versionsOf, waitsForMe, whatOf, type PaymentRequest, type RequestContext, type RequestKind } from '@/lib/payment-requests/model'
import { formatMoney, formatMoneyBare } from '@/lib/utils'
import { useFiles } from '../campaign/useFiles'
import { FrameProvider, useFrame } from '../frame/Bar'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import FormWindow from '../frame/FormWindow'
import { Icon, type IconName } from '../frame/icons'
import Many from '../frame/Many'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import f from '../frame/frame.module.css'
import s from './claim.module.css'
import Desk from './Desk'
import Look from './Look'
import { Disc, Logo, Shop, Who } from './parts'
import {
  change, closePaper, cutFile, dropPaper, freshPaper, inBucket, isChanged, isFresh, LOST, onDesk, openPaper, reopen, sendPaper, settle, sitDown, takeFiles, turnPaper, usePapers, type Moved,
} from './papers'
import { readAt, useClaimAt, type ClaimAt } from './useClaimAt'
import Write from './Write'

// Claim (Marketing View v2, 2026-12-27 — note 12): the portal's own payment requests, in Marketing's face. Two things to do —
// money back to me, Finance pays somebody else —, what the month went to, and what was sent by how it stands: what waits for a
// yes, with Finance, paid. A line opens beside its invoice. Who may do what the database decides, as on every other view's
// /claims; here is only what is drawn. Since the user's answers of the same day: several that wait are ticked and approved, or
// sent back, at once, each as it was read; and what was sent may be edited until Finance has a voucher for it. Where no answer
// came, nobody knows here whether it went: that is said, and the page is read again.

export interface ClaimData {
  rows: readonly PaymentRequest[]
  names: Names
  /** The login: what it is writing is nobody else's in this tab. */
  who: string
  /** Its People name: what was approved here says so before the page is read again. */
  me: string
  /** The office's month now, and the first one to turn back to. */
  now: string
  first: string
  /** Asked for a yes: their department's requests are among the rows — all of them, unless there are more than were read. */
  decides: boolean
  whole: boolean
  /** What one is written with; `why`: nobody writes on this login; null: nothing is written here at all. */
  write: { ctx: RequestContext } | { why: string } | null
  picks: AttachOptions | null
  /** In the list's place: why there is none. */
  none: string | null
}

const TILES: readonly { kind: RequestKind; word: string; name: string; sub: string; one: string; icon: IconName }[] = [
  { kind: 'claim', word: 'claim', name: 'Submit claim', sub: 'Paid to me', one: 'New claim', icon: 'user' },
  { kind: 'direct_pay', word: 'payment', name: 'Submit payment', sub: 'Paid to others', one: 'New payment', icon: 'store' },
]
type Win = { on: 'read' | 'write'; id: string }
/** As many as the database takes in one go. */
const AT_ONCE = 50
/** "Payment sent to Rachel", "Claim sent to Finance", "Changes sent to Rachel" */
function sentTo(r: PaymentRequest, edited = false): string {
  // Its answer was lost, and somebody was fast.
  if (r.status === 'rejected') return 'It was sent back meanwhile'
  const askers = r.status === 'pending_approval' ? (r.reviewers ?? []).map(calledName) : []
  return `${edited ? 'Changes' : r.kind === 'claim' ? 'Claim' : 'Payment'} sent to ${orWords(askers) || 'Finance'}`
}
/** What a press here made of a request, until the page is read again: its new row — or, where the answer did not bring it, the
 * row as it must be, over the version it was made `from`. */
interface Answer { row: PaymentRequest; from?: string }

export default function ClaimPage({ rows: read, names, who, me, now, first, decides, whole, write, picks, none }: ClaimData) {
  const router = useRouter()
  const params = useSearchParams()
  const { choose } = useDrop()
  const desk = usePapers(who)
  // It has its own two ways to make something: no + in its bar.
  const frame = useFrame()
  const plain = useMemo(() => ({ ...frame, make: [] }), [frame])
  const scroller = useRef<HTMLDivElement>(null)

  const monthOf = (at: ClaimAt) => (at.month && at.month >= first && at.month <= now ? at.month : now)
  const [month, setMonth] = useState(() => monthOf(readAt(params.toString())))
  const [q, setQ] = useState('')
  const [win, setWin] = useState<Win | null>(null)
  const [fresh, setFresh] = useState('')
  const [doing, setDoing] = useState<'' | 'yes' | 'no' | 'cancel'>('')
  /** Ticked, each at the version it was read. */
  const [ticks, setTicks] = useState<ReadonlyMap<string, string>>(new Map())
  /** One is asked for a reason; what is typed of it waits until it is sent, or cleared. */
  const [asks, setAsks] = useState(false)
  const [why, setWhy] = useState('')
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set())
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(new Map())

  const rows = useMemo(() => {
    if (!answers.size) return read
    const left = new Map(answers)
    const out = read.map(r => {
      const a = left.get(r.id)
      left.delete(r.id)
      return a && (a.from ? r.updatedAt <= a.from : r.updatedAt < a.row.updatedAt) ? a.row : r
    })
    return [...[...left.values()].map(a => a.row), ...out]
  }, [read, answers])
  const rowsNow = useRef(rows)
  useLayoutEffect(() => { rowsNow.current = rows })
  const rowOf = (id: string) => rowsNow.current.find(r => r.id === id)
  const answer = (id: string, a: Answer) => setAnswers(was => new Map(was).set(id, a))

  // ── What is on the page: its month, or what is looked for ──
  const groups = useMemo(() => groupsOf(rows, { month, now, q, names }), [rows, month, now, q, names])
  /** Ticked, there to be seen, and still what it was when it was ticked. */
  const ticked = useMemo(() => (decides ? groups.find(g => g.stand === 'ask')?.rows.filter(r => waitsForMe(r) && ticks.get(r.id) === r.updatedAt) ?? [] : []), [decides, groups, ticks])
  const several = ticked.length > 0 && !win
  // None is ticked any more: neither is there a reason to give.
  useEffect(() => { if (!ticked.length) setAsks(false) }, [ticked.length])
  // The reason was left: back to the button that asked for it.
  const toBack = useRef<HTMLButtonElement>(null)
  useEffect(() => (asks ? () => { window.requestAnimationFrame(() => toBack.current?.focus({ preventScroll: true })) } : undefined), [asks])
  // What is said stands over that bar.
  const { say, said } = useSay(several ? 90 : undefined)

  // ── Said here, or in the shell once the page was left ──
  const here = useRef(true)
  const tell = useCallback((words: string, undo?: () => void, word?: string) => (here.current ? say(words, undo, word) : flash(words, FLASH_LONG)), [say])
  /** An edit that went without an answer, closed or thrown away since: once the page is read again, it says what came of it. */
  const unsure = useRef(new Map<string, string>())
  const ask = useCallback((id: string, edit: string) => { unsure.current.set(id, edit); router.refresh() }, [router])
  /** What was typed over one that was sent goes; the request stays what it is. */
  const undo = useCallback((id: string) => void dropPaper(id).then(r => { if (r.ok && r.lost && here.current) ask(id, r.lost) }), [ask])
  useEffect(() => {
    const { went, past } = settle(read)
    for (const r of past) tell(`${whatOf(r)} can no longer be edited. What you changed was not sent`)
    for (const r of went) { unsure.current.delete(r.id); tell(sentTo(r, true)) }
    for (const [id, edit] of unsure.current) {
      if (read.find(r => r.id === id)?.edits?.some(e => e.id === edit)) tell(onDesk(id) ? 'It was sent. What you typed since is not' : 'It was sent already')
      else if (onDesk(id)) tell('Not sent yet', () => undo(id), 'Discard')
    }
    unsure.current.clear()
  }, [read, tell, undo])

  // ── What is open ──
  const live = useRef<Win | null>(null)
  const sendingNow = useRef(new Set<string>())
  /** Looked for, and not `among` what was read by then: the page is read again once, for it may be older than what is asked for. */
  const sought = useRef<{ at: ClaimAt; among: ClaimData['rows'] } | null>(null)
  const discard = (id: string) => {
    setGone(was => new Set(was).add(id))
    void dropPaper(id).then(r => {
      if (r.ok) {
        if (r.row) answer(id, { row: r.row })
        return r.row && standOf(r.row) ? tell('It was sent already') : undefined
      }
      setGone(was => new Set([...was].filter(x => x !== id)))
      tell(r.reason)
    })
  }
  /** Its window closed: what is on it waits as a draft; one that was sent back keeps what was changed. Said once it is so —
   * after what a Submit whose window was left meanwhile came to. */
  const left = (id: string, ended?: { moved?: Moved; unsent?: string }) => {
    if (sendingNow.current.has(id) || !onDesk(id)) return
    void closePaper(id).then(({ id: at, saved, left: what, lost, moved = ended?.moved }) => {
      if (moved) answer(moved.row.id, { row: moved.row })
      if (saved.ok && saved.row) answer(saved.row.id, { row: saved.row })
      // Taken up again meanwhile, it is another one now.
      if (moved && live.current?.id === id) goTo({ on: 'write', id: at }, true)
      const first = moved ? `${moved.reason}. ` : ''
      const see = moved && standOf(moved.row) ? () => goTo({ on: 'read', id: moved.row.id }) : undefined
      if (lost) {
        if (!here.current) return flash(`${LOST}. Look on Claim`, FLASH_LONG)
        ask(at, lost)
        return tell(LOST)
      }
      if (what === 'edit' && !ended?.unsent) return here.current ? tell('Not sent yet', () => undo(at), 'Discard') : flash('Not sent yet. It waits on Claim', FLASH_LONG)
      // Emptied, and not to be thrown away: it is the draft it was.
      if (!saved.ok && !onDesk(at)) return tell(saved.reason)
      // It lies on the desk still, and on its tile.
      if (!saved.ok) return here.current ? tell(`${first}Not kept yet. ${saved.reason}`, () => left(at), 'Try again') : flash(`${first}${ended?.unsent ? 'Not sent' : 'Not kept yet'}. It waits on Claim`, FLASH_LONG)
      if (what === 'sent') return saved.row && tell(sentTo(saved.row))
      if (ended?.unsent && !moved) return tell(`Not sent. ${ended.unsent}`)
      if (what === 'changes') return tell('Changes kept')
      if (what === 'draft') return see ? tell(`${first}What you changed is a draft`, see, 'See it') : tell(moved ? `${first}Kept as a new draft` : 'Draft kept', () => discard(at), 'Discard')
      if (moved) tell(`${first}What is here now is a new one`, see, 'See it')
      // Emptied here, and sent from somewhere else.
      else if (saved.row && standOf(saved.row)) tell('It was sent already')
    })
  }
  const show = (next: Win | null) => {
    const was = live.current
    live.current = next
    sought.current = null
    setWin(next)
    if (was?.on === 'write' && was.id !== next?.id) left(was.id)
  }
  /** What an address asks for, taken up; null where it is not there (any more), or is not this one's to write. */
  const asked = (at: ClaimAt): Win | null => {
    const id = at.write || at.open
    const r = rowOf(id)
    const may = !!write && 'ctx' in write
    if (may && (at.write === 'claim' || at.write === 'payment')) return { on: 'write', id: freshPaper(at.write === 'claim' ? 'claim' : 'direct_pay') }
    if (may && r && (at.write ? canEdit(r) || mayEdit(r) : r.mine && r.status === 'draft')) {
      openPaper(r)
      return { on: 'write', id }
    }
    if (may && at.write && reopen(id)) return { on: 'write', id }
    return r && standOf(r) ? { on: 'read', id } : null
  }
  const { put, back } = useClaimAt(at => {
    setMonth(monthOf(at))
    const next = asked(at)
    show(next)
    if (next || !(at.open || at.write)) return
    if (none || rowOf(at.open || at.write)) return missed(at)
    sought.current = { at, among: read }
    router.refresh()
  })
  const missed = (at: ClaimAt) => {
    const id = at.write || at.open
    put({ open: '', write: '' }, false)
    if (!none && id.length > 7) tell(rowOf(id) ? 'It was cancelled' : 'It is not here any more')
  }
  useEffect(() => {
    const was = sought.current
    if (!was || was.among === read) return
    sought.current = null
    const next = asked(was.at)
    if (next) show(next)
    else missed(was.at)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the page was read again
  }, [read])
  const goTo = (next: Win | null, sideways = false) => {
    // Another page is open by now: neither its address nor its way back is this one's.
    if (!here.current) return
    show(next)
    if (!next) return back()
    const p = next.on === 'write' ? onDesk(next.id) : undefined
    const word = p && !p.seen && isFresh(p.id) ? (p.draft.kind === 'claim' ? 'claim' : 'payment') : next.id
    put({ open: next.on === 'read' ? next.id : '', write: next.on === 'write' ? word : '' }, !sideways)
  }
  const shut = () => { if (!win || !sendingNow.current.has(win.id)) goTo(null) }
  useLayoutEffect(() => {
    sitDown(who)
    const at = readAt(window.location.search)
    if (!at.open && !at.write) return
    const next = asked(at)
    if (next) show(next)
    else missed(at)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what its address asked for, once
  }, [])
  // Another page from the menu: what was being written is kept as its window would have kept it.
  const leave = useRef(left)
  useLayoutEffect(() => { leave.current = left })
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      window.setTimeout(() => {
        if (here.current) return
        const was = live.current
        live.current = null
        if (was?.on === 'write') leave.current(was.id)
      })
    }
  }, [])

  // ── Writing one ──
  const mayWrite = !!write && 'ctx' in write
  const drafts = (kind: RequestKind): { id: string; name: string; rm: number; day: string }[] => {
    const held = [...desk.papers.values()].filter(p => p.draft.kind === kind && !p.back && !p.edit && isUsed(p) && !gone.has(p.id))
    const kept = rows.filter(r => r.mine && r.status === 'draft' && r.kind === kind && !gone.has(r.id) && !desk.papers.has(r.id))
    return [
      ...held.map(p => ({ id: p.id, name: p.draft.items.map(i => i.description.trim()).filter(Boolean).join(', '), rm: paperTotal(p), day: '' })),
      ...kept.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(r => ({ id: r.id, name: r.description, rm: r.total, day: shortDay(requestDay(r)) })),
    ]
  }
  const start = (kind: RequestKind) => goTo({ on: 'write', id: freshPaper(kind, true) })
  const resume = (id: string) => {
    const r = rowOf(id)
    if (r && canEdit(r)) openPaper(r)
    else if (!reopen(id)) return
    goTo({ on: 'write', id }, live.current?.id === id)
  }
  /** One that was sent, to be edited. */
  const toEdit = (r: PaymentRequest) => {
    openPaper(r)
    goTo({ on: 'write', id: r.id }, true)
  }
  const send = async (id: string) => {
    if (!onDesk(id) || sendingNow.current.has(id)) return
    const edited = !!onDesk(id)?.edit
    const mark = (on: boolean) => {
      if (on) sendingNow.current.add(id)
      else sendingNow.current.delete(id)
      setSending(new Set(sendingNow.current))
    }
    mark(true)
    const r = await sendPaper(id)
    mark(false)
    if (!r.ok) {
      const { moved, now: stands, over: past } = r
      if (stands) answer(stands.id, { row: stands })
      // In a voucher by now: there is nothing left to edit.
      if (past) {
        undo(id)
        if (live.current?.id === id) goTo({ on: 'read', id }, true)
        return tell(r.reason)
      }
      // It may be in: pressed again, it goes in once.
      if (r.lost && here.current) router.refresh()
      // Its window, or the page, was left by now: it waits as a draft — or had gone, and its answer was lost.
      if (!here.current || live.current?.id !== id) return left(moved?.id ?? id, moved ? { moved } : { unsent: r.reason })
      if (r.lost) return tell(`${LOST}. Press again to be sure`)
      // It goes on from what stands there now, and nothing goes in unless it is pressed again: a yes was given to what it was.
      if (r.again && stands && mayEdit(stands)) return tell(`${r.reason.replace(/\.$/, '')}. Press again to send yours`)
      if (!moved) return tell(r.reason)
      answer(moved.row.id, { row: moved.row })
      // What it was is sent, or cancelled: what is written here is a request of its own now, and not sent.
      goTo({ on: 'write', id: moved.id }, true)
      return standOf(moved.row) ? tell(`${r.reason}. What is here now is a new one`, () => goTo({ on: 'read', id: moved.row.id }), 'See it') : tell(`${r.reason}. Press again to send it as a new one`)
    }
    const { row } = r
    if (!row) return live.current?.id === id ? goTo(null) : undefined
    answer(id, { row })
    if (live.current?.id === id) goTo(null)
    if (!edited) {
      setMonth(sentIn(row))
      put({ month: '' }, false)
      setQ('')
    }
    setFresh(id)
    tell(sentTo(row, edited))
  }

  // ── A yes, a no, and one's own taken back ──
  const decided = (all: readonly PaymentRequest[], patch: Partial<PaymentRequest>, words: string) => {
    all.forEach(r => answer(r.id, { row: { ...r, ...patch }, from: r.updatedAt }))
    if (all.some(r => r.id === live.current?.id)) goTo(null)
    setFresh(all[0].id)
    setAsks(false)
    setWhy('')
    tell(words)
    // The menu counts what waits for this one's yes.
    window.dispatchEvent(new Event('mkt:shell-reload'))
  }
  const act = async <T,>(what: 'yes' | 'no' | 'cancel', job: Promise<{ ok: true; data: T } | { ok: false; reason: string }>, then: (data: T) => void, otherwise = '') => {
    if (doing) return
    setDoing(what)
    const r = await job.catch(() => null)
    setDoing('')
    if (r?.ok) return then(r.data)
    // Refused: somebody was faster, most likely. No answer: it may have gone. Either way the page is read again, and the menu's count.
    tell(r ? `${r.reason}${otherwise}` : LOST)
    if (!r) window.dispatchEvent(new Event('mkt:shell-reload'))
    if (here.current) router.refresh()
  }
  const at = () => new Date().toISOString()
  // One, or several at once: each on the version that was read, all of them or none — what stood in the way is said by its name.
  const yes = (all: readonly PaymentRequest[]) =>
    act('yes', approveRequests(all.map(r => r.id), versionsOf(all)), () => decided(all, { status: 'with_finance', approvedAt: at(), approvedByName: me }, all.length > 1 ? `${all.length} approved. With Finance now` : 'Approved. With Finance now'), all.length > 1 ? ' None was approved' : '')
  const no = (all: readonly PaymentRequest[], reason: string) =>
    act('no', sendBackRequests(all.map(r => r.id), reason, versionsOf(all)), () => decided(all, { status: 'rejected', rejectedStage: 'approval', rejectedAt: at(), rejectReason: reason, rejectedByName: me }, all.length > 1 ? `${all.length} sent back` : `Sent back to ${senderOf(all[0], names)}`), all.length > 1 ? ' None was sent back' : '')
  const tick = (some: readonly PaymentRequest[], on: boolean) => {
    // Those a search hides are ticked still.
    const next = new Map(rows.filter(r => waitsForMe(r) && ticks.get(r.id) === r.updatedAt).map(r => [r.id, r.updatedAt]))
    for (const r of some) {
      if (!on) next.delete(r.id)
      else if (next.size < AT_ONCE) next.set(r.id, r.updatedAt)
    }
    setTicks(next)
    if (on && some.some(r => !next.has(r.id))) tell(`${AT_ONCE} at once is the most`)
  }
  const untick = () => { setTicks(new Map()); setAsks(false); setWhy('') }
  const cancel = (r: PaymentRequest) => act('cancel', cancelRequest(r.id), row => {
    answer(r.id, { row })
    if (onDesk(r.id)?.edit) undo(r.id)
    if (live.current?.id === r.id) goTo(null)
    tell(`${whatOf(r)} cancelled`)
  })
  const toAttached = (r: PaymentRequest) => {
    const a = r.attached
    if (!a) return
    if (a.gone) return tell(`${a.name} was deleted`)
    router.push(a.kind === 'task' ? taskHref(a.code) : campHref(a.code))
  }

  // ── The month, and what is looked for ──
  const top = () => { if (scroller.current) scroller.current.scrollTop = 0 }
  const turn = (m: string) => {
    if (m < first || m > now) return
    setMonth(m)
    put({ month: m === now ? '' : m }, false)
    setQ('')
    top()
  }
  const look = (words: string) => {
    setQ(words)
    top()
  }
  useEscape(!!q && !win, () => setQ(''))
  useEscape(several && !doing, untick)
  useEscape(several && !doing && asks, () => setAsks(false))
  const sum = useMemo(() => monthCosts(rows, month), [rows, month])
  // What was just sent, or decided, shows where it stands now.
  useEffect(() => {
    if (!fresh || win) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    scroller.current?.querySelector(`[data-row="${fresh}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    const t = window.setTimeout(() => setFresh(''), 2000)
    return () => window.clearTimeout(t)
  }, [fresh, win])

  // ── An invoice held over the page: the two tiles take it; let go beside them, it is nobody's — and opens nowhere ──
  const [aimed, setAimed] = useState<RequestKind | null>(null)
  const over = useFiles(() => undefined)
  const dragging = mayWrite && !win && (over || aimed !== null)
  const carries = (e: DragEvent) => [...e.dataTransfer.types].includes('Files')
  const drop = (kind: RequestKind, files: File[]) => {
    // A draft that still waits for its invoice gets it; otherwise it is a new one's.
    const waits = drafts(kind).filter(x => { const p = onDesk(x.id); return p ? !p.files.length : !rowOf(x.id)?.files.length })
    if (waits.length === 1) resume(waits[0].id)
    else start(kind)
    const refused = live.current && takeFiles(live.current.id, files)
    if (refused) tell(refused)
  }
  const tileList = (kind: RequestKind, one: string): DropList => ({
    label: 'Drafts',
    items: [
      ...drafts(kind).map(x => ({ v: x.id, name: x.name || 'No words yet', note: [x.rm > 0 && formatMoney(x.rm), x.day].filter(Boolean).join(' · ') || undefined, do: () => resume(x.id) })),
      { name: one, icon: 'plus' as const, gap: drafts(kind).length > 0, do: () => start(kind) },
    ],
  })
  const tileMenu = useMenu(el => {
    const tile = el.closest<HTMLElement>('[data-kind]')
    const t = TILES.find(x => x.kind === tile?.dataset.kind)
    return tile && t && mayWrite ? { el: tile, list: tileList(t.kind, t.one) } : null
  })
  const openTile = (e: MouseEvent<HTMLElement>, kind: RequestKind, one: string) => {
    const list = drafts(kind)
    if (!list.length || (e.target as Element).closest('[data-new]')) start(kind)
    else if (list.length === 1) resume(list[0].id)
    else choose(e, tileList(kind, one))
  }

  const nav = (
    <div className={s.nav}>
      <button type="button" className={f.round} title={monthYear(stepMonth(month, -1))} aria-label={monthYear(stepMonth(month, -1))} disabled={month <= first} onClick={() => turn(stepMonth(month, -1))}><Icon name="left" /></button>
      <b aria-live="polite">{monthYear(month)}</b>
      <button type="button" className={f.round} title={monthYear(stepMonth(month, 1))} aria-label={monthYear(stepMonth(month, 1))} disabled={month >= now} onClick={() => turn(stepMonth(month, 1))}><Icon name="right" /></button>
    </div>
  )
  const find = (
    <label className={`${f.search} ${s.find}`}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label="Search every claim and payment" value={q} onChange={e => setQ(e.target.value)} />
      {q ? <button type="button" title="Clear" aria-label="Clear the search" onClick={() => setQ('')}><Icon name="x" /></button> : null}
    </label>
  )
  /** Whose yes a request has that it loses once it is edited — where somebody is asked for one at all. */
  const yesOn = (id: string, ctx: RequestContext) => {
    const r = rows.find(x => x.id === id)
    return r?.status === 'with_finance' && r.approvedByName && ctx.reviewers ? calledName(r.approvedByName) : ''
  }
  const paper = win?.on === 'write' ? desk.papers.get(win.id) : undefined
  const row = win?.on === 'read' ? rows.find(r => r.id === win.id) : undefined
  return (
    <FrameProvider value={plain}>
      <MvPage title="Claim" beside={nav} tools={find} scroller={scroller}>
        <main className={s.main} data-drag={dragging || undefined} data-many={several || undefined}>
          <div className={s.left}>
            {write ? (
              <div className={s.two} {...tileMenu}>
                {TILES.map(t => {
                  const list = mayWrite ? drafts(t.kind) : []
                  const sub = dragging ? 'Drop the invoice' : !list.length ? t.sub : list.length > 1 ? `${list.length} drafts` : `Draft${list[0].rm > 0 ? ` · ${formatMoney(list[0].rm)}` : ''}`
                  return (
                    <button
                      key={t.kind} type="button" className={s.tile} data-kind={t.kind} data-aimed={aimed === t.kind || undefined} disabled={!mayWrite} title={'why' in write ? write.why : undefined}
                      aria-haspopup={list.length > 1 ? 'menu' : 'dialog'} onClick={e => openTile(e, t.kind, t.one)}
                      onDragOver={e => { if (!mayWrite || !carries(e)) return; e.preventDefault(); if (aimed !== t.kind) setAimed(t.kind) }}
                      onDragLeave={() => setAimed(null)}
                      onDrop={e => { if (!mayWrite || !carries(e)) return; e.preventDefault(); setAimed(null); drop(t.kind, [...e.dataTransfer.files]) }}
                    >
                      <Icon name={t.icon} />
                      <span><b>{t.name}</b><small>{sub}</small></span>
                      {/* On one that waits, a new one beside it. */}
                      <i className={s.plus} aria-hidden="true" data-new={list.length ? '' : undefined} title={list.length ? t.one : undefined}><Icon name="plus" /></i>
                    </button>
                  )
                })}
              </div>
            ) : null}
            {sum.costs.length ? (
              <section className={s.sum} aria-label={`What it was for, ${monthYear(month)}`}>
                <div className={s.hero}>
                  <span>{monthName(month)}</span>
                  <b title={`Claims ${formatMoney(sum.claims)}\nPayments ${formatMoney(sum.payments)}`}><small>RM</small>{formatMoneyBare(sum.sum)}</b>
                </div>
                {sum.costs.map(c => <CostLine key={c.key} c={c} on={q === c.name} onPick={() => look(q === c.name ? '' : c.name)} />)}
              </section>
            ) : null}
          </div>
          <div className={s.list}>
            <div className={s.phoneRow}>{nav}{find}</div>
            {none ? (
              <section className={s.empty}><Icon name="claim" /><b>{none}</b></section>
            ) : groups.length ? groups.map(g => (
              <GroupCard
                key={g.key} g={g} names={names} fresh={fresh} found={!!q.trim()} onOpen={id => goTo({ on: 'read', id })}
                ticks={decides && g.stand === 'ask' ? { on: new Set(ticked.map(r => r.id)), still: !!doing, set: tick } : null}
              />
            )) : (
              <section className={s.empty}><Icon name="claim" /><b>{q.trim() ? 'No results' : `Nothing in ${monthName(month)}`}</b></section>
            )}
          </div>
        </main>
      </MvPage>
      {paper && write && 'ctx' in write ? (
        <FormWindow label={paper.edit ? 'Edit' : paper.draft.kind === 'claim' ? 'Submit claim' : 'Submit payment'} own={LOOK} stepped onClose={shut}>
          <Writing
            key={paper.id} paper={paper} ctx={write.ctx} rows={rows} picks={picks} busy={sending.has(paper.id)} say={tell}
            edit={paper.edit ? { changed: isChanged(paper.id), yes: yesOn(paper.id, write.ctx) } : null}
            onTurn={kind => {
              turnPaper(paper.id, kind)
              if (!paper.seen) put({ write: kind === 'claim' ? 'claim' : 'payment' }, false)
            }}
            onSend={() => void send(paper.id)}
            onDiscard={paper.edit ? (isChanged(paper.id) ? () => { undo(paper.id); goTo(null) } : null) : paper.seen && !paper.back ? () => { discard(paper.id); goTo(null) } : null}
            onClose={shut}
          />
        </FormWindow>
      ) : row ? (
        <FormWindow label={whatOf(row)} own={LOOK} stepped onClose={shut}>
          <Reading key={row.id} r={row}>
            <Look
              r={row} rows={rows} names={names} whole={whole} asks={decides && waitsForMe(row)} own={row.mine && mayWrite} busy={doing} onYes={() => void yes([row])} onNo={reason => void no([row], reason)}
              edit={mayWrite && mayEdit(row) ? { begun: !!desk.papers.get(row.id)?.edit, go: () => toEdit(row) } : null}
              onFix={() => toEdit(row)} onCancel={() => void cancel(row)} onAttached={() => toAttached(row)}
              onKin={name => { goTo(null); look(name) }} onClose={shut}
            />
          </Reading>
        </FormWindow>
      ) : null}
      {several ? (
        <Many label="Those that are ticked" onClear={untick}>
          {!asks ? (
            <>
              <p><b role="status">{ticked.length} ticked</b><small>{formatMoney(sumOf(ticked))}</small></p>
              <span>
                <button type="button" ref={toBack} className={f.btn} disabled={!!doing} onClick={() => setAsks(true)}>Send back</button>
                <button type="button" className={`${f.btn} ${f.dark}`} disabled={!!doing} onClick={() => void yes(ticked)}>{doing === 'yes' ? 'Approving' : 'Approve'}</button>
              </span>
            </>
          ) : (
            <WhyBack all={ticked} names={names} why={why} busy={doing === 'no'} onWhy={setWhy} onSend={reason => void no(ticked, reason)} />
          )}
        </Many>
      ) : null}
      {said}
    </FrameProvider>
  )
}

const LOOK = { room: s.over, box: s.win }

/** One reason for all of them: each sender reads it. */
function WhyBack({ all, names, why, busy, onWhy, onSend }: { all: readonly PaymentRequest[]; names: Names; why: string; busy: boolean; onWhy: (why: string) => void; onSend: (why: string) => void }) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => box.current?.focus({ preventScroll: true }), [])
  const asks = all.length === 1 ? `What should ${senderOf(all[0], names)} fix?` : 'What should they fix?'
  const send = () => { if (why.trim() && !busy) onSend(why.trim()) }
  return (
    <>
      <input
        ref={box} placeholder={asks} aria-label={asks} maxLength={500} value={why} readOnly={busy}
        onChange={e => onWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
      />
      <span><button type="button" className={`${f.btn} ${f.dark}`} disabled={!why.trim() || busy} onClick={send}>{busy ? 'Sending back' : `Send ${all.length} back`}</button></span>
    </>
  )
}

/** One being written: its invoice, chosen, dropped anywhere on the window or pasted, and its facts. */
function Writing({ paper, busy, say, onDiscard, ...rest }: {
  paper: Paper
  ctx: RequestContext
  rows: readonly PaymentRequest[]
  picks: AttachOptions | null
  edit: { changed: boolean; yes: string } | null
  busy: boolean
  say: (words: string) => void
  onTurn: (kind: RequestKind) => void
  onSend: () => void
  onDiscard: (() => void) | null
  onClose: () => void
}) {
  const add = (files: File[]) => {
    const refused = busy ? null : takeFiles(paper.id, files)
    if (refused) say(refused)
  }
  const aimed = useFiles(add) && !busy
  const going = paper.files.some(x => !x.path)
  return (
    <>
      <Desk files={paper.files} write={{ aimed, still: busy, add, cut: key => cutFile(paper.id, key) }} />
      <Write {...rest} paper={paper} busy={busy ? (going ? 'Uploading' : 'Sending') : ''} change={to => change(paper.id, to)} onDiscard={onDiscard} say={say} />
    </>
  )
}

function Reading({ r, children }: { r: PaymentRequest; children: ReactNode }) {
  const files = useMemo(() => filesOf(r, inBucket), [r])
  return <><Desk files={files} />{children}</>
}

function CostLine({ c, on, onPick }: { c: Cost; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button" className={s.cost} aria-pressed={on} title={`${c.name}${c.co ? `, ${c.co.name}` : ''}\n${c.rows.map(r => `${whatOf(r)}: ${formatMoney(r.total)}`).join('\n')}`} onClick={onPick}
    >
      <Logo co={c.co} />
      <b>{c.name}</b>
      <em>{formatMoneyBare(c.sum)}</em>
      <i className={s.bar}><i style={{ width: `${(c.part * 100).toFixed(1)}%`, ...(c.co?.dot ? { '--co': c.co.dot } : {}) } as CSSProperties} /></i>
    </button>
  )
}

/** What waits for this one's yes can be ticked: `on` are, `still`: not just now. */
interface Ticks { on: ReadonlySet<string>; still: boolean; set: (some: readonly PaymentRequest[], on: boolean) => void }

function GroupCard({ g, names, fresh, found, ticks, onOpen }: { g: Group; names: Names; fresh: string; found: boolean; ticks: Ticks | null; onOpen: (id: string) => void }) {
  const mine = ticks ? g.rows.filter(waitsForMe) : []
  const every = mine.length > 0 && mine.every(r => ticks!.on.has(r.id))
  // As many as may be: the box on top lets them go again.
  const all = every || (!!ticks && ticks.on.size >= AT_ONCE)
  return (
    <section className={s.card} aria-label={g.name}>
      <header className={s.head}>
        {ticks && mine.length > 1 ? <Tick on={every ? true : ticks.on.size ? 'mixed' : false} says={all ? 'Untick them all' : 'Tick them all'} still={ticks.still} onTick={() => ticks.set(mine, !all)} /> : null}
        {g.stand ? <Disc stand={g.stand} /> : null}<h2>{g.name}</h2><small>{formatMoney(g.sum)}</small>
      </header>
      {g.rows.map(r => {
        const line = <Line key={r.id} r={r} names={names} fresh={fresh === r.id} found={found} onOpen={() => onOpen(r.id)} />
        if (!ticks) return line
        const on = ticks.on.has(r.id)
        // What a yes is said to stands on the line itself: how much, to whom, for what.
        return (
          <div key={r.id} className={s.ticked} data-on={on || undefined}>
            {waitsForMe(r) ? <Tick on={on} says={`${formatMoney(r.total)} to ${paidTo(r, names)}, ${whatOf(r)}`} still={ticks.still} onTick={() => ticks.set([r], !on)} /> : <i />}
            {line}
          </div>
        )
      })}
    </section>
  )
}

const Tick = ({ on, says, still, onTick }: { on: boolean | 'mixed'; says: string; still: boolean; onTick: () => void }) => (
  <button type="button" className={s.tick} role="checkbox" aria-checked={on} title={says} aria-label={says} data-half-done="" disabled={still} onClick={onTick}><i><Icon name={on === 'mixed' ? 'minus' : 'check'} /></i></button>
)

/** Who, what for and when, the task or campaign, how much; found by a search, it says itself how it stands. */
function Line({ r, names, fresh, found, onOpen }: { r: PaymentRequest; names: Names; fresh: boolean; found: boolean; onOpen: () => void }) {
  const [who, to, stand, a] = [senderOf(r, names), paidTo(r, names), standOf(r), r.attached]
  const says = stand ? standName(stand) : null
  const face = <Who name={who} hue={personHue(r.requesterStaffId ?? r.requesterName)} small={r.kind === 'direct_pay'} />
  return (
    <button
      type="button" className={`${s.row}${fresh ? ` ${s.fresh}` : ''}`} data-row={r.id} aria-haspopup="dialog"
      title={[whatOf(r), r.requestNo, r.kind === 'claim' ? `Claim by ${who}` : `Payment to ${to}, sent by ${who}`, says?.name, r.edits?.length ? 'Edited' : null].filter(Boolean).join('\n')} onClick={onOpen}
    >
      <span className={s.who}>{r.kind === 'direct_pay' ? <Shop /> : null}{face}</span>
      <span className={s.what}><b>{whatOf(r)}</b><small><span>{`${to} · ${shortDay(requestDay(r)).replace(' ', '\u00a0')}`}</span>{r.edits?.length ? <i><Icon name="pencil" />Edited</i> : null}</small></span>
      <span className={s.why}>{a ? <><Icon name={a.kind === 'campaign' ? 'ads' : 'task'} /><b>{a.name}</b><small>{a.co?.name}</small></> : <b className={s.loose}>No attachment</b>}</span>
      <b className={s.rm}>{formatMoney(r.total)}</b>
      {found && says ? <i className={s.mark} data-stand={stand} title={says.name}><Icon name={says.icon} /></i> : <Icon name="right" className={s.more} />}
    </button>
  )
}
