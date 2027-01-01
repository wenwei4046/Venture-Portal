import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { causesOf, causeWords, causeWordsEn } from '../src/cause'
import type { Place } from '../src/places'
import { beside, type Problem, type Saw } from '../src/problem'
import { clock, day, evidence, promptOf, span, stamp } from '../src/words'
import { MIN, T0 } from './world'

const miss = (why: Saw['why'], status?: number, code?: string): Saw => ({ at: T0, why, ...(status ? { status } : {}), ...(code ? { code } : {}) })
const problem = (parts: Partial<Record<Place, Saw[]>>, more: Partial<Problem> = {}): Problem => ({
  id: 1, startedAt: T0, openedAt: T0 + MIN, endedAt: null, closedAt: null, build: 'dpl_old', buildAt: null, notices: [],
  parts: Object.entries(parts).map(([place, saw]) => ({ place: place as Place, startedAt: T0, endedAt: null, saw, lastOk: T0 - MIN, lastOkMs: 132 })),
  ...more,
})
const words = (p: Problem) => causesOf(p, env).map(causeWords)
const steps = (p: Problem) => causesOf(p, env).flatMap((c) => c.press.map((s) => s.text)).join('\n')
const late = miss('timeout')

describe('the cause', () => {
  it('says 可能是 unless the answer itself says why', () => {
    const cases: [Problem, string][] = [
      // The machine, as on 12 and 27 Dec 2026: every address silent, or a 522.
      [problem({ auth: [late], db: [late] }), '可能是整台 Supabase 机器停了，像 12 Dec 2026 那次'],
      [problem({ auth: [late, miss('status', 522)], db: [miss('status', 522)] }), '可能是整台 Supabase 机器停了，像 12 Dec 2026 那次'],
      // The connections, as on 8 Dec 2026: PostgREST waits ten seconds for one, so within five it is only silence.
      [problem({ db: [late] }), '可能是连线全被占住，像 8 Dec 2026 那次，或资料库太忙'],
      [problem({ db: [late, miss('status', 504, 'PGRST003')] }), '资料库的连线全被占住（PGRST003）'],
      [problem({ db: [miss('status', 503, 'PGRST001')] }), '可能是 Postgres 停了，或正在重启'],
      [problem({ db: [miss('status', 404, 'PGRST202')] }), '资料库有回答，但里面没有 health_ping()'],
      [problem({ auth: [miss('status', 540)], db: [miss('status', 540)] }), 'Supabase 的 project 被 pause 了（540）'],
      [problem({ auth: [miss('status', 402)], db: [miss('status', 402)] }), 'Supabase 限制了这个 project（402，用量或付款）'],
      [problem({ auth: [miss('status', 401)], db: [miss('status', 401)] }), 'Supabase 不认看守的 key（401）'],
      [problem({ auth: [miss('key')], db: [miss('key')] }), '看守自己的 SUPABASE_ANON_KEY 没设或放错，所以没有去问'],
      [problem({ auth: [miss('status', 503)] }), '可能是 Supabase Auth 自己停了'],
      [problem({ web: [miss('status', 503, 'DEPLOYMENT_PAUSED')] }), 'Vercel 停了这个 project'],
      [problem({ web: [miss('status', 404, 'DEPLOYMENT_NOT_FOUND')] }), 'domain 指着的 deployment 不在了'],
      [problem({ web: [miss('status', 403, 'FIREWALL_challenge')] }), 'Vercel Firewall 挡住了看守，人可能还进得去'],
      [problem({ web: [miss('status', 307)] }), '可能是有人打开了 middleware，把 /api/health/live 转走了'],
      [problem({ web: [miss('status', 404)] }), '现在的 build 里没有 /api/health/live'],
      [problem({ web: [miss('status', 500, 'FUNCTION_INVOCATION_FAILED')] }), '可能是 portal 的 server 出错（code 或 env），或刚上线的 build 坏了'],
      [problem({ web: [miss('status', 530, '1016')] }), '可能是 houzsventure.com 的 DNS 或 domain 出了问题'],
      [problem({ web: [miss('status', 401)] }), '可能是 Vercel 的 Deployment Protection 或 Firewall 挡住了'],
      [problem({ web: [miss('status', 403)] }), '可能是 Vercel 的 Deployment Protection 或 Firewall 挡住了'],
      [problem({ web: [miss('body', 200)] }), '可能是刚上线的 build 坏了，或 domain 指去了别处'],
      [problem({ web: [late] }), '可能是 Vercel 停了或很慢，或刚上线的 build 坏了'],
    ]
    for (const [p, said] of cases) {
      expect(words(p)).toEqual([said])
      // In English for the portal's page: the same certainty, and every step beside its own.
      for (const c of causesOf(p, env)) {
        expect(causeWordsEn(c)).toMatch(c.sure ? /^[A-Z]/ : /^Possibly (?=[a-z]|Vercel)/)
        for (const en of [c.en, ...c.press.map((s) => s.en)]) expect(en).toMatch(/^[\x20-\x7e’›]{10,}[^.]$/)
      }
    }
  })

  it('all three silent: perhaps it is the watch itself', () => {
    expect(words(problem({ web: [late], auth: [late], db: [late] }))).toEqual(['可能是看守这边的网路断了，或 Vercel 和 Supabase 同时出事'])
    expect(steps(problem({ web: [late], auth: [late], db: [late] }))).toContain('用手机打开 Venture')
  })

  // "Everybody. No page works" stood beside "People may still get in": the page says whom it touches only where the answers do.
  it('where the watch’s own check may be all that fails, Venture itself may be well', () => {
    const maybe = (p: Problem) => causesOf(p, env).map((c) => c.maybeWell ?? false)
    for (const p of [
      problem({ web: [late], auth: [late], db: [late] }), problem({ auth: [miss('key')], db: [miss('key')] }), problem({ db: [miss('status', 401)] }), problem({ db: [miss('status', 404, 'PGRST202')] }),
      problem({ web: [miss('status', 403, 'FIREWALL_challenge')] }), problem({ web: [miss('status', 307)] }), problem({ web: [miss('status', 404)] }), problem({ web: [miss('status', 403)] }),
    ]) expect(maybe(p), JSON.stringify(p.parts)).toEqual([true])
    for (const p of [
      problem({ auth: [late], db: [late] }), problem({ db: [late] }), problem({ db: [miss('status', 504, 'PGRST003')] }), problem({ auth: [miss('status', 540)], db: [miss('status', 540)] }), problem({ auth: [miss('status', 503)] }),
      problem({ web: [late] }), problem({ web: [miss('status', 500)] }), problem({ web: [miss('status', 503, 'DEPLOYMENT_PAUSED')] }), problem({ web: [miss('status', 530, '1016')] }),
    ]) expect(maybe(p), JSON.stringify(p.parts)).toEqual([false])
  })

  it('two causes where Supabase and the portal each have their own', () => {
    expect(words(problem({ web: [miss('status', 500)], db: [miss('status', 504, 'PGRST003')] }))).toHaveLength(2)
  })

  it('blames a new build only when one went live within the half hour before', () => {
    const broke = (buildAt: number | null) => words(problem({ web: [miss('status', 500)] }, { buildAt }))
    expect(broke(T0 - 2 * MIN)).toEqual(['可能是新的 build 坏了'])
    for (const buildAt of [T0 - 31 * MIN, null]) expect(broke(buildAt)).toEqual(['可能是 portal 的 server 出错（code 或 env），或刚上线的 build 坏了'])
  })

  // A build broken from its first minute never answers, so the watch never hears its name.
  it('a build that never answered once, or only hangs: Vercel’s own list is where to look', () => {
    for (const saw of [miss('status', 500), miss('body', 200), late]) expect(steps(problem({ web: [saw] }))).toContain('Deployments：停之前刚有新的上线，就按 Instant Rollback')
  })
})

