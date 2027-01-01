import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../src/env'
import worker from '../src/index'
import { late, makePhone, makeWorld, MIN, says, WELL, type Phone, type World } from './world'

// /status, as Cloudflare Access lets it through: the Worker checks Access's token again by itself.

const TEAM = 'https://team.example'
type Pair = Awaited<ReturnType<typeof generateKeyPair>>
let access: Pair
let stranger: Pair
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  access ??= await generateKeyPair('RS256')
  stranger ??= await generateKeyPair('RS256')
  w = await makeWorld()
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url === `${TEAM}/cdn-cgi/access/certs`) return Response.json({ keys: [{ ...(await exportJWK(access.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }] })
    return w.fetcher(input, init)
  })
})

const token = (claims: Record<string, unknown> = {}, over: { aud?: string; iss?: string; exp?: string; key?: Pair } = {}) =>
  new SignJWT({ type: 'app', email: 'Owner@example.com', ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setAudience(over.aud ?? 'the-status-page').setIssuer(over.iss ?? TEAM).setIssuedAt().setExpirationTime(over.exp ?? '1h').sign((over.key ?? access).privateKey)

async function visit(path = '/status', init: RequestInit & { jwt?: string | null } = {}, env: Env = w.env) {
  const jwt = init.jwt === undefined ? await token() : init.jwt
  const headers = new Headers(init.headers)
  if (jwt) headers.set('cf-access-jwt-assertion', jwt)
  return worker.fetch(new Request(w.env.WATCH_URL + path, { ...init, headers, redirect: 'manual' }) as Parameters<typeof worker.fetch>[0], env)
}
const press = (path: string, fields: Record<string, string | number>, origin = w.env.WATCH_URL) =>
  visit(path, { method: 'POST', body: new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)])), headers: origin ? { origin } : {} })
const html = async () => (await visit()).text()
const at = (now: number) => vi.spyOn(Date, 'now').mockReturnValue(now)
/** What a button of the page sends. */
const sends = (page: string, action: string, name: string) => new RegExp(`action="/status/${action}"><input type="hidden" name="${name}" value="([^"]+)">`).exec(page)![1]!

describe('the door', () => {
  it('opens to the owner', async () => {
    const res = await visit()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await visit('/')).headers.get('location')).toBe('/status')
  })

  it('stays shut to everybody else — with no token, somebody else’s, another app’s, an old one, a forged one, a machine’s', async () => {
    const tokens = [
      null,
      await token({ email: 'somebody@example.com' }),
      await token({}, { aud: 'another-app' }),
      await token({}, { iss: 'https://evil.example' }),
      await token({}, { exp: '-1m' }),
      await token({}, { key: stranger }),
      await token({ email: undefined, common_name: 'a-service-token' }),
      'nonsense',
    ]
    for (const jwt of tokens) expect((await visit('/status', { jwt })).status).toBe(403)
  })

  it('stays shut until Access is set up, and on paths nobody thought of', async () => {
    for (const name of ['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'OWNER_EMAIL']) {
      expect((await visit('/status', {}, { ...w.env, [name]: undefined })).status).toBe(503)
    }
    for (const path of ['/', '/status', '/Status', '/status/', '/status/x', '/phone', '/admin', '/favicon.ico']) {
      expect((await visit(path, { jwt: null })).status).toBe(403)
    }
    expect((await visit('/admin')).status).toBe(404)
  })
})

