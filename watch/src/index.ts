import { isOwner, readerOf } from './access'
import type { Env } from './env'
import { takeFault } from './faults'
import { feed } from './feed'
import { takeReport } from './jobs'
import { minute } from './minute'
import { statusPage } from './page'
import { phone, unseal } from './phone'
import { deliver } from './push'
import { markSeen } from './store'
import { systemHealth } from './system-health'

/**
 * The watch that stands outside Venture (.claude/rules/portal-wide/watch.md). Once a minute it asks the portal, Supabase Auth and
 * the database whether they answer, keeps what it saw in its own D1, and rings the owner's phone by Web Push. It reminds and it
 * records; it repairs nothing, and it is no second Venture.
 */

/** What the page's buttons do. Each ends on the page again. */
async function act(request: Request, env: Env, path: string, at: number): Promise<Response> {
  // Access's cookie comes along with a form on anybody's site; the Origin says whose form it was.
  if (request.headers.get('origin') !== new URL(request.url).origin) return new Response(null, { status: 403 })
  const form = await request.formData()
  const db = env.DB
  const doing = path === '/status/seen' ? 'seen' : path === '/status/phone' ? form.get('do') : null
  const id = Number(form.get('id'))
  const to = (location: string) => new Response(null, { status: 303, headers: { Location: location } })
  const test = async (phone: number) => {
    const made = await db.prepare(`INSERT INTO notices (phone_id, kind, places, made_at, done_at) SELECT id, 'test', '', ?1, ?1 FROM phones WHERE id = ?2 RETURNING id`).bind(at, phone).first<number>('id')
    if (made !== null) await deliver(env, at, fetch, made)
  }
  if (doing === 'accept') {
    // What the phone in the owner's hand carried here. Carried too long, the page says so.
    const asking = await unseal(String(form.get('join')), env, at)
    if (!asking) return to('/status?join=')
    const [, , phone] = await db.batch<{ id: number }>([
      // The same phone under a key it has since lost: it would ring twice.
      db.prepare('DELETE FROM phones WHERE endpoint = ? AND key_hash <> ?').bind(asking.endpoint, asking.key),
      // Under the same key it is the phone it was, with what it has been told — and with the address it has now, if it has spoken
      // since it was given this link: pressed again on a page left open, an old one would put the dead address back.
      db.prepare(`INSERT INTO phones (name, key_hash, endpoint, p256dh, auth, joined_at, heard_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
                  ON CONFLICT (key_hash) DO UPDATE SET name = ?1, endpoint = ?3, p256dh = ?4, auth = ?5, heard_at = ?6, proved_at = NULL, gone_at = NULL WHERE heard_at <= ?7`)
        .bind(asking.name, asking.key, asking.endpoint, asking.p256dh, asking.auth, at, asking.at),
      db.prepare('SELECT id FROM phones WHERE key_hash = ?').bind(asking.key),
    ])
    await test(phone!.results[0]!.id)
    return to('/status')
  }
  if (!Number.isSafeInteger(id) || id <= 0) return new Response(null, { status: 400 })
  if (doing === 'seen') await markSeen(db, id, at)
  else if (doing === 'test') await test(id)
  else if (doing === 'remove') await db.prepare('DELETE FROM phones WHERE id = ?').bind(id).run()
  else return new Response(null, { status: 404 })
  return to('/status')
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url)
    const at = Date.now()
    if (pathname.startsWith('/phone/')) return phone(request, env, at)
    // The two things under /feed that write: Venture's jobs say that they ran, and its server what it could not finish.
    const take = pathname === '/feed/jobs' ? takeReport : pathname === '/feed/faults' ? takeFault : null
    if (pathname === '/feed' || take) {
      const reader = await readerOf(request, env)
      if (reader === null || reader === 'unset') return new Response(null, { status: reader === null ? 403 : 503 })
      if (take) {
        // By the portal's token alone: Claude's only reads.
        if (reader !== 'portal') return new Response(null, { status: 403 })
        return request.method === 'POST' ? take(request, env, at) : new Response(null, { status: 405 })
      }
      if (request.method !== 'GET') return new Response(null, { status: 405 })
      return reader === 'claude' ? feed(env, at) : systemHealth(env, at)
    }

    // Everything else is the owner's, whatever it is: a path nobody thought of is closed too.
    const owner = await isOwner(request, env)
    if (owner === 'unset') return new Response('看守还没设好 Cloudflare Access：ACCESS_TEAM_DOMAIN、ACCESS_AUD、OWNER_EMAIL', { status: 503 })
    if (!owner) return new Response('只有本人可以看', { status: 403 })
    if (request.method === 'POST') return act(request, env, pathname, at)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    if (pathname === '/') return new Response(null, { status: 302, headers: { Location: '/status' } })
    return pathname === '/status' ? statusPage(env, at, searchParams.get('join')) : new Response(null, { status: 404 })
  },

  async scheduled(controller, env): Promise<void> {
    await minute(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env>
