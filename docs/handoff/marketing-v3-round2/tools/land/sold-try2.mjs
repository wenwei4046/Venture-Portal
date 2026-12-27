// Sell again tried for real on production: ZZ TRY 28 put on CMI's NOVEMBER (never submitted), stopped after Nov in Sold, sold again from Dec, then
// both lines removed. Uses the session sold-try.mjs kept. node sold-try2.mjs [from step] [last step]
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/s/try', NAME = 'ZZ TRY 28', CO = 'CMI'
const from = +(process.argv[2] ?? 0), last = +(process.argv[3] ?? 99)
if (!fs.existsSync(`${out}/state.json`)) throw new Error('no session: run sold-try.mjs first')
const { browser, context, page, errors } = await open({ end: 100000, state: `${out}/state.json` })
let n = 200 + from * 10
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const items = async () => (await page.locator('[role^="menuitem"], [role="option"]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join(' | ')
const wait = ms => page.waitForTimeout(ms)
const go = async (path, ms = 3200) => { await page.goto(base + path, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-mv-room]', { state: 'attached', timeout: 40000 }); await wait(ms) }
const foot = async () => (await page.locator('footer').last().innerText().catch(() => 'no foot')).replace(/\s+/g, ' ')
const lines = () => page.locator('[data-line]').filter({ hasText: NAME })
const toCo = async m => { await go('/marketing/billing' + (m ? `?m=${m}` : '')); await page.locator('[data-mv-room]').getByRole('button', { name: new RegExp(CO) }).or(page.locator('[data-mv-room]').getByRole('radio', { name: new RegExp(CO) })).or(page.locator('[data-mv-room]').getByRole('tab', { name: new RegExp(CO) })).first().click({ timeout: 8000 }); await wait(2500) }
const toSold = async m => { await go('/marketing/products?tab=sold' + (m ? `&m=${m}` : '')) }
const rows = async () => (await page.locator('[data-row]').filter({ hasText: NAME }).allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
const cards = async () => (await page.locator('section[aria-label]').evaluateAll(els => els.map(e => e.getAttribute('aria-label') + ': ' + e.querySelectorAll('[data-row]').length))).join(' · ')
const said = async () => (await page.locator('[role="status"], [data-say], [aria-live]').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 300)
const dots = () => page.getByRole('button', { name: new RegExp(`^${NAME}, .*more$`) }).first()
const steps = [
  ['put it on November', async () => {
    await toCo('2026-11'); console.log('  at', page.url().replace(base, ''), '· foot:', await foot())
    await page.getByRole('button', { name: `Add ${NAME}` }).first().click({ timeout: 8000 }); await wait(4000); await shot('nov-added'); console.log('  foot:', await foot(), '· lines', await lines().count())
  }],
  ['Sold: stop it after Nov', async () => {
    await toSold(); console.log('  cards:', await cards(), '· row:', (await rows()).join(' || '))
    await dots().click({ timeout: 8000 }); await wait(700); console.log('  offered:', await items())
    await item(/^\s*Stop after Dec/).click({ timeout: 6000 }); await wait(2500); console.log('  said:', await said()); await wait(7000)
    await toSold('2027-01'); await shot('jan-stopped'); console.log('  at', page.url().replace(base, ''), 'Jan cards:', await cards(), '· row:', (await rows()).join(' || '))
  }],
  ['Sold: sell it again', async () => {
    await toSold('2027-01')
    const row = page.locator('[data-row]').filter({ hasText: NAME }).first()
    const again = row.getByRole('button', { name: /Sell again/ }).first()
    console.log('  offered as:', await again.getAttribute('title'))
    await again.click({ timeout: 8000 }); await wait(3000); console.log('  said:', await said()); await shot('again'); await wait(7000)
    await toSold('2027-01'); await shot('again-read'); console.log('  cards:', await cards(), '· rows:', (await rows()).join(' || '))
    await toCo('2027-01'); console.log('  Billing Jan: lines of it', await lines().count(), '· foot:', await foot()); await shot('again-billing')
  }],
  ['remove both', async () => {
    for (const m of ['2027-01', undefined]) {
      await toCo(m)
      if (!(await lines().count())) { console.log('  ', m ?? 'Dec', ': none'); continue }
      await lines().first().click(); await wait(800); console.log('  ', m ?? 'Dec', 'buttons:', (await lines().first().getByRole('button').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').slice(0, 200))
      await lines().first().getByRole('button', { name: /^(Remove|Cancel)/ }).first().click({ timeout: 8000 }); await wait(9000); await shot('removed')
      await toCo(m); console.log('  ', m ?? 'Dec', 'still:', await lines().count(), '· foot:', await foot())
    }
    await toSold(); console.log('  Sold Dec cards:', await cards(), '· rows:', (await rows()).join(' || '))
  }],
  ['look at the stopped line', async () => {
    await toSold(); console.log('  cards:', await cards(), '· row:', (await rows()).join(' || '))
    await dots().click({ timeout: 8000 }); await wait(700); console.log('  offered:', await items()); await shot('stopped-offered'); await page.keyboard.press('Escape')
  }],
  ['sell it again from Jan, from its dots', async () => {
    await toSold(); await dots().click({ timeout: 8000 }); await wait(700)
    await item(/^\s*Sell again from Jan/).click({ timeout: 6000 }); await wait(3000); console.log('  said:', await said()); await shot('again'); await wait(7000)
    await toSold(); console.log('  Dec cards:', await cards(), '· rows:', (await rows()).join(' || '))
    await toSold('2027-01'); await shot('again-jan'); console.log('  Jan cards:', await cards(), '· rows:', (await rows()).join(' || '))
    await toCo('2027-01'); console.log('  Billing Jan: lines of it', await lines().count(), '· foot:', await foot())
  }],
]
for (const [i, [name, f]] of steps.entries()) {
  if (i < from || i > last) continue
  try { await f(); console.log(i, name, 'ok') } catch (e) { console.log(i, name, 'STOPPED:', e.message.split('\n')[0].slice(0, 240)); await shot('stopped').catch(() => {}); break }
}
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
