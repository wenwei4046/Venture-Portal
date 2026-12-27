// Production as an iPhone sees it: Marketing's view on every page of the app, then the other views' first screens (they must be as before).
// Every POST is stopped. VP_PW=… node phone-check.mjs <outdir>
import fs from 'node:fs'
import { chromium } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = process.argv[2] ?? 'prod/15'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', ...(process.env.MV2_3D ? [] : ['--disable-3d-apis']), '--force-color-profile=srgb'] })
const stop = setTimeout(() => browser.close().catch(() => {}), 540000); stop.unref()
const phone = state => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA, storageState: state, timezoneId: 'Asia/Kuala_Lumpur', locale: 'en-MY' })
const first = await phone(), p = await first.newPage()
await p.goto(base + '/login', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('input[type="email"]'); await p.waitForTimeout(1500)
await p.fill('input[type="email"]', 'principal@venture.my'); await p.fill('input[type="password"]', process.env.VP_PW ?? '')
await Promise.all([p.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), p.click('button[type="submit"]')])
const bare = await first.storageState()
async function look(name, url, view, act) {
  const c = await phone(bare)
  if (view) await c.addCookies([{ name: 'vp-view-as', value: view, url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: view, url: base, sameSite: 'Lax' }])
  const page = await c.newPage(), errors = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  let posts = 0
  await page.route(u => u.href.startsWith(base), r => { if (r.request().method() !== 'POST') return r.fallback(); posts++; return r.abort() })
  try {
    const t0 = Date.now()
    await page.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); const ms = Date.now() - t0
    await page.waitForTimeout(3500)
    if (act) { await act(page); await page.waitForTimeout(1200) }
    await page.screenshot({ path: `${out}/${name}.png` })
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    const bad = errors.filter(e => !/favicon|Failed to load resource|nordvpn|vercel\.live|net::ERR_FAILED|WebGL/i.test(e))
    console.log(name.padEnd(10), page.url().replace(base, ''), `${ms} ms`, wide > 0 ? `SIDEWAYS ${wide}px` : '', posts ? `POSTs stopped ${posts}` : '', bad.length ? '\n   ' + bad.slice(0, 3).join('\n   ') : 'ok')
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 200)) }
  await c.close()
}
const M = 'marketing'
const jobs = [
  ['start', '/', M], ['tasks', '/marketing', M], ['projects', '/marketing/projects', M], ['task', '/marketing/projects/TSK-2990-2612-001', M],
  ['space', '/marketing?home=1', M], ['more', '/marketing/more', M], ['plus', '/marketing', M, async x => { await x.locator('[data-mkt-tabs] button, nav button').filter({ hasNotText: /\w/ }).last().click({ timeout: 6000 }).catch(() => x.getByRole('button', { name: /New/ }).first().click()) }],
  ['calendar', '/marketing/calendar', M], ['claim', '/claims', M], ['library', '/marketing/library', M], ['product', '/marketing/product?brand=2990', M],
  ['tracking', '/marketing/tracking', M], ['builder', '/marketing/workflows', M], ['packs', '/marketing/products', M], ['minutes', '/marketing/minutes', M], ['billing', '/marketing/billing', M], ['perf', '/marketing/performance', M],
  ['old', '/mkt-app', M], ['oldtask', '/mkt-app?open=task:TSK-2990-2612-001', M],
  ['principal', '/', null], ['hr', '/', 'hr'], ['finance', '/', 'finance'], ['dash-hr', '/dashboard', 'hr'],
]
const only = process.argv.slice(3); if (only.length) jobs.splice(0, jobs.length, ...jobs.filter(j => only.includes(j[0])))
while (jobs.length) await Promise.all(jobs.splice(0, 1).map(j => look(...j)))
// Signed out: this session alone.
const c = await phone(bare), q = await c.newPage()
await c.addCookies([{ name: 'vp-view-as', value: M, url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: M, url: base, sameSite: 'Lax' }])
await q.goto(base + '/marketing/more', { waitUntil: 'domcontentloaded' }); await q.waitForTimeout(2500)
await q.getByText('Sign out', { exact: true }).last().click({ timeout: 8000 }).catch(async () => { await q.getByText('Principal').first().click(); await q.waitForTimeout(900); await q.getByText('Sign out', { exact: true }).last().click() })
await q.waitForTimeout(900); await q.screenshot({ path: `${out}/signout.png` })
await q.locator('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")').last().click({ timeout: 5000 }).catch(() => {})
for (let i = 0; i < 15; i++) { await q.waitForTimeout(1000); if (new URL(q.url()).pathname.startsWith('/login')) break }
console.log('after sign out:', q.url().replace(base, ''))
await browser.close()
