import type { Env } from './env'
import type { Part, Problem, Saw } from './problem'

/**
 * Why a place stopped, read off what it answered.
 *
 * `sure` only where the answer itself says it (Vercel's DEPLOYMENT_PAUSED, Supabase's 540, PostgREST's PGRST003). Everything
 * else is a guess from what happened before, and the page, the phone and the prompt all put 可能是 in front of it.
 */
export interface Cause {
  sure: boolean
  text: string
  /** Where to press, in order: what no code repairs, or what brings Venture back meanwhile. Empty when only the code can. */
  press: Press[]
  /** For the prompt: where to look first. */
  look: string
}
export interface Press {
  text: string
  href?: string
}

type Addresses = Pick<Env, 'PORTAL_URL' | 'SUPABASE_URL'>

/** A build that went live this shortly before is worth a suspicion. */
const JUST_BEFORE = 30 * 60_000
export const newBuildBefore = (p: Problem) => p.buildAt !== null && p.buildAt <= p.startedAt && p.startedAt - p.buildAt <= JUST_BEFORE

const silent = (s: Saw) => s.why === 'timeout' || s.why === 'unreachable' || (s.status !== undefined && s.status >= 520 && s.status <= 530)
const coded = (part: Part | undefined, code: RegExp) => part?.saw.some((s) => code.test(s.code ?? '')) ?? false
const answered = (part: Part | undefined, from: number, to = from) => part?.saw.some((s) => s.status !== undefined && s.status >= from && s.status <= to) ?? false

const MACHINE = '查 Supabase 的 edge_logs（是不是同一分钟全部变 522）和 postgres_logs（最后一句是几时、有没有 FATAL）。恢复以后，看 ERP 的 scm.venture_portal_outbox 有没有停在 failed 的单：它不会自己重送。'
const HELD = '查 pg_stat_activity：postgrest 的连线是不是全卡在同一个 function；再看 pg_stat_database 的 xact_rollback 有没有一直涨。8 Dec 2026 就是这样：function 自己 raise 40001，PostgREST 无限重跑（permissions.md › A REFUSAL IS NEVER 40001）。'
const SERVER = '查 Vercel 的 runtime errors，和停之前最后一个 production deployment 改了什么。'

/** `both`: the sign-in and the database are down at the same time, be it in two problems. */
function supabase(auth: Part | undefined, db: Part | undefined, both: boolean, at: Addresses): Cause {
  const project = `https://supabase.com/dashboard/project/${new URL(at.SUPABASE_URL).hostname.split('.')[0]}`
  const restart: Press = { text: '再等 2 分钟；没有自己好，就按 Supabase → Project Settings → General → Restart project', href: `${project}/settings/general` }
  // The repair is in the code; this only brings Venture back until it is made.
  const meanwhile: Press = { text: '等不及修好，可以先 Supabase → Project Settings → General → Restart project；没修好会再来', href: `${project}/settings/general` }
  const status: Press = { text: '看 Supabase 有没有公布故障', href: 'https://status.supabase.com' }
  const either = (test: (part: Part | undefined) => boolean) => test(auth) || test(db)

  if (either((p) => p?.saw.some((s) => s.why === 'key') ?? false)) {
    return { sure: true, text: '看守自己的 SUPABASE_ANON_KEY 没设或放错，所以没有去问', press: [{ text: '在 watch/ 跑 npx wrangler secret put SUPABASE_ANON_KEY' }], look: '只看 watch/ 的 secret，Venture 可能没事。' }
  }
  if (either((p) => answered(p, 401))) {
    return { sure: true, text: 'Supabase 不认看守的 key（401）', press: [{ text: '先看 portal 登不登得进去', href: at.PORTAL_URL }, { text: '登得进去，就只换看守的：npx wrangler secret put SUPABASE_ANON_KEY' }], look: '查 Supabase 的 API keys 有没有被换掉或停用。' }
  }
  if (either((p) => answered(p, 540))) {
    return { sure: true, text: 'Supabase 的 project 被 pause 了（540）', press: [{ text: '打开 project，按恢复', href: project }], look: '查 project 为什么会被 pause。' }
  }
  if (either((p) => answered(p, 402))) {
    return { sure: true, text: 'Supabase 限制了这个 project（402，用量或付款）', press: [{ text: 'Supabase → 右上的 organization → Billing', href: project }], look: '查哪一项用量超了。' }
  }
  if (coded(db, /^PGRST202$/)) {
    return { sure: true, text: '资料库有回答，但里面没有 health_ping()', press: [], look: '查 health_ping 的 migration 有没有套上 production，function 是不是被删了。' }
  }
  if (coded(db, /^PGRST003$/)) {
    return { sure: true, text: '资料库的连线全被占住（PGRST003）', press: [meanwhile], look: HELD }
  }
  if (both) {
    return { sure: false, text: '整台 Supabase 机器停了，像 12 Dec 2026 那次', press: [restart, status], look: MACHINE }
  }
  if (coded(db, /^PGRST00[012]$/)) {
    return { sure: false, text: 'Postgres 停了，或正在重启', press: [restart, status], look: MACHINE }
  }
  if (db) {
    return { sure: false, text: '连线全被占住，像 8 Dec 2026 那次，或资料库太忙', press: [meanwhile], look: HELD }
  }
  return { sure: false, text: 'Supabase Auth 自己停了', press: [status, restart], look: '查 Supabase 的 auth_logs，和资料库当时忙不忙。' }
}

