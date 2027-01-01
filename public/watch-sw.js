/*
 * Venture's outage alerts on this phone (2027-01-01) — a second worker beside sw.js, in the same installed app.
 *
 * Why a second one: a push subscription answers to ONE key. sw.js's is the portal's, and that key also opens the portal's push
 * outbox (customers' names and messages), so it stays on Vercel. The watch that stands outside Venture (watch/, on Cloudflare)
 * has a key of its own; the phone signs up with it once more, under this worker's scope, /outage-alerts/. Nothing more to
 * install, and the portal's notices and pages never pass through here.
 *
 * It works with Venture down. A notice is drawn from the push alone — its two pictures are written into this file, because
 * Chrome shows nothing until a notice's pictures have answered — and the page a tap opens is made here, on the phone.
 *
 * A push always shows something, and nothing that can fail or hang stands before it: an iPhone counts silent pushes against the
 * whole app, and would take the portal's own notifications away with these.
 */
const HERE = '/outage-alerts/'
const KEPT = 'vp-outage-alerts-v1'
// public/icons/icon-192.png and badge-tile-96.png, byte for byte (src/lib/pwa/watch-worker.test.ts).
const ICON = 'data:image/png;base64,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'
const BADGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAACXBIWXMAAEJwAABCcAFu8l9tAAACnUlEQVR4nO2dwU4UQRCG9yU8qEB8D65cJEh8DUXw6HGuXjDxptF44Ogd9RHgCcT4FLjclPxmQktgd7Vnuqu3eu3vS+ZESPXU1109M5t0TSYAAAAAMBBJG5L2JX2RdCbpQu1xEe69z8EzSevFJ5Ck+5LeSvrlffcVcinpo6QHpZL/WNLU+y5XgB+Sdq2T/zwYhmH0uTqwnPkkfzyX2StB0hplJ7sc3csR8CEvPkh6l/OoydNOPn0O11IEHBgEhyv2UgR8Dv8M+RynCPhuEBiuOEsRwEuXHdMUAWAIApxBgDMIcKYmAaeSXoXrtGCcqsZTg4BzSdsL4myHvy2bpY6nBgE7/4i1UyBeVePxFnAyIN6JccyqxuMt4HBAvEPjmFWNx1tANyBeZxyzqvEg4DYIYAVEkC2UoLEgQOwBBWEPWLDiupIZR0C85HUIYA+4hveAsrAHzCJK0FxCVnrGRWAFICCCbGEFjAUB4k24IOwBC1bclqSXS7q2BlSAtlZAbSDAGQQ4gwBnEOAMApxBgDMIcKY5AZI2Jb1Y0rWJgMIzLgKfIhAQQbbwOXosCFBzm3BnHLOq8SDgNghgBUSQLZSgsSBA7AEFYQ9YsOK6khlHQLzkdQhgD7iG94CysAfMIkrQXEJWesZFaG4FcFSBswAO63AW0MNxNc4COLDJWcAfOLLMWUCTTMbiPeD/DQQ4g4AVFMDh3Xacpwj4ZjiA1vmaIoAGDs4NHPr2fGDDkxQB6zTxMeFnUhOfIOG9zRia5k1S8m807+ybkUH696+7yQKChIeUouRWho+ykj/TU4x+ksPpc7VvkvwbEnYpR4PLzl9/+8iVcEfS67Czw/ysP8qu+SO6rO5J+tS/5TX62WIa7v1Y0tPkR00AAACASYv8BsK4OPxP6O+WAAAAAElFTkSuQmCC'

