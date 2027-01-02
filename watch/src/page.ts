import { causesOf, causeWords } from './cause'
import type { Env } from './env'
import { html, Html } from './html'
import { loadPrompt, loadWords, readLoad, worstWords, type Strain } from './load'
import { codeOf, unseal } from './phone'
import { NAME, PLACES, names, type Place } from './places'
import { beside, isSeen, partsDown, placesOf, stillDown, type Problem } from './problem'
import { isQuiet, unasked } from './state'
import { readLastLook, readProblems, readStandings, type NoticeKind, type PhoneRow, type SendRow } from './store'
import { clock, day, evidence, promptOf, span, stamp } from './words'

// The one page (/status). It stands by itself: nothing on it is fetched from Venture or from anybody else, because it is read
// when Venture is down. Its colours are the portal's sheet, DESIGN.md › Colour.

const PAST = 30

const STYLE = `
:root{color-scheme:light dark;--ground:#f3f3f1;--sheet:#fff;--line:#e5e4df;--ink:#000;--ink-2:#5a4e44;--ink-3:#756456;--accent:#e99a53;
--ok:#156e4e;--ok-bg:#def0e8;--bad:#b02822;--bad-bg:#fae4e0;--wait:#96640c;--wait-bg:#f9eed6;--flat:#6c6862;--flat-bg:#eeebe7}
@media (prefers-color-scheme:dark){:root{--ground:#1b1714;--sheet:#26201b;--line:#3b332c;--ink:#f3ede6;--ink-2:#cdbfb1;--ink-3:#a8988a;
--ok:#8fd6b6;--ok-bg:#17392b;--bad:#f2a29c;--bad-bg:#4a1d1a;--wait:#e9c27c;--wait-bg:#43320f;--flat:#bdb4aa;--flat-bg:#38312b}}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font:14px/1.5 Inter,system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 14px calc(32px + env(safe-area-inset-bottom))}
h1{margin:2px 0 0;font-size:26px;font-weight:500;letter-spacing:-.01em;line-height:1.25}
h2{margin:0;font-size:17px;font-weight:500}
h3{margin:28px 0 8px;font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--ink-3)}
.eyebrow{margin:0;font-size:11px;font-weight:600;letter-spacing:.18em;color:var(--ink-3)}
.card{background:var(--sheet);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:0 0 10px}
.places{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:16px}
.places .card{margin:0;padding:12px}
.places b{display:block;font-weight:500}
.row{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:space-between}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:1px 9px;font-size:12px;white-space:nowrap}
.chip::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.ok{color:var(--ok);background:var(--ok-bg)}.bad{color:var(--bad);background:var(--bad-bg)}.wait{color:var(--wait);background:var(--wait-bg)}.flat{color:var(--flat);background:var(--flat-bg)}
dl{display:grid;grid-template-columns:44px 1fr;gap:8px 10px;margin:12px 0 0}
dt{color:var(--ink-3)}dd{margin:0;min-width:0;overflow-wrap:anywhere}
ol,ul{margin:0;padding:0 0 0 18px}li+li{margin-top:4px}
.plain{list-style:none;padding:0}
a{color:inherit;text-underline-offset:3px}
small{color:var(--ink-3);font-size:12px}
form{display:inline}
button{font:inherit;min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--line);background:var(--sheet);color:var(--ink);cursor:pointer}
button.main{background:var(--accent);border-color:var(--accent);color:#000;font-weight:500}
button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.tight{margin:0}
textarea{width:100%;height:220px;margin-top:10px;font:12px/1.5 ui-monospace,Consolas,monospace;color:var(--ink);background:var(--ground);border:1px solid var(--line);border-radius:6px;padding:10px}
[hidden]{display:none}
summary{cursor:pointer;min-height:24px}
.code{font:600 18px ui-monospace,Consolas,monospace;letter-spacing:.12em}
`

// Copy prompt; and the page reads itself again each minute while nothing on it is open.
const SCRIPT = `
document.addEventListener('click',async e=>{const b=e.target.closest('[data-copy]');if(!b)return
const t=document.getElementById(b.dataset.copy);const was=b.textContent
try{await navigator.clipboard.writeText(t.value);b.textContent='已复制'}catch{t.hidden=false;t.select();b.textContent='请自己复制'}
setTimeout(()=>{b.textContent=was},2000)})
setInterval(()=>{if(!document.hidden&&!document.querySelector('details[open],textarea:not([hidden])'))location.reload()},60000)
`

/** A phone's latest test, and how it went. */
interface Tested {
  phone_id: number
  made_at: number
  seen_at: number | null
  ok: number | null
  status: number | null
}

const button = (action: string, fields: Record<string, string | number>, label: string, main = false) =>
  html`<form method="post" action="/status/${action}">${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}<button${main ? html` class="main"` : ''}>${label}</button></form>`