function portal(web: Part, problem: Problem, at: Addresses): Cause {
  const fresh = newBuildBefore(problem)
  const vercel = 'https://vercel.com/dashboard'
  const rollback: Press = { text: 'Vercel → venture-portal → Production Deployment → Instant Rollback → Continue → Confirm Rollback', href: vercel }
  // A build that never answered once has told the watch nothing of itself: only Vercel's own list can say it is new.
  const ifNew: Press = { text: 'Vercel → venture-portal → Deployments：停之前刚有新的上线，就按 Instant Rollback', href: vercel }

  if (coded(web, /^DEPLOYMENT_(DISABLED|PAUSED)$/)) {
    return { sure: true, text: 'Vercel 停了这个 project', press: [{ text: 'Vercel → venture-portal，看最上面的提示；多半是 Billing 或 Usage', href: vercel }], look: '查 Vercel 的 billing 和用量。' }
  }
  if (coded(web, /^DEPLOYMENT_(NOT_FOUND|DELETED|BLOCKED)$/)) {
    return { sure: true, text: 'domain 指着的 deployment 不在了', press: [rollback], look: SERVER }
  }
  if (coded(web, /^FIREWALL_/)) {
    return { sure: true, text: 'Vercel Firewall 挡住了看守，人可能还进得去', press: [{ text: '用手机打开 Venture 看看', href: at.PORTAL_URL }, { text: 'Vercel → venture-portal → Firewall，放行看守', href: vercel }], look: '查 Vercel Firewall 有没有开 Attack Mode，或新的 rule。' }
  }
  if (answered(web, 300, 399)) {
    return { sure: false, text: '有人打开了 middleware，把 /api/health/live 转走了', press: fresh ? [rollback] : [], look: '看 src/lib/no-active-middleware.test.ts 和 next.config.ts 的 redirects。' }
  }
  if (answered(web, 404)) {
    return { sure: true, text: '现在的 build 里没有 /api/health/live', press: [], look: '查 production 现在跑的是哪一个 deployment，是不是 rollback 到旧的。' }
  }
  if (coded(web, /FUNCTION_|^MIDDLEWARE_|^NO_RESPONSE/) || answered(web, 500, 519)) {
    return fresh
      ? { sure: false, text: '新的 build 坏了', press: [rollback], look: SERVER }
      : { sure: false, text: 'portal 的 server 出错（code 或 env），或刚上线的 build 坏了', press: [ifNew], look: SERVER }
  }
  if (coded(web, /^1016$/) || answered(web, 530)) {
    return { sure: false, text: 'houzsventure.com 的 DNS 或 domain 出了问题', press: [{ text: 'Cloudflare → houzsventure.com → DNS，看 erp 那一行', href: 'https://dash.cloudflare.com' }], look: '查 erp.houzsventure.com 的 DNS 记录和 domain 到期日。' }
  }
  if (answered(web, 401) || answered(web, 403)) {
    return { sure: false, text: 'Vercel 的 Deployment Protection 或 Firewall 挡住了', press: [{ text: '用手机打开 Venture 看看', href: at.PORTAL_URL }, { text: 'Vercel → venture-portal → Settings → Deployment Protection，再看 Firewall', href: vercel }], look: '查 Deployment Protection 和 Firewall 最近有没有改过。' }
  }
  const build: Press = fresh ? rollback : ifNew
  if (web.saw.some((s) => s.why === 'body')) {
    return { sure: false, text: '刚上线的 build 坏了，或 domain 指去了别处', press: [build], look: SERVER }
  }
  return { sure: false, text: 'Vercel 停了或很慢，或刚上线的 build 坏了', press: [{ text: '看 Vercel 有没有公布故障', href: 'https://www.vercel-status.com' }, build], look: SERVER }
}

/**
 * The problem's causes: Supabase's, the portal's, or one for the lot. `also`: what was down beside it (problem.ts › beside).
 * While it goes on, only of what is down now, by what it has answered this time: what is back has no cause, and nothing to press.
 */
export function causesOf(problem: Problem, at: Addresses, also: readonly Part[] = []): Cause[] {
  const over = problem.closedAt !== null
  const asked = (parts: readonly Part[]) =>
    parts.filter((p) => over || p.endedAt === null).map((p) => (over ? p : { ...p, saw: p.saw.filter((s) => s.at >= p.startedAt) }))
  const parts = asked(problem.parts)
  const part = (place: Part['place']) => parts.find((p) => p.place === place)
  const [web, auth, db] = [part('web'), part('auth'), part('db')]
  if (web && auth && db && parts.every((p) => p.saw.every(silent))) {
    return [{
      sure: false,
      text: '看守这边的网路断了，或 Vercel 和 Supabase 同时出事',
      press: [{ text: '用手机打开 Venture，看是不是真的停', href: at.PORTAL_URL }, { text: '看 Supabase 有没有公布故障', href: 'https://status.supabase.com' }, { text: '看 Vercel 有没有公布故障', href: 'https://www.vercel-status.com' }],
      look: '先从这台电脑问同样三个地址，确认是 Venture 停还是看守自己。',
    }]
  }
  // Of the other problem's place only that it was silent too: a reason of its own is that problem's.
  const beside = (place: Part['place']) => asked(also).some((p) => p.place === place && p.saw.every(silent))
  const both = (auth !== undefined || beside('auth')) && (db !== undefined || beside('db'))
  return [...(auth || db ? [supabase(auth, db, both, at)] : []), ...(web ? [portal(web, problem, at)] : [])]
}

/** 可能是 in front of whatever the answers did not say themselves. */
export const causeWords = (c: Cause) => (c.sure ? c.text : `可能是${/^\w/.test(c.text) ? ' ' : ''}${c.text}`)