const text = (v) => (typeof v === 'string' ? v : '')
const esc = (v) => text(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

/** Where a tap opens: a page of this worker's, whatever the message says. Never throws. */
function placeOf(url) {
  const start = new URL(HERE, self.location.origin).href
  try {
    const place = new URL(text(url) || HERE, self.location.origin)
    return place.origin === self.location.origin && place.pathname.startsWith(HERE) ? place.href : start
  } catch {
    return start
  }
}

/** The watch's own address, out of its message. */
function homeOf(watch) {
  try {
    return new URL(text(watch && watch.home)).origin
  } catch {
    return ''
  }
}

// ── A notice ({ title, body, url, tag, id } as sw.js takes them, and `watch`: watch/src/push.ts) ─────────────────────────────

self.addEventListener('push', (event) => {
  let msg = null
  try {
    msg = event.data ? event.data.json() : null
  } catch {
    msg = null
  }
  event.waitUntil(ring(msg && typeof msg === 'object' ? msg : {}))
})

async function ring(msg) {
  const watch = msg.watch && typeof msg.watch === 'object' ? msg.watch : {}
  const url = placeOf(msg.url)
  const tag = text(msg.tag) || 'watch'
  if (watch.check === true) {
    // Sent only to learn whether this phone can still be reached: shown, as every push must be, and taken away at once.
    await self.registration.showNotification(text(msg.title) || 'Venture 看守', { body: text(msg.body), icon: ICON, badge: BADGE, tag, silent: true, data: { url, watch } })
    await tryTo(async () => (await self.registration.getNotifications({ tag })).forEach((n) => n.close()))
    return
  }
  const again = await Promise.race([isKept(msg), after(1000)])
  const shown = crypto.randomUUID()
  await self.registration.showNotification(text(msg.title) || 'Venture 看守', {
    body: text(msg.body),
    icon: ICON,
    badge: BADGE,
    // One problem is one notice: whatever is said of it next takes its place — and rings again.
    tag,
    renotify: !again,
    silent: again,
    // For an iPhone to open by itself (sw.js › navigate); it draws no buttons.
    navigate: url,
    actions: text(watch.seen) ? [{ action: 'seen', title: '收到' }] : [],
    data: { url, watch, shown },
  })
  // It has been shown: should one of these fail, an old notice stays, or the page a tap opens says less.
  await tryTo(() => keep(msg))
  await tryTo(async () => {
    // An iPhone knows no tags: there the last one would still say 停了 beside this one.
    for (const old of await self.registration.getNotifications({ tag })) if (!old.data || old.data.shown !== shown) old.close()
  })
}

const after = (ms) => new Promise((done) => setTimeout(() => done(false), ms))
const tryTo = async (work) => {
  try {
    return await work()
  } catch {
    return false
  }
}

/**
 * The same notice once more: the watch never heard that the first was taken, so it sent it again. It is shown, as every push must
 * be, but does not ring twice. `made` is asked too: a watch begun afresh counts its notices from one again. Whatever cannot be
 * told at once rings.
 */
const isKept = (msg) => tryTo(async () => {
  const kept = await (await caches.open(KEPT)).match(keptAt(msg.id))
  const made = kept && (await kept.json()).watch?.made
  return typeof made === 'number' && made === msg.watch.made
})

const keptAt = (id) => new URL(`${HERE}notice/${encodeURIComponent(text(id))}`, self.location.origin).href

/**
 * The last ten notices, for the page a tap opens: on an iPhone the tap itself tells this worker nothing. (A new sw.js clears
 * every cache but its own, this one too: the page then says less, and still leads on.)
 */
async function keep(msg) {
  const cache = await caches.open(KEPT)
  await cache.put(keptAt(msg.id), new Response(JSON.stringify(msg)))
  const kept = await cache.keys()
  await Promise.all(kept.slice(0, -10).map((k) => cache.delete(k)))
}

// ── A tap, and 收到 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const open = () => self.clients.openWindow(placeOf(data.url))
  // Could not be told from here: the page opens instead, where it can be pressed again.
  event.waitUntil(event.action === 'seen' ? tellSeen(data.watch).catch(open) : open())
})

/** Sent as plain text, so no question goes ahead of it (CORS preflight). */
async function tellSeen(watch) {
  const res = await fetch(`${homeOf(watch)}/phone/seen`, { method: 'POST', body: JSON.stringify({ notice: watch.notice, seen: watch.seen }) })
  if (!res.ok) throw new Error(`The watch answered ${res.status}`)
}

// ── The page a tap opens, drawn on the phone ─────────────────────────────────────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || !url.pathname.startsWith(HERE)) return
  event.respondWith(page(url.searchParams.get('n')))
})

async function page(id) {
  let msg = {}
  try {
    const kept = await (await caches.open(KEPT)).match(keptAt(id))
    if (kept) msg = (await kept.json()) || {}
  } catch {
    msg = {}
  }
  const watch = msg.watch || {}
  const home = homeOf(watch)
  const nonce = crypto.randomUUID()
  const said = JSON.stringify({ home, notice: watch.notice, seen: text(watch.seen) }).replace(/</g, '\\u003c')
  return new Response(`<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Venture 看守</title>
<style nonce="${nonce}">
:root{color-scheme:light dark;--surface:#fcfaf7;--ink:#2b1f17;--soft:#5a4e44;--line:#d3cbc0;--accent:#e99a53}
@media (prefers-color-scheme:dark){:root{--surface:#25201b;--ink:#eae2d9;--soft:#a6988a;--line:#443b32}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));background:var(--surface);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"PingFang SC",sans-serif}
main{width:100%;max-width:360px}
h1{margin:0 0 8px;font-size:26px;font-weight:600;line-height:1.3}
p{margin:0 0 28px;color:var(--soft)}
button,a{display:block;width:100%;min-height:52px;margin-top:10px;border:1px solid var(--line);border-radius:12px;background:none;color:inherit;font:500 16px/50px system-ui,sans-serif;text-align:center;text-decoration:none}
button{border-color:var(--accent);background:var(--accent);color:#000}
button:disabled{opacity:.55}
</style></head><body><main>
<h1>${esc(msg.title) || 'Venture 看守'}</h1><p>${esc(msg.body)}</p>
${home && text(watch.seen) ? '<button type="button" id="seen">收到</button>' : ''}
${home ? `<a href="${esc(home)}/status">看详情</a>` : ''}
<a href="/">回 Venture</a>
</main><script type="application/json" id="said" nonce="${nonce}">${said}</script><script nonce="${nonce}">
const said=JSON.parse(document.getElementById('said').textContent),b=document.getElementById('seen')
if(b)b.addEventListener('click',async()=>{b.disabled=true;b.textContent='送出…'
try{const r=await fetch(said.home+'/phone/seen',{method:'POST',body:JSON.stringify({notice:said.notice,seen:said.seen})});if(!r.ok)throw 0;b.textContent='已收到'}
catch{b.disabled=false;b.textContent='送不到，再按一次'}})
</script></body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src ${home || "'none'"}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      'Referrer-Policy': 'no-referrer',
    },
  })
}
