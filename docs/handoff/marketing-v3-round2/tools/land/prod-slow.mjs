// Production after a merge, looked at and left as it was: VP_PW=… node prod-check.mjs <outdir> name=path[@js] (no / in front: Git Bash would make a Windows path of it) … — signs in, opens each at 1440 and 390, says errors, stops every POST, signs out.
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const [out, ...jobs] = process.argv.slice(2)
const base = process.env.VP_BASE ?? 'https://venture-portal-chi.vercel.app'
fs.mkdirSync(out, { recursive: true })
const { browser, context, page } = await open({ end: 600000 })
await page.goto(base + '/login', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('input[type="email"]'); await page.waitForTimeout(1500)
await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
const state = await context.storageState()
async function at(name, url, act, w, h) {
  const o = await open({ w, h, state, touch: w < 700 })
  let posts = 0
  await o.page.route(u => u.href.startsWith(base), r => { if (r.request().method() !== 'POST') return r.fallback(); posts++; return r.abort() })
  const t0 = Date.now()
  await o.page.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await o.page.waitForSelector('[data-mv-room], main, h1', { timeout: 40000, state: 'attached' }); const ms = Date.now() - t0
  await o.page.waitForTimeout(2800)
  if (act) { await new (Object.getPrototypeOf(async () => {}).constructor)('p', act)(o.page); await o.page.waitForTimeout(900) }
  await o.page.screenshot({ path: `${out}/${name}-${w}.png` })
  const bad = o.errors.filter(e => !/favicon|Failed to load resource|nordvpn|vercel\.live|net::ERR_FAILED|WebGL/i.test(e))
  console.log(`${name} ${w}`, o.page.url().replace(base, ''), `${ms} ms`, posts ? `POSTs stopped ${posts}` : '', bad.length ? '\n  ' + bad.slice(0, 4).join('\n  ') : 'ok')
  await o.browser.close()
}
const todo = jobs.flatMap(j => { const [, name, url, act] = /^([^=]+)=([^@]*)(?:@([\s\S]*))?$/.exec(j); const at = '/' + url.replace(/^\//, ''); return (process.env.VP_W ?? '1440').split(',').map(w => [name, at, act, +w, +w < 700 ? 844 : 900]) })
while (todo.length) await Promise.all(todo.splice(0, 1).map(t => at(...t).catch(e => console.log(t[0], t[3], 'FAILED', e.message.slice(0, 300)))))
await page.goto(base + '/marketing/projects', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('aside [title="Principal"]'); await page.waitForTimeout(1500)
await page.click('aside [title="Principal"]'); await page.waitForTimeout(600)
await page.click('text=Sign out'); await page.waitForTimeout(700)
await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
for (let i = 0; i < 20; i++) { await page.waitForTimeout(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
console.log('after sign out:', page.url().replace(base, '')); await browser.close()
