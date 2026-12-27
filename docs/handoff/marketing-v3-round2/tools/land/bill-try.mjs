// Billing tried for real on production with a product of its own (ZZ TRY 27, RM 100) on CMI's December: made and saved in the Builder, put on
// the bill, its price changed, submitted, taken back, removed; the product deleted. VP_PW=… node bill-try.mjs [from step]
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/11/try', NAME = 'ZZ TRY 27', CO = process.env.CO ?? 'CMI'
const from = +(process.argv[2] ?? 1), last = +(process.argv[3] ?? 99)
fs.mkdirSync(out, { recursive: true })
const had = fs.existsSync(`${out}/state.json`)
const { browser, context, page, errors } = await open({ end: 420000, ...(had ? { state: `${out}/state.json` } : {}) })
let n = from * 10
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const wait = ms => page.waitForTimeout(ms)
const go = async (path, ms = 3500) => { await page.goto(base + path, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-mv-room]', { state: 'attached', timeout: 40000 }); await wait(ms) }
const foot = async () => (await page.locator('footer').last().innerText().catch(() => 'no foot')).replace(/\s+/g, ' ')
const line = () => page.locator('[data-line]').filter({ hasText: NAME }).first()
const toCo = async () => { await go('/marketing/billing'); await page.locator('[data-mv-room]').getByRole('button', { name: new RegExp(CO) }).or(page.locator('[data-mv-room]').getByRole('radio', { name: new RegExp(CO) })).or(page.locator('[data-mv-room]').getByRole('tab', { name: new RegExp(CO) })).first().click({ timeout: 8000 }); await wait(1800) }
const steps = [
  ['sign in', async () => {
    if (had) return
    await page.goto(base + '/login', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type="email"]'); await wait(1500)
    await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
    await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
    await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
  }],
  ['make it in the Builder', async () => {
    await go('/marketing/products'); await page.getByRole('button', { name: 'New Product' }).first().click(); await wait(1800); await shot('new')
    await page.keyboard.type(NAME); await page.keyboard.press('Enter'); await wait(1500); await shot('named')
    await page.getByRole('button', { name: 'Workflow', exact: true }).last().click(); await wait(600); await item(/^\s*Testing/).click(); await wait(800)
    await page.getByLabel('Price in RM').first().fill('100'); await page.keyboard.press('Enter'); await wait(2500); await shot('priced')
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 8000 }); await wait(3500); await shot('saved')
    console.log('  at', page.url().replace(base, ''))
  }],
  ['put it on the bill', async () => {
    await toCo(); await shot('company')
    await page.getByRole('button', { name: `Add ${NAME}` }).first().click({ timeout: 8000 }); await wait(4000); await shot('added'); console.log('  foot:', await foot())
  }],
  ['change its price', async () => {
    if (!(await line().getByLabel(/Price in RM/).count())) { await line().click(); await wait(700) }
    await line().getByLabel(/Price in RM/).first().fill('120.50'); await page.keyboard.press('Enter'); await wait(3500); await shot('repriced'); console.log('  foot:', await foot())
    await toCo(); console.log('  read again:', await foot(), '|', (await line().innerText()).replace(/\s+/g, ' '))
  }],
  ['submit it', async () => {
    await toCo()
    await page.getByRole('button', { name: /Submit bill/ }).first().click({ timeout: 8000 }); await wait(4500); await shot('submitted'); console.log('  foot:', await foot())
    await toCo(); console.log('  read again:', await foot(), '|', (await line().innerText()).replace(/\s+/g, ' ')); await shot('submitted-again')
  }],
  ['take it back', async () => {
    await toCo()
    await line().click(); await wait(800); await page.getByRole('button', { name: 'Take it back' }).first().click({ timeout: 8000 }); await wait(4500); await shot('back')
    await toCo(); console.log('  read again:', await foot())
  }],
  ['remove it', async () => {
    await toCo()
    await line().click(); await wait(800); await page.getByRole('button', { name: 'Remove', exact: true }).first().click({ timeout: 8000 }); await wait(9000); await shot('removed')
    await toCo(); console.log('  on the bill still:', await page.locator('[data-line]').filter({ hasText: NAME }).count())
  }],
  ['delete the product', async () => {
    await go('/marketing/products'); await page.getByRole('button', { name: `${NAME}, more` }).first().click({ timeout: 8000 }); await wait(600); await item(/^\s*Delete/).click(); await wait(600); await item(new RegExp(`Delete ${NAME}`)).click(); await wait(9000); await shot('deleted')
    await go('/marketing/products'); console.log('  in the Builder still:', await page.getByText(NAME).count())
  }],
  ['sign out', async () => {
    await page.click('aside [title="Principal"]'); await wait(600); await page.click('text=Sign out'); await wait(700)
    await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
    for (let i = 0; i < 20; i++) { await wait(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
    console.log('  at', page.url().replace(base, ''))
  }],
]
for (const [i, [name, f]] of steps.entries()) {
  if (i && (i < from || i > last)) continue
  try { await f(); console.log(i, name, 'ok') } catch (e) { console.log(i, name, 'STOPPED:', e.message.split('\n')[0].slice(0, 240)); await shot('stopped').catch(() => {}); break }
}
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
