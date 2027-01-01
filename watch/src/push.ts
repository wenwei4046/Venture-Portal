import { b64url, fromB64url, sendPush, type PushMessage, type SendOutcome } from '../../src/lib/push/webpush'
import { causesOf } from './cause'
import type { Env } from './env'
import { beside, type Problem } from './problem'
import { readProblems, type NoticeRow, type PhoneRow } from './store'
import { againWords, CHECK_WORDS, downWords, TEST_WORDS, upWords, type Words } from './words'

/** How long a push service has to answer; less where a phone waits for it. */
const PUSH_TIMEOUT = 10_000
const CHECK_TIMEOUT = 5_000
/** What one phone is sent in one run, what is down first: the free plan gives a run 10 ms of CPU, and a push takes about 0.4. */
const EACH = 5
/** Notices looked at in one run. What is left over goes next minute. */
const DUE = 20

/** The portal's own message (src/lib/push/webpush.ts), and what 收到 needs. public/watch-sw.js reads it on the phone. */
export interface WatchMessage extends PushMessage {
  /** `made`, with `notice`: the one it is, should it come twice. `check`: only to learn whether the address still works. */
  watch: { home: string; notice: number; made: number; seen?: string; check?: true }
}

/** A secret for one use, made from the push key: one key to set, and nothing to store. */
export async function secretFor(env: Env, use: string): Promise<Uint8Array | null> {
  if (!env.WATCH_VAPID_PRIVATE_KEY) return null
  const key = await crypto.subtle.importKey('raw', fromB64url(env.WATCH_VAPID_PRIVATE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(use)))
}

/** What 收到 on the phone answers with. */
export async function seenToken(env: Env, notice: number): Promise<string | null> {
  const secret = await secretFor(env, `seen:${notice}`)
  return secret && b64url(secret)
}

async function messageOf(notice: NoticeRow, { title, body }: Words, env: Env): Promise<WatchMessage> {
  const seen = notice.kind === 'up' ? null : await seenToken(env, notice.id)
  return {
    title,
    body,
    // A page the phone draws by itself (public/watch-sw.js), so it opens with Venture down.
    url: `/outage-alerts/?n=${notice.id}`,
    // One problem is one notice on the phone: each later word takes the last one's place.
    tag: `watch-${notice.incident_id ?? 'test'}`,
    id: String(notice.id),
    watch: { home: env.WATCH_URL, notice: notice.id, made: notice.made_at, ...(seen ? { seen } : {}) },
  }
}

/** What a notice says, of how things stand now. Null: it is not so at the moment, and waits until it is. */
function wordsOf(notice: NoticeRow, problem: Problem | undefined, open: Problem[], env: Env, at: number): Words | null {
  if (notice.kind === 'test') return TEST_WORDS
  if (!problem) return null
  if (notice.kind === 'up') return upWords(problem, open, at)
  return notice.kind === 'again' ? againWords(problem, at) : downWords(problem, causesOf(problem, env, beside(problem, open)), at)
}

/** One push, and how it went. Never throws: no answer is an answer too. */
async function send(env: Env, phone: PhoneRow, message: WatchMessage, fetcher: typeof fetch, timeout: number): Promise<SendOutcome> {
  const keys = { publicKey: env.WATCH_VAPID_PUBLIC_KEY!, privateKey: env.WATCH_VAPID_PRIVATE_KEY! }
  const timed: typeof fetch = (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(timeout) })
  const outcome = await sendPush(phone, message, keys, env.WATCH_URL, { fetcher: timed, urgency: 'high', topic: message.tag })
    .catch((error): SendOutcome => ({ ok: false, gone: false, status: 0, reason: error instanceof Error ? error.name : 'unknown' }))
  if (outcome.ok) return outcome
  // Its own words (Apple's {"reason":"BadJwtToken"}), cut short; a phone's address is never written anywhere but its own row.
  const reason = (outcome.reason ?? '').replace(/[^\w .,:{}"'-]/g, ' ').slice(0, 120)
  console.error('[watch] push refused', JSON.stringify({ phone: phone.name, host: new URL(phone.endpoint).host, status: outcome.status, reason }))
  return { ...outcome, reason }
}

const canPush = (env: Env) => Boolean(env.WATCH_VAPID_PUBLIC_KEY && env.WATCH_VAPID_PRIVATE_KEY)

/** What a push service said of an address — of that one alone: the phone may have said hello with a new one meanwhile. */
const mark = (db: D1Database, phone: PhoneRow, what: 'proved_at' | 'gone_at', at: number | null) =>
  db.prepare(`UPDATE phones SET ${what} = ? WHERE id = ? AND endpoint = ?`).bind(at, phone.id, phone.endpoint)

/** Refused, and not because it is busy: the next one will be too. */
const refused = (o: SendOutcome) => !o.ok && o.status >= 400 && o.status < 500 && o.status !== 429

/**
 * Does this address still work? Only its push service knows, and it says so only when something is sent — so something is, that
 * the phone shows without a sound and takes away at once. False: it was refused for good; not for now.
 */
export async function works(env: Env, phone: PhoneRow, at: number, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!canPush(env)) return true
  const message: WatchMessage = { ...CHECK_WORDS, url: '/outage-alerts/', tag: 'watch-check', id: 'check', watch: { home: env.WATCH_URL, notice: 0, made: at, check: true } }
  const outcome = await send(env, phone, message, fetcher, CHECK_TIMEOUT)
  if (outcome.ok || refused(outcome)) await mark(env.DB, phone, outcome.ok ? 'proved_at' : 'gone_at', at).run()
  return !refused(outcome)
}

