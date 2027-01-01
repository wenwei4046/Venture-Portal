import { causesOf, causeWords } from './cause'
import type { Env } from './env'
import { html, Html } from './html'
import { codeOf } from './phone'
import { NAME, PLACES, names } from './places'
import { placesOf, type Problem } from './problem'
import { unasked } from './state'
import { readProblems, readStandings, WAITS, type NoticeRow, type PhoneRow, type SendRow } from './store'
import { clock, day, evidence, lasted, promptOf, span, stamp } from './words'

// The one page (/status). It stands by itself: nothing on it is fetched from Venture or from anybody else, because it is read
// when Venture is down. Its colours are the portal's sheet, DESIGN.md › Colour.

/** No check for this long, and it is the watch that has stopped. */
const QUIET = 3 * 60_000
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

interface Told {
  notices: NoticeRow[]
  sends: SendRow[]
}

const button = (action: string, id: number, label: string, more: Html | string = '', main = false) =>
  html`<form method="post" action="/status/${action}"><input type="hidden" name="id" value="${id}">${more}<button${main ? html` class="main"` : ''}>${label}</button></form>`
const press = (id: number, doing: string, label: string, main = false) =>
  button('phone', id, label, html`<input type="hidden" name="do" value="${doing}">`, main)

const SAID: Readonly<Record<string, string>> = { down: '停了', again: '再送一次', up: '恢复了' }

/** 10:44 停了 → iPhone、Android */
function toldWords(problem: Problem, told: Told, now: number): Html {
  const lines = told.notices.filter((n) => n.incident_id === problem.id).map((n) => {
    const sends = told.sends.filter((s) => s.notice_id === n.id)
    const got = sends.filter((s) => s.ok).map((s) => s.phone)
    const not = sends.filter((s) => !s.ok).map((s) => `${s.phone} 没有送到（${s.status ? `HTTP ${s.status}` : '连不上'}${s.reason ? ` ${s.reason}` : ''}，试了 ${s.tries} 次）`)
    const nobody = !sends.length ? [n.done_at === null ? '还没有手机' : '没有送出'] : []
    return html`<li>${stamp(n.sent_at ?? n.made_at, now)} ${SAID[n.kind]}：${[...(got.length ? [got.join('、')] : []), ...not, ...nobody].join('；')}</li>`
  })
  return html`<ul class="plain">${lines}${problem.seenAt === null ? '' : html`<li>${stamp(problem.seenAt, now)} 收到</li>`}</ul>`
}

function details(problem: Problem, told: Told, env: Env, now: number): Html {
  const causes = causesOf(problem, env)
  const steps = problem.closedAt === null ? causes.flatMap((c) => c.press) : []
  const id = `prompt-${problem.id}`
  return html`
<dl>
  <dt>开始</dt><dd>${day(problem.startedAt)} ${clock(problem.startedAt)}</dd>
  ${problem.endedAt === null || problem.closedAt === null ? '' : html`<dt>恢复</dt><dd>${stamp(problem.endedAt, now)}</dd>`}
  <dt>原因</dt><dd>${causes.map((c) => html`<div>${causeWords(c)}</div>`)}</dd>
  ${steps.length ? html`<dt>要按</dt><dd><ol>${steps.map((s) => html`<li>${s.href ? html`<a href="${s.href}" target="_blank" rel="noopener noreferrer">${s.text}</a>` : s.text}</li>`)}</ol></dd>` : ''}
  <dt>证据</dt><dd><ul class="plain">${evidence(problem, now).map((e) => html`<li>${e.what}：${e.words}</li>`)}</ul></dd>
  <dt>通知</dt><dd>${toldWords(problem, told, now)}</dd>
</dl>
<div class="acts">
  ${problem.closedAt === null && problem.seenAt === null ? button('seen', problem.id, '收到', '', true) : ''}
  <button type="button" data-copy="${id}">Copy prompt</button>
</div>
<textarea id="${id}" readonly hidden aria-label="Prompt">${promptOf(problem, causes, now)}</textarea>`
}

