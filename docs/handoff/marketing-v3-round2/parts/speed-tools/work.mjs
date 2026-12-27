// node work.mjs pc|phone <name> [minutes of nothing] — ten minutes of ordinary work of one of Marketing's managers on one open page, then
// ten of nothing; every request noted with what caused it, every read at the stand-in with the step it came in. Writes <name>.json.
import fs from 'node:fs'
import { open, db, wait, tally, APP } from './lib.mjs'
const [face = 'pc', name = 'before-pc', idle = '10'] = process.argv.slice(2)
const phone = face === 'phone'
await db('/__clear?of=' + name, {}); await db('/__take?of=' + name)
const b = await open({ phone, of: name, end: 1000 * 60 * 45 })
const { page: p } = b
// The page has a clock of its own, which runs as ours does while something is pressed and is wound on in between: every timer of the
// page goes off as often as it would have, and ten minutes take less than one.
await p.clock.install()
const T0 = Date.now()
let wound = 0
const clock = () => Date.now() - T0 + wound
const wind = async ms => { while (ms > 0) { const n = Math.min(ms, 5000); await p.clock.runFor(n); wound += n; ms -= n; await wait(40) } }
let step = 'open', pressed = -9999
const notes = [], reads = []
const steps = []
const MENU = new Set(['/marketing', '/marketing/projects', '/marketing/calendar', '/claims', '/marketing/library', '/marketing/product', '/marketing/tracking', '/marketing/workflows', '/marketing/billing', '/marketing/pool', '/marketing/performance', '/marketing/performance/ads', '/marketing/performance/social', '/marketing/performance/products', '/marketing/products', '/marketing/minutes'])
const now = () => new URL(p.url()).pathname + new URL(p.url()).search
let asked = 0
const sweep = async () => {
  for (; asked < b.asked.length; asked++) {
    const x = b.asked[asked]
    notes.push({ t: x.at ?? 0, kind: x.kind, path: x.path, step: x.step, why: x.why })
  }
  for (const r of await db('/__take?of=' + name)) reads.push({ t: r.t - T0, by: r.by, what: r.what, step })
}
// What caused it, said as it happens.
p.on('request', () => {
  const x = b.asked.at(-1)
  if (!x || x.why) return
  x.step = step
  x.at = clock()
  if (x.kind.startsWith('ahead')) x.why = MENU.has(x.path) ? 'menu row in view' : 'other link in view'
  else if (x.kind === 'write') x.why = 'write'
  else if (x.kind === 'document') x.why = 'open'
  else if (x.path === now()) x.why = 'read again'
  else x.why = clock() - pressed < 400 ? 'click' : 'fetched ahead whole'
})
const flying = new Set()
for (const e of ['requestfinished', 'requestfailed']) p.on(e, r => flying.delete(r))
p.on('request', r => { if (r.url().startsWith(APP)) flying.add(r) })
const vis = x => (typeof x === 'string' ? p.locator(x) : x).locator('visible=true').first()
let at = { x: 700, y: 450 }
/** The mouse goes there as a hand does: on its way over whatever lies between, a little rest, then the press. */
const go = async (l, rest = 180) => {
  const el = vis(l)
  await el.scrollIntoViewIfNeeded({ timeout: 6000 }).catch(() => {})
  const bx = await el.boundingBox({ timeout: 6000 })
  if (!bx) throw new Error('not there: ' + l)
  const to = { x: bx.x + Math.min(bx.width / 2, 90), y: bx.y + bx.height / 2 }
  const n = 14
  for (let i = 1; i <= n; i++) { const e = 1 - (1 - i / n) ** 2; await p.mouse.move(at.x + (to.x - at.x) * e, at.y + (to.y - at.y) * e); await wait(22) }
  at = to
  await wait(rest)
}
const press = async (l, rest) => {
  if (phone) { const el = vis(l); await el.scrollIntoViewIfNeeded({ timeout: 6000 }).catch(() => {}); pressed = clock(); await el.tap({ timeout: 6000 }); return }
  await go(l, rest); pressed = clock(); await p.mouse.down(); await wait(60); await p.mouse.up()
}
/** Away from whatever was pressed, into the page. */
const off = async () => { if (!phone) { const to = { x: 760 + Math.random() * 200, y: 520 + Math.random() * 120 }; for (let i = 1; i <= 10; i++) { await p.mouse.move(at.x + (to.x - at.x) * i / 10, at.y + (to.y - at.y) * i / 10); await wait(20) } at = to } }
const row = n => p.locator(phone ? 'main a, main button' : '[data-mv] nav a, aside nav a', { hasText: new RegExp(`^${n}`) })
const tab = n => p.locator('[data-mkt-tabs] a', { hasText: n })
/** What was asked is answered first; then the clock goes on. */
const calm = async (most = 2500) => { const end = Date.now() + most; let n = -1; while (Date.now() < end) { const m = b.asked.length; if (m === n && !flying.size) return; n = m; await wait(120) } }
const until = async s => { await calm(); const left = s * 1000 - clock(); if (left > 0) await wind(left); await calm(); await sweep() }
const act = async (when, what, f) => {
  await until(when)
  step = what
  steps.push({ t: clock(), what })
  try { await f(); console.log(String(Math.round(clock() / 1000)).padStart(4), 'ok ', what, '→', now()) }
  catch (e) { console.log(String(Math.round(clock() / 1000)).padStart(4), 'BAD', what, e.message.split('\n')[0]); await p.screenshot({ path: `bad-${name}-${steps.length}.png` }).catch(() => {}) }
  if (!process.env.DRY) await sweep()
}
const F = Number(process.env.F ?? 1) // F=0.2: a try run, five times as fast
const main = p.locator('main')
const main_ = t => main.getByText(t, { exact: true })
const hide = on => p.evaluate(h => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')) }, on)
try {
  await p.goto(APP + '/marketing', { waitUntil: 'load', timeout: 60000 })
  if (!phone) {
    await act(20 * F, 'menu: Work List', () => press(row('Work List')))
    await act(32 * F, 'open a task to accept', async () => { await press(main.getByText('New year price tags')); await off() })
    await act(45 * F, 'accept', () => press(p.locator('main button', { hasText: /^Accept$/ })))
    await act(55 * F, 'start', () => press(p.locator('main button', { hasText: /^Start/ })))
    await act(80 * F, 'pass on', () => press(p.locator('main button', { hasText: /^(Pass to|Complete|Submit)/ })))
    await act(95 * F, 'back to the Work List', async () => { await press('header a[aria-label^="Back"], header a[aria-label*="Work List"]'); await off() })
    await act(110 * F, 'open a second task', async () => { await press(main.getByText('Mid Valley fair booth backdrop')); await off() })
    await act(140 * F, 'menu: Calendar', async () => { await press(row('Calendar')); await off() })
    await act(165 * F, 'menu: My Space', async () => { await press(row('My Space')); await off() })
    await act(180 * F, 'accept from My Space', () => press(p.locator('main button', { hasText: /^Accept$/ })))
    await act(195 * F, 'menu: Work List again', async () => { await press(row('Work List')); await off() })
    await act(210 * F, 'open a third task', async () => { await press(main.getByText('Penang fair booth')); await off() })
    await act(230 * F, 'menu: Tracking', async () => { await press(row('Tracking')); await off() })
    await act(260 * F, 'to another window', () => hide(true))
    await act(300 * F, 'back in this window', () => hide(false))
    await act(320 * F, 'menu: Billing', async () => { await press(row('Billing')); await off() })
    await act(345 * F, 'menu: Library', async () => { await press(row('Library')); await off() })
    await act(370 * F, 'menu: Claim', async () => { await press(row('Claim')); await off() })
    await act(395 * F, 'menu: Performance opened', () => press(p.locator('aside nav button', { hasText: 'Performance' })))
    await act(400 * F, 'menu: Social Media', async () => { await press(row('Social')); await off() })
    await act(425 * F, 'menu: Work List a third time', async () => { await press(row('Work List')); await off() })
    await act(440 * F, 'open a task late', async () => { await press(main.getByText('Outlet year-end clearance banner')); await off() })
    await act(465 * F, 'say yes in it', () => press(p.locator('main button', { hasText: /^Yes$/ })))
    await act(490 * F, 'pass it on', () => press(p.locator('main button', { hasText: /^(Pass to|Complete|Submit)/ })))
    await act(505 * F, 'to another window', () => hide(true))
    await act(545 * F, 'back in this window', () => hide(false))
    await act(560 * F, 'menu: My Space at the end', async () => { await press(row('My Space')); await off() })
  } else {
    await act(20 * F, 'tab: Projects', () => press(tab('Projects')))
    await act(32 * F, 'open a task to accept', () => press(main.getByText('New year price tags')))
    await act(45 * F, 'accept', () => press(p.locator('main button', { hasText: /^Accept$/ })))
    await act(55 * F, 'start', () => press(p.locator('main button', { hasText: /^Start/ })))
    await act(80 * F, 'pass on', () => press(p.locator('main button', { hasText: /^(Pass to|Complete|Submit)/ })))
    await act(95 * F, 'back to Projects', () => press('header a[aria-label^="Back"]'))
    await act(110 * F, 'open a second task', () => press(main.getByText('Mid Valley fair booth backdrop')))
    await act(130 * F, 'back to Projects again', () => press('header a[aria-label^="Back"]'))
    await act(140 * F, 'tab: More', () => press(tab('More')))
    await act(150 * F, 'More: Calendar', () => press(main.getByText('Calendar', { exact: true })))
    await act(175 * F, 'back to More', () => press('header a[aria-label^="Back"]'))
    await act(185 * F, 'tab: Tasks', () => press(tab('Tasks')))
    await act(200 * F, 'accept from Tasks', () => press(p.locator('main button', { hasText: /^Accept$/ })))
    await act(215 * F, 'tab: Projects again', () => press(tab('Projects')))
    await act(230 * F, 'open a third task', () => press(main.getByText('Penang fair booth')))
    await act(250 * F, 'the phone put away', () => hide(true))
    await act(300 * F, 'taken out again', () => hide(false))
    await act(320 * F, 'back to Projects a third time', () => press('header a[aria-label^="Back"]'))
    await act(335 * F, 'tab: Space', () => press(tab('Space')))
    await act(365 * F, 'tab: Tasks again', () => press(tab('Tasks')))
    await act(425 * F, 'tab: Projects a third time', () => press(tab('Projects')))
    await act(440 * F, 'open a task late', () => press(main.getByText('Outlet year-end clearance banner')))
    await act(465 * F, 'say yes in it', () => press(p.locator('main button', { hasText: /^Yes$/ })))
    await act(490 * F, 'pass it on', () => press(p.locator('main button', { hasText: /^(Pass to|Complete|Submit)/ })))
    await act(505 * F, 'the phone put away again', () => hide(true))
    await act(545 * F, 'taken out again at the end', () => hide(false))
    await act(560 * F, 'back to Projects at the end', () => press('header a[aria-label^="Back"]'))
  }
  await until(600 * F)
  step = 'nothing'
  steps.push({ t: clock(), what: 'nothing' })
  const end = clock() + Number(idle) * 60000
  while (clock() < end) { await wind(Math.min(15000, end - clock())); await calm(600); await sweep() }
} finally {
  await sweep()
  await b.close()
}
fs.writeFileSync(`${name}.json`, JSON.stringify({ face, name, steps, notes, reads, errors: b.errors.slice(0, 30) }))
const W = notes.filter(x => x.step !== 'nothing'), N = notes.filter(x => x.step === 'nothing')
const rsc = l => l.filter(x => !['write', 'document'].includes(x.kind))
const line = (what, l, r) => console.log(what, '| _rsc', rsc(l).length, '| writes', l.filter(x => x.kind === 'write').length, '| by cause', JSON.stringify(tally(rsc(l).map(x => x.why))), '| kinds', JSON.stringify(tally(l.map(x => x.kind))), '| reads', r.length, 'server', r.filter(x => x.by === 'server').length, 'browser', r.filter(x => x.by === 'browser').length, 'permission reads', r.filter(x => x.what === 'current_permissions').length)
line('WORK   ', W, reads.filter(x => x.step !== 'nothing'))
line('NOTHING', N, reads.filter(x => x.step === 'nothing'))
console.log('unknown', await db('/__unknown'))
console.log(b.errors.filter(e => !/WebGL|THREE/.test(e)).slice(0, 10))
