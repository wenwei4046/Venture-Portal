// Sold tried for real on production with a product of its own (ZZ TRY 28, RM 100 every month) on CMI's December: made in the Builder, put on the
// bill, stopped and undone in Sold, submitted, cancelled in Sold (its bill taken back with it), sold again, removed; the product deleted.
// VP_PW=… node sold-try.mjs [from step] [last step]
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/s/try', NAME = 'ZZ TRY 28', CO = process.env.CO ?? 'CMI'
const from = +(process.argv[2] ?? 1), last = +(process.argv[3] ?? 99)
fs.mkdirSync(out, { recursive: true })
const had = fs.existsSync(`${out}/state.json`)
const { browser, context, page, errors } = await open({ end: 100000, ...(had ? { state: `${out}/state.json` } : {}) })
let n = from * 10
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const items = async () => (await page.locator('[role^="menuitem"], [role="option"]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join(' | ')
const wait = ms => page.waitForTimeout(ms)
const go = async (path, ms = 3200) => { await page.goto(base + path, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-mv-room]', { state: 'attached', timeout: 40000 }); await wait(ms) }
const foot = async () => (await page.locator('footer').last().innerText().catch(() => 'no foot')).replace(/\s+/g, ' ')
const line = () => page.locator('[data-line]').filter({ hasText: NAME }).first()
const toCo = async () => { await go('/marketing/billing'); await page.locator('[data-mv-room]').getByRole('button', { name: new RegExp(CO) }).or(page.locator('[data-mv-room]').getByRole('radio', { name: new RegExp(CO) })).or(page.locator('[data-mv-room]').getByRole('tab', { name: new RegExp(CO) })).first().click({ timeout: 8000 }); await wait(2500) }
const toSold = async () => { await go('/marketing/products?tab=sold') }
const rows = async () => (await page.locator('[data-row]').filter({ hasText: NAME }).allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
const cards = async () => (await page.locator('section[aria-label]').evaluateAll(els => els.map(e => e.getAttribute('aria-label') + ': ' + e.querySelectorAll('[data-row]').length))).join(' · ')
const dots = () => page.getByRole('button', { name: new RegExp(`^${NAME}, .*more$`) }).first()
const steps = [
  ['sign in', async () => {
    if (had) return
    await page.goto(base + '/login', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type="email"]'); await wait(1500)
    await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
    await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
    await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
  }],
  ['make it in the Builder, every month', async () => {
    await go('/marketing/products'); await page.getByRole('button', { name: 'New Product' }).first().click(); await wait(1800)
    await page.keyboard.type(NAME); await page.keyboard.press('Enter'); await wait(1500)
    await page.getByRole('button', { name: 'Workflow', exact: true }).last().click(); await wait(600); await item(/^\s*Testing/).click(); await wait(800)
    await page.getByLabel('Price in RM').first().fill('100'); await page.keyboard.press('Enter'); await wait(1500)
    await page.locator('button[title="How often"]').first().click(); await wait(600); console.log('  how often:', await items())
    await item(/month|recurring/i).click(); await wait(1200); await shot('priced')
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 8000 }); await wait(3500); await shot('saved')
    console.log('  at', page.url().replace(base, ''))
  }],
  ['put it on the bill', async () => {
    await toCo()
    await page.getByRole('button', { name: `Add ${NAME}` }).first().click({ timeout: 8000 }); await wait(4000); await shot('added'); console.log('  foot:', await foot())
  }],
  ['Sold: it runs; stop it, undo', async () => {
    await toSold(); await shot('sold'); console.log('  cards:', await cards()); console.log('  row:', (await rows()).join(' || '))
    await dots().click({ timeout: 8000 }); await wait(700); console.log('  offered:', await items()); await shot('offered')
    await item(/^\s*Stop after/).click({ timeout: 6000 }); await wait(2500); await shot('stopped'); console.log('  after Stop:', (await rows()).join(' || '))
    await page.getByRole('button', { name: /^Undo/ }).first().click({ timeout: 5000 }); await wait(3500); await shot('undone'); console.log('  after Undo:', (await rows()).join(' || '))
    await toSold(); console.log('  read again:', (await rows()).join(' || '))
  }],
  ['submit its bill', async () => {
    await toCo()
    await page.getByRole('button', { name: /Submit bill/ }).first().click({ timeout: 8000 }); await wait(4500); await shot('submitted'); console.log('  foot:', await foot())
    await toSold(); console.log('  in Sold:', (await rows()).join(' || '))
  }],
  ['Sold: cancel it, its bill goes back with it', async () => {
    await toSold()
    await dots().click({ timeout: 8000 }); await wait(700); console.log('  offered:', await items())
    await item(/^\s*Cancel/).click({ timeout: 6000 }); await wait(2500); await shot('cancelled'); console.log('  said:', (await page.locator('[role="status"], [data-say], [aria-live]').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 300))
    await wait(7000); await toSold(); await shot('cancelled-again'); console.log('  cards:', await cards()); console.log('  row:', (await rows()).join(' || '))
    await toCo(); console.log('  Billing: lines of it', await page.locator('[data-line]').filter({ hasText: NAME }).count(), '· foot:', await foot())
  }],
  ['Sold: sell it again', async () => {
    await toSold()
    const row = page.locator('[data-row]').filter({ hasText: NAME }).first()
    console.log('  row:', (await row.innerText()).replace(/\s+/g, ' '))
    await row.getByRole('button', { name: /Sell again/ }).first().click({ timeout: 8000 }); await wait(4000); await shot('again'); console.log('  said:', (await page.locator('[role="status"], [data-say], [aria-live]').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 300))
    await wait(6500); await toSold(); await shot('again-read'); console.log('  cards:', await cards()); console.log('  rows:', (await rows()).join(' || '))
    await toCo(); console.log('  Billing: lines of it', await page.locator('[data-line]').filter({ hasText: NAME }).count(), '· foot:', await foot()); await shot('again-billing')
  }],
  ['remove it', async () => {
    for (let i = 0; i < 2; i++) {
      await toCo()
      if (!(await page.locator('[data-line]').filter({ hasText: NAME }).count())) break
      await line().click(); await wait(800); console.log('  buttons:', (await line().getByRole('button').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').slice(0, 200))
      await line().getByRole('button', { name: /^(Remove|Cancel)/ }).first().click({ timeout: 8000 }); await wait(9000); await shot('removed')
    }
    await toCo(); console.log('  on the bill still:', await page.locator('[data-line]').filter({ hasText: NAME }).count(), '· foot:', await foot())
    await toSold(); console.log('  Sold cards:', await cards(), '· rows:', (await rows()).join(' || '))
  }],
  ['delete the product', async () => {
    await go('/marketing/products'); await page.getByRole('button', { name: `${NAME}, more` }).first().click({ timeout: 8000 }); await wait(600); await item(/^\s*Delete/).click(); await wait(600); await item(new RegExp(`Delete ${NAME}`)).click(); await wait(9000)
    await go('/marketing/products'); console.log('  in the Builder still:', await page.getByText(NAME).count())
  }],
  ['sign out', async () => {
    await go('/marketing/projects', 1500)
    await page.click('aside [title="Principal"]'); await wait(600); await page.click('text=Sign out'); await wait(700)
    await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
    for (let i = 0; i < 20; i++) { await wait(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
    console.log('  at', page.url().replace(base, ''))
    fs.rmSync(`${out}/state.json`, { force: true })
  }],
]
let signedOut = false
for (const [i, [name, f]] of steps.entries()) {
  if (i && (i < from || i > last)) continue
  try { await f(); console.log(i, name, 'ok'); if (name === 'sign out') signedOut = true } catch (e) { console.log(i, name, 'STOPPED:', e.message.split('\n')[0].slice(0, 240)); await shot('stopped').catch(() => {}); break }
}
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
if (!signedOut) await context.storageState({ path: `${out}/state.json` })
await browser.close()
