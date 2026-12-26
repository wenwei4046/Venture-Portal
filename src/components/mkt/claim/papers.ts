import { useSyncExternalStore } from 'react'
import { blankPaper, isUsed, paperOf, paperPayload, paperWords, turned, type Paper, type PaperFile } from '@/lib/marketing/claim-form'
import { discardDraft, saveRequest } from '@/lib/payment-requests/actions'
import { PR_BUCKET, PR_LIMITS, prContentType, prFileRefusal, type PaymentRequest, type RequestKind } from '@/lib/payment-requests/model'
import { removeRequestUpload, uploadRequestFile } from '@/lib/payment-requests/upload'
import { fileRoute } from '@/lib/storage/browser'

// The claims and payments being written (note 12). A paper lies here, not in its window: its invoice goes on uploading and
// what was typed is kept as a draft of its own request when the window closes, another page is opened from the menu, or the
// answer is slow. In this tab's memory alone — it holds account numbers —, each login's own; what the database has not got
// yet, the browser asks about before the tab goes.

interface Desk {
  /** The login it is of. */
  who: string
  papers: ReadonlyMap<string, Paper>
  /** The new one of each kind, not a request yet. */
  fresh: Partial<Record<RequestKind, string>>
}
/** What goes on under a paper: how it was last kept, its files on their way, its saves one after another; `unsure`: the database
 * may have one this paper does not know — a save went and nothing came back, or it was changed somewhere else. */
interface Under { kept: string; unsure: boolean; open: boolean; raw: Map<string, File>; going: Map<string, Promise<string | null>>; line: Promise<unknown> }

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
/** A file of it is not there yet. */
const isShort = (p: Paper) => p.files.some(f => !f.filed && !f.sent)
/** Something is written that the database has not got. */
const isUnkept = () => [...desk.papers.values()].some(p => (isUsed(p) || !!p.seen) && (isShort(p) || paperWords(p) !== under.get(p.id)?.kept))

