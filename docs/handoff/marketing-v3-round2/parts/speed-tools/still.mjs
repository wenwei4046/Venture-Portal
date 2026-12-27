// APP=… node still.mjs <name> <scenario…> — a press while the server is slow with what was asked before it (6 s): when the address changes, when the first sign
// of the next page is there, and when the page is.
import { open, db, wait, APP } from './lib.mjs'
const [name, ...only] = process.argv.slice(2)
const of = 'still-' + name, SLOW = 6000
await db('/__late', { ms: 35 }); await db('/__clear?of=' + of, {}); await db('/__hold?of=' + of, {})
const js = `(() => { const w = window; w.__on = null
  const loop = () => { const o = w.__on; if (o) { const t = Math.round(performance.now() - o.t); const at = location.pathname + location.search
    const over = document.querySelector('[data-mv-coming]'); const main = over ?? document.querySelector('[data-mv-stage]') ?? document.body
    const s = (over ? 'c' : '') + [...main.querySelectorAll('h1')].map(e => e.textContent).join() + main.querySelectorAll('.route-skeleton').length
    if (o.addr === null && at !== o.at) o.addr = t
    if (o.sign === null && s !== o.s) o.sign = t
    if (o.page === null && !over && new Function('return ' + o.done)()) { o.page = t; if (o.sign === null) o.sign = t } } requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  w.__watch = done => { const main = document.querySelector('[data-mv-stage]') ?? document.body; w.__on = { t: 0, at: location.pathname + location.search, s: [...main.querySelectorAll('h1')].map(e => e.textContent).join() + main.querySelectorAll('.route-skeleton').length, done, addr: null, sign: null, page: null }; const go = () => { w.__on.t = performance.now(); removeEventListener('click', go, true) }; w.__on.t = performance.now(); addEventListener('click', go, true) }
})()`
const b = await open({ of, js, end: 110000 })
const p = b.page
let flying = new Set()
p.on('request', r => { if (r.method() === 'POST' && r.headers()['next-action']) flying.add(r) })
for (const e of ['requestfinished', 'requestfailed']) p.on(e, r => flying.delete(r))
const vis = x => (typeof x === 'string' ? p.locator(x) : x).locator('visible=true').first()
const press = async l => { const el = vis(l); await el.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {}); const r = await el.boundingBox({ timeout: 4000 }); await p.mouse.move(r.x + Math.min(60, r.width / 2), r.y + r.height / 2); await p.mouse.down(); await p.mouse.up() }
const row = n => p.locator('aside nav a', { hasText: new RegExp(`^${n}`) })
const btn = n => p.locator('main button', { hasText: n })
const label = n => p.locator(`main [aria-label^="${n}"]`)
const goto = async u => { await p.goto(APP + u, { waitUntil: 'load', timeout: 40000 }); await wait(1800) }
const hold = h => db('/__hold?of=' + of, h)
const say = async (what, done, presses) => {
  await p.evaluate(d => window.__watch(d), done)
  const under = flying.size
  if (process.env.SHOT) await p.screenshot({ path: `shots/still-${name}-${what.slice(0, 18).replace(/\W+/g, '_')}-0.png` })
  await presses()
  if (process.env.SHOT) { await wait(200); await p.screenshot({ path: `shots/still-${name}-${what.slice(0, 18).replace(/\W+/g, '_')}-1.png` }) }
  const end = Date.now() + SLOW + 5000
  let o
  for (;;) { o = await p.evaluate(() => window.__on); if (o.page !== null || Date.now() > end) break; await wait(150) }
  await hold({})
  console.log(`${what.padEnd(80)} (${under} under way) address ${String(o.addr ?? 'never').padStart(5)} · first sign ${String(o.sign ?? 'never').padStart(5)} · there ${String(o.page ?? 'never').padStart(5)} ms`)
  await wait(700)
}
const CAL = `document.querySelector('[data-mv-stage] h1')?.textContent.startsWith('Calendar') && !document.querySelector('.route-skeleton')`
const S = {
  idea: async () => { await goto('/marketing/ideas'); await press(btn('Add Idea')); await wait(300); await vis('main input[placeholder], main form input').fill('A look behind the showroom'); await hold({ mkt_idea_save: SLOW }); await press(p.locator('main button', { hasText: /^Save$/ })); await wait(250); await hold({}); await say('Ideation Bank: Save under way → menu › Calendar', CAL, () => press(row('Calendar'))) },
  again: async () => { await goto('/marketing/performance/social'); await hold({ current_permissions: SLOW }); await press(p.locator('main button[title="Read the numbers again"]')); await wait(250); await hold({}); await say('Social Media: Read again under way → menu › Calendar', CAL, () => press(row('Calendar'))) },
  builder: async () => { await goto('/marketing/workflows'); await press(btn('Banner')); await wait(900); await press(label('Jason, assignee of Copy')); await wait(300); await hold({ mkt_workflows: SLOW }); await press(p.locator('[data-drop] [data-opt]', { hasText: 'Siti' })); await wait(1300); await say('Builder › Workflow: a person picked, kept, page redrawn → ‹ to the workflows', `!location.search && !!document.querySelector('[data-mv-stage]').innerText.includes('Landing page')`, () => press(label('Back to all workflows'))) },
  builder2: async () => { await goto('/marketing/workflows'); await press(btn('Banner')); await wait(900); await press(label('Jason, assignee of Copy')); await wait(300); await hold({ mkt_workflows: SLOW }); await press(p.locator('[data-drop] [data-opt]', { hasText: 'Siti' })); await wait(1300); await say('…the same → menu › Calendar', CAL, () => press(row('Calendar'))) },
  bill: async () => { await goto('/marketing/billing?co=CAR'); await hold({ mkt_bill_book: SLOW }); await press(label('Add Fair package')); await wait(400); await say('Billing: a product added, page redrawn → another company', `location.search.includes('co=HC') && [...document.querySelectorAll('[data-mv-stage] [aria-current], [data-mv-stage] [aria-pressed="true"]')].some(e => /Houzs/.test(e.textContent + e.getAttribute('aria-label')))`, () => press(btn('Houzs Century'))) },
  space: async () => { await goto('/marketing'); await hold({ mkt_board: SLOW }); await press(p.locator('main button', { hasText: /^Accept$/ })); await wait(500); await say('My Space: Accept, page redrawn → menu › Calendar (its reads quick)', CAL, async () => { await hold({}); await press(row('Calendar')) }) },
}
try { for (const k of only.length ? only : Object.keys(S)) { try { await S[k]() } catch (e) { await hold({}); console.log(k, 'stopped', e.message.split('\n')[0]); await p.screenshot({ path: `shots/still-${name}-${k}.png` }) } } } finally { await b.close() }
