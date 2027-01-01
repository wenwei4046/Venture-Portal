import { b64url, fromB64url, sendPush, type PushMessage, type SendOutcome } from '../../src/lib/push/webpush'
import { causesOf, causeWords } from './cause'
import type { Env } from './env'
import { names } from './places'
import { placesOf, type Problem } from './problem'
import { readProblems, type NoticeKind, type NoticeRow, type PhoneRow, type SendRow } from './store'
import { clock, lasted, stamp } from './words'

/** A push service that takes nothing is asked again each minute, this long. Older than that it is no news. */
const GIVE_UP = 60 * 60_000
/** How long a push service has to answer. */
const PUSH_TIMEOUT = 10_000

/** The portal's own message (src/lib/push/webpush.ts), and what 收到 needs. public/watch-sw.js reads it on the phone. */
export interface WatchMessage extends PushMessage {
  watch: { home: string; notice: number; seen?: string }
}

/** What 收到 on the phone answers with. Made from the push key, so there is one secret to set and nothing to store. */
export async function seenToken(env: Env, notice: number): Promise<string | null> {
  if (!env.WATCH_VAPID_PRIVATE_KEY) return null
  const key = await crypto.subtle.importKey('raw', fromB64url(env.WATCH_VAPID_PRIVATE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`seen:${notice}`))))
}

function wordsOf(kind: NoticeKind, problem: Problem | undefined, env: Env, at: number): { title: string; body: string } {
  if (kind === 'test' || !problem) return { title: 'Venture 看守 · 测试', body: '这支手机收得到停机通知。' }
  const what = names(placesOf(problem))
  if (kind === 'up') {
    return { title: `Venture ${what}恢复了`, body: `停了 ${lasted(problem, at)}（${stamp(problem.startedAt, at)}–${stamp(problem.endedAt ?? at, at)}）。` }
  }
  // By now some of it may be back.
  const still = names(problem.parts.filter((p) => p.endedAt === null).map((p) => p.place))
  if (kind === 'again') return { title: `还没好：Venture ${still}`, body: `停了 ${lasted(problem, at)}，还没有人按「收到」。` }
  return { title: `Venture ${what}停了`, body: `${clock(problem.startedAt)} 开始。${causesOf(problem, env).map(causeWords).join('；')}。` }
}

export async function messageOf(notice: Pick<NoticeRow, 'id' | 'kind' | 'incident_id'>, problem: Problem | undefined, env: Env, at: number): Promise<WatchMessage> {
  const seen = notice.kind === 'up' ? null : await seenToken(env, notice.id)
  return {
    ...wordsOf(notice.kind, problem, env, at),
    // A page the phone draws by itself (public/watch-sw.js), so it opens with Venture down.
    url: `/outage-alerts/?n=${notice.id}`,
    // One problem is one notice on the phone: each later word takes the last one's place.
    tag: notice.incident_id === null ? 'watch:test' : `watch:${notice.incident_id}`,
    id: String(notice.id),
    watch: { home: env.WATCH_URL, notice: notice.id, ...(seen ? { seen } : {}) },
  }
}

/**
 * Send what is due to the phones that have not had it — from D1 alone. Venture is never asked: this runs when it is down.
 *
 * A phone is told once: what its push service took is not sent to it again, and what it refused is tried again next minute.
 * The cron sends everything but tests; `test` is the one the page's button just made, sent there and then. So no two runs ever
 * hold the same notice.
 */
export async function deliver(env: Env, at: number, fetcher: typeof fetch = fetch, test?: number): Promise<void> {
  const db = env.DB
  const due = (await (test === undefined
    ? db.prepare(`SELECT * FROM notices WHERE done_at IS NULL AND kind <> 'test' ORDER BY id`)
    : db.prepare(`SELECT * FROM notices WHERE id = ? AND kind = 'test'`).bind(test)).all<NoticeRow>()).results
  if (!due.length) return
  const [publicKey, privateKey] = [env.WATCH_VAPID_PUBLIC_KEY, env.WATCH_VAPID_PRIVATE_KEY]
  if (!publicKey || !privateKey) {
    console.error('[watch] nothing can be sent: WATCH_VAPID_PUBLIC_KEY / WATCH_VAPID_PRIVATE_KEY are not set')
    return
  }
  const about = [...new Set(due.flatMap((n) => n.incident_id ?? []))]
  const [phones, tried, told] = await Promise.all([
    db.prepare('SELECT * FROM phones WHERE accepted_at IS NOT NULL AND gone_at IS NULL').all<PhoneRow>(),
    db.prepare('SELECT s.* FROM notices n CROSS JOIN sends s ON s.notice_id = n.id WHERE n.done_at IS NULL').all<SendRow>(),
    about.length ? readProblems(db, about) : [],
  ])
  const problems = new Map(told.map((p) => [p.id, p]))
  const timed: typeof fetch = (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(PUSH_TIMEOUT) })

  for (const notice of due) {
    const mine = phones.results.filter((p) => notice.phone_id === null || notice.phone_id === p.id)
    const has = new Set(tried.results.filter((s) => s.notice_id === notice.id && s.ok).map((s) => s.phone_id))
    const left = mine.filter((p) => !has.has(p.id))
    const message = await messageOf(notice, problems.get(notice.incident_id ?? -1), env, at)
    const outcomes = await Promise.all(left.map(async (phone) => ({
      phone,
      outcome: await sendPush(phone, message, { publicKey, privateKey }, env.WATCH_URL, { fetcher: timed, urgency: 'high' })
        .catch((error): SendOutcome => ({ ok: false, gone: false, status: 0, reason: error instanceof Error ? error.name : 'unknown' })),
    })))
    const writes = outcomes.flatMap(({ phone, outcome }) => {
      const status = outcome.ok ? null : outcome.status
      // Its own words (Apple's {"reason":"BadJwtToken"}), cut short; a phone's address is never written anywhere but its own row.
      const reason = outcome.ok ? null : (outcome.reason ?? '').replace(/[^\w .,:{}"'-]/g, ' ').slice(0, 120)
      if (!outcome.ok) console.error('[watch] push refused', JSON.stringify({ phone: phone.name, host: new URL(phone.endpoint).host, status, reason }))
      return [
        db.prepare(`INSERT INTO sends (notice_id, phone_id, phone, at, tries, ok, status, reason) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)
                    ON CONFLICT (notice_id, phone_id) DO UPDATE SET at = ?4, tries = tries + 1, ok = ?5, status = ?6, reason = ?7`)
          .bind(notice.id, phone.id, phone.name, at, outcome.ok ? 1 : 0, status, reason),
        ...(!outcome.ok && outcome.gone ? [db.prepare('UPDATE phones SET gone_at = ? WHERE id = ?').bind(at, phone.id)] : []),
      ]
    })
    const took = outcomes.some((o) => o.outcome.ok)
    const waiting = outcomes.some((o) => !o.outcome.ok && !o.outcome.gone)
    const done = notice.kind === 'test' || at - notice.made_at >= GIVE_UP || ((took || has.size > 0) && !waiting)
    writes.push(db.prepare('UPDATE notices SET sent_at = coalesce(sent_at, ?1), done_at = ?2 WHERE id = ?3').bind(took ? at : null, done ? at : null, notice.id))
    await db.batch(writes)
  }
}