describe('a problem on the page', () => {
  it('says where, since when, the evidence, the cause with 可能是, where to press, and has its prompt', async () => {
    await w.accepted(await makePhone())
    await w.minutes(1)
    w.answers.auth = w.answers.db = says(522)
    await w.minutes(4)
    at(w.now)
    const page = await html()
    for (const words of [
      '<h1>登入、资料库停了</h1>', '<dd>1 Jan 2027 10:44</dd>', '停了 4 分钟', '可能是整台 Supabase 机器停了',
      'Restart project', 'https://supabase.com/dashboard/project/gixpptmfuryskbwkmiwz/settings/general',
      '资料库：10:44 HTTP 522；停之前最后一次正常 10:43', '网页：没有停', '10:45 登入、资料库停了：iPhone', '>收到<', '>Copy prompt<', 'Venture 停机：登入、资料库',
    ]) expect(page).toContain(words)
  })

  it('says it without 可能是 once the answer itself says why', async () => {
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(2)
    at(w.now)
    expect(await html()).toContain('<div>资料库的连线全被占住（PGRST003）</div>')
  })

  it('收到 stops the second ring, and stands on the page', async () => {
    await w.accepted(await makePhone())
    w.answers.db = late
    await w.minutes(3)
    at(w.now)
    const res = await press('/status/seen', { id: sends(await html(), 'seen', 'id') })
    expect([res.status, res.headers.get('location')]).toEqual([303, '/status'])
    const page = await html()
    expect(page).toContain('10:44 资料库停了：iPhone；10:46 收到')
    expect(page).not.toContain('>收到<')
    await w.minutes(30)
    expect(w.rang).toHaveLength(1)
  })

  it('收到 is asked for again once something else has stopped', async () => {
    await w.accepted(await makePhone())
    w.answers.db = late
    await w.minutes(3)
    await press('/status/seen', { id: sends(await html(), 'seen', 'id') })
    w.answers.web = says(500)
    await w.minutes(2)
    at(w.now)
    const page = await html()
    expect(page).toContain('10:47 网页、资料库停了：iPhone')
    expect(page).toContain('>收到<')
  })

  // The portal alone was down, and the page said to restart a database that had been well for an hour.
  it('asks why, and where to press, only of what is down now; what is back stands in the evidence', async () => {
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(3)
    w.answers.web = says(500)
    w.answers.db = WELL.db
    await w.minutes(20)
    at(w.now)
    const page = await html()
    expect(page).toContain('<h1>网页停了</h1>')
    expect(page).toContain('<h2>网页</h2><span class="chip bad">停了 20 分钟</span>')
    expect(page).not.toMatch(/连线全被占住|Restart project/)
    expect(page).toMatch(/<li>资料库：10:43 HTTP 504 PGRST003；.*；10:46 恢复<\/li>/)
    expect(page).toContain('现在：网页还没好')
  })

  it('two at once: each says of the other that it is down, never that it did not stop', async () => {
    w.answers.db = late
    await w.minutes(15)
    w.answers.web = says(500)
    await w.minutes(3)
    at(w.now)
    const page = await html()
    expect(page).toContain('<h1>网页、资料库停了</h1>')
    expect(page).toContain('<li>资料库：另外停了，10:43 到现在</li><li>登入：没有停</li>')
    expect(page).toContain('<li>网页：另外停了，10:58 到现在</li><li>登入：没有停</li>')
    // And in each one's prompt.
    expect(page).toContain('- 资料库：另外停了，10:43 到现在')
  })

  it('once over it is kept below, with its prompt and nothing left to press', async () => {
    w.answers.db = late
    await w.minutes(2)
    w.answers.db = WELL.db
    await w.minutes(3)
    at(w.now)
    const page = await html()
    expect(page).toContain('<h1>都正常</h1>')
    expect(page).toContain('<summary>10:43 · 资料库 · 2 分钟</summary>')
    expect(page).toContain('>Copy prompt<')
    expect(page).not.toMatch(/<dt>要按<\/dt>|>收到</)
  })
})

describe('the watch itself', () => {
  it('does not say all is well when it has stopped looking', async () => {
    at(w.now)
    expect(await html()).toContain('<h1>看守还没开始</h1>')
    await w.minutes(1)
    at(w.now + 2 * MIN)
    expect(await html()).toContain('<h1>都正常</h1>')
    at(w.now + 5 * MIN)
    const page = await html()
    expect(page).toContain('<h1>看守自己停了</h1>')
    // Nor of any one place: it does not know.
    expect(page).not.toMatch(/都正常|>正常</)
    expect(page.match(/>不知道</g)).toHaveLength(3)
  })
})