/**
 * Send what is due to the phones that have not had it — from D1 alone. Venture is never asked: this runs when it is down.
 *
 * A phone is told once: what its push service took is not sent to it again. (An answer that never reached us is sent once more,
 * and the phone knows it.) What is refused is tried again each minute. A phone whose address is dead is waited for: it is told once
 * it says hello with a new one. The cron sends everything but tests; `test` is the one the page's button just made, sent there
 * and then — so no two runs ever hold the same notice.
 */
export async function deliver(env: Env, at: number, fetcher: typeof fetch = fetch, test?: number): Promise<void> {
  const db = env.DB
  const due = (await (test === undefined
    ? db.prepare(`SELECT * FROM notices WHERE done_at IS NULL AND kind <> 'test' ORDER BY kind = 'up', id DESC LIMIT ?`).bind(DUE)
    : db.prepare(`SELECT * FROM notices WHERE id = ? AND kind = 'test'`).bind(test)).all<NoticeRow>()).results
  if (!due.length) return
  if (!canPush(env)) {
    console.error('[watch] nothing can be sent: WATCH_VAPID_PUBLIC_KEY / WATCH_VAPID_PRIVATE_KEY are not set')
    return
  }
  const over = due.flatMap((n) => (n.kind === 'up' ? n.incident_id ?? [] : []))
  const [phones, taken, open, closed] = await Promise.all([
    db.prepare('SELECT * FROM phones').all<PhoneRow>(),
    db.prepare('SELECT s.notice_id, s.phone_id FROM notices n CROSS JOIN sends s ON s.notice_id = n.id WHERE n.done_at IS NULL AND s.ok = 1').all<{ notice_id: number; phone_id: number }>(),
    test === undefined ? readProblems(db, 'open') : [],
    over.length ? readProblems(db, over) : [],
  ])
  const has = new Set(taken.results.map((s) => `${s.notice_id} ${s.phone_id}`))
  // What was over before a phone came is nothing to tell it.
  const wants = (n: NoticeRow, p: PhoneRow) =>
    (n.phone_id === null || n.phone_id === p.id) && !(n.kind === 'up' && p.joined_at > n.made_at) && !has.has(`${n.id} ${p.id}`)
  const said = due.flatMap((notice) => {
    const words = wordsOf(notice, [...open, ...closed].find((p) => p.id === notice.incident_id), open, env, at)
    return words ? [{ notice, words }] : []
  })

  const jobs = phones.results.filter((p) => p.gone_at === null)
    .flatMap((phone) => said.filter((s) => wants(s.notice, phone)).slice(0, EACH).map((s) => ({ ...s, phone })))
  const outcomes = await Promise.all(jobs.map(async ({ notice, words, phone }) =>
    ({ notice, phone, outcome: await send(env, phone, await messageOf(notice, words, env), fetcher, PUSH_TIMEOUT) })))

  const writes = outcomes.flatMap(({ notice, phone, outcome }) => {
    if (outcome.ok) has.add(`${notice.id} ${phone.id}`)
    const [status, reason] = outcome.ok ? [null, null] : [outcome.status, outcome.reason ?? null]
    return [
      db.prepare(`INSERT INTO sends (notice_id, phone_id, phone, at, tries, ok, status, reason) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)
                  ON CONFLICT (notice_id, phone_id) DO UPDATE SET at = ?4, tries = tries + 1, ok = ?5, status = ?6, reason = ?7`)
        .bind(notice.id, phone.id, phone.name, at, outcome.ok ? 1 : 0, status, reason),
      // Refused but not gone, it may yet be taken, so it is tried on; and the phone is asked about it at its next hello.
      ...(outcome.ok ? [mark(db, phone, 'proved_at', at)] : outcome.gone ? [mark(db, phone, 'gone_at', at)] : refused(outcome) ? [mark(db, phone, 'proved_at', null)] : []),
    ]
  })
  for (const notice of due) {
    const took = outcomes.some((o) => o.notice === notice && o.outcome.ok)
    const done = notice.kind === 'test' || (phones.results.length > 0 && !phones.results.some((p) => wants(notice, p)))
    // Never undone: a run that took too long must not wake what a later one has finished.
    if (took || done) writes.push(db.prepare('UPDATE notices SET sent_at = coalesce(sent_at, ?), done_at = coalesce(done_at, ?) WHERE id = ?').bind(took ? at : null, done ? at : null, notice.id))
  }
  if (writes.length) await db.batch(writes)
}