function phoneRow(phone: PhoneRow, told: Told, now: number): Html {
  const test = told.notices.find((n) => n.kind === 'test' && n.phone_id === phone.id)
  const send = test && told.sends.find((s) => s.notice_id === test.id)
  const tested = !test || !send ? '' : send.ok ? ` · 测试 ${stamp(test.made_at, now)} 送到${test.seen_at === null ? '' : `，${stamp(test.seen_at, now)} 收到`}` : ` · 测试没有送到（${send.status ? `HTTP ${send.status}` : '连不上'}）`
  return html`<div class="card row">
  <div><b>${phone.name}</b> ${phone.gone_at === null ? '' : html`<span class="chip bad">收不到了</span>`}<br><small>${stamp(phone.accepted_at!, now)} 加入${tested}</small></div>
  <div class="acts tight">${phone.gone_at === null ? press(phone.id, 'test', '测试') : ''}${press(phone.id, 'remove', '移除')}</div>
</div>`
}

export async function statusPage(env: Env, now: number): Promise<Response> {
  const db = env.DB
  const [standings, last, open, past, phones] = await Promise.all([
    readStandings(db),
    db.prepare('SELECT max(minute) AS minute FROM runs WHERE answers IS NOT NULL').first<number>('minute'),
    readProblems(db, 'open'),
    readProblems(db, 'closed', PAST),
    db.prepare('SELECT * FROM phones ORDER BY id').all<PhoneRow>(),
  ])
  const oldest = Math.min(...[...open, ...past].map((p) => p.id), Number.MAX_SAFE_INTEGER)
  // What was said of the problems shown, and each phone's latest test.
  const shown = `SELECT id FROM notices WHERE incident_id >= ?1 OR id IN (SELECT max(id) FROM notices WHERE kind = 'test' GROUP BY phone_id)`
  const [notices, sends] = await db.batch([
    db.prepare(`SELECT * FROM notices WHERE id IN (${shown}) ORDER BY id`).bind(oldest),
    db.prepare(`SELECT * FROM sends WHERE notice_id IN (${shown})`).bind(oldest),
  ])
  const told = { notices: notices!.results as unknown as NoticeRow[], sends: sends!.results as unknown as SendRow[] }
  const mine = phones.results.filter((p) => p.accepted_at !== null)
  const asking = phones.results.filter((p) => p.accepted_at === null && p.asked_at >= now - WAITS)
  const checked = last === null ? null : last * 60_000
  const quiet = checked === null || now - checked > QUIET
  const stopped = PLACES.filter((p) => standings.get(p)?.down)
  // A watch that has gone quiet knows nothing of how Venture is now, and does not say it is well.
  const title = checked === null ? '看守还没开始' : quiet ? '看守自己停了' : stopped.length ? `${names(stopped)}停了` : '都正常'

  const body = html`
<p class="eyebrow">VENTURE · 看守</p>
<div class="row">
  <h1>${title}</h1>
  ${checked === null ? '' : html`<span class="chip ${quiet ? 'bad' : 'flat'}">检查 ${stamp(checked, now)}</span>`}
</div>
<section class="places">${PLACES.map((place) => {
    const s = standings.get(place) ?? unasked(place)
    return html`<div class="card"><b>${NAME[place]}</b><span class="chip ${s.down ? 'bad' : s.fails ? 'wait' : s.answer ? 'ok' : 'flat'}">${s.down ? '停了' : s.fails ? '漏了一次' : s.answer ? '正常' : '还没问'}</span><br><small>${s.down || s.lastOkMs === null ? '' : `${s.lastOkMs} ms`}</small></div>`
  })}</section>

${open.length ? html`<h3>现在</h3>` : ''}
${open.map((p) => html`<article class="card"><div class="row"><h2>${names(placesOf(p))}</h2><span class="chip bad">停了 ${lasted(p, now)}</span></div>${details(p, told, env, now)}</article>`)}

<h3>手机</h3>
${mine.some((p) => p.gone_at === null) ? '' : html`<p><span class="chip bad">没有手机会收到通知</span></p>`}
${asking.map((p) => html`<div class="card row"><div><b>${p.name}</b> 要加入<br><span class="code">${codeOf(p.key_hash)}</span></div><div class="acts tight">${press(p.id, 'accept', '是我的', true)}${press(p.id, 'remove', '不是')}</div></div>`)}
${mine.map((p) => phoneRow(p, told, now))}

${past.length ? html`<h3>之前</h3>` : ''}
${past.map((p) => html`<details class="card"><summary>${stamp(p.startedAt, now)} · ${names(placesOf(p))} · ${span((p.endedAt ?? p.startedAt) - p.startedAt)}</summary>${details(p, told, env, now)}</details>`)}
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