describe('the phones', () => {
  /** A phone that asks, and the page it opens: its own link. */
  const ask = async (phone: Phone, key = phone.key) => {
    const res = await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/hello`, { method: 'POST', headers: { origin: w.env.PORTAL_URL }, body: JSON.stringify({ ...phone, key, ask: true }) }) as Parameters<typeof worker.fetch>[0], w.env)
    return (await res.json()) as { code: string; join: string }
  }
  const taken = async () => (await w.env.DB.prepare('SELECT id, endpoint FROM phones').all<{ id: number; endpoint: string }>()).results

  it('says so when nobody would be told', async () => {
    at(w.now)
    expect(await html()).toContain('没有手机会收到通知')
  })

  it('one that asks shows its code on the page it opens; taken in, it rings at once to prove it, and its 收到 comes back', async () => {
    at(w.now)
    const phone = await makePhone()
    w.phones.push(phone)
    const { code, join } = await ask(phone)
    expect(await html()).not.toContain('要加入')
    const page = await (await visit(`/status?join=${join}`)).text()
    expect(page).toContain(`<b>iPhone</b> 要加入<br><span class="code">${code}</span>`)
    const res = await press('/status/phone', { join: sends(page, 'phone', 'join'), do: 'accept' })
    expect(res.headers.get('location')).toBe('/status')
    expect(w.titles()).toEqual(['Venture 看守 · 测试'])
    const { notice, seen } = w.rang[0]!.message.watch
    at(w.now + MIN)
    await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/seen`, { method: 'POST', headers: { origin: w.env.PORTAL_URL }, body: JSON.stringify({ notice, seen }) }) as Parameters<typeof worker.fetch>[0], w.env)
    const after = await html()
    expect(after).toContain('测试 10:43 送到，10:44 收到')
    expect(after).not.toContain('没有手机会收到通知')
    // The page it came by, opened again, asks for nothing more.
    expect(await (await visit(`/status?join=${join}`)).text()).not.toMatch(/要加入|过期/)
  })

  it('what it carries too long, or what nobody here sealed, takes nobody in', async () => {
    at(w.now)
    const { join } = await ask(await makePhone())
    at(w.now + 30 * MIN)
    for (const old of [join, 'nonsense', '']) {
      expect(await (await visit(`/status?join=${old}`)).text()).toContain('过期了，在手机上再按一次')
      expect((await press('/status/phone', { join: old, do: 'accept' })).headers.get('location')).toBe('/status?join=')
    }
    expect(await taken()).toEqual([])
    expect(w.rang).toEqual([])
  })

  it('only the owner takes one in', async () => {
    const { join } = await ask(await makePhone())
    const form = { method: 'POST', body: new URLSearchParams({ join, do: 'accept' }), headers: { origin: w.env.WATCH_URL } }
    expect((await visit('/status/phone', { ...form, jwt: null })).status).toBe(403)
    expect((await press('/status/phone', { join, do: 'accept' }, 'https://evil.example')).status).toBe(403)
    expect(await taken()).toEqual([])
  })

  it('a test that fails says why, and the cron never sends it again', async () => {
    at(w.now)
    const phone = await w.accepted(await makePhone())
    w.push.reply = () => new Response('no', { status: 403 })
    await press('/status/phone', { id: (await taken())[0]!.id, do: 'test' })
    expect(await html()).toMatch(/上次没有送到<.*测试没有送到（HTTP 403）/)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(3)
    expect(w.rang).toEqual([])
    expect(w.calls.filter((c) => c.url.href === phone.endpoint)).toHaveLength(1)
    await press('/status/phone', { id: (await taken())[0]!.id, do: 'test' })
    expect(await html()).not.toContain('上次没有送到')
  })

  it('the same phone taken in again — under its key, or a new one — does not ring twice', async () => {
    at(w.now)
    const phone = await w.accepted(await makePhone())
    const moved = { ...(await makePhone()), key: phone.key }
    w.phones.push(moved)
    await press('/status/phone', { join: (await ask(phone, (await makePhone()).key)).join, do: 'accept' })
    expect(await taken()).toMatchObject([{ endpoint: phone.endpoint }])
    await w.env.DB.prepare('DELETE FROM phones').run()
    const { join } = await ask(moved)
    await w.accepted(phone)
    const [{ id }] = (await taken()) as [{ id: number; endpoint: string }]
    await press('/status/phone', { join, do: 'accept' })
    // And it stays the phone it was, with what it has been told.
    expect(await taken()).toEqual([{ id, endpoint: moved.endpoint }])
  })

  // The old dead address was put back over the new one, and ten hours of outage rang nobody.
  it('是我的 pressed again on a page left open leaves a phone the address it has moved to', async () => {
    at(w.now)
    const phone = await makePhone()
    w.phones.push(phone)
    const { join } = await ask(phone)
    await press('/status/phone', { join, do: 'accept' })
    const moved = { ...(await makePhone()), key: phone.key }
    w.phones.push(moved)
    at(w.now + 5 * MIN)
    await ask(moved)
    expect(await taken()).toMatchObject([{ endpoint: moved.endpoint }])
    at(w.now + 9 * MIN)
    await press('/status/phone', { join, do: 'accept' })
    expect(await taken()).toMatchObject([{ endpoint: moved.endpoint }])
    expect(w.rang.at(-1)!.message.title).toBe('Venture 看守 · 测试')
  })

  it('移除 on a page left open takes off that phone, never one that came since', async () => {
    await w.accepted(await makePhone())
    const { id } = (await taken())[0]!
    await press('/status/phone', { id, do: 'remove' })
    await w.accepted(await makePhone())
    await press('/status/phone', { id, do: 'remove' })
    expect(await taken()).toHaveLength(1)
  })

  it('taken off, it hears nothing more', async () => {
    at(w.now)
    await w.accepted(await makePhone())
    await press('/status/phone', { id: (await taken())[0]!.id, do: 'remove' })
    w.answers.db = late
    await w.minutes(3)
    expect(w.rang).toEqual([])
  })
})

