import { isOwner } from './access'
import type { Env } from './env'
import { minute } from './minute'
import { statusPage } from './page'
import { phone } from './phone'
import { deliver } from './push'
import { markSeen, WAITS } from './store'
import { TEST_WORDS } from './words'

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
  const id = Number(form.get('id'))
  if (!Number.isSafeInteger(id) || id <= 0) return new Response(null, { status: 400 })
  const db = env.DB
  const test = async () => {
    const made = await db.prepare(`INSERT INTO notices (phone_id, kind, title, body, made_at) SELECT id, 'test', ?, ?, ? FROM phones WHERE id = ? AND accepted_at IS NOT NULL RETURNING id`)
      .bind(TEST_WORDS.title, TEST_WORDS.body, at, id).first<number>('id')
    if (made !== null) await deliver(env, at, fetch, made)
  }
  const doing = path === '/status/seen' ? 'seen' : path === '/status/phone' ? form.get('do') : null
  if (doing === 'seen') {
    await markSeen(db, id, at)
  } else if (doing === 'accept') {
    await db.batch([
      // While it still waits, as the page shows it: one that asked longer ago asks again.
      db.prepare('UPDATE phones SET accepted_at = ?1 WHERE id = ?2 AND accepted_at IS NULL AND asked_at >= ?3').bind(at, id, at - WAITS),
      // The same phone under a key it has since lost: it would ring twice.
      db.prepare('DELETE FROM phones WHERE id <> ?1 AND endpoint = (SELECT endpoint FROM phones WHERE id = ?1 AND accepted_at IS NOT NULL)').bind(id),
    ])
    await test()
  } else if (doing === 'test') {
    await test()
  } else if (doing === 'remove') {
    await db.prepare('DELETE FROM phones WHERE id = ?').bind(id).run()
  } else {
    return new Response(null, { status: 404 })
  }
  return new Response(null, { status: 303, headers: { Location: '/status' } })
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)
    const at = Date.now()
    if (pathname.startsWith('/phone/')) return phone(request, env, at)

    // Everything else is the owner's, whatever it is: a path nobody thought of is closed too.
    const owner = await isOwner(request, env)
    if (owner === 'unset') return new Response('看守还没设好 Cloudflare Access：ACCESS_TEAM_DOMAIN、ACCESS_AUD、OWNER_EMAIL', { status: 503 })
    if (!owner) return new Response('只有本人可以看', { status: 403 })
    if (request.method === 'POST') return act(request, env, pathname, at)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    if (pathname === '/') return new Response(null, { status: 302, headers: { Location: '/status' } })
    return pathname === '/status' ? statusPage(env, at) : new Response(null, { status: 404 })
  },

  async scheduled(controller, env): Promise<void> {
    await minute(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env>
