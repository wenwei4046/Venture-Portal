import { useSyncExternalStore } from 'react'
import { blankPaper, isUsed, paperOf, paperPayload, paperWords, sentWords, someOf, standsOtherwise, turned, type Paper, type PaperFile } from '@/lib/marketing/claim-form'
import { discardDraft, saveRequest } from '@/lib/payment-requests/actions'
import { mayEdit, PR_BUCKET, PR_LIMITS, prContentType, prFileRefusal, type PaymentRequest, type RequestKind } from '@/lib/payment-requests/model'
import { removeRequestUpload, uploadRequestFile } from '@/lib/payment-requests/upload'
import { fileRoute } from '@/lib/storage/browser'

// The claims and payments being written (note 12). A paper lies here, not in its window: its invoice goes on uploading and
// what was typed is kept as a draft of its own request when the window closes, another page is opened from the menu, or the
// answer is slow. In this tab's memory alone — it holds account numbers —, each login's own; what the database has not got
// yet, the browser asks about before the tab goes.
//
// The database is asked, never guessed: an answer may be lost, and the same request may be written, sent or cancelled in
// another window. What was sent already is held against what stands here; where they differ, what stands here goes on as a
// request of its own, under a new id, and whoever wrote it is told what was sent.
//
// One that was sent and is edited (2026-12-27) is there whatever happens here: nothing of an edit is kept as a draft, it is sent
// or it lies here. It goes in on what it was read on; where something else came first — a yes, a no, another computer — it goes
// on from what stands there now, and is sent only when it is pressed again. Where no answer came nobody knows here whether it is
// in: it is said so, and the page, read again, tells.

interface Desk {
  /** The login it is of. */
  who: string
  papers: ReadonlyMap<string, Paper>
  /** The new one of each kind, not a request yet. */
  fresh: Partial<Record<RequestKind, string>>
}
/** What goes on under a paper. */
interface Under {
  /** What the database has of it, in `paperWords`; '' for nothing, or where that is not known. Of an edit: what the request is. */
  kept: string
  /** The database has it, or may have: a save went whose answer never came. */
  there: boolean
  open: boolean
  /** It was sent, and no answer came. */
  lost: boolean
  /** Its files as they were put on it: tried again where one did not arrive, and sent up once more when it becomes another one. */
  raw: Map<string, File>
  going: Map<string, Promise<string | null>>
  /** Its saves, one after another. */
  line: Promise<unknown>
}

