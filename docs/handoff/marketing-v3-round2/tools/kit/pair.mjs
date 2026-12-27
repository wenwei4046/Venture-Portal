// A page in the same states, the prototype's and ours, side by side: MV2_PORT=… node pair.mjs <outdir> <jobs.mjs> [names…]
// jobs.mjs: export default { name: { w = 1440, h = 900, scale = 1,
//   proto: async (p, h) => …   from the open prototype to the state (h.menu(p, 'Library') presses a row of its menu),
//   url: '/marketing/library/zz-sample?…', ready = '[data-mv]', ours: async p => …, both: async p => …, file = 'Main.dc.html', cookies: [{ name, value }] } }
// Writes <name>-p.png / -o.png and, for diff.mjs, every word and control with its place and look (<name>-p.json / -o.json).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { open } from './pw.mjs'
const [out, list, ...only] = process.argv.slice(2)
const base = `http://localhost:${process.env.MV2_PORT}`
const { default: jobs } = await import(pathToFileURL(path.resolve(list)).href)
fs.mkdirSync(out, { recursive: true })
const PICS = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/marketing-view-v2/docs/design_handoff_marketing_view_v2/design/pictures'
const pics = fs.readdirSync(PICS).filter(f => /\.(jpe?g|png|webp)$/.test(f))
export const h = {
  menu: async (p, title) => {
    if (p.viewportSize().width < 900 && await p.locator('.ap_narrow').count()) { await p.locator('.ap_narrow').first().click(); await p.waitForTimeout(400) }
    await p.locator(`.ap_item[title="${title}"]`).first().click(); await p.waitForTimeout(1200)
  },
}
async function one(name, side) {
  const o = {}
  try { await shot(name, side, o) } finally { await o.browser?.close().catch(() => {}) }
}
async function shot(name, side, o) {
  const j = jobs[name]
  const { browser, context, page, errors } = await open({ w: j.w ?? 1440, h: j.h ?? 900, scale: j.scale ?? 1, state: side === 'o' ? 'state-mkt.json' : undefined, touch: j.touch })
  o.browser = browser
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] })
  if (side === 'p') {
    await page.goto(`http://127.0.0.1:8391/${j.file ?? 'Main.dc.html'}`, { waitUntil: 'load', timeout: 60000 })
    if (!j.file) await page.waitForSelector('.ap_menu', { state: 'attached' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(800)
    if (j.proto) await j.proto(page, h)
  } else {
    // A file of the bucket: the sample's names have no bytes, so a picture of the design's stands in.
    await page.route('**/files/marketing/**', r => {
      const n = decodeURIComponent(r.request().url())
      const hit = pics.find(f => n.includes(f))
      return r.fulfill({ path: path.join(PICS, hit ?? pics[(n.length * 7) % pics.length]) })
    })
    // localhost talks to PRODUCTION: a Server Action pressed by a picture never leaves (a job that has to: posts: true).
    if (!j.posts) await page.route(u => u.href.startsWith(base), r => (r.request().method() === 'POST' ? (console.log(name, 'stopped a POST'), r.abort()) : r.fallback()))
    if (j.cookies) await context.addCookies(j.cookies.map(c => ({ ...c, url: base })))
    await page.goto(base + j.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForSelector(j.ready ?? '[data-mv]', { timeout: 90000 })
    await page.waitForTimeout(2400)
    if (j.ours) await j.ours(page)
  }
  if (j.both) await j.both(page)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/${name}-${side}.png` })
  const seen = await page.evaluate(() => {
    const out = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent.replace(/\s+/g, ' ').trim()
      if (!t || !n.parentElement.checkVisibility({ opacityProperty: true })) continue
      const r = document.createRange(); r.selectNodeContents(n)
      const b = r.getBoundingClientRect(), c = getComputedStyle(n.parentElement)
      if (b.width < 1) continue
      out.push({ t, x: b.x, y: b.y, w: b.width, h: b.height, s: c.fontSize, k: c.fontWeight, c: c.color, f: c.fontFamily.split(',')[0].replace(/"/g, ''), l: c.letterSpacing })
    }
    for (const e of document.querySelectorAll('svg, img, video, input, textarea, button')) {
      if (!e.checkVisibility()) continue
      const b = e.getBoundingClientRect()
      if (b.width < 2 || b.width > 1300) continue
      const c = getComputedStyle(e)
      out.push({ t: '<' + e.tagName.toLowerCase() + '>', x: b.x, y: b.y, w: b.width, h: b.height, s: '', k: '', c: c.color, f: '', l: '', bg: c.backgroundColor, r: c.borderRadius })
    }
    return out
  })
  fs.writeFileSync(`${out}/${name}-${side}.json`, JSON.stringify(seen))
  if (errors.length) console.log(name, side, errors.slice(0, 5).join('\n'))
  await browser.close()
}
const names = only.length ? only : Object.keys(jobs)
const todo = names.flatMap(n => [[n, 'p'], [n, 'o']])
while (todo.length) await Promise.all(todo.splice(0, 4).map(([n, s]) => one(n, s).then(() => console.log(n, s)).catch(e => console.log(n, s, 'FAILED', e.message.slice(0, 300)))))
