// APP=… node feel.mjs <pc|phone> <name> — what a press feels like: from the press to the first sign of the page it leads to, and to the page itself, frame by
// frame, with production's distances (a read 45 ms, the way to the server 40 ms).
import { open, db, wait, tally, APP } from './lib.mjs'
const [face = 'pc', name = 'x'] = process.argv.slice(2)
const phone = face === 'phone'
const of = `feel-${name}`
await db('/__late', { ms: 45 }); await db('/__clear?of=' + of, {})
const js = `(() => {
  const w = window; w.__f = []; w.__t = null
  const see = () => {
    const over = document.querySelector('[data-mv-coming]')
    const main = over ?? document.querySelector('[data-mv-stage]') ?? document
    const sk = [...main.querySelectorAll('.route-skeleton')].some(e => e.getBoundingClientRect().height > 40)
    const h = [...main.querySelectorAll('h1')].find(e => e.getBoundingClientRect().height > 0)?.textContent ?? ''
    const words = main.querySelector('main')?.innerText.length ?? 0
    return (over ? 'coming ' : '') + (sk ? 'skeleton' : 'page') + ' “' + h.slice(0, 24) + '”' + (sk ? '' : ' ' + Math.round(words / 40) * 40)
  }
  const loop = () => { if (w.__t !== null) { const s = see(), l = w.__f.at(-1); const t = Math.round(performance.now() - w.__t); if (!l || l.s !== s) w.__f.push({ s, t }) } requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  for (const e of ['click']) addEventListener(e, () => { w.__f = [{ s: see(), t: 0 }]; w.__t = performance.now() }, true)
  addEventListener('popstate', () => { if (w.__back) { w.__back = false; w.__f = [{ s: see(), t: 0 }]; w.__t = performance.now() } }, true)
})()`
const b = await open({ phone, of, js, end: 115000 })
const p = b.page
const cdp = await b.context.newCDPSession(p)
await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 4e6, uploadThroughput: 2e6 })
const vis = x => (typeof x === 'string' ? p.locator(x) : x).locator('visible=true').first()
const main = t => p.locator('main').getByText(t, { exact: true })
const row = n => p.locator('aside nav a', { hasText: new RegExp(`^${n}`) })
const tab = n => p.locator('[data-mkt-tabs] a', { hasText: n })
let n0 = 0
const say = async what => {
  await wait(1700)
  const f = await p.evaluate(() => { const f = window.__f; window.__t = null; window.__f = []; return f })
  const asked = b.asked.slice(n0); n0 = b.asked.length
  const sign = f.find((x, i) => i && x.s !== f[0].s), end = f.filter(x => !/skeleton|coming/.test(x.s)).at(-1)
  const pages = asked.filter(x => x.kind === 'page')
  console.log(`${what.padEnd(34)} first sign ${String(sign?.t ?? '–').padStart(4)} ms · page ${String(end?.t ?? '–').padStart(4)} ms · pages asked ${pages.length} | ${f.map(x => `${x.t} ${x.s}`).join(' → ').slice(0, 330)}`)
}
const press = async (l, { rest = 0 } = {}) => {
  const el = vis(l); await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
  if (phone) return el.tap({ timeout: 5000 })
  const r = await el.boundingBox({ timeout: 5000 }); const x = r.x + Math.min(80, r.width / 2), y = r.y + r.height / 2
  await p.mouse.move(x, y); if (rest) await wait(rest); await p.mouse.down(); await p.mouse.up()
}
const away = () => (phone ? null : p.mouse.move(800, 600))
try {
  await p.goto(APP + '/marketing', { waitUntil: 'load', timeout: 60000 }); await wait(4500)
  n0 = b.asked.length
  if (!phone) {
    await press(row('Work List'), { rest: 260 }); await say('menu, rested on 0.26 s'); await away()
    await press(row('Calendar')); await say('menu, pressed at once'); await away()
    await press(row('Work List')); await say('a page still held'); await away()
    await press(main('New year price tags')); await say('a row of the list'); await away()
    await press(p.locator('main button', { hasText: /^Accept$/ })); await wait(1500); await away(); n0 = b.asked.length
    await press('header a[aria-label^="Back"]'); await say('‹ after a write'); await away()
    await press(row('Calendar'), { rest: 260 }); await say('menu after it, rested on'); await away()
    await press(row('My Space')); await wait(1200); await away(); await press(p.locator('main button', { hasText: /^Accept$/ })); await wait(1500); n0 = b.asked.length
    await p.evaluate(() => { window.__back = true; history.back() }); await say('Back after a write')
    await press(row('Billing'), { rest: 170 }); await say('menu, rested on 0.17 s'); await away()
    await press(row('Library'), { rest: 140 }); await say('menu, rested on 0.14 s'); await away()
  } else {
    await press(tab('Projects')); await say('a tab')
    await press(main('New year price tags')); await say('a row of the list')
    await press(p.locator('main button', { hasText: /^Accept$/ })); await wait(1500); n0 = b.asked.length
    await press('header a[aria-label^="Back"]'); await say('‹ after a write')
    await press(tab('Space')); await say('a tab after a write')
    await press(tab('Tasks')); await say('back to Tasks')
    await press(tab('More')); await say('More')
    await press(main('Calendar')); await say('a page of More’s')
    await p.evaluate(() => { window.__back = true; history.back() }); await say('Back')
    await press(tab('Projects')); await say('a tab still held')
  }
} catch (e) { console.log('stopped', e.message.split('\n')[0]); await p.screenshot({ path: `feel-${name}.png` }) } finally { await b.close() }