const SAID: Readonly<Record<NoticeKind, string>> = { down: '停了', again: '还没好', up: '恢复了', test: '' }

/** 10:44 资料库停了：iPhone、Android；10:46 收到 */
function toldWords(problem: Problem, sends: SendRow[], now: number): Html {
  const lines = problem.notices.map((n) => {
    const tries = sends.filter((s) => s.notice_id === n.id)
    const got = tries.filter((s) => s.ok).map((s) => s.phone)
    const not = tries.filter((s) => !s.ok).map((s) => `${s.phone} 没有送到（${s.status ? `HTTP ${s.status}` : '连不上'}${s.reason ? ` ${s.reason}` : ''}，试了 ${s.tries} 次）`)
    const nobody = !tries.length ? [n.done_at === null ? '还没有手机' : '没有送出'] : []
    const seen = n.seen_at === null ? [] : [`${stamp(n.seen_at, now)} 收到`]
    return html`<li>${stamp(n.sent_at ?? n.made_at, now)} ${names(n.places.split(',') as Place[])}${SAID[n.kind]}：${[...(got.length ? [got.join('、')] : []), ...not, ...nobody, ...seen].join('；')}</li>`
  })
  return html`<ul class="plain">${lines}</ul>`
}

function details(problem: Problem, all: Problem[], sends: SendRow[], env: Env, now: number, looked: number): Html {
  const also = beside(problem, all)
  const causes = causesOf(problem, env, also)
  const steps = problem.closedAt === null ? causes.flatMap((c) => c.press) : []
  const id = `prompt-${problem.id}`
  return html`
<dl>
  <dt>开始</dt><dd>${day(problem.startedAt)} ${clock(problem.startedAt)}</dd>
  ${problem.endedAt === null || problem.closedAt === null ? '' : html`<dt>恢复</dt><dd>${stamp(problem.endedAt, now)}</dd>`}
  <dt>原因</dt><dd>${causes.map((c) => html`<div>${causeWords(c)}</div>`)}</dd>
  ${steps.length ? html`<dt>要按</dt><dd><ol>${steps.map((s) => html`<li>${s.href ? html`<a href="${s.href}" target="_blank" rel="noopener noreferrer">${s.text}</a>` : s.text}</li>`)}</ol></dd>` : ''}
  <dt>证据</dt><dd><ul class="plain">${evidence(problem, now, also).map((e) => html`<li>${e.what}：${e.words}</li>`)}</ul></dd>
  <dt>通知</dt><dd>${toldWords(problem, sends, now)}</dd>
</dl>
<div class="acts">
  ${problem.closedAt === null && !isSeen(problem) ? button('seen', { id: problem.notices.at(-1)!.id }, '收到', true) : ''}
  <button type="button" data-copy="${id}">Copy prompt</button>
</div>
<textarea id="${id}" readonly hidden aria-label="Prompt">${promptOf(problem, causes, now, looked, also)}</textarea>`
}

/** A time the database had too much to do: a warning, with nothing to press but Copy prompt. */
function strainDetails(s: Strain, now: number): Html {
  const id = `load-${s.id}`
  return html`
<dl><dt>开始</dt><dd>${day(s.started_at)} ${clock(s.started_at)}</dd><dt>证据</dt><dd>${worstWords(s)}</dd><dt>通知</dt><dd>${s.told_at === null ? '没有送到' : `${stamp(s.told_at, now)} 送到`}</dd></dl>
<div class="acts"><button type="button" data-copy="${id}">Copy prompt</button></div>
<textarea id="${id}" readonly hidden aria-label="Prompt">${loadPrompt(s, now)}</textarea>`
}

function phoneRow(phone: PhoneRow, test: Tested | undefined, now: number): Html {
  const tested = !test || test.ok === null ? '' : test.ok ? ` · 测试 ${stamp(test.made_at, now)} 送到${test.seen_at === null ? '' : `，${stamp(test.seen_at, now)} 收到`}` : ` · 测试没有送到（${test.status ? `HTTP ${test.status}` : '连不上'}）`
  return html`<div class="card row">
  <div><b>${phone.name}</b> ${phone.gone_at !== null ? html`<span class="chip bad">收不到了</span>` : phone.proved_at === null ? html`<span class="chip wait">上次没有送到</span>` : ''}<br><small>${stamp(phone.joined_at, now)} 加入${tested}</small></div>
  <div class="acts tight">${phone.gone_at === null ? button('phone', { id: phone.id, do: 'test' }, '测试') : ''}${button('phone', { id: phone.id, do: 'remove' }, '移除')}</div>
</div>`
}