function lay(p: Paper) {
  under.set(p.id, { kept: p.seen ? paperWords(p) : '', unsure: false, open: true, raw: new Map(), going: new Map(), line: Promise.resolve() })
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

/** What lies on it now, asked from a handler. */
export const onDesk = (id: string): Paper | undefined => desk.papers.get(id)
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
/** A draft, or a request that was sent back, taken up again — as it was left here, where the database has not got that yet. */
export function openPaper(r: PaymentRequest) {
  const p = desk.papers.get(r.id)
  const u = under.get(r.id)
  if (p && u && (isShort(p) || paperWords(p) !== u.kept || p.seen === r.updatedAt)) u.open = true
  else {
    if (p) forget(r.id)
    lay(paperOf(r, inBucket))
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
/** One file on its way; null once it has arrived, else why it did not. */
function goUp(id: string, key: string): Promise<string | null> {
  const u = under.get(id)
  const file = u?.raw.get(key)
  if (!u || !file) return Promise.resolve(null)
  const was = u.going.get(key)
  if (was) return was
  const way = uploadRequestFile(file)
    .catch(() => ({ ok: false as const, reason: `${file.name} could not be uploaded` }))
    .then(r => {
      u.going.delete(key)
      if (!r.ok) return r.reason
      u.raw.delete(key)
      // Taken off meanwhile: nothing lies in the bucket that nobody files.
      if (!desk.papers.get(id)?.files.some(f => f.key === key)) void removeRequestUpload(r.file.path)
      else change(id, p => ({ ...p, files: p.files.map(f => (f.key === key ? { ...f, sent: r.file } : f)) }))
      return null
    })
  u.going.set(key, way)
  return way
}
export function cutFile(id: string, key: string) {
  const f = desk.papers.get(id)?.files.find(x => x.key === key)
  if (!f) return
  letGo(f)
  under.get(id)?.raw.delete(key)
  if (f.sent) void removeRequestUpload(f.sent.path)
  change(id, p => ({ ...p, files: p.files.filter(x => x.key !== key), gone: f.filed ? [...p.gone, f.filed] : p.gone }))
}

// ── Kept, sent, thrown away ─────────────────────────────────────────────────

/** `now`: it can be written on no more, sent or cancelled from somewhere else — as it stands; its paper is gone. */
export type Saved = { ok: true; row: PaymentRequest | null } | { ok: false; reason: string; now?: PaymentRequest }
export const LOST = 'No answer. Please try again.'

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
  if (!submit && first.seen && !isShort(first) && paperWords(first) === u.kept) return { ok: true, row: null }
  let short: string | null = null
  for (const f of first.files) {
    if (f.filed || f.sent) continue
    // One that did not arrive is tried once more, now that it is needed.
    const why = await goUp(id, f.key)
    if (why && submit) return { ok: false, reason: why }
    short ??= why
  }
  const p = desk.papers.get(id)
  const payload = p && paperPayload(p)
  if (!p || !payload) return { ok: true, row: null }
  const r = await saveRequest(p.seen ? p.id : null, payload, submit).catch(() => { u.unsure = true; return { ok: false as const, reason: LOST, stale: undefined, now: undefined } })
  if (!r.ok) {
    if (r.now) forget(id)
    if (!r.stale) return { ok: false, reason: r.reason, ...(r.now ? { now: r.now } : {}) }
    // Changed somewhere else since it was read: pressed again, what stands here goes over it.
    u.unsure = true
    change(id, x => ({ ...x, seen: null }))
    return { ok: false, reason: `${r.reason} Press again to keep what stands here.` }
  }
  u.unsure = false
  const row = r.data
  const ids = new Map(row.files.map(f => [f.path, f.id]))
  const filed = (x: Paper): Paper => ({
    ...x, seen: row.updatedAt, no: row.requestNo, gone: x.gone.filter(g => row.files.some(f => f.id === g)),
    files: x.files.map(f => { const at = f.sent && ids.get(f.sent.path); return at ? { ...f, filed: at, sent: undefined } : f }),
  })
  u.kept = paperWords(filed(p))
  change(id, filed)
  // The rest of a draft is kept without a file that could not go: the paper stays here until that one is there too.
  return short ? { ok: false, reason: short } : { ok: true, row }
}

export type Closed = Saved & { /** What it left behind: a draft, or nothing. */ left: 'draft' | 'none' }
/** Its window closes: what is on it waits as a draft — a request that was sent back keeps it, still sent back. */
export async function closePaper(id: string): Promise<Closed> {
  const p = desk.papers.get(id)
  const u = under.get(id)
  if (!p || !u) return { ok: true, row: null, left: 'none' }
  u.open = false
  if (!isUsed(p) && !p.back) {
    if (!p.seen && !u.unsure) {
      forget(id)
      return { ok: true, row: null, left: 'none' }
    }
    return { ...(await dropPaper(id)), left: 'none' }
  }
  const r = await inTurn(id, () => save(id, false))
  if (r.ok && under.get(id) === u && !u.open) forget(id)
  return { ...r, left: p.back ? 'none' : 'draft' }
}

/** Sent: to whoever says yes first, or to Finance. */
export async function sendPaper(id: string): Promise<Saved> {
  const r = await inTurn(id, () => save(id, true))
  if (r.ok) forget(id)
  return r
}

/** A draft nobody wants any more. The one that was sent meanwhile stays sent: answered as it stands. */
export async function dropPaper(id: string): Promise<Saved> {
  const u = under.get(id)
  await u?.line
  const p = desk.papers.get(id)
  p?.files.forEach(f => { if (f.sent) void removeRequestUpload(f.sent.path) })
  forget(id)
  // Never kept: there is nothing of it anywhere else.
  if (p && !p.seen && !u?.unsure) return { ok: true, row: null }
  const r = await discardDraft(id).catch(() => ({ ok: false as const, reason: LOST }))
  if (r.ok) return { ok: true, row: r.data }
  return u?.unsure ? { ok: true, row: null } : r
}
