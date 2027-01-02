import { b64url, fromB64url, sendPush, type PushMessage, type SendOutcome } from '../../src/lib/push/webpush'
import { causesOf } from './cause'
import type { Env } from './env'
import { beside, type Problem } from './problem'
import { readProblems, type NoticeRow, type PhoneRow } from './store'
import { againWords, CHECK_WORDS, downWords, TEST_WORDS, upWords, type Words } from './words'

/** How long a push service has to answer; less where a phone waits for it. */
const PUSH_TIMEOUT = 10_000
const CHECK_TIMEOUT = 5_000
/** What one phone is sent in one run: the free plan gives a run 10 ms of CPU, and a push takes about half of one. */
const EACH = 3
/** How many of what a phone is owed a run looks at, the newest. */
const LOOK = 12
/** What a phone is owed: whatever it has not had — but not what was over before it came. */
const OWED = `NOT (n.kind = 'up' AND p.joined_at > n.made_at) AND NOT EXISTS (SELECT 1 FROM sends s WHERE s.notice_id = n.id AND s.phone_id = p.id AND s.ok = 1)`
/** 恢复了 waits while all that it is about is down again (words.ts › upWords), and takes nobody's place meanwhile. */
const TRUE_NOW = `(n.kind <> 'up' OR EXISTS (SELECT 1 FROM incident_places i CROSS JOIN places s ON s.place = i.place WHERE i.incident_id = n.incident_id AND s.down = 0))`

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
  // Refused, but not gone: the phone makes a new address, and until it has one the alarms still try this.
  if (outcome.ok || outcome.gone) await mark(env.DB, phone, outcome.ok ? 'proved_at' : 'gone_at', at).run()
  return !refused(outcome)
}

/** One word to every phone that can be reached, outside the outages' own record (load.ts keeps its own). How many took it. */
export async function tellAll(env: Env, words: Words, id: string, tag: string, at: number, fetcher: typeof fetch = fetch, made = at): Promise<number> {
  if (!canPush(env)) return 0
  const { results: phones } = await env.DB.prepare('SELECT * FROM phones WHERE gone_at IS NULL').all<PhoneRow>()
  const message: WatchMessage = { ...words, url: `/outage-alerts/?n=${id}`, tag, id, watch: { home: env.WATCH_URL, notice: 0, made } }
  const outcomes = await Promise.all(phones.map(async (phone) => ({ phone, outcome: await send(env, phone, message, fetcher, PUSH_TIMEOUT) })))
  const marks = outcomes.flatMap(({ phone, outcome }) =>
    outcome.ok ? [mark(env.DB, phone, 'proved_at', at)] : refused(outcome) ? [mark(env.DB, phone, outcome.gone ? 'gone_at' : 'proved_at', outcome.gone ? at : null)] : [])
  if (marks.length) await env.DB.batch(marks)
  return outcomes.filter((o) => o.outcome.ok).length
}

/**
 * Tell each phone what it is owed — from D1 alone. Venture is never asked: this runs when it is down.
 *
 * While something is down, and nobody has answered, whoever has not been told is: a phone that came during it, or one whose address
 * was dead until it said hello with a new one. What its push service took is not sent to a phone again. (An answer that never
 * reached us is sent once more, and the phone knows it.) What is refused is tried again each minute. The cron sends everything but
 * tests; `test` is the one the page's button just made, sent there and then — so no two runs ever hold the same notice.
 */
export async function deliver(env: Env, at: number, fetcher: typeof fetch = fetch, test?: number): Promise<void> {
  const db = env.DB
  const owed = (await (test === undefined
    ? db.prepare(`SELECT * FROM (SELECT n.*, p.id AS to_phone, row_number() OVER (PARTITION BY p.id ORDER BY n.kind = 'up', n.id DESC) AS nth
                     FROM notices n CROSS JOIN phones p WHERE n.done_at IS NULL AND p.gone_at IS NULL AND ${OWED} AND ${TRUE_NOW}) WHERE nth <= ? ORDER BY nth`).bind(LOOK)
    : db.prepare('SELECT *, phone_id AS to_phone FROM notices WHERE id = ?').bind(test)).all<NoticeRow & { to_phone: number }>()).results
  if (!owed.length) return
  if (!canPush(env)) {
    console.error('[watch] nothing can be sent: WATCH_VAPID_PUBLIC_KEY / WATCH_VAPID_PRIVATE_KEY are not set')
    return
  }
  const over = [...new Set(owed.flatMap((n) => (n.kind === 'up' ? n.incident_id ?? [] : [])))]
  const [phones, open, closed] = await Promise.all([
    db.prepare('SELECT * FROM phones').all<PhoneRow>(),
    test === undefined ? readProblems(db, 'open') : [],
    over.length ? readProblems(db, over) : [],
  ])
  const problems = [...open, ...closed]
  const each = phones.results.map((phone) => owed.filter((n) => n.to_phone === phone.id).flatMap((notice) => {
    const words = wordsOf(notice, problems.find((p) => p.id === notice.incident_id), open, env, at)
    return words ? [{ phone, notice, words }] : []
  }))

  /** Sends these side by side, writes down how it went, and says which phones took theirs. */
  const tell = async (jobs: (typeof each)[number]): Promise<Set<number>> => {
    const outcomes = await Promise.all(jobs.map(async ({ phone, notice, words }) =>
      ({ phone, notice, outcome: await send(env, phone, await messageOf(notice, words, env), fetcher, PUSH_TIMEOUT) })))
    const writes = outcomes.flatMap(({ phone, notice, outcome }) => {
      const [status, reason] = outcome.ok ? [null, null] : [outcome.status, outcome.reason ?? null]
      return [
        db.prepare(`INSERT INTO sends (notice_id, phone_id, phone, at, tries, ok, status, reason) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)
                    ON CONFLICT (notice_id, phone_id) DO UPDATE SET at = ?4, tries = tries + 1, ok = ?5, status = ?6, reason = ?7`)
          .bind(notice.id, phone.id, phone.name, at, outcome.ok ? 1 : 0, status, reason),
        ...(!outcome.ok ? [] : [
          mark(db, phone, 'proved_at', at),
          // That it is back is told once to each. That it is down stays to be told until it is not, or somebody has answered (minute.ts).
          db.prepare(`UPDATE notices AS n SET sent_at = coalesce(sent_at, ?1), done_at = coalesce(done_at, iif(kind = 'up' AND NOT EXISTS (SELECT 1 FROM phones p WHERE ${OWED}), ?1, NULL)) WHERE id = ?2`)
            .bind(at, notice.id),
        ]),
        // Refused but not gone, it may yet be taken, so it is tried on; and the phone is asked about it at its next hello.
        ...(outcome.ok || !refused(outcome) ? [] : [mark(db, phone, outcome.gone ? 'gone_at' : 'proved_at', outcome.gone ? at : null)]),
      ]
    })
    if (writes.length) await db.batch(writes)
    return new Set(outcomes.filter((o) => o.outcome.ok).map((o) => o.phone.id))
  }
  // Each phone's first — what is down —, and only then the rest, to those that took it: a run has six connections at once, and a
  // push service that hangs would hold them all.
  const took = await tell(each.flatMap((mine) => mine.slice(0, 1)))
  await tell(each.flatMap((mine) => mine.slice(1, EACH)).filter((job) => took.has(job.phone.id)))
}