describe('while it goes on', () => {
  const held = miss('status', 504, 'PGRST003')

  it('the cause is of what is down now: what is back has none, and nothing to press', () => {
    const p = problem({ db: [held], web: [miss('status', 500)] })
    p.parts.find((x) => x.place === 'db')!.endedAt = T0 + 5 * MIN
    expect(words(p)).toEqual(['可能是 portal 的 server 出错（code 或 env），或刚上线的 build 坏了'])
    expect(steps(p)).not.toContain('Restart')
    // Once it is over, of all that it was.
    expect(words({ ...p, closedAt: T0 + 9 * MIN })).toHaveLength(2)
  })

  it('and of this time: what it answered before it came back and fell again is not why', () => {
    const p = problem({ db: [held, { ...late, at: T0 + 20 * MIN }] })
    Object.assign(p.parts[0]!, { startedAt: T0 + 20 * MIN })
    expect(words(p)).toEqual(['可能是连线全被占住，像 8 Dec 2026 那次，或资料库太忙'])
  })

  it('what is back beside it does not make it the whole machine', () => {
    const auth = problem({ auth: [late] }, { id: 2 })
    const db = problem({ db: [late] }, { id: 1 })
    expect(causesOf(auth, env, beside(auth, [auth, db])).map(causeWords)).toEqual(['可能是整台 Supabase 机器停了，像 12 Dec 2026 那次'])
    db.parts[0]!.endedAt = T0 + 5 * MIN
    expect(causesOf(auth, env, beside(auth, [auth, db])).map(causeWords)).toEqual(['可能是 Supabase Auth 自己停了'])
  })
})