/** `join`: what the phone that opened the page carries (phone.ts › Asking). */
export async function statusPage(env: Env, now: number, join: string | null = null): Promise<Response> {
  const db = env.DB
  const [standings, checked, open, past, { results: phones }, asking, load] = await Promise.all([
    readStandings(db),
    readLastLook(db),
    readProblems(db, 'open'),
    readProblems(db, 'closed', PAST),
    db.prepare('SELECT * FROM phones ORDER BY id').all<PhoneRow>(),
    join === null ? null : unseal(join, env, now),
    readLoad(db, now),
  ])
  const all = [...open, ...past]
  const [told, tests] = await db.batch([
    db.prepare('SELECT s.* FROM notices n CROSS JOIN sends s ON s.notice_id = n.id WHERE n.incident_id >= ?').bind(Math.min(...all.map((p) => p.id), Number.MAX_SAFE_INTEGER)),
    db.prepare(`SELECT n.phone_id, n.made_at, n.seen_at, s.ok, s.status FROM phones p
                 CROSS JOIN notices n ON n.id = (SELECT max(id) FROM notices WHERE kind = 'test' AND phone_id = p.id) LEFT JOIN sends s ON s.notice_id = n.id`),
  ])
  const sends = told!.results as unknown as SendRow[]
  const tested = tests!.results as unknown as Tested[]
  const joined = phones.some((p) => p.key_hash === asking?.key)
  const quiet = isQuiet(checked, now)
  const stopped = PLACES.filter((p) => standings.get(p)?.down)
  // A watch that has gone quiet knows nothing of how Venture is now, and does not say it is well.
  const strained = quiet ? [] : load.strains.filter((s) => s.ended_at === null)
  const eased = load.strains.filter((s) => s.ended_at !== null)
  const title = checked === null ? '看守还没开始' : quiet ? '看守自己停了' : stopped.length ? `${names(stopped)}停了` : strained.length ? '资料库很忙' : '都正常'

  const body = html`
<p class="eyebrow">VENTURE · 看守</p>
<div class="row">
  <h1>${title}</h1>
  ${checked === null ? '' : html`<span class="chip ${quiet ? 'bad' : 'flat'}">检查 ${stamp(checked, now)}</span>`}
</div>
<section class="places">${PLACES.map((place) => {
    const s = standings.get(place) ?? unasked(place)
    const [chip, said] = quiet ? ['flat', '不知道'] : s.down ? ['bad', '停了'] : s.fails ? ['wait', '漏了一次'] : s.answer ? ['ok', '正常'] : ['flat', '还没问']
    return html`<div class="card"><b>${NAME[place]}</b><span class="chip ${chip}">${said}</span><br><small>${quiet || s.down || s.lastOkMs === null ? '' : `${s.lastOkMs} ms`}</small></div>`
  })}</section>

${quiet || !load.last ? '' : html`<p><small>资料库：${loadWords(load.last)}</small></p>`}

${open.length || strained.length ? html`<h3>现在</h3>` : ''}
${strained.map((s) => html`<article class="card"><div class="row"><h2>资料库很忙</h2><span class="chip wait">忙了 ${span(now - s.started_at)}</span></div>${strainDetails(s, now)}</article>`)}
${open.map((p) => html`<article class="card"><div class="row"><h2>${names(stillDown(p))}</h2><span class="chip bad">停了 ${span(now - Math.min(...partsDown(p).map((x) => x.startedAt)))}</span></div>${details(p, all, sends, env, now, checked ?? now)}</article>`)}

<h3>手机</h3>
${phones.some((p) => p.gone_at === null) ? '' : html`<p><span class="chip bad">没有手机会收到通知</span></p>`}
${join === null || joined ? '' : asking ? html`<div class="card row"><div><b>${asking.name}</b> 要加入<br><span class="code">${codeOf(asking.key)}</span></div><div class="acts tight">${button('phone', { join, do: 'accept' }, '是我的', true)}</div></div>` : html`<p><span class="chip wait">过期了，在手机上再按一次</span></p>`}
${phones.map((p) => phoneRow(p, tested.find((t) => t.phone_id === p.id), now))}

${eased.length ? html`<h3>资料库忙过</h3>` : ''}
${eased.map((s) => html`<details class="card"><summary>${stamp(s.started_at, now)} · ${span(s.ended_at! - s.started_at)} · ${worstWords(s)}</summary>${strainDetails(s, now)}</details>`)}

${past.length ? html`<h3>之前</h3>` : ''}
${past.map((p) => html`<details class="card"><summary>${stamp(p.startedAt, now)} · ${names(placesOf(p))} · ${span((p.endedAt ?? p.startedAt) - p.startedAt)}</summary>${details(p, all, sends, env, now, checked ?? now)}</details>`)}
`
  const nonce = crypto.randomUUID()
  const page = html`<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title} · Venture 看守</title><style nonce="${nonce}">${new Html(STYLE)}</style></head><body><main>${body}</main><script nonce="${nonce}">${new Html(SCRIPT)}</script></body></html>`
  return new Response(page.markup, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      // Not no-referrer: with that a browser sends these forms as `Origin: null`, and index.ts would take the owner for a stranger.
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