const EMPTY: Desk = { who: '', papers: new Map(), fresh: {} }
let desk = EMPTY
const under = new Map<string, Under>()
const ears = new Set<() => void>()
const put = (next: Partial<Desk>) => {
  desk = { ...desk, ...next }
  ears.forEach(e => e())
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export const usePapers = (who: string): Desk => {
  const now = useSyncExternalStore(hear, () => desk, () => EMPTY)
  return now.who === who ? now : EMPTY
}

const asked = (e: Event) => { if (isUnkept()) e.preventDefault() }
/** Whoever has the page open now: what another login of this tab was writing is nobody's to read. */
export function sitDown(who: string) {
  if (desk.who === who) return
  clearDesk()
  put({ who })
  window.addEventListener('beforeunload', asked)
}
export function clearDesk() {
  for (const id of desk.papers.keys()) forget(id)
  under.clear()
  put(EMPTY)
  window.removeEventListener('beforeunload', asked)
}
/** Something is written that the database has not got. */
const isUnkept = () => [...desk.papers.values()].some(p => (isUsed(p) || !!p.seen) && paperWords(p) !== under.get(p.id)?.kept)

function lay(p: Paper) {
  under.set(p.id, { kept: p.seen ? paperWords(p) : '', there: !!p.seen, open: true, lost: false, raw: new Map(), going: new Map(), line: Promise.resolve() })
  put({ papers: new Map(desk.papers).set(p.id, p) })
}
export function change(id: string, to: (p: Paper) => Paper) {
  const p = desk.papers.get(id)
  if (p) put({ papers: new Map(desk.papers).set(id, to(p)) })
}
const letGo = (f: PaperFile) => { if (f.src.startsWith('blob:')) URL.revokeObjectURL(f.src) }
/** Off the desk: the database has it, or nobody wants it. */
function forget(id: string) {
  const p = desk.papers.get(id)
  if (!p) return
  p.files.forEach(letGo)
  under.delete(id)
  const papers = new Map(desk.papers)
  papers.delete(id)
  put({ papers, fresh: Object.fromEntries(Object.entries(desk.fresh).filter(([, x]) => x !== id)) })
}
/** Its id is another request's now — one that was sent, or cancelled: what stands on it goes on as a new one. Its files go up
 * once more: those are the other one's. */
function afresh(id: string): string {
  const p = desk.papers.get(id)!
  const u = under.get(id)!
  const next = crypto.randomUUID()
  const kind = p.draft.kind!
  under.delete(id)
  under.set(next, { kept: '', there: false, open: u.open, lost: false, raw: u.raw, going: new Map(), line: Promise.resolve() })
  const papers = new Map([...desk.papers].map(([key, x]): [string, Paper] =>
    key === id ? [next, { ...p, id: next, no: null, seen: null, back: null, edit: undefined, files: p.files.map(f => ({ ...f, path: undefined, filed: undefined })) }] : [key, x]))
  put({ papers, fresh: !desk.fresh[kind] || desk.fresh[kind] === id ? { ...desk.fresh, [kind]: next } : desk.fresh })
  p.files.forEach(f => void goUp(next, f.key))
  return next
}

/** Something else stands at the request by now: what is typed stays, and goes on from there — as an edit of its own, or, sent back,
 * as what is fixed. */
function goOnFrom(id: string, now: PaymentRequest) {
  const u = under.get(id)
  if (!u) return
  const has = new Set(now.files.map(f => f.path))
  const as = paperOf(now, inBucket, crypto.randomUUID())
  u.kept = paperWords(as)
  change(id, p => ({ ...p, seen: as.seen, no: as.no, back: as.back, edit: as.edit, files: p.files.map(f => ({ ...f, filed: (!!f.path && has.has(f.path)) || undefined })) }))
}

/** What lies on it now, asked from a handler. */
export const onDesk = (id: string): Paper | undefined => desk.papers.get(id)
/** Something is typed on it that its request has not got. */
export const isChanged = (id: string): boolean => { const p = desk.papers.get(id); return !!p && paperWords(p) !== under.get(id)?.kept }
/** The page was read again, and edits lie here that were not sent. One whose answer was lost, and which `went` in: nothing of it
 * waits any more. Those whose request takes no edit by now (`past`) go too, for they are reached from nowhere. Both to be said. */
export function settle(rows: readonly PaymentRequest[]): { went: PaymentRequest[]; past: PaymentRequest[] } {
  const [went, past]: PaymentRequest[][] = [[], []]
  for (const p of [...desk.papers.values()]) {
    const r = p.edit && !under.get(p.id)?.open ? rows.find(x => x.id === p.id) : undefined
    if (!r) continue
    if (r.edits?.some(e => e.id === p.edit) && !standsOtherwise(p, r).length) {
      went.push(r)
      forget(p.id)
    } else if (!mayEdit(r) && r.status !== 'rejected' && r.updatedAt >= p.seen!) {
      past.push(r)
      void dropPaper(p.id)
    }
  }
  return { went, past }
}
/** The new claim, or the new payment: its address need not say which. */
export const isFresh = (id: string): boolean => Object.values(desk.fresh).includes(id)
/** Taken up again as it lies there; false when it does not. */
export function reopen(id: string): boolean {
  const u = under.get(id)
  if (u) u.open = true
  return !!u
}
/** The new claim or payment being written; a blank one when there is none — or when `another` is wanted. */
export function freshPaper(kind: RequestKind, another = false): string {
  const was = desk.fresh[kind]
  const p = was ? desk.papers.get(was) : undefined
  if (p && !(another && isUsed(p))) {
    reopen(p.id)
    return p.id
  }
  const blank = blankPaper(kind, crypto.randomUUID())
  lay(blank)
  put({ fresh: { ...desk.fresh, [kind]: blank.id } })
  return blank.id
}
/** Where a file of a request is opened from. */
export const inBucket = (path: string) => fileRoute(PR_BUCKET, path)
/** A draft, a request that was sent back, or one that was sent and is to be edited, taken up again — as it was left here, where
 * the database has not got that yet. */
export function openPaper(r: PaymentRequest) {
  const p = desk.papers.get(r.id)
  const u = under.get(r.id)
  if (p && u && (paperWords(p) !== u.kept || p.seen === r.updatedAt)) {
    u.open = true
    // It was sent from another window since: what is typed here is an edit of it, never a second one. Or a yes or a no came, and
    // it says what it said: that is seen here too.
    if (p.edit ? p.seen !== r.updatedAt && paperWords(paperOf(r, inBucket)) === u.kept : mayEdit(r)) goOnFrom(r.id, r)
  } else {
    if (p) forget(r.id)
    lay(paperOf(r, inBucket, crypto.randomUUID()))
  }
}
/** Claim is Payment, or the other way round: what is typed goes along. A new one of that kind takes this one's place. */
export function turnPaper(id: string, kind: RequestKind) {
  const p = desk.papers.get(id)
  if (!p || p.draft.kind === kind) return
  const was = p.draft.kind!
  const other = desk.fresh[was] === id ? desk.fresh[kind] : undefined
  change(id, x => turned(x, kind))
  if (other) change(other, x => turned(x, was))
  if (desk.fresh[was] === id) put({ fresh: { [kind]: id, ...(other ? { [was]: other } : {}) } })
}

// ── Its files ───────────────────────────────────────────────────────────────

/** Files put on it: each goes up at once. Answers with what could not be taken, in words. */
export function takeFiles(id: string, files: readonly File[]): string | null {
  const p = desk.papers.get(id)
  const u = under.get(id)
  if (!p || !u || !files.length) return null
  const room = PR_LIMITS.files - p.files.length
  const refused = files.map(prFileRefusal).find(Boolean) ?? null
  const good = files.filter(f => !prFileRefusal(f))
  const taken = good.slice(0, Math.max(0, room)).map((file): PaperFile => {
    const key = crypto.randomUUID()
    u.raw.set(key, file)
    return { key, name: file.name, type: prContentType(file.name) ?? '', size: file.size, src: URL.createObjectURL(file) }
  })
  if (taken.length) {
    change(id, x => ({ ...x, files: [...x.files, ...taken] }))
    taken.forEach(f => void goUp(id, f.key))
  }
  return refused ?? (good.length > room ? `At most ${PR_LIMITS.files} files` : null)
}
/** One the bucket has, as a file again. */
const fetched = async (f: PaperFile): Promise<File> => {
  const r = await fetch(f.src, { cache: 'no-store' })
  if (!r.ok) throw new Error(f.name)
  return new File([await r.blob()], f.name, { type: f.type })
}
/** One file on its way; null once it has arrived, else why it did not. */
function goUp(id: string, key: string): Promise<string | null> {
  const u = under.get(id)
  const f = desk.papers.get(id)?.files.find(x => x.key === key)
  if (!u || !f || f.path) return Promise.resolve(null)
  const was = u.going.get(key)
  if (was) return was
  const kept = u.raw.get(key)
  const way = (kept ? uploadRequestFile(kept) : fetched(f).then(file => { u.raw.set(key, file); return uploadRequestFile(file) }))
    .catch(() => ({ ok: false as const, reason: `${f.name} could not be uploaded` }))
    .then(r => {
      u.going.delete(key)
      if (!r.ok) return r.reason
      const { path } = r.file
      // Taken off meanwhile: nothing lies in the bucket that nobody files.
      if (!desk.papers.get(id)?.files.some(x => x.key === key)) void removeRequestUpload(path)
      else change(id, p => ({ ...p, files: p.files.map(x => (x.key === key ? { ...x, path } : x)) }))
      return null
    })
  u.going.set(key, way)
  return way
}
export function cutFile(id: string, key: string) {
  const u = under.get(id)
  const f = desk.papers.get(id)?.files.find(x => x.key === key)
  if (!u || !f) return
  letGo(f)
  u.raw.delete(key)
  // Out of the bucket too, once no save is on its way with it; one that a request has the bucket keeps, whoever asks.
  const { path } = f
  if (path && !f.filed) void u.line.then(() => removeRequestUpload(path))
  change(id, p => ({ ...p, files: p.files.filter(x => x.key !== key) }))
}

// ── Kept, sent, thrown away ─────────────────────────────────────────────────

/** What was sent already, or cancelled, under the id this paper had; the paper goes on as a new one, `id`. */
export interface Moved { row: PaymentRequest; id: string; reason: string }
export type Saved = {
  ok: true; row: PaymentRequest | null
  /** It had gone before, as it stands here: that answer was lost. */
  sent?: true
  /** An edit that was thrown away here, and may be in: its id. */
  lost?: string
} | {
  ok: false; reason: string; moved?: Moved
  /** It was sent, and no answer came: it may be in. */
  lost?: true
  /** An edit: the request as it stands. `again`: something came first, and what is typed goes on from there once it is pressed
   * again; `over`: it is past editing. */
  now?: PaymentRequest; again?: true; over?: true
}
/** No answer is neither a yes nor a no. */
export const LOST = 'No answer. It may have gone through all the same'
/** …to something nothing hangs on: a draft kept, or thrown away. */
export const AGAIN = 'No answer. Please try again.'

/** One save of a paper at a time, each on what the one before left. */
function inTurn<T>(id: string, job: () => Promise<T>): Promise<T> {
  const u = under.get(id)
  const next = (u?.line ?? Promise.resolve()).then(job)
  if (u) u.line = next.catch(() => undefined)
  return next
}

async function save(id: string, submit: boolean): Promise<Saved> {
  const u = under.get(id)
  const first = desk.papers.get(id)
  if (!u || !first) return { ok: true, row: null }
  if (!submit && first.seen && paperWords(first) === u.kept) return { ok: true, row: null }
  let short: string | null = null
  const tried = new Set<string>()
  for (;;) {
    // One that did not arrive is tried once more, now that it is needed.
    const f = desk.papers.get(id)?.files.find(x => !x.path && !tried.has(x.key))
    if (!f) break
    tried.add(f.key)
    const why = await goUp(id, f.key)
    if (why && submit) return { ok: false, reason: why }
    short ??= why
  }
  const p = desk.papers.get(id)
  const payload = p && paperPayload(p)
  if (!p || !payload) return { ok: true, row: null }
  const had = u.there
  u.there = true
  const r = await saveRequest(p.seen ? p.id : null, payload, submit).catch(() => null)
  if (!r) {
    // It may have been done, and sent: whatever is said of it next is asked first, even where nothing was changed.
    u.kept = ''
    u.lost ||= submit
    return { ok: false, reason: submit ? LOST : AGAIN, ...(submit ? { lost: true } : {}) }
  }
  u.lost = false
  if (!r.ok) {
    if (p.edit) {
      const { reason, now } = r
      if (!now) return { ok: false, reason }
      if (!mayEdit(now) && now.status !== 'rejected') return { ok: false, reason, now, over: true }
      if (now.updatedAt === p.seen) return { ok: false, reason, now }
      goOnFrom(id, now)
      return { ok: false, reason, now, again: true }
    }
    // Changed somewhere else since it was read: pressed again, what stands here goes over it.
    if (r.stale) {
      change(id, x => ({ ...x, seen: null }))
      return { ok: false, reason: `${r.reason} Press again to keep what stands here.` }
    }
    u.there = had
    return { ok: false, reason: r.reason }
  }
  const row = r.data
  if (r.already && desk.papers.has(id)) {
    const off = row.status === 'cancelled'
    const other = off ? [] : standsOtherwise(p, row)
    if (!off && !other.length) return { ok: true, row, sent: true }
    // An edit that went in before, and what is typed since: an edit of its own.
    if (!off && p.edit) {
      goOnFrom(id, row)
      return { ok: false, reason: `Sent already, with ${someOf(other)}`, now: row, again: true }
    }
    const reason = off ? 'It was cancelled somewhere else' : `Sent already, with ${someOf(other)}`
    return { ok: false, reason, moved: { row, id: afresh(id), reason } }
  }
  const has = new Set(row.files.map(f => f.path))
  // What was sent, and not what stands here by now: a file put on it meanwhile is still to go.
  u.kept = sentWords(p)
  change(id, x => ({ ...x, seen: row.updatedAt, no: row.requestNo, files: x.files.map(f => (f.path && has.has(f.path) ? { ...f, filed: true } : f)) }))
  // The rest of a draft is kept without a file that could not go: the paper stays here until that one is there too.
  return short ? { ok: false, reason: short } : { ok: true, row }
}

export interface Closed {
  /** The paper's id: another one where it `moved`. */
  id: string
  saved: Saved
  /** What it left behind: a draft; changes on one that was sent back; what was sent before; an edit, not sent and here alone; nothing. */
  left: 'draft' | 'changes' | 'sent' | 'edit' | 'none'
  moved?: Moved
  /** That edit was sent without an answer: its id. */
  lost?: string
}
/** Its window closes: what is on it waits as a draft — a request that was sent back keeps it, still sent back. An edit stays here. */
export async function closePaper(id: string): Promise<Closed> {
  const p = desk.papers.get(id)
  const u = under.get(id)
  const none: Closed = { id, saved: { ok: true, row: null }, left: 'none' }
  if (!p || !u) return none
  u.open = false
  if (p.edit) {
    if (isChanged(id)) return { ...none, left: 'edit', ...(u.lost ? { lost: p.edit } : {}) }
    forget(id)
    return none
  }
  if (!isUsed(p) && !p.back) {
    if (u.there) return { id, saved: await dropPaper(id), left: 'none' }
    forget(id)
    return none
  }
  const r = await inTurn(id, () => save(id, false))
  // What it was is sent, or cancelled: what stands on it is a draft of its own now — or lies open, taken up again meanwhile.
  if (!r.ok && r.moved) {
    const { moved } = r
    return under.get(moved.id)?.open ? { ...none, id: moved.id, moved } : { ...(await closePaper(moved.id)), moved }
  }
  if (r.ok && under.get(id) === u && !u.open) forget(id)
  return { id, saved: r, left: r.ok && r.sent ? 'sent' : !p.back ? 'draft' : r.ok && r.row ? 'changes' : 'none' }
}

/** Sent: to whoever says yes first, or to Finance. */
export async function sendPaper(id: string): Promise<Saved> {
  const r = await inTurn(id, () => save(id, true))
  if (r.ok) forget(id)
  return r
}

/** A draft nobody wants any more. One that was sent meanwhile stays sent: answered as it stands. An edit goes from here alone. */
export async function dropPaper(id: string): Promise<Saved> {
  const p = desk.papers.get(id)
  const u = under.get(id)
  // Off the desk at once: its window closing after this keeps nothing.
  forget(id)
  // What is on its way there ends first: only then is it known whether there is one.
  await u?.line
  p?.files.forEach(f => { if (f.path && !f.filed) void removeRequestUpload(f.path) })
  if (p?.edit || (u && !u.there)) return { ok: true, row: null, ...(p?.edit && u?.lost ? { lost: p.edit } : {}) }
  const r = await discardDraft(id).catch(() => ({ ok: false as const, reason: AGAIN }))
  if (r.ok) return { ok: true, row: r.data }
  // It was never seen there: there may be none.
  return p && !p.seen ? { ok: true, row: null } : r
}