describe('two problems at once', () => {
  const db = problem({ db: [late] }, { id: 1 })
  const later = T0 + 20 * MIN
  const auth = problem({}, { id: 2, startedAt: later, parts: [{ place: 'auth', startedAt: later, endedAt: null, saw: [{ at: later, why: 'status', status: 522 }], lastOk: later - MIN, lastOkMs: 90 }] })
  const all = [auth, db]

  it('the sign-in and the database silent together, be it in two: the whole machine', () => {
    expect(causesOf(auth, env, beside(auth, all)).map(causeWords)).toEqual(['可能是整台 Supabase 机器停了，像 12 Dec 2026 那次'])
    expect(causesOf(auth, env).map(causeWords)).toEqual(['可能是 Supabase Auth 自己停了'])
  })

  it('but a reason the other has of its own is not this one’s', () => {
    const missing = problem({ db: [miss('status', 404, 'PGRST202')] }, { id: 1 })
    expect(causesOf(auth, env, beside(auth, [auth, missing])).map(causeWords)).toEqual(['可能是 Supabase Auth 自己停了'])
  })

  it('beside one is what was down while it went on, and nothing from before or after', () => {
    const over = { ...db, endedAt: T0 + 9 * MIN, parts: db.parts.map((p) => ({ ...p, endedAt: T0 + 9 * MIN })) }
    expect(beside(auth, [auth, over])).toEqual([])
    expect(beside(over, [auth, over])).toEqual([])
    expect(beside(auth, all)).toEqual(db.parts)
    // Nor what it had itself.
    expect(beside(auth, [auth, problem({ auth: [late] }, { id: 3 })])).toEqual([])
  })
})

describe('what no code repairs', () => {
  it('says where to press, with the address', () => {
    const [cause] = causesOf(problem({ auth: [late], db: [late] }), env)
    expect(cause!.press[0]).toEqual({
      text: '再等 2 分钟；没有自己好，就按 Supabase → Project Settings → General → Restart project',
      en: 'Wait 2 more minutes. If it does not come back by itself: Supabase › Project Settings › General › Restart project',
      href: 'https://supabase.com/dashboard/project/gixpptmfuryskbwkmiwz/settings/general',
    })
    expect(steps(problem({ web: [miss('status', 500)] }, { buildAt: T0 - MIN }))).toContain('Instant Rollback → Continue → Confirm Rollback')
  })

  it('where the repair is the code’s: what brings Venture back meanwhile, or nothing', () => {
    expect(steps(problem({ db: [miss('status', 504, 'PGRST003')] }))).toBe('等不及修好，可以先 Supabase → Project Settings → General → Restart project；没修好会再来')
    expect(steps(problem({ db: [miss('status', 404, 'PGRST202')] }))).toBe('')
  })
})

