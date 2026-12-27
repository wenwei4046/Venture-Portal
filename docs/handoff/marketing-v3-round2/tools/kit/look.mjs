// Ours alone, at several widths and looks at once: MV2_PORT=… node look.mjs <outdir> 'name=w,h,scale,size,density,touch=/marketing/…[@js]' …
// size S M L XL, density comfortable compact, touch = the word touch. js runs in Node with `p` (the page): @await p.click('…')
// Says the page's errors, whether anything runs off sideways, and how many POSTs it tried to send (stopped here: localhost talks to production).
import fs from 'node:fs'
import path from 'node:path'
import { open } from './pw.mjs'
const [out, ...jobs] = process.argv.slice(2)
const base = `http://localhost:${process.env.MV2_PORT}`
const PICS = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/marketing-view-v2/docs/design_handoff_marketing_view_v2/design/pictures'
const pics = fs.readdirSync(PICS).filter(f => /\.(jpe?g|png|webp)$/.test(f))
fs.mkdirSync(out, { recursive: true })
async function one(job) {
  const o = {}
  try { await shot(job, o) } finally { await o.browser?.close().catch(() => {}) }
}
async function shot(job, o) {
  const [, name, how, url, act] = /^([^=]+)=([^=]*)=([^@]*)(?:@([\s\S]*))?$/.exec(job)
  const [w, h, scale = 1, size = 'M', density = 'comfortable', touch = ''] = how.split(',')
  const { browser, context, page, errors } = await open({ w: +w, h: +h, scale: +scale || 1, state: 'state-mkt.json', touch: touch === 'touch' })
  o.browser = browser
  await context.addCookies([{ name: 'vp-mkt-look', value: encodeURIComponent(JSON.stringify({ size: size || 'M', font: 'Inter', density: density || 'comfortable' })), url: base }])
  let posts = 0
  // localhost talks to PRODUCTION: a Server Action pressed by a picture never leaves.
  await page.route(u => u.href.startsWith(base), r => { if (r.request().method() !== 'POST') return r.fallback(); posts++; return r.abort() })
  await page.route('**/files/marketing/**', r => { const n = decodeURIComponent(r.request().url()); return r.fulfill({ path: path.join(PICS, pics.find(f => n.includes(f)) ?? pics[(n.length * 7) % pics.length]) }) })
  await page.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('[data-mv], main', { timeout: 90000 }); await page.waitForTimeout(2400)
  if (act) { await new (Object.getPrototypeOf(async () => {}).constructor)('p', act)(page); await page.waitForTimeout(700) }
  const wide = await page.evaluate(() => Math.max(0, ...[document.documentElement, ...document.querySelectorAll('[data-mv-scroll]')].map(e => e.scrollWidth - e.clientWidth)))
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log(name, '| sideways', wide, '| posts', posts, '|', errors.filter(e => !/favicon|nordvpn|WebGL/i.test(e)).slice(0, 4).join('\n  ') || 'no errors')
  await browser.close()
}
while (jobs.length) await Promise.all(jobs.splice(0, 4).map(j => one(j).catch(e => console.log(j.split('=')[0], 'FAILED', e.message.slice(0, 300)))))