describe('a stranger’s page', () => {
  it('cannot press these buttons with the owner’s cookie', async () => {
    w.answers.db = late
    await w.minutes(2)
    for (const origin of ['https://evil.example', '']) expect((await press('/status/seen', { id: 1 }, origin)).status).toBe(403)
    expect(await w.env.DB.prepare('SELECT id, seen_at FROM notices').all()).toMatchObject({ results: [{ id: 1, seen_at: null }] })
  })

  // Found in a real Chrome (2027-01-01): under no-referrer it sends a form's Origin as "null", and every button answered 403.
  it('is told from the owner’s own by the Origin, which the page lets the browser send', async () => {
    expect((await visit()).headers.get('referrer-policy')).toBe('same-origin')
    expect((await press('/status/seen', { id: 1 }, 'null')).status).toBe(403)
  })

  it('cannot frame it, and nothing on it is fetched from anywhere', async () => {
    w.answers.db = late
    await w.minutes(2)
    at(w.now)
    const res = await visit()
    const policy = res.headers.get('content-security-policy')!
    expect(policy).toMatch(/^default-src 'none'; style-src 'nonce-[\w-]+'; script-src 'nonce-[\w-]+'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'$/)
    const page = await res.text()
    expect(page).not.toMatch(/<(img|link|iframe)\b|\ssrc=|@import|url\(|\sstyle=|\son\w+=/)
    // Neither a phone's address nor a key is on it.
    expect(page).not.toMatch(/push\.apple\.com|fcm\.googleapis|sb_publishable/)
  })
})