describe('the office’s clock', () => {
  it('is UTC+8 whatever the Worker’s is, a month three letters', () => {
    expect([clock(T0), day(T0)]).toEqual(['10:43', '1 Jan 2027'])
    expect(day(Date.UTC(2026, 8, 30, 16))).toBe('1 Oct 2026')
    expect(day(Date.UTC(2026, 8, 30, 15, 59))).toBe('30 Sep 2026')
  })
  it('leaves out what goes without saying', () => {
    expect(stamp(T0, T0 + 60 * MIN)).toBe('10:43')
    expect(stamp(T0, T0 + 24 * 60 * MIN)).toBe('1 Jan 10:43')
    expect(stamp(Date.UTC(2026, 11, 12, 6, 12), T0)).toBe('12 Dec 2026 14:12')
  })
  it('counts in minutes, hours and days', () => {
    expect([10_000, 26 * MIN, 60 * MIN, 69 * MIN, 1440 * MIN, 51 * 60 * MIN].map(span)).toEqual(['不到 1 分钟', '26 分钟', '1 小时', '1 小时 9 分钟', '1 天', '2 天 3 小时'])
  })
})

describe('Copy prompt', () => {
  const p = problem({ auth: [late], db: [late, { ...miss('status', 522), at: T0 + 5 * MIN }] }, { buildAt: T0 - 2 * MIN, build: 'dpl_new' })

  it('carries where, when, the evidence and the unproven cause — and asks before anything in production', () => {
    const text = promptOf(p, causesOf(p, env), T0 + 300 * MIN, T0 + 10 * MIN)
    expect(text).toBe(`Venture 停机：登入、资料库

开始：1 Jan 2027 10:43（马来西亚时间）
到 1 Jan 2027 10:53 为止：登入、资料库还没好。先查现在好了没有。

证据（看守每分钟问一次，只记时间、状态码和错误码）：
- 登入：10:43 5 秒没有回答；停之前最后一次正常 10:42（132 ms）
- 资料库：10:43 5 秒没有回答，10:48 HTTP 522；停之前最后一次正常 10:42（132 ms）
- 网页：没有停
- 新 build：停之前 2 分钟刚上线（dpl_new）
- 登入 = GET /auth/v1/health
- 资料库 = GET /rest/v1/rpc/health_ping

原因：可能是整台 Supabase 机器停了，像 12 Dec 2026 那次（没有证实）

请做：
1. 先读 CLAUDE.md 和 .claude/rules/portal-wide/watch.md。自己查证原因，不要照上面的猜测直接改。
2. 查 Supabase 的 edge_logs（是不是同一分钟全部变 522）和 postgres_logs（最后一句是几时、有没有 FATAL）。恢复以后，看 ERP 的 scm.venture_portal_outbox 有没有停在 failed 的单：它不会自己重送。
3. 是 code 的问题：开 worktree 修，加 regression test，开 PR。
4. 要 restart、rollback、改 production 资料库或 env 之前，先停下来问我。

最后用华文告诉我：真正的原因、修了什么、还要我按什么。`)
  })

  it('says it is over, and for how long it was', () => {
    const over = { ...p, endedAt: T0 + 26 * MIN, closedAt: T0 + 28 * MIN }
    expect(promptOf(over, causesOf(over, env), T0 + 3000 * MIN, T0 + 3000 * MIN)).toContain('现在：1 Jan 11:09 好了，停了 26 分钟')
  })

  it('all of it back and only being made sure of: not that it is still down', () => {
    const back = { ...p, endedAt: T0 + 9 * MIN, parts: p.parts.map((x) => ({ ...x, endedAt: T0 + 9 * MIN })) }
    expect(promptOf(back, [], T0 + 10 * MIN, T0 + 10 * MIN)).toContain('到 1 Jan 2027 10:53 为止：都恢复了，还在确认。')
  })

  it('names only what is known: a place that never answered says so', () => {
    const never = problem({ db: [miss('status', 404, 'PGRST202')] })
    never.parts[0]!.lastOk = null
    expect(evidence(never, T0)[0]!.words).toBe('10:43 HTTP 404 PGRST202；之前没有正常过')
  })

  it('says which place is back already while the rest is not', () => {
    const half = problem({ auth: [late], db: [late] })
    half.parts.find((x) => x.place === 'auth')!.endedAt = T0 + 9 * MIN
    expect(evidence(half, T0 + 20 * MIN).map((e) => e.words.split('；').at(-1))).toEqual(['10:52 恢复', '停之前最后一次正常 10:42（132 ms）', '没有停'])
  })
})
