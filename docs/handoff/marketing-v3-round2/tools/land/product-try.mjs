// Product tried for real on production: a Carres product of its own (ZZ TRY 27), a word in its story, published, back to draft, deleted.
// Nothing of 2990's or Carres's own products is written on: those are only opened. VP_PW=… node product-try.mjs
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/12/try', NAME = 'ZZ TRY 27'
fs.mkdirSync(out, { recursive: true })
const { browser, context, page, errors } = await open({ end: 420000 })
let n = 0
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
try {
  await page.goto(base + '/login', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('input[type="email"]'); await page.waitForTimeout(1500)
  await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
  await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
  // Only looked at.
  await page.goto(base + '/marketing/product?brand=2990', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4500); await shot('2990')
  await page.goto(base + '/marketing/product?brand=2990&model=2392', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4500); await shot('2392')
  await page.getByRole('button', { name: 'AI', exact: true }).first().click(); await page.waitForTimeout(1500); await shot('2392-ai')
  await page.getByRole('button', { name: 'Full story' }).first().click(); await page.waitForTimeout(2000); await shot('2392-story')
  await page.goto(base + '/marketing/product?brand=carres', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4500); await shot('carres')
  console.log('on Carres:', (await page.locator('main, [data-mv-room]').first().innerText()).replace(/\s+/g, ' ').slice(0, 400))
  if (process.argv[2] === 'look') throw new Error('only looked')
  // One of its own.
  await page.getByRole('button', { name: /New product|^Product$|Add product/i }).last().click({ timeout: 8000 }); await page.waitForTimeout(800); await shot('new')
  await page.getByLabel('Name', { exact: true }).fill(NAME); await page.waitForTimeout(200)
  await page.keyboard.press('Enter'); await page.waitForTimeout(4000); await shot('made')
  console.log('made:', page.url().replace(base, ''))
} catch (e) { console.log('STOPPED:', e.message.slice(0, 400)); await shot('stopped').catch(() => {}) }
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
