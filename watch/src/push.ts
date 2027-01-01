import { b64url, fromB64url, sendPush, type PushMessage, type SendOutcome } from '../../src/lib/push/webpush'
import type { Env } from './env'
import type { NoticeRow, PhoneRow, SendRow } from './store'

/** How long a push service has to answer. */
const PUSH_TIMEOUT = 10_000
/** A push service that takes nothing is asked again: each minute, this many times — and then each quarter of an hour. */
const EACH_MINUTE = 60
const QUARTER = 15 * 60_000
/** That something is back is no news a day later. That it is down is news for as long as it is. */
const OLD = 24 * 3_600_000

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

/** One problem is one notice on the phone: each later word takes the last one's place. */
const tagOf = (notice: NoticeRow) => `watch-${notice.incident_id ?? 'test'}`

async function messageOf(notice: NoticeRow, env: Env): Promise<WatchMessage> {
  const seen = notice.kind === 'up' ? null : await seenToken(env, notice.id)
  return {
    title: notice.title,
    body: notice.body,
    // A page the phone draws by itself (public/watch-sw.js), so it opens with Venture down.
    url: `/outage-alerts/?n=${notice.id}`,
    tag: tagOf(notice),
    id: String(notice.id),
    watch: { home: env.WATCH_URL, notice: notice.id, ...(seen ? { seen } : {}) },
  }
}

/**
 * Send what is due to the phones that have not had it — from D1 alone. Venture is never asked: this runs when it is down.
 *
 * A phone is told once: what its push service took is not sent to it again. (An answer that never reached us is sent once more,
 * and the phone knows it by its `id`.) The cron sends everything but tests; `test` is the one the page's button just made, sent
 * there and then. So no two runs ever hold the same notice.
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
  const [phones, sends] = await Promise.all([
    db.prepare('SELECT * FROM phones WHERE accepted_at IS NOT NULL AND gone_at IS NULL').all<PhoneRow>(),
    db.prepare('SELECT s.* FROM notices n CROSS JOIN sends s ON s.notice_id = n.id WHERE n.done_at IS NULL').all<SendRow>(),
  ])
  const timed: typeof fetch = (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(PUSH_TIMEOUT) })

  for (const notice of due) {
    const tried = new Map(sends.results.filter((s) => s.notice_id === notice.id).map((s) => [s.phone_id, s]))
    const old = notice.kind === 'up' && at - notice.made_at >= OLD
    const left = old ? [] : phones.results.filter((p) => (notice.phone_id === null || notice.phone_id === p.id) && !tried.get(p.id)?.ok)
    const now = left.filter((p) => (tried.get(p.id)?.tries ?? 0) < EACH_MINUTE || at % QUARTER === 0)
    const message = await messageOf(notice, env)
    const outcomes = await Promise.all(now.map(async (phone) => ({
      phone,
      outcome: await sendPush(phone, message, { publicKey, privateKey }, env.WATCH_URL, { fetcher: timed, urgency: 'high', topic: message.tag })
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
        // Of this address alone: the phone may have said hello with a new one while the push service was answering.
        ...(!outcome.ok && outcome.gone ? [db.prepare('UPDATE phones SET gone_at = ? WHERE id = ? AND endpoint = ?').bind(at, phone.id, phone.endpoint)] : []),
      ]
    })
    const took = outcomes.some((o) => o.outcome.ok)
    const told = took || [...tried.values()].some((s) => s.ok)
    const waiting = left.length > outcomes.filter((o) => o.outcome.ok || o.outcome.gone).length
    const done = old || notice.kind === 'test' || (told && !waiting)
    if (!outcomes.length && !done) continue
    writes.push(db.prepare('UPDATE notices SET sent_at = coalesce(sent_at, ?1), done_at = ?2 WHERE id = ?3').bind(took ? at : null, done ? at : null, notice.id))
    await db.batch(writes)
  }
}
